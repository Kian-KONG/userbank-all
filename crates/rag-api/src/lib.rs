mod auth;
mod dto;
mod routes;
mod state;

use axum::Router;
use rag_core::Settings;
use tower_http::cors::CorsLayer;
use tower_http::trace::TraceLayer;

pub use state::AppState;

pub async fn build_app(settings: Settings) -> anyhow::Result<(Router, AppState)> {
    let state = AppState::new(settings).await?;
    let app = Router::new()
        .merge(routes::health_routes())
        .nest("/api/v1", routes::api_routes(state.clone()))
        .layer(CorsLayer::permissive())
        .layer(TraceLayer::new_for_http())
        .with_state(state.clone());
    Ok((app, state))
}
