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
        if !resp.status().is_success() {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            return Err(RagError::External(format!(
                "rerank HTTP {status}: {text}"
            )));
        }
        #[derive(Deserialize)]
        struct Resp {
            results: Vec<RerankItem>,
        }
        let parsed: Resp = resp
            .json()
            .await
            .map_err(|e| RagError::External(format!("rerank decode: {e}")))?;
        let mut results = parsed.results;
        if let Some(n) = top_n {
            results.truncate(n);
        }
        Ok(results)
    }

    pub async fn probe(&self) -> RagResult<()> {
        let results = self
            .rerank("health check", &["document one".into(), "document two".into()], None, Some(2))
            .await?;
        if results.is_empty() {
            return Err(RagError::External("Rerank probe returned no results".into()));
        }
        Ok(())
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
