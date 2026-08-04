use thiserror::Error;

#[derive(Debug, Error)]
pub enum RagError {
    #[error("{0}")]
    Message(String),
    #[error("unauthorized")]
    Unauthorized,
    #[error("not found: {0}")]
    NotFound(String),
    #[error("bad request: {0}")]
    BadRequest(String),
    #[error("external service: {0}")]
    External(String),
    #[error(transparent)]
    Anyhow(#[from] anyhow::Error),
}

impl RagError {
    pub fn msg(s: impl Into<String>) -> Self {
        Self::Message(s.into())
    }
}

pub type RagResult<T> = Result<T, RagError>;
