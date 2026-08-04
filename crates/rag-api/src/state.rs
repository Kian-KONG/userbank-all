use rag_core::embed::EmbeddingService;
use rag_core::qdrant::QdrantService;
use rag_core::rerank::RerankerService;
use rag_core::vision::VisionService;
use rag_core::Settings;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    pub settings: Settings,
    pub embedding: Arc<EmbeddingService>,
    pub qdrant: Arc<QdrantService>,
    pub reranker: Arc<RerankerService>,
    pub vision: Arc<VisionService>,
}

impl AppState {
    pub async fn new(settings: Settings) -> anyhow::Result<Self> {
        let embedding = Arc::new(EmbeddingService::from_settings(settings.clone()).await?);
        let qdrant = Arc::new(QdrantService::new(settings.clone())?);
        let reranker = Arc::new(RerankerService::new(settings.clone()));
        let vision = Arc::new(VisionService::new(settings.clone()));
        Ok(Self {
            settings,
            embedding,
            qdrant,
            reranker,
            vision,
        })
    }
}
