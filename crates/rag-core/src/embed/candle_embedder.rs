use crate::config::Settings;
use crate::embed::text::{l2_normalize, prepare_text, truncate_dim, InputType};
use crate::embed::Embedder;
use crate::error::{RagError, RagResult};
use async_trait::async_trait;
use candle_core::{DType, Device, Tensor};
use candle_nn::VarBuilder;
use candle_transformers::models::qwen3::{Config as Qwen3Config, Model as Qwen3Model};
use hf_hub::api::sync::ApiBuilder;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tokenizers::Tokenizer;

struct CandleInner {
    filenames: Vec<PathBuf>,
    /// Official Qwen3-Embedding safetensors omit the `model.` prefix that
    /// candle-transformers::models::qwen3 expects (`model.embed_tokens` …).
    strip_model_prefix: bool,
    config: Qwen3Config,
    tokenizer: Tokenizer,
    device: Device,
    dtype: DType,
    instruction: String,
    dimension: usize,
    model_name: String,
    max_seq_len: usize,
}

pub struct CandleEmbedder {
    inner: Arc<CandleInner>,
}

impl CandleEmbedder {
    pub async fn try_load(settings: &Settings) -> RagResult<Self> {
        let settings = settings.clone();
        tokio::task::spawn_blocking(move || Self::load_blocking(&settings))
            .await
            .map_err(|e| RagError::msg(format!("embedder join error: {e}")))?
    }

    fn load_blocking(settings: &Settings) -> RagResult<Self> {
        if settings.embed_n_threads > 0 {
            std::env::set_var("OMP_NUM_THREADS", settings.embed_n_threads.to_string());
            std::env::set_var("RAYON_NUM_THREADS", settings.embed_n_threads.to_string());
        }

        let device = resolve_device(&settings.embed_device)?;
        tracing::info!(device = ?device, "Candle embed device selected");

        let model_dir = resolve_model_dir(settings)?;
        let tokenizer = Tokenizer::from_file(model_dir.join("tokenizer.json")).map_err(|e| {
            RagError::msg(format!(
                "failed to load tokenizer.json from {}: {e}",
                model_dir.display()
            ))
        })?;

        let config_path = model_dir.join("config.json");
        let config: Qwen3Config = serde_json::from_str(
            &std::fs::read_to_string(&config_path)
                .map_err(|e| RagError::msg(format!("read {}: {e}", config_path.display())))?,
        )
        .map_err(|e| RagError::msg(format!("parse config.json: {e}")))?;

        let dtype = if device.is_cuda() || device.is_metal() {
            DType::BF16
        } else {
            DType::F32
        };
        let filenames = safetensor_files(&model_dir)?;
        let strip_model_prefix = weights_need_model_prefix_strip(&filenames)?;

        // Validate weights load once at startup.
        {
            let vb = load_var_builder(&filenames, dtype, &device, strip_model_prefix)?;
            let _ = Qwen3Model::new(&config, vb)
                .map_err(|e| RagError::msg(format!("build Qwen3 model: {e}")))?;
        }

        Ok(Self {
            inner: Arc::new(CandleInner {
                filenames,
                strip_model_prefix,
                max_seq_len: settings
                    .embed_max_seq_len
                    .min(config.max_position_embeddings),
                config,
                tokenizer,
                device,
                dtype,
                instruction: settings.qwen3_embed_instruction.clone(),
                dimension: settings.vector_dimension,
                model_name: settings.embedding_model.clone(),
            }),
        })
    }

    fn build_model(inner: &CandleInner) -> RagResult<Qwen3Model> {
        let vb = load_var_builder(
            &inner.filenames,
            inner.dtype,
            &inner.device,
            inner.strip_model_prefix,
        )?;
        Qwen3Model::new(&inner.config, vb).map_err(|e| RagError::msg(format!("build model: {e}")))
    }

