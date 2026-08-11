use crate::config::Settings;
use crate::error::{RagError, RagResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RerankItem {
    pub index: usize,
    pub relevance_score: f32,
}

pub struct RerankerService {
    settings: Settings,
    client: reqwest::Client,
}

impl RerankerService {
    pub fn new(settings: Settings) -> Self {
        Self {
            settings,
            client: reqwest::Client::new(),
        }
    }

    pub async fn rerank(
        &self,
        query: &str,
        documents: &[String],
        model: Option<&str>,
        top_n: Option<usize>,
    ) -> RagResult<Vec<RerankItem>> {
        if documents.is_empty() {
            return Ok(Vec::new());
        }
        if self.settings.reranker_api_key.trim().is_empty()
            && self.settings.reranker_api_url.contains("bosch.com")
        {
            // Soft fallback: identity ranking when cloud key missing (local/dev).
            tracing::warn!("RERANKER_API_KEY empty; returning identity scores");
            let mut items: Vec<_> = documents
                .iter()
                .enumerate()
                .map(|(index, _)| RerankItem {
                    index,
                    relevance_score: 1.0 - (index as f32) * 0.001,
                })
                .collect();
            if let Some(n) = top_n {
                items.truncate(n);
            }
            return Ok(items);
        }

        let body = serde_json::json!({
            "query": query,
            "documents": documents,
            "model": model.unwrap_or(&self.settings.reranker_model),
        });
        let mut req = self
            .client
            .post(&self.settings.reranker_api_url)
            .json(&body)
            .timeout(std::time::Duration::from_secs(
                self.settings.reranker_timeout_secs,
            ));
        if !self.settings.reranker_api_key.is_empty() {
            req = req.header(
                "Authorization",
                format!("Bearer {}", self.settings.reranker_api_key),
            );
        }
        let resp = req
            .send()
            .await
            .map_err(|e| RagError::External(format!("rerank request: {e}")))?;
        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|e| RagError::External(format!("rerank body: {e}")))?;
        if !status.is_success() {
            return Err(RagError::External(format!(
                "rerank HTTP {status}: {text}"
            )));
        }

        let value: serde_json::Value = serde_json::from_str(&text)
            .map_err(|e| RagError::External(format!("rerank decode: {e}; body={text}")))?;

        // Bosch gateway often returns HTTP 200 with {code,msg,data}.
        if let Some(code) = value.get("code").and_then(|v| v.as_i64()) {
            if code != 0 && code != 200 {
                let msg = value
                    .get("msg")
                    .and_then(|v| v.as_str())
                    .unwrap_or("rerank failed");
                return Err(RagError::External(format!("rerank API code={code}: {msg}")));
            }
        }

        let results_val = value
            .get("results")
            .cloned()
            .or_else(|| value.pointer("/data/results").cloned())
            .ok_or_else(|| {
                RagError::External(format!("rerank response missing results: {text}"))
            })?;
        let mut results: Vec<RerankItem> = serde_json::from_value(results_val)
            .map_err(|e| RagError::External(format!("rerank results decode: {e}")))?;
        if let Some(n) = top_n {
            results.truncate(n);
        }
        Ok(results)
    }

    pub async fn probe(&self) -> RagResult<()> {
        // Soft probe: missing subscription/model should not block /health/ready forever.
        match self
            .rerank(
                "health check",
                &["document one".into(), "document two".into()],
                None,
                Some(2),
            )
            .await
        {
            Ok(results) if !results.is_empty() => Ok(()),
            Ok(_) => Err(RagError::External("Rerank probe returned no results".into())),
            Err(err) => {
                tracing::warn!("rerank probe failed (retrieve may still work): {err}");
                Err(err)
            }
        }
    }
}

pub fn document_text(doc: &serde_json::Value) -> RagResult<String> {
    if let Some(s) = doc.as_str() {
        return Ok(s.to_string());
    }
    if let Some(obj) = doc.as_object() {
        for key in ["text", "content", "document"] {
            if let Some(serde_json::Value::String(s)) = obj.get(key) {
                return Ok(s.clone());
            }
        }
    }
    Err(RagError::BadRequest(
        "Unsupported document entry for rerank".into(),
    ))
}
