use anyhow::Context;
use rag_core::Settings;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();

    let settings = Settings::from_env();
    // Default to mock embed in CI/dev unless explicitly requesting candle.
    if std::env::var("EMBED_BACKEND").is_err() {
        // Prefer candle when model path/id is configured; else mock for boot.
        if settings.embed_model_path.is_none()
            && std::env::var("FORCE_CANDLE").ok().as_deref() != Some("1")
        {
            // Still try candle; EmbeddingService falls back to mock on failure.
            tracing::info!("EMBED_BACKEND unset; will try candle then fall back to mock");
        }
        std::env::set_var("EMBED_BACKEND", "candle");
    }

    let (app, state) = rag_api::build_app(settings.clone())
        .await
        .context("build app")?;
    let addr = format!("{}:{}", state.settings.host, state.settings.port);
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .with_context(|| format!("bind {addr}"))?;
    tracing::info!("userbank-rag listening on http://{addr}");
    axum::serve(listener, app).await?;
    Ok(())
}