    fn embed_one(inner: &CandleInner, text: &str, input_type: InputType) -> RagResult<Vec<f32>> {
        let prepared = prepare_text(text, input_type, &inner.instruction);
        let encoding = inner
            .tokenizer
            .encode(prepared, true)
            .map_err(|e| RagError::msg(format!("tokenize: {e}")))?;
        let mut ids = encoding.get_ids().to_vec();
        if ids.len() > inner.max_seq_len {
            ids.truncate(inner.max_seq_len);
        }
        if ids.is_empty() {
            return Err(RagError::msg("empty token ids after tokenization"));
        }

        let input = Tensor::new(ids.as_slice(), &inner.device)
            .map_err(|e| RagError::msg(e.to_string()))?
            .unsqueeze(0)
            .map_err(|e| RagError::msg(e.to_string()))?;

        // Fresh model each call so KV cache cannot leak across inputs.
        let mut model = Self::build_model(inner)?;
        let hidden = model
            .forward(&input, 0)
            .map_err(|e| RagError::msg(format!("candle forward: {e}")))?;

        let (_b, seq, _h) = hidden.dims3().map_err(|e| RagError::msg(e.to_string()))?;
        let last = hidden
            .narrow(1, seq - 1, 1)
            .map_err(|e| RagError::msg(e.to_string()))?
            .squeeze(0)
            .map_err(|e| RagError::msg(e.to_string()))?
            .squeeze(0)
            .map_err(|e| RagError::msg(e.to_string()))?
            .to_dtype(DType::F32)
            .map_err(|e| RagError::msg(e.to_string()))?
            .to_vec1::<f32>()
            .map_err(|e| RagError::msg(e.to_string()))?;

        Ok(l2_normalize(&truncate_dim(&last, inner.dimension)?))
    }
}

#[async_trait]
impl Embedder for CandleEmbedder {
    async fn embed(&self, texts: &[String], input_type: InputType) -> RagResult<Vec<Vec<f32>>> {
        let texts = texts.to_vec();
        let inner = Arc::clone(&self.inner);
        tokio::task::spawn_blocking(move || {
            let mut out = Vec::with_capacity(texts.len());
            for text in &texts {
                out.push(Self::embed_one(&inner, text, input_type)?);
            }
            Ok(out)
        })
        .await
        .map_err(|e| RagError::msg(format!("embed join: {e}")))?
    }

    async fn probe(&self) -> RagResult<()> {
        let _ = self
            .embed(&[String::from("ping")], InputType::Document)
            .await?;
        Ok(())
    }

    fn dimension(&self) -> usize {
        self.inner.dimension
    }

    fn model_name(&self) -> &str {
        &self.inner.model_name
    }
}

fn resolve_device(spec: &str) -> RagResult<Device> {
    let spec = spec.trim().to_ascii_lowercase();
    match spec.as_str() {
        "cpu" => Ok(Device::Cpu),
        "cuda" => Device::new_cuda(0).map_err(|e| RagError::msg(e.to_string())),
        "metal" => Device::new_metal(0).map_err(|e| RagError::msg(e.to_string())),
        "auto" => {
            if let Ok(d) = Device::new_metal(0) {
                return Ok(d);
            }
            if let Ok(d) = Device::new_cuda(0) {
                return Ok(d);
            }
            Ok(Device::Cpu)
        }
        other => Err(RagError::msg(format!(
            "Unknown EMBED_DEVICE={other} (auto|metal|cuda|cpu)"
        ))),
    }
}

fn resolve_model_dir(settings: &Settings) -> RagResult<PathBuf> {
    if let Some(path) = &settings.embed_model_path {
        if path.is_dir() {
            return Ok(path.clone());
        }
        if path.is_file() {
            return Err(RagError::msg(format!(
                "EMBED_MODEL_PATH={} looks like a file; Candle expects a HF snapshot directory \
                 with config.json, tokenizer.json, and *.safetensors (not GGUF). \
                 Download Qwen/Qwen3-Embedding-0.6B or set EMBED_MODEL_ID.",
                path.display()
            )));
        }
        return Err(RagError::msg(format!(
            "EMBED_MODEL_PATH not found: {}",
            path.display()
        )));
    }

    let api = ApiBuilder::new()
        .with_progress(true)
        .build()
        .map_err(|e| RagError::msg(format!("hf hub: {e}")))?;
    let repo = api.model(settings.embed_model_id.clone());
    let config = repo
        .get("config.json")
        .map_err(|e| RagError::msg(format!("download config.json: {e}")))?;
    let dir = config
        .parent()
        .ok_or_else(|| RagError::msg("invalid hf cache path"))?
        .to_path_buf();
    let _ = repo
        .get("tokenizer.json")
        .map_err(|e| RagError::msg(format!("download tokenizer.json: {e}")))?;

    let candidates = [
        "model.safetensors",
        "model.safetensors.index.json",
        "model-00001-of-00001.safetensors",
    ];
    let mut found = false;
    for name in candidates {
        if repo.get(name).is_ok() {
            found = true;
            break;
        }
    }
    if !found {
        return Err(RagError::msg(format!(
            "No safetensors found for {}; place a local snapshot in EMBED_MODEL_PATH",
            settings.embed_model_id
        )));
    }
    Ok(dir)
}

