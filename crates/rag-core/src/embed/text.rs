use crate::error::{RagError, RagResult};
use serde::{Deserialize, Serialize};

pub const EOS_TOKEN: &str = "<|endoftext|>";
pub const DEFAULT_QUERY_INSTRUCTION: &str =
    "Given a web search query, retrieve relevant passages that answer the query";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InputType {
    Query,
    Document,
}

impl Default for InputType {
    fn default() -> Self {
        Self::Document
    }
}

pub fn prepare_text(text: &str, input_type: InputType, instruction: &str) -> String {
    let body = match input_type {
        InputType::Query => format!("Instruct: {instruction}\nQuery: {text}"),
        InputType::Document => text.to_string(),
    };
    if body.ends_with(EOS_TOKEN) {
        body
    } else {
        format!("{body}{EOS_TOKEN}")
    }
}

pub fn l2_normalize(vector: &[f32]) -> Vec<f32> {
    let norm = vector.iter().map(|v| v * v).sum::<f32>().sqrt();
    if norm == 0.0 {
        return vector.to_vec();
    }
    vector.iter().map(|v| v / norm).collect()
}

pub fn truncate_dim(vector: &[f32], dimension: usize) -> RagResult<Vec<f32>> {
    if vector.len() < dimension {
        return Err(RagError::msg(format!(
            "Embedding dimension {} is smaller than expected {dimension}",
            vector.len()
        )));
    }
    Ok(vector[..dimension].to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prepare_query_adds_instruction_and_eos() {
        let out = prepare_text("hello", InputType::Query, "inst");
        assert!(out.starts_with("Instruct: inst\nQuery: hello"));
        assert!(out.ends_with(EOS_TOKEN));
    }
}
