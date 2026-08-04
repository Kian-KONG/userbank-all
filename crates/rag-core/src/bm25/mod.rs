use md5::{Digest, Md5};
use regex::Regex;
use std::collections::HashMap;
use std::sync::OnceLock;

const INDEX_MOD: u32 = 2_147_483_647;

fn token_pattern() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"[\u{4e00}-\u{9fff}\u{3400}-\u{4dbf}\u{f900}-\u{faff}\u{3040}-\u{309f}\u{30a0}-\u{30ff}]|[A-Za-z0-9]+",
        )
        .expect("token regex")
    })
}

pub fn tokenize(text: &str) -> Vec<String> {
    if text.is_empty() {
        return Vec::new();
    }
    token_pattern()
        .find_iter(text)
        .map(|m| m.as_str().to_string())
        .collect()
}

pub fn token_to_index(token: &str) -> u32 {
    let digest = Md5::digest(token.as_bytes());
    let bytes = [digest[0], digest[1], digest[2], digest[3]];
    u32::from_be_bytes(bytes) % INDEX_MOD
}

#[derive(Debug, Clone, Default)]
pub struct SparseVector {
    pub indices: Vec<u32>,
    pub values: Vec<f32>,
}

pub fn text_to_sparse_vector(text: &str) -> SparseVector {
    let tokens = tokenize(text);
    if tokens.is_empty() {
        return SparseVector::default();
    }
    let mut counts: HashMap<&str, f32> = HashMap::new();
    for token in &tokens {
        *counts.entry(token.as_str()).or_insert(0.0) += 1.0;
    }
    let mut index_tf: HashMap<u32, f32> = HashMap::new();
    for (token, tf) in counts {
        let idx = token_to_index(token);
        *index_tf.entry(idx).or_insert(0.0) += tf;
    }
    let mut paired: Vec<(u32, f32)> = index_tf.into_iter().collect();
    paired.sort_by_key(|(idx, _)| *idx);
    SparseVector {
        indices: paired.iter().map(|(i, _)| *i).collect(),
        values: paired.iter().map(|(_, v)| *v).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokenizes_cjk_and_latin() {
        let tokens = tokenize("你好 world 123");
        assert!(tokens.contains(&"你".to_string()));
        assert!(tokens.contains(&"好".to_string()));
        assert!(tokens.contains(&"world".to_string()));
        assert!(tokens.contains(&"123".to_string()));
    }

    #[test]
    fn sparse_is_sorted() {
        let v = text_to_sparse_vector("alpha beta alpha");
        let mut sorted = v.indices.clone();
        sorted.sort();
        assert_eq!(v.indices, sorted);
    }
}
