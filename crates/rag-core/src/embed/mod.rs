mod candle_embedder;
mod text;

pub use candle_embedder::CandleEmbedder;
pub use text::{l2_normalize, prepare_text, truncate_dim, InputType};

use crate::config::Settings;
use crate::error::{RagError, RagResult};
use async_trait::async_trait;
use std::sync::Arc;
use tokio::sync::Mutex;

#[async_trait]
pub trait Embedder: Send + Sync {
    async fn embed(&self, texts: &[String], input_type: InputType) -> RagResult<Vec<Vec<f32>>>;
    async fn probe(&self) -> RagResult<()>;
    fn dimension(&self) -> usize;
    fn model_name(&self) -> &str;
}

/// Deterministic embedder for tests / no-model boots.
pub struct MockEmbedder {
    dim: usize,
    model: String,
}

impl MockEmbedder {
    pub fn new(settings: &Settings) -> Self {
        Self {
            dim: settings.vector_dimension,
            model: settings.embedding_model.clone(),
        }
    }
}

#[async_trait]
impl Embedder for MockEmbedder {
    async fn embed(&self, texts: &[String], input_type: InputType) -> RagResult<Vec<Vec<f32>>> {
        let mut out = Vec::with_capacity(texts.len());
        for (i, text) in texts.iter().enumerate() {
            let prepared = prepare_text(text, input_type, "test-instruction");
            let mut v = vec![0.0_f32; self.dim];
            let seed = prepared.bytes().map(|b| b as u32).sum::<u32>()
                + i as u32
                + match input_type {
                    InputType::Query => 7,
                    InputType::Document => 3,
                };
            for (j, slot) in v.iter_mut().enumerate() {
                *slot = (((seed as usize + j * 13) % 997) as f32) / 997.0;
            }
            out.push(l2_normalize(&truncate_dim(&v, self.dim)?));
        }
        Ok(out)
    }

    async fn probe(&self) -> RagResult<()> {
        let _ = self.embed(&["ping".into()], InputType::Document).await?;
        Ok(())
    }

    fn dimension(&self) -> usize {
        self.dim
    }

    fn model_name(&self) -> &str {
        &self.model
    }
}

pub struct EmbeddingService {
    inner: Arc<dyn Embedder>,
    settings: Settings,
    lock: Mutex<()>,
}

impl EmbeddingService {
    pub fn new(inner: Arc<dyn Embedder>, settings: Settings) -> Self {
        Self {
            inner,
            settings,
            lock: Mutex::new(()),
        }
    }

    pub async fn from_settings(settings: Settings) -> RagResult<Self> {
        let backend = std::env::var("EMBED_BACKEND").unwrap_or_else(|_| "candle".into());
        let embedder: Arc<dyn Embedder> = match backend.to_ascii_lowercase().as_str() {
            "mock" => Arc::new(MockEmbedder::new(&settings)),
            "candle" => Arc::new(CandleEmbedder::try_load(&settings).await?),
            "" => {
                match CandleEmbedder::try_load(&settings).await {
                    Ok(e) => Arc::new(e),
                    Err(err) => {
                        tracing::warn!(
                            "Candle embedder unavailable ({err}); falling back to mock. \
                             Set EMBED_BACKEND=candle and provide model weights for real vectors."
                        );
                        Arc::new(MockEmbedder::new(&settings))
                    }
                }
            }
            other => {
                return Err(RagError::msg(format!(
                    "Unknown EMBED_BACKEND={other} (expected candle or mock)"
                )));
            }
        };
        Ok(Self::new(embedder, settings))
    }

    pub async fn embed(&self, texts: &[String], input_type: InputType) -> RagResult<Vec<Vec<f32>>> {
        if texts.is_empty() {
            return Ok(Vec::new());
        }
        let _guard = self.lock.lock().await;
        let batch = self.settings.embed_max_batch_size.max(1);
        let mut all = Vec::with_capacity(texts.len());
        for chunk in texts.chunks(batch) {
            let part = self.inner.embed(chunk, input_type).await?;
            all.extend(part);
        }
        Ok(all)
    }

    pub async fn probe(&self) -> RagResult<()> {
        if self.settings.ready_skip_embed_probe {
            return Ok(());
        }
        let _guard = self.lock.lock().await;
        self.inner.probe().await
    }

    pub fn dimension(&self) -> usize {
        self.inner.dimension()
    }

    pub fn model_name(&self) -> &str {
        self.inner.model_name()
    }
}