fn load_var_builder<'a>(
    filenames: &'a [PathBuf],
    dtype: DType,
    device: &Device,
    strip_model_prefix: bool,
) -> RagResult<VarBuilder<'a>> {
    let vb = unsafe {
        VarBuilder::from_mmaped_safetensors(filenames, dtype, device)
            .map_err(|e| RagError::msg(format!("load safetensors: {e}")))?
    };
    if strip_model_prefix {
        tracing::info!("Candle weights lack model.* prefix; remapping lookups");
        Ok(vb.rename_f(|name| {
            name.strip_prefix("model.")
                .unwrap_or(name)
                .to_string()
        }))
    } else {
        Ok(vb)
    }
}

/// Detect HF snapshots that store `embed_tokens.weight` instead of `model.embed_tokens.weight`.
fn weights_need_model_prefix_strip(filenames: &[PathBuf]) -> RagResult<bool> {
    for path in filenames {
        let mut file = std::fs::File::open(path)
            .map_err(|e| RagError::msg(format!("open {}: {e}", path.display())))?;
        use std::io::Read;
        let mut len_buf = [0u8; 8];
        file.read_exact(&mut len_buf)
            .map_err(|e| RagError::msg(format!("read header len {}: {e}", path.display())))?;
        let header_len = u64::from_le_bytes(len_buf) as usize;
        if header_len == 0 || header_len > 64 * 1024 * 1024 {
            continue;
        }
        let mut header_bytes = vec![0u8; header_len];
        file.read_exact(&mut header_bytes)
            .map_err(|e| RagError::msg(format!("read header {}: {e}", path.display())))?;
        let header: serde_json::Value = serde_json::from_slice(&header_bytes)
            .map_err(|e| RagError::msg(format!("parse safetensors header: {e}")))?;
        let obj = header
            .as_object()
            .ok_or_else(|| RagError::msg("safetensors header is not an object"))?;
        if obj.contains_key("embed_tokens.weight") && !obj.contains_key("model.embed_tokens.weight")
        {
            return Ok(true);
        }
        if obj.contains_key("model.embed_tokens.weight") {
            return Ok(false);
        }
    }
    Ok(false)
}

fn safetensor_files(dir: &Path) -> RagResult<Vec<PathBuf>> {
    let index = dir.join("model.safetensors.index.json");
    if index.is_file() {
        let raw = std::fs::read_to_string(&index)
            .map_err(|e| RagError::msg(format!("read index: {e}")))?;
        let value: serde_json::Value = serde_json::from_str(&raw)
            .map_err(|e| RagError::msg(format!("parse index: {e}")))?;
        let map = value
            .get("weight_map")
            .and_then(|v| v.as_object())
            .ok_or_else(|| RagError::msg("weight_map missing in safetensors index"))?;
        let mut files: Vec<PathBuf> = map
            .values()
            .filter_map(|v| v.as_str().map(|s| dir.join(s)))
            .collect();
        files.sort();
        files.dedup();
        if files.is_empty() {
            return Err(RagError::msg("empty weight_map"));
        }
        return Ok(files);
    }
    let single = dir.join("model.safetensors");
    if single.is_file() {
        return Ok(vec![single]);
    }
    let mut found: Vec<PathBuf> = std::fs::read_dir(dir)
        .map_err(|e| RagError::msg(e.to_string()))?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.extension()
                .and_then(|s| s.to_str())
                .is_some_and(|s| s == "safetensors")
        })
        .collect();
    found.sort();
    if found.is_empty() {
        return Err(RagError::msg(format!(
            "no .safetensors in {}",
            dir.display()
        )));
    }
    Ok(found)
}
