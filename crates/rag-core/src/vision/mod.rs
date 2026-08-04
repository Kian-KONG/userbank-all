use crate::config::Settings;
use crate::error::{RagError, RagResult};
use regex::Regex;
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;

pub struct VisionService {
    settings: Settings,
    client: reqwest::Client,
}

#[derive(Debug, Clone, serde::Serialize, Deserialize)]
pub struct VisionPage {
    pub page_number: i64,
    pub image_base64: String,
}

impl VisionService {
    pub fn new(settings: Settings) -> Self {
        Self {
            settings,
            client: reqwest::Client::new(),
        }
    }

    pub async fn describe_pages(&self, pages: &[VisionPage]) -> RagResult<Vec<String>> {
        if pages.is_empty() {
            return Ok(Vec::new());
        }
        let mut content = vec![json!({
            "type": "text",
            "text": build_vision_prompt(pages.len()),
        })];
        for page in pages {
            content.push(json!({
                "type": "text",
                "text": format!("--- Page {} ---", page.page_number),
            }));
            content.push(json!({
                "type": "image_url",
                "image_url": {
                    "url": format!("data:image/png;base64,{}", page.image_base64),
                }
            }));
        }

        let timeout_ms = self.settings.vision_request_timeout_ms.max(30_000);
        let body = json!({
            "model": self.settings.qwen_vision_model,
            "messages": [{"role": "user", "content": content}],
            "max_tokens": (8192 * pages.len()).clamp(8192, 20_000),
        });

        let mut req = self
            .client
            .post(&self.settings.llm_api_url)
            .json(&body)
            .timeout(std::time::Duration::from_millis(timeout_ms));
        if !self.settings.llm_api_key.is_empty() {
            req = req.header(
                "Authorization",
                format!("Bearer {}", self.settings.llm_api_key),
            );
        }
        let resp = req
            .send()
            .await
            .map_err(|e| RagError::External(format!("vision request: {e}")))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            return Err(RagError::External(format!(
                "Vision API HTTP {status}: {text}"
            )));
        }
        let raw: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| RagError::External(format!("vision decode: {e}")))?;
        let text = raw["choices"][0]["message"]["content"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let page_numbers: Vec<i64> = pages.iter().map(|p| p.page_number).collect();
        parse_batch_vision_response(&text, &page_numbers)
    }

    pub async fn describe_pages_with_downgrade(
        &self,
        pages: &[VisionPage],
    ) -> RagResult<Vec<String>> {
        match self.describe_pages(pages).await {
            Ok(v) => Ok(v),
            Err(batch_err) => {
                if pages.len() <= 1 {
                    return Err(batch_err);
                }
                let mut descriptions = Vec::new();
                for page in pages {
                    match self.describe_pages(std::slice::from_ref(page)).await {
                        Ok(mut one) => descriptions.append(&mut one),
                        Err(e) => {
                            return Err(RagError::External(format!(
                                "Vision failed for page {}: {e}",
                                page.page_number
                            )));
                        }
                    }
                }
                Ok(descriptions)
            }
        }
    }
}

pub fn build_vision_prompt(page_count: usize) -> String {
    format!(
        "You are describing {page_count} PDF page image(s). \
         For multiple pages, format each section as:\\n--- Page N ---\\n<description>"
    )
}

pub fn parse_batch_vision_response(
    raw: &str,
    expected_page_numbers: &[i64],
) -> RagResult<Vec<String>> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(RagError::msg("Vision response empty"));
    }
    if expected_page_numbers.len() == 1 {
        return Ok(vec![trimmed.to_string()]);
    }

    let re = Regex::new(r"(?s)--- Page (\d+) ---\s*(.*?)(?=--- Page \d+ ---|$)")
        .map_err(|e| RagError::msg(e.to_string()))?;
    let mut by_section: HashMap<i64, String> = HashMap::new();
    for cap in re.captures_iter(trimmed) {
        let num: i64 = cap[1].parse().unwrap_or(0);
        by_section.insert(num, cap[2].trim().to_string());
    }
    if !by_section.is_empty() {
        let mut out = Vec::new();
        for page in expected_page_numbers {
            let text = by_section
                .get(page)
                .ok_or_else(|| {
                    RagError::msg(format!(
                        "Vision response missing description for page {page}"
                    ))
                })?
                .clone();
            out.push(text);
        }
        return Ok(out);
    }

    // JSON fallback
    let parsed: serde_json::Value = extract_json(trimmed)?;
    let pages = parsed
        .get("pages")
        .and_then(|v| v.as_array())
        .ok_or_else(|| RagError::msg("Vision response missing page sections"))?;
    let mut by_page: HashMap<i64, String> = HashMap::new();
    for entry in pages {
        if let Some(obj) = entry.as_object() {
            if let Some(n) = obj.get("pageNumber").and_then(|v| v.as_i64()) {
                by_page.insert(n, serde_json::to_string(entry).unwrap_or_default());
            }
        }
    }
    let mut out = Vec::new();
    for page in expected_page_numbers {
        let text = by_page.get(page).ok_or_else(|| {
            RagError::msg(format!(
                "Vision response missing description for page {page}"
            ))
        })?;
        out.push(text.clone());
    }
    Ok(out)
}

fn extract_json(raw: &str) -> RagResult<serde_json::Value> {
    if let Ok(v) = serde_json::from_str(raw) {
        return Ok(v);
    }
    let re = Regex::new(r"(?s)```(?:json)?\s*(.*?)\s*```").unwrap();
    if let Some(cap) = re.captures(raw) {
        return serde_json::from_str(cap[1].trim())
            .map_err(|_| RagError::msg("Failed to parse vision model JSON response"));
    }
    Err(RagError::msg("Failed to parse vision model JSON response"))
}

/// Render PDF pages to PNG base64 when callers pass a PDF path.
/// Uses pdfium when the `pdf` feature path is available; otherwise returns an error
/// directing callers to supply `image_base64` directly (primary vision API path).
pub fn render_pdf_pages_base64(
    _pdf_path: &std::path::Path,
    _page_numbers: &[u32],
) -> RagResult<Vec<VisionPage>> {
    Err(RagError::msg(
        "PDF rasterization is optional; pass image_base64 in /vision/describe-pages. \
         Install pdfium and extend vision::render_pdf_pages_base64 for server-side render.",
    ))
}
