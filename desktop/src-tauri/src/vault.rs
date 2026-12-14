use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use toml_edit::{value as toml_val, DocumentMut, Item, Table};

pub const DEFAULT_BASE_URL: &str = "https://api.nwai.asia/v1";
pub const DEFAULT_MODEL: &str = "gpt-6.1-sol";
pub const DEFAULT_OFFICIAL_MODEL: &str = "gpt-6.2-sol";
pub const CATALOG_FILENAME: &str = "nuviora_model_catalog.json";
pub const SNAPSHOTS_DIR_NAME: &str = "nuviora_auth_snapshots";
pub const INITIAL_AUTH_BACKUP: &str = "auth.json.nuviora_initial.bak";
pub const PROFILES_FILENAME: &str = "nuviora_profiles.json";
pub const PROFILES_V1_BACKUP: &str = "nuviora_profiles.v1_2.bak.json";

pub const DEFAULT_RELAY_MODELS: &[&str] = &[
    "gpt-6.1-sol",
    "gpt-6.2-astra-pro",
    "gpt-6.2-astra",
    "gpt-6.2-sol",
    "gpt-6-astra",
    "gpt-5.6-sol",
    "codex-auto-review",
];

// ============================================================================
// Data Models (Schema v2 + Legacy v1.2.0 Migration)
// ============================================================================

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AccountKind {
    Official,
    Nuviora,
    Custom,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct OfficialMeta {
    pub email_masked: String,
    pub plan_type: Option<String>,
    pub plan_label: String,
    pub account_id: Option<String>,
    pub snapshot_file: String,
    pub last_refresh: Option<String>,
    pub preferred_model: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct RelayMeta {
    pub provider_id: String,
    pub provider_name: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    #[serde(default)]
    pub cached_models: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AccountProfile {
    pub id: String,
    pub kind: AccountKind,
    pub label: String,
    pub updated_at: String,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub target_clients: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub official: Option<OfficialMeta>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub relay: Option<RelayMeta>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ProfileVault {
    pub schema_version: u32,
    pub active_profile_id: Option<String>,
    #[serde(default)]
    pub managed_provider_ids: Vec<String>,
    #[serde(default)]
    pub profiles: Vec<AccountProfile>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub client_active_profiles: BTreeMap<String, String>,
}

impl Default for ProfileVault {
    fn default() -> Self {
        Self {
            schema_version: 2,
            active_profile_id: None,
            managed_provider_ids: vec!["nuviora".to_string(), "custom_api".to_string()],
            profiles: vec![],
            client_active_profiles: BTreeMap::new(),
        }
    }
}

#[derive(Deserialize)]
struct LegacyKeyProfileV1 {
    id: String,
    label: String,
    base_url: String,
    api_key: String,
    model: String,
    updated_at: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct AccountVaultView {
    pub active_profile_id: Option<String>,
    pub active_mode: String, // "official" | "nuviora" | "custom"
    pub official_auth_present: bool,
    pub catalog_ready: bool,
    pub profiles: Vec<AccountProfile>,
}

#[derive(Clone, Debug)]
pub struct ParsedOfficialAuth {
    pub email_masked: String,
    pub plan_type: Option<String>,
    pub plan_label: String,
    pub account_id: String,
    pub last_refresh: Option<String>,
}

#[derive(Clone, Debug)]
pub struct ActiveCodexState {
    pub config_exists: bool,
    pub active_mode: String, // "official" | "nuviora" | "custom"
    pub active_profile_id: Option<String>,
    pub provider_id: String,
    pub provider_name: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub enable_features: bool,
    pub official_auth_present: bool,
    pub official_email_masked: Option<String>,
    pub official_plan_label: Option<String>,
    pub catalog_ready: bool,
}

pub struct SwitchDiskOutcome {
    pub target_profile: AccountProfile,
    pub config_path: PathBuf,
    pub catalog_models_count: usize,
}

// ============================================================================
// Pure String / ID / File Utilities
// ============================================================================

pub fn sanitize_single_line(raw: &str) -> String {
    raw.replace(['\r', '\n'], "").trim().to_string()
}

pub fn normalize_base_url(raw: &str) -> String {
    let trimmed = sanitize_single_line(raw);
    let trimmed = trimmed.trim_end_matches('/');
    if trimmed.is_empty() {
        return DEFAULT_BASE_URL.to_string();
    }
    // Lowercase scheme + host so site grouping is case-insensitive while preserving path case
    let normalized_host = if let Some(scheme_pos) = trimmed.find("://") {
        let after_scheme = scheme_pos + 3;
        let path_pos = trimmed[after_scheme..]
            .find('/')
            .map(|p| after_scheme + p)
            .unwrap_or(trimmed.len());
        format!(
            "{}{}",
            trimmed[..path_pos].to_lowercase(),
            &trimmed[path_pos..]
        )
    } else {
        trimmed.to_string()
    };
    if normalized_host.ends_with("/v1") {
        normalized_host
    } else {
        format!("{}/v1", normalized_host)
    }
}

pub fn is_nuviora_url(base_url: &str) -> bool {
    let lower = base_url.to_lowercase();
    lower.contains("nwai.asia") || lower.contains("nuviora")
}

pub fn fnv1a_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in input.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", hash)
}

pub fn extract_host(base_url: &str) -> String {
    let no_proto = base_url
        .trim()
        .strip_prefix("https://")
        .or_else(|| base_url.trim().strip_prefix("http://"))
        .unwrap_or(base_url.trim());
    no_proto
        .split('/')
        .next()
        .unwrap_or("custom")
        .split(':')
        .next()
        .unwrap_or("custom")
        .to_lowercase()
}

pub fn sanitize_provider_id(raw_id: Option<&str>, base_url: &str) -> String {
    if is_nuviora_url(base_url) {
        return "nuviora".to_string();
    }
    let candidate = raw_id
        .map(sanitize_single_line)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let host = extract_host(base_url);
            let stripped = host
                .strip_prefix("api.")
                .or_else(|| host.strip_prefix("www."))
                .unwrap_or(&host);
            let core = stripped.split('.').next().unwrap_or("custom");
            format!("relay_{}", core)
        });

    let mut out = String::new();
    let mut prev_underscore = false;
    for ch in candidate.to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_underscore = false;
        } else if !prev_underscore && !out.is_empty() {
            out.push('_');
            prev_underscore = true;
        }
    }
    let out = out.trim_matches('_').to_string();
    let mut safe = if out.is_empty() {
        "custom_api".to_string()
    } else if !out.as_bytes()[0].is_ascii_alphabetic() {
        format!("relay_{}", out)
    } else {
        out
    };
    if safe == "openai" || safe == "nuviora" || safe == "chatgpt" {
        safe = format!("custom_{}", safe);
    }
    if safe.len() > 36 {
        safe.truncate(36);
    }
    safe
}

pub fn mask_email(email: &str) -> String {
    let trimmed = email.trim();
    if let Some((local, domain)) = trimmed.split_once('@') {
        let chars: Vec<char> = local.chars().collect();
        let prefix: String = if chars.len() <= 2 {
            chars.iter().take(1).collect()
        } else {
            chars.iter().take(2).collect()
        };
        format!("{}***@{}", prefix, domain)
    } else if trimmed.is_empty() {
        "官方已登录账号".to_string()
    } else {
        let prefix: String = trimmed.chars().take(3).collect();
        format!("{}***", prefix)
    }
}

pub fn format_plan_label(plan: Option<&str>) -> String {
    match plan.unwrap_or("").to_lowercase().as_str() {
        "prolite" | "pro_lite" => "Pro Lite".to_string(),
        "pro" => "Pro".to_string(),
        "plus" => "Plus".to_string(),
        "team" => "Team".to_string(),
        "enterprise" => "Enterprise".to_string(),
        "edu" => "Edu".to_string(),
        "free" => "Free".to_string(),
        "" => "官方账号".to_string(),
        other => {
            let mut chars = other.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => "官方账号".to_string(),
            }
        }
    }
}

pub fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
    }
    let tmp_name = format!(
        ".{}.tmp.{}.{}",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file"),
        std::process::id(),
        Local::now().timestamp_nanos_opt().unwrap_or(0)
    );
    let tmp_path = target.with_file_name(tmp_name);
    fs::write(&tmp_path, bytes).map_err(|e| format!("写入临时文件失败: {}", e))?;

    if let Err(first_err) = fs::rename(&tmp_path, target) {
        // Brief retry for Windows antivirus file handle contention
        std::thread::sleep(std::time::Duration::from_millis(60));
        if fs::rename(&tmp_path, target).is_err() {
            // Clean up temp and attempt direct write as final fallback
            let _ = fs::remove_file(&tmp_path);
            fs::write(target, bytes)
                .map_err(|e| format!("写入文件失败 ({} / {})", first_err, e))?;
        }
    }
    Ok(())
}

// ============================================================================
// Offline Official ChatGPT auth.json Parser (Zero Network / Zero Token Logging)
// ============================================================================

fn decode_jwt_payload(jwt: &str) -> Option<Value> {
    let mut parts = jwt.split('.');
    let _header = parts.next()?;
    let payload_b64 = parts.next()?;
    let decoded = URL_SAFE_NO_PAD
        .decode(payload_b64.trim_end_matches('='))
        .ok()?;
    serde_json::from_slice::<Value>(&decoded).ok()
}

pub fn parse_official_auth_bytes(bytes: &[u8]) -> Option<ParsedOfficialAuth> {
    let val: Value = serde_json::from_slice(bytes).ok()?;
    let auth_mode = val.get("auth_mode").and_then(|v| v.as_str()).unwrap_or("");
    if auth_mode != "chatgpt" {
        return None;
    }
    let tokens = val.get("tokens")?.as_object()?;
    let refresh_token = tokens
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let access_token = tokens
        .get("access_token")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if refresh_token.is_empty() && access_token.is_empty() {
        return None;
    }

    let jwt_payload = tokens
        .get("id_token")
        .and_then(|v| v.as_str())
        .and_then(decode_jwt_payload);

    let raw_email = jwt_payload
        .as_ref()
        .and_then(|p| p.get("email"))
        .and_then(|v| v.as_str())
        .unwrap_or("");

    let openai_auth_claim = jwt_payload
        .as_ref()
        .and_then(|p| p.get("https://api.openai.com/auth"));

    let plan_type = openai_auth_claim
        .and_then(|a| a.get("chatgpt_plan_type"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let account_id = tokens
        .get("account_id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            openai_auth_claim
                .and_then(|a| a.get("chatgpt_account_id"))
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
        })
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            let seed = if !refresh_token.is_empty() {
                refresh_token
            } else {
                access_token
            };
            format!("acct_{}", fnv1a_hex(seed))
        });

    let last_refresh = val
        .get("last_refresh")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let email_masked = mask_email(raw_email);
    let plan_label = format_plan_label(plan_type.as_deref());

    Some(ParsedOfficialAuth {
        email_masked,
        plan_type,
        plan_label,
        account_id,
        last_refresh,
    })
}

pub fn read_official_models_from_cache(codex_dir: &Path) -> Vec<String> {
    let cache_path = codex_dir.join("models_cache.json");
    let Ok(bytes) = fs::read(&cache_path) else {
        return vec![];
    };
    let Ok(json) = serde_json::from_slice::<Value>(&bytes) else {
        return vec![];
    };
    let Some(arr) = json.get("models").and_then(|v| v.as_array()) else {
        return vec![];
    };
    let mut slugs = Vec::new();
    for item in arr {
        if let Some(slug) = item.get("slug").and_then(|v| v.as_str()) {
            if !slug.trim().is_empty() {
                slugs.push(slug.to_string());
            }
        }
    }
    slugs
}

// ============================================================================
// 3-Tier Codex 0.173.0-Compatible Model Catalog Synthesizer
// Fixes "自定义 中" empty dropdown bug cleanly!
// ============================================================================

fn pretty_display_name(slug: &str) -> String {
    slug.split('-')
        .map(|part| {
            let lower = part.to_lowercase();
            if lower == "gpt" {
                "GPT".to_string()
            } else if lower == "pro" {
                "Pro".to_string()
            } else if lower == "codex" {
                "Codex".to_string()
            } else {
                let mut chars = part.chars();
                match chars.next() {
                    Some(c) => format!("{}{}", c.to_uppercase(), chars.as_str()),
                    None => String::new(),
                }
            }
        })
        .collect::<Vec<_>>()
        .join("-")
}

fn friendly_model_description(slug: &str) -> String {
    let lower = slug.to_lowercase();
    if lower.contains("astra-pro") {
        "Deep reasoning flagship model for complex engineering and planning.".to_string()
    } else if lower.contains("astra") {
        "High-capability model for coding, analysis, and professional workflows.".to_string()
    } else if lower.contains("sol") {
        "Fast, balanced model for everyday coding, writing, and multimodal tasks.".to_string()
    } else if lower.contains("review") {
        "Specialized model for thorough code and workflow review.".to_string()
    } else {
        "OpenAI-compatible model configured via Nuviora Hub.".to_string()
    }
}

fn embedded_base_model_template(slug: &str, priority: i64) -> Value {
    json!({
        "slug": slug,
        "display_name": pretty_display_name(slug),
        "description": friendly_model_description(slug),
        "default_reasoning_level": "medium",
        "supported_reasoning_levels": [
            { "effort": "low", "description": "Fast responses with lighter reasoning" },
            { "effort": "medium", "description": "Balances speed and reasoning depth for everyday tasks" },
            { "effort": "high", "description": "Greater reasoning depth for complex problems" },
            { "effort": "xhigh", "description": "Extra high reasoning depth for complex problems" }
        ],
        "shell_type": "unified_exec",
        "visibility": "list",
        "supported_in_api": true,
        "priority": priority,
        "additional_speed_tiers": [],
        "service_tiers": [],
        "available_access_programs": {
            "cyber": ["standard"],
            "daybreak_availability": "unavailable_for_model"
        },
        "availability_nux": null,
        "upgrade": null,
        "model_messages": {
            "instructions_template": "You are Codex, an AI coding and productivity collaborator. Work clearly and thoroughly with the user until their goal is complete."
        },
        "include_skills_usage_instructions": false,
        "include_plugin_usage_instructions": false,
        "include_apps_usage_instructions": false,
        "default_reasoning_summary": "none",
        "support_verbosity": true,
        "default_verbosity": "low",
        "apply_patch_tool_type": "freeform",
        "web_search_tool_type": "text_and_image",
        "truncation_policy": {
            "mode": "tokens",
            "limit": 10000
        },
        "supports_image_detail_original": true,
        "context_window": 272000,
        "max_context_window": 272000,
        "effective_context_window_percent": 95,
        "experimental_supported_tools": [],
        "input_modalities": ["text", "image"],
        "supports_search_tool": true,
        "supports_experimental_context": false,
        "use_responses_lite": false,
        "supports_reasoning_effort_updates": true,
        "node_repl_auto_review_required": false,
        "node_repl_disabled": false,
        "supports_parallel_tool_calls": true
    })
}

/// Ensures every model entry satisfies strict Codex Desktop (`0.174+`) serde requirements,
/// even if cloned from an older `models_cache.json` or loaded from a legacy `nuviora_model_catalog.json`.
fn ensure_model_entry_schema(obj: &mut serde_json::Map<String, Value>) -> bool {
    let mut changed = false;
    if !obj
        .get("experimental_supported_tools")
        .map(|v| v.is_array())
        .unwrap_or(false)
    {
        obj.insert("experimental_supported_tools".to_string(), json!([]));
        changed = true;
    }
    if !obj
        .get("additional_speed_tiers")
        .map(|v| v.is_array())
        .unwrap_or(false)
    {
        obj.insert("additional_speed_tiers".to_string(), json!([]));
        changed = true;
    }
    if !obj
        .get("service_tiers")
        .map(|v| v.is_array())
        .unwrap_or(false)
    {
        obj.insert("service_tiers".to_string(), json!([]));
        changed = true;
    }
    if !obj
        .get("input_modalities")
        .map(|v| v.is_array())
        .unwrap_or(false)
    {
        obj.insert("input_modalities".to_string(), json!(["text", "image"]));
        changed = true;
    }
    changed
}

/// Auto-heals an existing `~/.codex/nuviora_model_catalog.json` created by older versions
/// (e.g. v1.6.0/v1.6.1 Tier-3 fallback missing `experimental_supported_tools`) on app startup.
pub fn repair_existing_model_catalog_if_needed(codex_dir: &Path) -> bool {
    let catalog_path = codex_dir.join(CATALOG_FILENAME);
    let Ok(bytes) = fs::read(&catalog_path) else {
        return false;
    };
    let Ok(mut payload) = serde_json::from_slice::<Value>(&bytes) else {
        return false;
    };
    let Some(models) = payload.get_mut("models").and_then(|m| m.as_array_mut()) else {
        return false;
    };

    let mut mutated = false;
    for entry in models.iter_mut() {
        if let Some(obj) = entry.as_object_mut() {
            if ensure_model_entry_schema(obj) {
                mutated = true;
            }
        }
    }

    if mutated {
        if let Ok(out_bytes) = serde_json::to_vec_pretty(&payload) {
            let _ = write_atomic(&catalog_path, &out_bytes);
            return true;
        }
    }
    false
}

fn pick_family_template<'a>(slug: &str, cached: &'a [Value]) -> Option<&'a Value> {
    if cached.is_empty() {
        return None;
    }
    let lower = slug.to_lowercase();
    let family_keywords: &[&str] = if lower.contains("astra") {
        &["astra", "pro"]
    } else if lower.contains("terra") {
        &["terra", "astra"]
    } else if lower.contains("luna") {
        &["luna", "sol"]
    } else if lower.contains("sol") || lower.contains("mini") || lower.contains("nano") {
        &["sol", "mini"]
    } else if lower.contains("codex") || lower.contains("review") {
        &["codex", "astra", "sol"]
    } else {
        &["sol", "astra"]
    };

    for kw in family_keywords {
        if let Some(found) = cached.iter().find(|entry| {
            entry
                .get("slug")
                .and_then(|v| v.as_str())
                .map(|s| s.to_lowercase().contains(kw))
                .unwrap_or(false)
        }) {
            return Some(found);
        }
    }
    cached.first()
}

pub fn synthesize_model_catalog_in_dir(
    codex_dir: &Path,
    raw_models: &[String],
    active_model: &str,
) -> Result<(PathBuf, usize), String> {
    let mut unique_slugs: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    let preferred_order = [
        "gpt-6.1-sol",
        "gpt-6.2-astra-pro",
        "gpt-6.2-astra",
        "gpt-6.2-sol",
        "gpt-6-astra",
        "gpt-5.6-sol",
        "codex-auto-review",
    ];

    let source_list: Vec<String> = if raw_models.is_empty() {
        DEFAULT_RELAY_MODELS.iter().map(|s| s.to_string()).collect()
    } else {
        raw_models
            .iter()
            .map(|s| sanitize_single_line(s))
            .filter(|s| !s.is_empty())
            .collect()
    };

    let active_clean = sanitize_single_line(active_model);
    if !active_clean.is_empty() && seen.insert(active_clean.clone()) {
        unique_slugs.push(active_clean);
    }

    for pref in preferred_order {
        if source_list.iter().any(|m| m == pref) && seen.insert(pref.to_string()) {
            unique_slugs.push(pref.to_string());
        }
    }

    let mut remaining: Vec<String> = source_list
        .into_iter()
        .filter(|m| !seen.contains(m))
        .collect();
    remaining.sort();
    for m in remaining {
        if seen.insert(m.clone()) {
            unique_slugs.push(m);
        }
    }

    if unique_slugs.is_empty() {
        unique_slugs.push(DEFAULT_MODEL.to_string());
    }

    // Read-only lookup from ~/.codex/models_cache.json (NEVER modifies models_cache.json!)
    let cached_entries: Vec<Value> = fs::read(codex_dir.join("models_cache.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .and_then(|v| v.get("models").and_then(|m| m.as_array()).cloned())
        .unwrap_or_default();

    let mut synthesized: Vec<Value> = Vec::with_capacity(unique_slugs.len());

    for (idx, slug) in unique_slugs.iter().enumerate() {
        let priority = (idx + 1) as i64;
        // Tier 1: Exact slug match from local models_cache.json
        let mut entry = if let Some(exact) = cached_entries.iter().find(|e| {
            e.get("slug")
                .and_then(|v| v.as_str())
                .map(|s| s == slug.as_str())
                .unwrap_or(false)
        }) {
            exact.clone()
        } else if let Some(family) = pick_family_template(slug, &cached_entries) {
            // Tier 2: Family heuristic clone from models_cache.json
            let mut cloned = family.clone();
            if let Some(obj) = cloned.as_object_mut() {
                obj.insert("slug".to_string(), json!(slug));
                obj.insert("display_name".to_string(), json!(pretty_display_name(slug)));
                obj.insert(
                    "description".to_string(),
                    json!(friendly_model_description(slug)),
                );
            }
            cloned
        } else {
            // Tier 3: Built-in Codex 0.173.0 schema template
            embedded_base_model_template(slug, priority)
        };

        // Force required Codex Desktop dropdown visibility & strict serde schema fields on EVERY entry
        if let Some(obj) = entry.as_object_mut() {
            obj.insert("slug".to_string(), json!(slug));
            obj.insert("visibility".to_string(), json!("list"));
            obj.insert("supported_in_api".to_string(), json!(true));
            obj.insert("priority".to_string(), json!(priority));
            obj.insert("upgrade".to_string(), Value::Null);
            obj.insert("availability_nux".to_string(), Value::Null);
            obj.insert(
                "available_access_programs".to_string(),
                json!({
                    "cyber": ["standard"],
                    "daybreak_availability": "unavailable_for_model"
                }),
            );
            ensure_model_entry_schema(obj);
            if obj.get("display_name").and_then(|v| v.as_str()).unwrap_or("").is_empty() {
                obj.insert("display_name".to_string(), json!(pretty_display_name(slug)));
            }
        }

        synthesized.push(entry);
    }

    let catalog_path = codex_dir.join(CATALOG_FILENAME);
    let payload = json!({ "models": synthesized });
    let bytes = serde_json::to_vec_pretty(&payload)
        .map_err(|e| format!("序列化模型目录失败: {}", e))?;
    write_atomic(&catalog_path, &bytes)?;

    Ok((catalog_path, synthesized.len()))
}

// ============================================================================
// Lossless TOML Config Writers (Relay Mode & Official Mode)
// ============================================================================

pub fn apply_relay_toml(
    existing_text: Option<&str>,
    provider_id: &str,
    provider_name: &str,
    base_url: &str,
    api_key: &str,
    model: &str,
    catalog_path: &Path,
    enable_features: bool,
) -> String {
    let base = normalize_base_url(base_url);
    let clean_key = sanitize_single_line(api_key);
    let clean_model = {
        let m = sanitize_single_line(model);
        if m.is_empty() {
            DEFAULT_MODEL.to_string()
        } else {
            m
        }
    };
    let safe_pid = sanitize_provider_id(Some(provider_id), &base);
    let clean_pname = {
        let n = sanitize_single_line(provider_name);
        if n.is_empty() {
            if safe_pid == "nuviora" {
                "Nuviora AI".to_string()
            } else {
                "Custom Relay Provider".to_string()
            }
        } else {
            n
        }
    };

    let mut doc = existing_text
        .and_then(|t| t.parse::<DocumentMut>().ok())
        .unwrap_or_else(DocumentMut::new);

    doc["model_provider"] = toml_val(safe_pid.as_str());
    doc["model"] = toml_val(clean_model.as_str());
    if doc
        .get("model_reasoning_effort")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .is_empty()
    {
        doc["model_reasoning_effort"] = toml_val("medium");
    }
    doc["model_catalog_json"] = toml_val(catalog_path.to_string_lossy().to_string());
    doc["disable_response_storage"] = toml_val(true);

    if doc.get("model_providers").and_then(|i| i.as_table()).is_none() {
        doc["model_providers"] = Item::Table(Table::new());
    }
    if let Some(providers) = doc["model_providers"].as_table_mut() {
        // Strip legacy broken model_catalog_url from any existing provider tables
        let existing_keys: Vec<String> = providers.iter().map(|(k, _)| k.to_string()).collect();
        for k in existing_keys {
            if let Some(tbl) = providers.get_mut(&k).and_then(|v| v.as_table_mut()) {
                tbl.remove("model_catalog_url");
            }
        }

        let mut p_tbl = Table::new();
        p_tbl["name"] = toml_val(clean_pname);
        p_tbl["base_url"] = toml_val(base);
        p_tbl["wire_api"] = toml_val("responses");
        p_tbl["requires_openai_auth"] = toml_val(false);
        p_tbl["experimental_bearer_token"] = toml_val(clean_key);
        let mut headers = toml_edit::InlineTable::new();
        headers.insert(
            "x-openai-actor-authorization",
            "local-image-extension".into(),
        );
        p_tbl["http_headers"] = toml_edit::value(headers);
        providers[&safe_pid] = Item::Table(p_tbl);
    }

    if doc.get("features").and_then(|i| i.as_table()).is_none() {
        doc["features"] = Item::Table(Table::new());
    }
    if let Some(features) = doc["features"].as_table_mut() {
        features["api_key_model_discovery"] = toml_val(true);
        if enable_features {
            features["image_generation"] = toml_val(true);
            features["goals"] = toml_val(true);
        }
    }

    doc.to_string()
}

pub fn apply_official_toml(
    existing_text: Option<&str>,
    managed_provider_ids: &[String],
    official_models: &[String],
    preferred_model: Option<&str>,
) -> String {
    let mut doc = existing_text
        .and_then(|t| t.parse::<DocumentMut>().ok())
        .unwrap_or_else(DocumentMut::new);

    doc.remove("model_provider");
    doc.remove("model_catalog_json");
    doc.remove("disable_response_storage");

    if let Some(features) = doc.get_mut("features").and_then(|i| i.as_table_mut()) {
        features.remove("api_key_model_discovery");
    }

    let mut remove_providers_table = false;
    if let Some(providers) = doc.get_mut("model_providers").and_then(|i| i.as_table_mut()) {
        let mut to_remove: HashSet<String> = HashSet::new();
        to_remove.insert("nuviora".to_string());
        to_remove.insert("custom_api".to_string());
        for pid in managed_provider_ids {
            to_remove.insert(pid.clone());
        }
        // Also strip hijacked [model_providers.openai] relay overrides if present
        if let Some(openai_tbl) = providers.get("openai").and_then(|v| v.as_table()) {
            let is_hijacked = openai_tbl
                .get("requires_openai_auth")
                .and_then(|v| v.as_bool())
                == Some(false)
                || openai_tbl.get("experimental_bearer_token").is_some()
                || openai_tbl.get("base_url").is_some();
            if is_hijacked {
                to_remove.insert("openai".to_string());
            }
        }
        for pid in to_remove {
            providers.remove(&pid);
        }
        if providers.is_empty() {
            remove_providers_table = true;
        }
    }
    if remove_providers_table {
        doc.remove("model_providers");
    }

    // Ensure top-level model is valid for official ChatGPT account
    let existing_model = doc
        .get("model")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let looks_official_slug = |m: &str| -> bool {
        let l = m.to_lowercase();
        l.starts_with("gpt-")
            || l.starts_with("codex-")
            || l.starts_with("o1")
            || l.starts_with("o3")
            || l.starts_with("o4")
    };

    let chosen_model = preferred_model
        .map(sanitize_single_line)
        .filter(|m| !m.is_empty() && (official_models.is_empty() || official_models.contains(m)))
        .or_else(|| {
            if !existing_model.is_empty()
                && ((official_models.is_empty() && looks_official_slug(&existing_model))
                    || official_models.contains(&existing_model))
            {
                Some(existing_model)
            } else {
                None
            }
        })
        .or_else(|| official_models.first().cloned())
        .unwrap_or_else(|| DEFAULT_OFFICIAL_MODEL.to_string());

    doc["model"] = toml_val(chosen_model);

    doc.to_string()
}

// ============================================================================
// Vault Load / v1.2.0 Auto-Migration / Pre-Switch Sync Hook / Atomic Switching
// ============================================================================

pub fn load_or_migrate_vault(codex_dir: &Path) -> ProfileVault {
    let path = codex_dir.join(PROFILES_FILENAME);
    let Ok(txt) = fs::read_to_string(&path) else {
        return ProfileVault::default();
    };

    if let Ok(mut vault) = serde_json::from_str::<ProfileVault>(&txt) {
        if vault.schema_version >= 2 {
            if !vault.managed_provider_ids.iter().any(|p| p == "nuviora") {
                vault.managed_provider_ids.push("nuviora".to_string());
            }
            if !vault.managed_provider_ids.iter().any(|p| p == "custom_api") {
                vault.managed_provider_ids.push("custom_api".to_string());
            }
            return vault;
        }
    }

    // Migrate legacy v1.2.0 Vec<KeyProfile> array seamlessly
    if let Ok(legacy_list) = serde_json::from_str::<Vec<LegacyKeyProfileV1>>(&txt) {
        let bak_path = codex_dir.join(PROFILES_V1_BACKUP);
        if !bak_path.exists() {
            let _ = fs::write(&bak_path, txt.as_bytes());
        }
        let mut vault = ProfileVault::default();
        for item in legacy_list {
            let base = normalize_base_url(&item.base_url);
            let is_nuv = is_nuviora_url(&base);
            let pid = sanitize_provider_id(None, &base);
            if !vault.managed_provider_ids.contains(&pid) {
                vault.managed_provider_ids.push(pid.clone());
            }
            let pname = if is_nuv {
                "Nuviora AI".to_string()
            } else {
                format!("{} 中转", extract_host(&base))
            };
            vault.profiles.push(AccountProfile {
                id: item.id,
                kind: if is_nuv {
                    AccountKind::Nuviora
                } else {
                    AccountKind::Custom
                },
                label: item.label,
                updated_at: item.updated_at,
                pinned: false,
                target_clients: vec![],
                official: None,
                relay: Some(RelayMeta {
                    provider_id: pid,
                    provider_name: pname,
                    base_url: base,
                    api_key: sanitize_single_line(&item.api_key),
                    model: {
                        let m = sanitize_single_line(&item.model);
                        if m.is_empty() {
                            DEFAULT_MODEL.to_string()
                        } else {
                            m
                        }
                    },
                    cached_models: vec![],
                }),
            });
        }
        let _ = save_vault(codex_dir, &vault);
        return vault;
    }

    ProfileVault::default()
}

pub fn save_vault(codex_dir: &Path, vault: &ProfileVault) -> Result<(), String> {
    let path = codex_dir.join(PROFILES_FILENAME);
    let bytes =
        serde_json::to_vec_pretty(vault).map_err(|e| format!("序列化通行证仓库失败: {}", e))?;
    write_atomic(&path, &bytes)
}

/// Pre-Switch Sync Hook:
/// Inspects `~/.codex/auth.json`. If a valid Official ChatGPT OAuth session is present,
/// guarantees a permanent one-time initial backup AND syncs the freshest tokens into
/// `~/.codex/nuviora_auth_snapshots/<id>.auth.json`, auto-enrolling unknown accounts.
pub fn sync_active_official_snapshot_if_present(
    codex_dir: &Path,
    vault: &mut ProfileVault,
    custom_label: Option<&str>,
) -> Result<Option<String>, String> {
    let auth_path = codex_dir.join("auth.json");
    if !auth_path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&auth_path)
        .map_err(|e| format!("读取当前官方登录文件失败，请稍后重试: {}", e))?;
    if bytes.is_empty() {
        return Ok(None);
    }
    let Some(parsed) = parse_official_auth_bytes(&bytes) else {
        return Ok(None);
    };

    // One-time permanent safety backup of original official auth.json
    let init_bak = codex_dir.join(INITIAL_AUTH_BACKUP);
    if !init_bak.exists() {
        let _ = write_atomic(&init_bak, &bytes);
    }

    let snap_dir = codex_dir.join(SNAPSHOTS_DIR_NAME);
    fs::create_dir_all(&snap_dir).map_err(|e| format!("创建官方账号快照目录失败: {}", e))?;

    let now = Local::now().format("%Y-%m-%d %H:%M").to_string();
    // Strictly match on account_id whenever present to prevent same-email (Personal vs Team)
    // or masked-prefix collisions (alice@ vs alex@) from overwriting each other!
    let existing_idx = vault.profiles.iter().position(|p| {
        p.kind == AccountKind::Official
            && p.official.as_ref().map(|o| match o.account_id.as_deref() {
                Some(existing_acct) if !existing_acct.is_empty() => {
                    existing_acct == parsed.account_id.as_str()
                }
                _ => {
                    !parsed.email_masked.is_empty()
                        && parsed.email_masked != "官方已登录账号"
                        && o.email_masked == parsed.email_masked
                }
            }) == Some(true)
    });

    if let Some(idx) = existing_idx {
        let profile = &mut vault.profiles[idx];
        let snap_file = profile
            .official
            .as_ref()
            .map(|o| o.snapshot_file.clone())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("{}.auth.json", profile.id));
        let snap_path = snap_dir.join(&snap_file);

        let should_overwrite = match fs::read(&snap_path) {
            Ok(old_bytes) => {
                if old_bytes == bytes {
                    false
                } else {
                    let old_ts = profile
                        .official
                        .as_ref()
                        .and_then(|o| o.last_refresh.as_deref());
                    match (parsed.last_refresh.as_deref(), old_ts) {
                        (Some(new_t), Some(old_t)) => new_t >= old_t,
                        _ => true,
                    }
                }
            }
            Err(_) => true,
        };

        if should_overwrite {
            write_atomic(&snap_path, &bytes)?;
        }

        if let Some(lbl) = custom_label.map(sanitize_single_line).filter(|s| !s.is_empty()) {
            profile.label = lbl;
        }
        profile.updated_at = now;
        if let Some(meta) = profile.official.as_mut() {
            meta.email_masked = parsed.email_masked;
            meta.plan_type = parsed.plan_type;
            meta.plan_label = parsed.plan_label;
            meta.account_id = Some(parsed.account_id);
            meta.snapshot_file = snap_file;
            if parsed.last_refresh.is_some() {
                meta.last_refresh = parsed.last_refresh;
            }
        }
        return Ok(Some(profile.id.clone()));
    }

    // Auto-enroll newly discovered Official ChatGPT account!
    let new_id = format!("off_{}", fnv1a_hex(&parsed.account_id));
    let snap_file = format!("{}.auth.json", new_id);
    let snap_path = snap_dir.join(&snap_file);
    write_atomic(&snap_path, &bytes)?;

    let label = custom_label
        .map(sanitize_single_line)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("官方会员 · {}", parsed.plan_label));

    let profile = AccountProfile {
        id: new_id.clone(),
        kind: AccountKind::Official,
        label,
        updated_at: now,
        pinned: false,
        target_clients: vec![],
        official: Some(OfficialMeta {
            email_masked: parsed.email_masked,
            plan_type: parsed.plan_type,
            plan_label: parsed.plan_label,
            account_id: Some(parsed.account_id),
            snapshot_file: snap_file,
            last_refresh: parsed.last_refresh,
            preferred_model: None,
        }),
        relay: None,
    };

    // Place official account near the top so users immediately see it is safely protected
    vault.profiles.insert(0, profile);
    Ok(Some(new_id))
}

/// Also auto-enrolls an existing relay from config.toml if the vault doesn't have it yet
pub fn ensure_current_config_enrolled(codex_dir: &Path, vault: &mut ProfileVault) {
    let state = detect_active_state(codex_dir, vault);
    if state.active_mode == "official" || state.api_key.trim().is_empty() {
        return;
    }
    if !state.provider_id.trim().is_empty()
        && !vault.managed_provider_ids.contains(&state.provider_id)
    {
        vault.managed_provider_ids.push(state.provider_id.clone());
    }
    let already_exists = vault.profiles.iter().any(|p| {
        p.relay
            .as_ref()
            .map(|r| r.api_key == state.api_key && normalize_base_url(&r.base_url) == normalize_base_url(&state.base_url))
            .unwrap_or(false)
    });
    if already_exists {
        return;
    }

    let is_nuv = is_nuviora_url(&state.base_url);
    let now = Local::now().format("%Y-%m-%d %H:%M").to_string();
    let new_id = format!("r_{}", fnv1a_hex(&format!("{}|{}", state.base_url, state.api_key)));
    vault.profiles.push(AccountProfile {
        id: new_id,
        kind: if is_nuv {
            AccountKind::Nuviora
        } else {
            AccountKind::Custom
        },
        label: if is_nuv {
            "诺维算力密钥".to_string()
        } else {
            format!("{} 中转", extract_host(&state.base_url))
        },
        updated_at: now,
        pinned: false,
        target_clients: vec![],
        official: None,
        relay: Some(RelayMeta {
            provider_id: state.provider_id,
            provider_name: state.provider_name,
            base_url: state.base_url,
            api_key: state.api_key,
            model: state.model,
            cached_models: vec![],
        }),
    });
}

pub fn detect_active_state(codex_dir: &Path, vault: &ProfileVault) -> ActiveCodexState {
    let cfg_path = codex_dir.join("config.toml");
    let auth_path = codex_dir.join("auth.json");
    let parsed_auth = fs::read(&auth_path)
        .ok()
        .and_then(|b| parse_official_auth_bytes(&b));
    let official_auth_present = parsed_auth.is_some();

    let catalog_file = codex_dir.join(CATALOG_FILENAME);
    let mut catalog_ready = false;

    if !cfg_path.exists() {
        let active_profile_id = if let Some(ref pa) = parsed_auth {
            vault
                .profiles
                .iter()
                .find(|p| {
                    p.kind == AccountKind::Official
                        && p.official.as_ref().and_then(|o| o.account_id.as_deref())
                            == Some(pa.account_id.as_str())
                })
                .map(|p| p.id.clone())
        } else {
            None
        };
        return ActiveCodexState {
            config_exists: false,
            active_mode: if official_auth_present {
                "official".to_string()
            } else {
                "nuviora".to_string()
            },
            active_profile_id,
            provider_id: "nuviora".to_string(),
            provider_name: "Nuviora AI".to_string(),
            base_url: DEFAULT_BASE_URL.to_string(),
            api_key: String::new(),
            model: if official_auth_present {
                DEFAULT_OFFICIAL_MODEL.to_string()
            } else {
                DEFAULT_MODEL.to_string()
            },
            enable_features: true,
            official_auth_present,
            official_email_masked: parsed_auth.as_ref().map(|a| a.email_masked.clone()),
            official_plan_label: parsed_auth.as_ref().map(|a| a.plan_label.clone()),
            catalog_ready: false,
        };
    }

    let text = fs::read_to_string(&cfg_path).unwrap_or_default();
    if let Ok(doc) = text.parse::<DocumentMut>() {
        let model_provider_opt = doc
            .get("model_provider")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let model = doc
            .get("model")
            .and_then(|v| v.as_str())
            .unwrap_or(if model_provider_opt.is_none() {
                DEFAULT_OFFICIAL_MODEL
            } else {
                DEFAULT_MODEL
            })
            .to_string();

        let enable_features = doc
            .get("features")
            .and_then(|v| v.as_table())
            .and_then(|t| t.get("image_generation"))
            .and_then(|v| v.as_bool())
            .unwrap_or(true);

        if let Some(cat_str) = doc.get("model_catalog_json").and_then(|v| v.as_str()) {
            let p = PathBuf::from(cat_str);
            catalog_ready = p.exists() && fs::metadata(&p).map(|m| m.len() > 20).unwrap_or(false);
        } else if catalog_file.exists() {
            catalog_ready = false;
        }

        if let Some(pid) = model_provider_opt {
            let provider_tbl = doc
                .get("model_providers")
                .and_then(|v| v.as_table())
                .and_then(|t| t.get(&pid).or_else(|| t.iter().next().map(|(_, v)| v)))
                .and_then(|v| v.as_table());

            let base_url = provider_tbl
                .and_then(|t| t.get("base_url"))
                .and_then(|v| v.as_str())
                .unwrap_or(DEFAULT_BASE_URL)
                .to_string();
            let provider_name = provider_tbl
                .and_then(|t| t.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or(if is_nuviora_url(&base_url) {
                    "Nuviora AI"
                } else {
                    "第三方中转"
                })
                .to_string();
            let api_key = provider_tbl
                .and_then(|t| t.get("experimental_bearer_token"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            let active_mode = if is_nuviora_url(&base_url) {
                "nuviora".to_string()
            } else {
                "custom".to_string()
            };

            let norm_base = normalize_base_url(&base_url);
            let active_profile_id = vault
                .active_profile_id
                .as_ref()
                .and_then(|aid| {
                    vault.profiles.iter().find(|p| {
                        &p.id == aid
                            && p.relay
                                .as_ref()
                                .map(|r| {
                                    !api_key.is_empty()
                                        && r.api_key == api_key
                                        && normalize_base_url(&r.base_url) == norm_base
                                })
                                .unwrap_or(false)
                    })
                })
                .or_else(|| {
                    vault.profiles.iter().find(|p| {
                        p.relay
                            .as_ref()
                            .map(|r| {
                                !api_key.is_empty()
                                    && r.api_key == api_key
                                    && normalize_base_url(&r.base_url) == norm_base
                            })
                            .unwrap_or(false)
                    })
                })
                .map(|p| p.id.clone());

            return ActiveCodexState {
                config_exists: true,
                active_mode,
                active_profile_id,
                provider_id: pid,
                provider_name,
                base_url,
                api_key,
                model,
                enable_features,
                official_auth_present,
                official_email_masked: parsed_auth.as_ref().map(|a| a.email_masked.clone()),
                official_plan_label: parsed_auth.as_ref().map(|a| a.plan_label.clone()),
                catalog_ready,
            };
        }

        // No model_provider in config.toml -> Official ChatGPT mode (if auth.json exists)
        let active_profile_id = if let Some(ref pa) = parsed_auth {
            vault
                .profiles
                .iter()
                .find(|p| {
                    p.kind == AccountKind::Official
                        && p.official.as_ref().and_then(|o| o.account_id.as_deref())
                            == Some(pa.account_id.as_str())
                })
                .map(|p| p.id.clone())
        } else {
            None
        };

        return ActiveCodexState {
            config_exists: true,
            active_mode: if official_auth_present {
                "official".to_string()
            } else {
                "nuviora".to_string()
            },
            active_profile_id,
            provider_id: if official_auth_present {
                "openai".to_string()
            } else {
                "nuviora".to_string()
            },
            provider_name: if official_auth_present {
                "OpenAI 官方直连".to_string()
            } else {
                "Nuviora AI".to_string()
            },
            base_url: DEFAULT_BASE_URL.to_string(),
            api_key: String::new(),
            model,
            enable_features,
            official_auth_present,
            official_email_masked: parsed_auth.as_ref().map(|a| a.email_masked.clone()),
            official_plan_label: parsed_auth.as_ref().map(|a| a.plan_label.clone()),
            catalog_ready: official_auth_present,
        };
    }

    ActiveCodexState {
        config_exists: true,
        active_mode: if official_auth_present {
            "official".to_string()
        } else {
            "nuviora".to_string()
        },
        active_profile_id: None,
        provider_id: "nuviora".to_string(),
        provider_name: "Nuviora AI".to_string(),
        base_url: DEFAULT_BASE_URL.to_string(),
        api_key: String::new(),
        model: DEFAULT_MODEL.to_string(),
        enable_features: true,
        official_auth_present,
        official_email_masked: parsed_auth.as_ref().map(|a| a.email_masked.clone()),
        official_plan_label: parsed_auth.as_ref().map(|a| a.plan_label.clone()),
        catalog_ready: false,
    }
}

pub fn switch_profile_on_disk(
    codex_dir: &Path,
    vault: &mut ProfileVault,
    target_id: &str,
    enable_features: bool,
    fetched_models: Option<&[String]>,
) -> Result<SwitchDiskOutcome, String> {
    fs::create_dir_all(codex_dir).map_err(|e| format!("创建配置目录失败: {}", e))?;

    // 1. Pre-Switch Sync Hook: ALWAYS preserve freshest active Official auth.json first!
    let _ = sync_active_official_snapshot_if_present(codex_dir, vault, None)?;

    let target_idx = vault
        .profiles
        .iter()
        .position(|p| p.id == target_id)
        .ok_or_else(|| "未找到目标通行证配置".to_string())?;

    let target = vault.profiles[target_idx].clone();
    let config_path = codex_dir.join("config.toml");
    let auth_path = codex_dir.join("auth.json");

    let existing_toml = fs::read_to_string(&config_path).ok();
    if config_path.exists() {
        let _ = fs::copy(&config_path, codex_dir.join("config.toml.bak"));
    }

    let catalog_models_count = match target.kind {
        AccountKind::Official => {
            let meta = target
                .official
                .as_ref()
                .ok_or_else(|| "官方通行证元数据缺失".to_string())?;
            let snap_path = codex_dir.join(SNAPSHOTS_DIR_NAME).join(&meta.snapshot_file);
            let snap_bytes = fs::read(&snap_path).map_err(|_| {
                "找不到该官方账号的本地快照文件，请先在 Codex 内重新登录一次官方账号再收录".to_string()
            })?;
            if parse_official_auth_bytes(&snap_bytes).is_none() {
                return Err("官方账号快照格式无效，请重新在 Codex 内登录并收录".to_string());
            }

            // Restore auth.json atomically BEFORE touching config.toml
            write_atomic(&auth_path, &snap_bytes)?;

            let official_models = read_official_models_from_cache(codex_dir);
            let new_toml = apply_official_toml(
                existing_toml.as_deref(),
                &vault.managed_provider_ids,
                &official_models,
                meta.preferred_model.as_deref(),
            );
            write_atomic(&config_path, new_toml.as_bytes())?;
            official_models.len()
        }
        AccountKind::Nuviora | AccountKind::Custom => {
            let relay = target
                .relay
                .as_ref()
                .ok_or_else(|| "中转通行证元数据缺失".to_string())?;
            if relay.api_key.trim().is_empty() {
                return Err("该中转配置的 API 密钥为空".to_string());
            }

            // Fail-closed safety gate: if auth.json exists, we MUST successfully read & verify
            // its snapshot exists on disk BEFORE ever removing active auth.json!
            if auth_path.exists() {
                let cur_bytes = fs::read(&auth_path).map_err(|e| {
                    format!(
                        "安全保护已拦截：无法读取当前 ~/.codex/auth.json ({})，已取消切换以防丢失官方登录态",
                        e
                    )
                })?;
                if let Some(parsed) = parse_official_auth_bytes(&cur_bytes) {
                    let expected_snap = vault
                        .profiles
                        .iter()
                        .find(|p| {
                            p.kind == AccountKind::Official
                                && p.official.as_ref().and_then(|o| o.account_id.as_deref())
                                    == Some(parsed.account_id.as_str())
                        })
                        .and_then(|p| p.official.as_ref())
                        .map(|o| codex_dir.join(SNAPSHOTS_DIR_NAME).join(&o.snapshot_file));
                    let snap_ok = expected_snap
                        .map(|p| {
                            p.exists() && fs::metadata(&p).map(|m| m.len() > 20).unwrap_or(false)
                        })
                        .unwrap_or(false);
                    if !snap_ok {
                        return Err("安全保护已拦截：未能确认官方账号快照落盘，已取消切换以防丢失登录态".to_string());
                    }
                }
                fs::remove_file(&auth_path)
                    .map_err(|e| format!("移除活跃 auth.json 失败: {}", e))?;
            }

            let effective_models: Vec<String> = match fetched_models {
                Some(list) if !list.is_empty() => list.to_vec(),
                _ if !relay.cached_models.is_empty() => relay.cached_models.clone(),
                _ => DEFAULT_RELAY_MODELS.iter().map(|s| s.to_string()).collect(),
            };

            let (catalog_path, count) =
                synthesize_model_catalog_in_dir(codex_dir, &effective_models, &relay.model)?;

            let safe_pid = sanitize_provider_id(Some(&relay.provider_id), &relay.base_url);
            if !vault.managed_provider_ids.contains(&safe_pid) {
                vault.managed_provider_ids.push(safe_pid.clone());
            }

            let new_toml = apply_relay_toml(
                existing_toml.as_deref(),
                &safe_pid,
                &relay.provider_name,
                &relay.base_url,
                &relay.api_key,
                &relay.model,
                &catalog_path,
                enable_features,
            );
            write_atomic(&config_path, new_toml.as_bytes())?;

            if let Some(r_mut) = vault.profiles[target_idx].relay.as_mut() {
                r_mut.provider_id = safe_pid;
                if let Some(list) = fetched_models {
                    if !list.is_empty() {
                        r_mut.cached_models = list.to_vec();
                    }
                }
            }
            count
        }
    };

    vault.active_profile_id = Some(target.id.clone());
    save_vault(codex_dir, vault)?;

    Ok(SwitchDiskOutcome {
        target_profile: vault.profiles[target_idx].clone(),
        config_path,
        catalog_models_count,
    })
}

pub fn upsert_relay_profile(
    vault: &mut ProfileVault,
    id: Option<String>,
    kind: AccountKind,
    label: String,
    provider_name: Option<String>,
    provider_id: Option<String>,
    base_url: String,
    api_key: String,
    model: String,
    cached_models: Option<Vec<String>>,
) -> Result<AccountProfile, String> {
    let clean_key = sanitize_single_line(&api_key);
    if clean_key.is_empty() {
        return Err("API 密钥不能为空".to_string());
    }
    let base = normalize_base_url(&base_url);
    let resolved_kind = if kind == AccountKind::Official {
        if is_nuviora_url(&base) {
            AccountKind::Nuviora
        } else {
            AccountKind::Custom
        }
    } else if is_nuviora_url(&base) {
        AccountKind::Nuviora
    } else {
        AccountKind::Custom
    };

    let safe_pid = sanitize_provider_id(provider_id.as_deref(), &base);
    if !vault.managed_provider_ids.contains(&safe_pid) {
        vault.managed_provider_ids.push(safe_pid.clone());
    }

    let clean_pname = provider_name
        .map(|s| sanitize_single_line(&s))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if resolved_kind == AccountKind::Nuviora {
                "Nuviora AI".to_string()
            } else {
                format!("{} 中转", extract_host(&base))
            }
        });

    let clean_label = {
        let l = sanitize_single_line(&label);
        if l.is_empty() {
            if resolved_kind == AccountKind::Nuviora {
                "诺维算力密钥".to_string()
            } else {
                clean_pname.clone()
            }
        } else {
            l
        }
    };

    let clean_model = {
        let m = sanitize_single_line(&model);
        if m.is_empty() {
            DEFAULT_MODEL.to_string()
        } else {
            m
        }
    };

    let now = Local::now().format("%Y-%m-%d %H:%M").to_string();

    // Update by ID if provided
    if let Some(target_id) = id.filter(|s| !s.trim().is_empty()) {
        if let Some(existing) = vault.profiles.iter_mut().find(|p| p.id == target_id) {
            existing.kind = resolved_kind;
            existing.label = clean_label;
            existing.updated_at = now;
            let prev_models = existing
                .relay
                .as_ref()
                .map(|r| r.cached_models.clone())
                .unwrap_or_default();
            existing.relay = Some(RelayMeta {
                provider_id: safe_pid,
                provider_name: clean_pname,
                base_url: base,
                api_key: clean_key,
                model: clean_model,
                cached_models: cached_models.filter(|m| !m.is_empty()).unwrap_or(prev_models),
            });
            return Ok(existing.clone());
        }
    }

    // Deduplicate by (normalized base_url + exact api_key)
    if let Some(existing) = vault.profiles.iter_mut().find(|p| {
        p.relay
            .as_ref()
            .map(|r| r.api_key == clean_key && normalize_base_url(&r.base_url) == base)
            .unwrap_or(false)
    }) {
        existing.kind = resolved_kind;
        existing.label = clean_label;
        existing.updated_at = now;
        let prev_models = existing
            .relay
            .as_ref()
            .map(|r| r.cached_models.clone())
            .unwrap_or_default();
        existing.relay = Some(RelayMeta {
            provider_id: safe_pid,
            provider_name: clean_pname,
            base_url: base,
            api_key: clean_key,
            model: clean_model,
            cached_models: cached_models.filter(|m| !m.is_empty()).unwrap_or(prev_models),
        });
        return Ok(existing.clone());
    }

    let prefix = if resolved_kind == AccountKind::Nuviora {
        "nuv"
    } else {
        "cus"
    };
    let mut seq = 0u64;
    let unique_id = loop {
        let candidate = format!(
            "{}_{}",
            prefix,
            fnv1a_hex(&format!(
                "{}|{}|{}|{}",
                base,
                clean_key,
                Local::now().timestamp_nanos_opt().unwrap_or(0),
                seq
            ))
        );
        if !vault.profiles.iter().any(|p| p.id == candidate) {
            break candidate;
        }
        seq += 1;
    };

    let new_profile = AccountProfile {
        id: unique_id,
        kind: resolved_kind,
        label: clean_label,
        updated_at: now,
        pinned: false,
        target_clients: vec![],
        official: None,
        relay: Some(RelayMeta {
            provider_id: safe_pid,
            provider_name: clean_pname,
            base_url: base,
            api_key: clean_key,
            model: clean_model,
            cached_models: cached_models.unwrap_or_default(),
        }),
    };
    vault.profiles.push(new_profile.clone());
    Ok(new_profile)
}

pub fn build_vault_view(codex_dir: &Path, vault: &ProfileVault) -> AccountVaultView {
    let state = detect_active_state(codex_dir, vault);
    AccountVaultView {
        active_profile_id: state.active_profile_id,
        active_mode: state.active_mode,
        official_auth_present: state.official_auth_present,
        catalog_ready: state.catalog_ready,
        profiles: vault.profiles.clone(),
    }
}

/// Remove a stale `[model_providers.<pid>]` section from `~/.codex/config.toml`
/// when a relay profile or site changed its `provider_id` while active.
fn prune_stale_provider_from_toml(codex_dir: &Path, old_pid: &str, new_pid: &str) {
    if old_pid.is_empty() || old_pid == new_pid {
        return;
    }
    let cfg_path = codex_dir.join("config.toml");
    let Ok(raw) = fs::read_to_string(&cfg_path) else {
        return;
    };
    let Ok(mut doc) = raw.parse::<DocumentMut>() else {
        return;
    };
    if let Some(tbl) = doc.get_mut("model_providers").and_then(|v| v.as_table_mut()) {
        tbl.remove(old_pid);
        let _ = write_atomic(&cfg_path, doc.to_string().as_bytes());
    }
}

#[derive(Clone, Debug, Default)]
pub struct UpdateProfilePatch {
    pub label: Option<String>,
    pub pinned: Option<bool>,
    pub preferred_model: Option<String>,
    pub provider_name: Option<String>,
    pub base_url: Option<String>,
    pub api_key: Option<String>,
    pub model: Option<String>,
    pub cached_models: Option<Vec<String>>,
    pub enable_features: Option<bool>,
}

/// Rename, pin/unpin, or edit an existing account profile in place.
/// If the edited profile is currently active on disk and an effective config field changed,
/// immediately re-synchronizes `~/.codex/config.toml` and `nuviora_model_catalog.json`
/// so no ghost duplicate profile can ever be enrolled.
pub fn update_account_profile_in_vault(
    codex_dir: &Path,
    vault: &mut ProfileVault,
    id: &str,
    patch: UpdateProfilePatch,
) -> Result<(AccountProfile, bool), String> {
    let live_state = detect_active_state(codex_dir, vault);
    let is_active = live_state.active_profile_id.as_deref() == Some(id);

    let idx = vault
        .profiles
        .iter()
        .position(|p| p.id == id)
        .ok_or_else(|| "未找到要编辑的通行证配置".to_string())?;

    let now = Local::now().format("%Y-%m-%d %H:%M").to_string();
    let kind_before = vault.profiles[idx].kind.clone();
    let mut effective_changed = false;
    let mut old_pid_to_prune: Option<String> = None;
    let mut new_pid_after: Option<String> = None;

    match kind_before {
        AccountKind::Official => {
            let p = &mut vault.profiles[idx];
            if let Some(lbl) = patch.label {
                let clean = sanitize_single_line(&lbl);
                if clean.is_empty() {
                    return Err("账号名称不能为空".to_string());
                }
                p.label = clean;
            }
            if let Some(pin) = patch.pinned {
                p.pinned = pin;
            }
            if let Some(pm) = patch.preferred_model {
                let clean_pm = sanitize_single_line(&pm);
                let next_pm = if clean_pm.is_empty() {
                    None
                } else {
                    Some(clean_pm)
                };
                if let Some(off) = p.official.as_mut() {
                    if off.preferred_model != next_pm {
                        off.preferred_model = next_pm;
                        effective_changed = true;
                    }
                }
            }
            p.updated_at = now;
        }
        AccountKind::Nuviora | AccountKind::Custom => {
            let current_relay = vault.profiles[idx]
                .relay
                .clone()
                .ok_or_else(|| "中转通行证元数据缺失".to_string())?;

            let next_base = match patch.base_url {
                Some(raw) => {
                    let s = sanitize_single_line(&raw);
                    if s.is_empty() {
                        return Err("中转接口地址不能为空".to_string());
                    }
                    normalize_base_url(&s)
                }
                None => normalize_base_url(&current_relay.base_url),
            };
            let next_key = match patch.api_key {
                Some(raw) => {
                    let s = sanitize_single_line(&raw);
                    if s.is_empty() {
                        return Err("API 密钥不能为空".to_string());
                    }
                    s
                }
                None => current_relay.api_key.clone(),
            };

            // Collision guard against other profiles
            let has_collision = vault.profiles.iter().any(|other| {
                other.id != id
                    && other
                        .relay
                        .as_ref()
                        .map(|r| r.api_key == next_key && normalize_base_url(&r.base_url) == next_base)
                        .unwrap_or(false)
            });
            if has_collision {
                return Err("该接口地址下已存在相同的 API 密钥，无需重复添加".to_string());
            }

            let next_kind = if is_nuviora_url(&next_base) {
                AccountKind::Nuviora
            } else {
                AccountKind::Custom
            };
            let base_changed = normalize_base_url(&current_relay.base_url) != next_base;
            let next_pid = if base_changed {
                sanitize_provider_id(None, &next_base)
            } else {
                sanitize_provider_id(Some(&current_relay.provider_id), &next_base)
            };

            if !vault.managed_provider_ids.contains(&current_relay.provider_id) {
                vault.managed_provider_ids.push(current_relay.provider_id.clone());
            }
            if !vault.managed_provider_ids.contains(&next_pid) {
                vault.managed_provider_ids.push(next_pid.clone());
            }

            let next_pname = match patch.provider_name {
                Some(raw) => {
                    let s = sanitize_single_line(&raw);
                    if s.is_empty() {
                        if next_kind == AccountKind::Nuviora {
                            "Nuviora AI".to_string()
                        } else {
                            format!("{} 中转", extract_host(&next_base))
                        }
                    } else {
                        s
                    }
                }
                None => {
                    if base_changed {
                        if next_kind == AccountKind::Nuviora {
                            "Nuviora AI".to_string()
                        } else {
                            format!("{} 中转", extract_host(&next_base))
                        }
                    } else {
                        current_relay.provider_name.clone()
                    }
                }
            };

            let next_model = match patch.model {
                Some(raw) => {
                    let s = sanitize_single_line(&raw);
                    if s.is_empty() {
                        DEFAULT_MODEL.to_string()
                    } else {
                        s
                    }
                }
                None => current_relay.model.clone(),
            };

            let next_cached_models = match patch.cached_models {
                Some(list) if !list.is_empty() => list,
                _ => current_relay.cached_models.clone(),
            };

            if base_changed
                || next_key != current_relay.api_key
                || next_model != current_relay.model
                || next_pname != current_relay.provider_name
            {
                effective_changed = true;
            }
            if current_relay.provider_id != next_pid {
                old_pid_to_prune = Some(current_relay.provider_id.clone());
                new_pid_after = Some(next_pid.clone());
            }

            let p = &mut vault.profiles[idx];
            if let Some(lbl) = patch.label {
                let clean = sanitize_single_line(&lbl);
                if clean.is_empty() {
                    return Err("备注名称不能为空".to_string());
                }
                p.label = clean;
            }
            if let Some(pin) = patch.pinned {
                p.pinned = pin;
            }
            p.kind = next_kind;
            p.updated_at = now;
            p.relay = Some(RelayMeta {
                provider_id: next_pid,
                provider_name: next_pname,
                base_url: next_base,
                api_key: next_key,
                model: next_model,
                cached_models: next_cached_models,
            });
        }
    }

    let mut resynced_disk = false;
    if is_active && effective_changed {
        let enable_feat = patch.enable_features.unwrap_or(live_state.enable_features);
        let _ = switch_profile_on_disk(codex_dir, vault, id, enable_feat, None)?;
        if let (Some(old_pid), Some(new_pid)) = (old_pid_to_prune, new_pid_after) {
            prune_stale_provider_from_toml(codex_dir, &old_pid, &new_pid);
        }
        resynced_disk = true;
    } else {
        save_vault(codex_dir, vault)?;
    }

    let updated = vault
        .profiles
        .iter()
        .find(|p| p.id == id)
        .cloned()
        .ok_or_else(|| "更新后未找到通行证配置".to_string())?;
    Ok((updated, resynced_disk))
}

/// Batch-rename a 3rd-party relay site (`provider_name`) and/or update its `base_url`
/// across all keys belonging to that site. Refuses to mutate Nuviora's official endpoint.
pub fn update_relay_site_in_vault(
    codex_dir: &Path,
    vault: &mut ProfileVault,
    old_base_url: &str,
    new_provider_name: Option<String>,
    new_base_url: Option<String>,
    enable_features: Option<bool>,
) -> Result<(usize, bool), String> {
    let old_norm = normalize_base_url(old_base_url);
    if is_nuviora_url(&old_norm) {
        return Err("诺维官方节点受保护，不支持站点改址操作".to_string());
    }

    let target_norm = match new_base_url {
        Some(raw) => {
            let s = sanitize_single_line(&raw);
            if s.is_empty() {
                return Err("站点接口地址不能为空".to_string());
            }
            let norm = normalize_base_url(&s);
            if is_nuviora_url(&norm) {
                return Err("无法将第三方站点直接改为诺维官方地址，请改用「添加诺维密钥」".to_string());
            }
            norm
        }
        None => old_norm.clone(),
    };

    let matched_indices: Vec<usize> = vault
        .profiles
        .iter()
        .enumerate()
        .filter(|(_, p)| {
            p.kind == AccountKind::Custom
                && p.relay
                    .as_ref()
                    .map(|r| normalize_base_url(&r.base_url) == old_norm)
                    .unwrap_or(false)
        })
        .map(|(i, _)| i)
        .collect();

    if matched_indices.is_empty() {
        return Err("未找到该第三方中转站下的密钥配置".to_string());
    }

    let base_changed = target_norm != old_norm;
    if base_changed {
        let matched_ids: HashSet<String> = matched_indices
            .iter()
            .map(|&i| vault.profiles[i].id.clone())
            .collect();
        for &i in &matched_indices {
            if let Some(ref r) = vault.profiles[i].relay {
                let conflict = vault.profiles.iter().any(|other| {
                    !matched_ids.contains(&other.id)
                        && other
                            .relay
                            .as_ref()
                            .map(|or| or.api_key == r.api_key && normalize_base_url(&or.base_url) == target_norm)
                            .unwrap_or(false)
                });
                if conflict {
                    return Err("目标中转地址下已存在相同的 API 密钥，无法合并改址".to_string());
                }
            }
        }
    }

    let live_state = detect_active_state(codex_dir, vault);
    let active_id_in_site = live_state
        .active_profile_id
        .as_ref()
        .filter(|aid| matched_indices.iter().any(|&i| &vault.profiles[i].id == *aid))
        .cloned();

    let new_pid = sanitize_provider_id(None, &target_norm);
    if !vault.managed_provider_ids.contains(&new_pid) {
        vault.managed_provider_ids.push(new_pid.clone());
    }

    let clean_pname = new_provider_name
        .map(|s| sanitize_single_line(&s))
        .filter(|s| !s.is_empty());

    let now = Local::now().format("%Y-%m-%d %H:%M").to_string();
    let mut old_pids: Vec<String> = Vec::new();
    for &i in &matched_indices {
        let p = &mut vault.profiles[i];
        if let Some(ref mut r) = p.relay {
            if !vault.managed_provider_ids.contains(&r.provider_id) {
                vault.managed_provider_ids.push(r.provider_id.clone());
            }
            if base_changed && r.provider_id != new_pid {
                old_pids.push(r.provider_id.clone());
                r.provider_id = new_pid.clone();
            }
            r.base_url = target_norm.clone();
            if let Some(ref pname) = clean_pname {
                r.provider_name = pname.clone();
            } else if base_changed {
                r.provider_name = format!("{} 中转", extract_host(&target_norm));
            }
        }
        p.updated_at = now.clone();
    }

    let mut resynced_disk = false;
    if let Some(ref aid) = active_id_in_site {
        let enable_feat = enable_features.unwrap_or(live_state.enable_features);
        let _ = switch_profile_on_disk(codex_dir, vault, aid, enable_feat, None)?;
        for opid in old_pids {
            prune_stale_provider_from_toml(codex_dir, &opid, &new_pid);
        }
        resynced_disk = true;
    } else {
        save_vault(codex_dir, vault)?;
    }

    Ok((matched_indices.len(), resynced_disk))
}

/// Phase 1 helper for `prepare_next_official_login`:
/// If an active official OAuth session exists in `~/.codex/auth.json`, snapshot-saves it
/// and strictly verifies the snapshot file exists and parses cleanly before any destructive step.
pub fn backup_and_verify_active_official_snapshot(
    codex_dir: &Path,
    vault: &mut ProfileVault,
) -> Result<Option<AccountProfile>, String> {
    let captured_id = sync_active_official_snapshot_if_present(codex_dir, vault, None)?;
    let Some(id) = captured_id else {
        return Ok(None);
    };
    let profile = vault
        .profiles
        .iter()
        .find(|p| p.id == id)
        .cloned()
        .ok_or_else(|| "备份校验失败：未在账号仓中找到刚收录的官方账号".to_string())?;
    let meta = profile
        .official
        .as_ref()
        .ok_or_else(|| "备份校验失败：官方账号元数据缺失".to_string())?;
    let snap_path = codex_dir.join(SNAPSHOTS_DIR_NAME).join(&meta.snapshot_file);
    let snap_bytes = fs::read(&snap_path)
        .map_err(|_| "安全拦截：无法验证官方账号快照落盘，已取消切号登录以防账号丢失".to_string())?;
    if snap_bytes.len() <= 20 || parse_official_auth_bytes(&snap_bytes).is_none() {
        return Err("安全拦截：官方账号快照内容校验失败，已取消操作".to_string());
    }
    save_vault(codex_dir, vault)?;
    Ok(Some(profile))
}

/// Phase 3 helper for `prepare_next_official_login` (called AFTER Codex process has been stopped):
/// Re-verifies snapshot backup, writes clean Official `config.toml`, removes `~/.codex/auth.json`
/// so the next launch of Codex lands directly on the ChatGPT sign-in page, and clears active pointer.
pub fn clear_active_official_for_next_login(
    codex_dir: &Path,
    vault: &mut ProfileVault,
) -> Result<Option<AccountProfile>, String> {
    fs::create_dir_all(codex_dir).map_err(|e| format!("创建配置目录失败: {}", e))?;
    let backed_up = backup_and_verify_active_official_snapshot(codex_dir, vault)?;

    let config_path = codex_dir.join("config.toml");
    let auth_path = codex_dir.join("auth.json");

    let existing_toml = fs::read_to_string(&config_path).ok();
    if config_path.exists() {
        let _ = fs::copy(&config_path, codex_dir.join("config.toml.bak"));
    }

    let official_models = read_official_models_from_cache(codex_dir);
    let clean_official_toml = apply_official_toml(
        existing_toml.as_deref(),
        &vault.managed_provider_ids,
        &official_models,
        None,
    );
    write_atomic(&config_path, clean_official_toml.as_bytes())?;

    if auth_path.exists() {
        fs::remove_file(&auth_path)
            .map_err(|e| format!("清理当前登录态准备登录新账号失败（请先关闭 Codex 再试）: {}", e))?;
    }

    vault.active_profile_id = None;
    save_vault(codex_dir, vault)?;
    Ok(backed_up)
}

// ============================================================================
// Comprehensive Unit Tests (Isolated in Temp Dir — Never Touches Real ~/.codex)
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    fn make_temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "nuviora_v13_test_{}_{}",
            name,
            Local::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn make_fake_jwt(email: &str, plan: &str, acct: &str) -> String {
        let header = URL_SAFE_NO_PAD.encode(r#"{"alg":"RS256","typ":"JWT"}"#);
        let payload = json!({
            "email": email,
            "https://api.openai.com/auth": {
                "chatgpt_plan_type": plan,
                "chatgpt_account_id": acct
            }
        });
        let payload_b64 = URL_SAFE_NO_PAD.encode(payload.to_string());
        format!("{}.{}.fakesig", header, payload_b64)
    }

    fn make_official_auth_json(email: &str, plan: &str, acct: &str, refresh: &str, last_refresh: &str) -> Vec<u8> {
        let id_tok = make_fake_jwt(email, plan, acct);
        serde_json::to_vec_pretty(&json!({
            "auth_mode": "chatgpt",
            "OPENAI_API_KEY": null,
            "tokens": {
                "id_token": id_tok,
                "access_token": "acc_demo_token",
                "refresh_token": refresh,
                "account_id": acct
            },
            "last_refresh": last_refresh
        }))
        .unwrap()
    }

    #[test]
    fn test_synthesize_model_catalog_tier1_tier2_tier3() {
        let dir = make_temp_dir("catalog");
        // Seed a minimal models_cache.json with 1 official model
        fs::write(
            dir.join("models_cache.json"),
            serde_json::to_vec_pretty(&json!({
                "models": [
                    {
                        "slug": "gpt-6.2-sol",
                        "display_name": "GPT-6.2-Sol",
                        "description": "Fast model",
                        "shell_type": "unified_exec",
                        "visibility": "hidden",
                        "supported_in_api": false,
                        "model_messages": { "instructions_template": "OFFICIAL_TEMPLATE" }
                    }
                ]
            }))
            .unwrap(),
        )
        .unwrap();

        let (cat_path, count) = synthesize_model_catalog_in_dir(
            &dir,
            &[
                "gpt-6.2-sol".to_string(),
                "gpt-6.1-sol".to_string(),
                "custom-vendor-model".to_string(),
            ],
            "gpt-6.1-sol",
        )
        .unwrap();

        assert_eq!(count, 3);
        let parsed: Value = serde_json::from_slice(&fs::read(&cat_path).unwrap()).unwrap();
        let arr = parsed["models"].as_array().unwrap();
        assert_eq!(arr.len(), 3);
        // Active model should be priority 1 and visible
        assert_eq!(arr[0]["slug"], "gpt-6.1-sol");
        assert_eq!(arr[0]["visibility"], "list");
        assert_eq!(arr[0]["supported_in_api"], true);
        // Tier 1 exact match preserved official instructions_template & forced visibility=list
        let sol62 = arr.iter().find(|m| m["slug"] == "gpt-6.2-sol").unwrap();
        assert_eq!(sol62["visibility"], "list");
        assert_eq!(sol62["supported_in_api"], true);
        assert_eq!(
            sol62["model_messages"]["instructions_template"],
            "OFFICIAL_TEMPLATE"
        );
        assert!(sol62["experimental_supported_tools"].is_array());
        // models_cache.json untouched!
        assert!(dir.join("models_cache.json").exists());

        // Tier 3 (no models_cache.json at all)
        fs::remove_file(dir.join("models_cache.json")).unwrap();
        let (cat_path2, count2) =
            synthesize_model_catalog_in_dir(&dir, &["my-relay-model".to_string()], "my-relay-model")
                .unwrap();
        assert_eq!(count2, 1);
        let parsed2: Value = serde_json::from_slice(&fs::read(&cat_path2).unwrap()).unwrap();
        assert_eq!(parsed2["models"][0]["slug"], "my-relay-model");
        assert_eq!(parsed2["models"][0]["visibility"], "list");
        assert!(parsed2["models"][0]["experimental_supported_tools"].is_array());
        assert!(parsed2["models"][0]["supported_reasoning_levels"]
            .as_array()
            .unwrap()
            .len()
            >= 4);

        // Auto-heal test: legacy catalog missing experimental_supported_tools gets repaired cleanly
        let legacy = json!({
            "models": [
                {
                    "slug": "gpt-6.1-sol",
                    "display_name": "GPT-6.1-Sol"
                }
            ]
        });
        fs::write(&cat_path2, serde_json::to_vec_pretty(&legacy).unwrap()).unwrap();
        assert!(repair_existing_model_catalog_if_needed(&dir));
        assert!(!repair_existing_model_catalog_if_needed(&dir));
        let healed: Value = serde_json::from_slice(&fs::read(&cat_path2).unwrap()).unwrap();
        assert!(healed["models"][0]["experimental_supported_tools"].is_array());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_relay_toml_removes_broken_model_catalog_url_and_preserves_mcp() {
        let existing = r#"
model = "old"
model_provider = "nuviora"

[model_providers.nuviora]
name = "Nuviora AI"
base_url = "https://api.nuviora.pro/v1"
model_catalog_url = "https://api.nuviora.pro/v1/models"

[mcp_servers.my_db]
command = "npx"
args = ["-y", "demo"]

[projects."C:\\work"]
trust_level = "trusted"
"#;
        let out = apply_relay_toml(
            Some(existing),
            "nuviora",
            "Nuviora AI",
            "https://api.nuviora.pro",
            "sk-unit-test-123",
            "gpt-6.1-sol",
            Path::new("C:\\Users\\Demo\\.codex\\nuviora_model_catalog.json"),
            true,
        );
        assert!(!out.contains("model_catalog_url"));
        assert!(out.contains("model_catalog_json"));
        assert!(out.contains("[mcp_servers.my_db]"));
        assert!(out.contains("[projects.\"C:\\\\work\"]"));
        assert!(out.parse::<DocumentMut>().is_ok());
    }

    #[test]
    fn test_all_six_transitions_and_refreshed_oauth_writeback() {
        let dir = make_temp_dir("six_transitions");

        // Seed existing user config.toml with projects + mcp_servers + official auth A
        fs::write(
            dir.join("config.toml"),
            r#"
model = "gpt-6.2-sol"

[mcp_servers.keep_me]
command = "node"

[projects."E:\\proj"]
trust_level = "trusted"
"#,
        )
        .unwrap();

        let auth_a_v1 = make_official_auth_json(
            "alice@example.com",
            "prolite",
            "acct-A",
            "rt_A_v1",
            "2026-12-05T08:00:00Z",
        );
        fs::write(dir.join("auth.json"), &auth_a_v1).unwrap();

        let mut vault = load_or_migrate_vault(&dir);
        let off_a_id = sync_active_official_snapshot_if_present(&dir, &mut vault, None)
            .unwrap()
            .expect("Official A should auto-enroll");

        assert!(dir.join(INITIAL_AUTH_BACKUP).exists());
        assert_eq!(vault.profiles.len(), 1);
        assert_eq!(
            vault.profiles[0].official.as_ref().unwrap().email_masked,
            "al***@example.com"
        );
        assert_eq!(
            vault.profiles[0].official.as_ref().unwrap().plan_label,
            "Pro Lite"
        );

        // Add Official B directly via simulated Codex login swap
        let auth_b = make_official_auth_json(
            "bob@company.org",
            "plus",
            "acct-B",
            "rt_B_v1",
            "2026-12-05T09:00:00Z",
        );
        fs::write(dir.join("auth.json"), &auth_b).unwrap();
        let off_b_id = sync_active_official_snapshot_if_present(&dir, &mut vault, Some("官方 B · Plus"))
            .unwrap()
            .expect("Official B should auto-enroll");

        // Add Nuviora Relay + 3rd-Party Custom Relay
        let nuv = upsert_relay_profile(
            &mut vault,
            None,
            AccountKind::Nuviora,
            "诺维主力".to_string(),
            None,
            None,
            "https://api.nuviora.pro/v1".to_string(),
            "sk-nuv-test".to_string(),
            "gpt-6.1-sol".to_string(),
            Some(vec!["gpt-6.1-sol".to_string(), "gpt-6.2-astra".to_string()]),
        )
        .unwrap();

        let custom = upsert_relay_profile(
            &mut vault,
            None,
            AccountKind::Custom,
            "自有中转站".to_string(),
            Some("My OpenRouter".to_string()),
            Some("my_relay".to_string()),
            "https://relay.example.com".to_string(),
            "sk-custom-999".to_string(),
            "gpt-6.2-astra-pro".to_string(),
            Some(vec!["gpt-6.2-astra-pro".to_string()]),
        )
        .unwrap();
        save_vault(&dir, &vault).unwrap();

        // Transition 1: Official B -> Official A
        switch_profile_on_disk(&dir, &mut vault, &off_a_id, true, None).unwrap();
        let cur_auth: Value = serde_json::from_slice(&fs::read(dir.join("auth.json")).unwrap()).unwrap();
        assert_eq!(cur_auth["tokens"]["refresh_token"], "rt_A_v1");

        // Simulate Codex refreshing Official A's OAuth token in background!
        let auth_a_v2 = make_official_auth_json(
            "alice@example.com",
            "prolite",
            "acct-A",
            "rt_A_v2_REFRESHED",
            "2026-12-05T10:30:00Z",
        );
        fs::write(dir.join("auth.json"), &auth_a_v2).unwrap();

        // Transition 2: Official A (refreshed!) -> Nuviora Relay
        switch_profile_on_disk(&dir, &mut vault, &nuv.id, true, None).unwrap();
        assert!(!dir.join("auth.json").exists(), "auth.json must be removed in relay mode");
        assert!(dir.join(CATALOG_FILENAME).exists());
        let toml_nuv = fs::read_to_string(dir.join("config.toml")).unwrap();
        assert!(toml_nuv.contains("model_provider = \"nuviora\""));
        assert!(toml_nuv.contains("model_catalog_json"));
        assert!(toml_nuv.contains("[mcp_servers.keep_me]"));

        // Transition 3: Nuviora -> Custom 3rd-Party Relay
        switch_profile_on_disk(&dir, &mut vault, &custom.id, true, None).unwrap();
        let toml_cus = fs::read_to_string(dir.join("config.toml")).unwrap();
        assert!(toml_cus.contains("model_provider = \"my_relay\""));
        assert!(toml_cus.contains("base_url = \"https://relay.example.com/v1\""));

        // Transition 4: Custom Relay -> Official A (MUST restore rt_A_v2_REFRESHED, NOT stale rt_A_v1!)
        switch_profile_on_disk(&dir, &mut vault, &off_a_id, true, None).unwrap();
        let restored_auth: Value =
            serde_json::from_slice(&fs::read(dir.join("auth.json")).unwrap()).unwrap();
        assert_eq!(
            restored_auth["tokens"]["refresh_token"],
            "rt_A_v2_REFRESHED"
        );
        let toml_off = fs::read_to_string(dir.join("config.toml")).unwrap();
        assert!(!toml_off.contains("model_provider ="));
        assert!(!toml_off.contains("model_catalog_json"));
        assert!(!toml_off.contains("[model_providers"));
        assert!(toml_off.contains("[mcp_servers.keep_me]"));
        assert!(toml_off.contains("[projects.\"E:\\\\proj\"]"));

        // Transition 5: Official A -> Official B
        switch_profile_on_disk(&dir, &mut vault, &off_b_id, true, None).unwrap();
        let restored_b: Value =
            serde_json::from_slice(&fs::read(dir.join("auth.json")).unwrap()).unwrap();
        assert_eq!(restored_b["tokens"]["refresh_token"], "rt_B_v1");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_v1_2_legacy_profiles_auto_migration() {
        let dir = make_temp_dir("migrate_v1");
        fs::write(
            dir.join(PROFILES_FILENAME),
            serde_json::to_string_pretty(&json!([
                {
                    "id": "p1",
                    "label": "主力钱包",
                    "base_url": "https://api.nuviora.pro/v1",
                    "api_key": "sk-legacy-1",
                    "model": "gpt-6.1-sol",
                    "updated_at": "2026-12-05 10:00"
                },
                {
                    "id": "p2",
                    "label": "外部节点",
                    "base_url": "https://api.thirdparty.io/v1",
                    "api_key": "sk-legacy-2",
                    "model": "gpt-6.2-astra",
                    "updated_at": "2026-12-05 10:05"
                }
            ]))
            .unwrap(),
        )
        .unwrap();

        let vault = load_or_migrate_vault(&dir);
        assert_eq!(vault.schema_version, 2);
        assert_eq!(vault.profiles.len(), 2);
        assert_eq!(vault.profiles[0].kind, AccountKind::Nuviora);
        assert_eq!(vault.profiles[1].kind, AccountKind::Custom);
        assert!(dir.join(PROFILES_V1_BACKUP).exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_same_masked_email_different_account_id_no_collision() {
        let dir = make_temp_dir("email_collision");
        let mut vault = ProfileVault::default();

        // Account 1: alice@gmail.com (Personal Plus)
        let auth1 = make_official_auth_json(
            "alice@gmail.com",
            "plus",
            "acct-personal-1",
            "rt_personal",
            "2026-12-05T10:00:00Z",
        );
        fs::write(dir.join("auth.json"), &auth1).unwrap();
        let id1 = sync_active_official_snapshot_if_present(&dir, &mut vault, None)
            .unwrap()
            .unwrap();

        // Account 2: alex@gmail.com (masks to identical "al***@gmail.com", different account_id!)
        let auth2 = make_official_auth_json(
            "alex@gmail.com",
            "team",
            "acct-team-2",
            "rt_team",
            "2026-12-05T10:05:00Z",
        );
        fs::write(dir.join("auth.json"), &auth2).unwrap();
        let id2 = sync_active_official_snapshot_if_present(&dir, &mut vault, None)
            .unwrap()
            .unwrap();

        assert_ne!(id1, id2);
        assert_eq!(vault.profiles.len(), 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_official_toml_strips_hijacked_openai_provider_and_non_official_model() {
        let hijacked = r#"
model = "deepseek-r1-custom"
model_provider = "openai"
model_catalog_json = "C:\\fake\\catalog.json"

[model_providers.openai]
name = "Hijacked Relay"
base_url = "https://relay.example.com/v1"
requires_openai_auth = false
experimental_bearer_token = "sk-hijack"

[mcp_servers.keep]
command = "npx"
"#;
        let out = apply_official_toml(Some(hijacked), &[], &[], None);
        assert!(!out.contains("[model_providers"));
        assert!(!out.contains("model_provider ="));
        assert!(!out.contains("model_catalog_json"));
        assert!(out.contains("model = \"gpt-6.2-sol\""));
        assert!(out.contains("[mcp_servers.keep]"));
    }

    #[test]
    fn test_update_account_profile_active_resync_and_collision_guard() {
        let dir = make_temp_dir("update_profile");
        let mut vault = ProfileVault::default();

        let p1 = upsert_relay_profile(
            &mut vault,
            None,
            AccountKind::Nuviora,
            "诺维主号".to_string(),
            None,
            None,
            "https://api.nuviora.pro/v1".to_string(),
            "sk-nuv-111111".to_string(),
            "gpt-6.1-sol".to_string(),
            None,
        )
        .unwrap();
        let p2 = upsert_relay_profile(
            &mut vault,
            None,
            AccountKind::Nuviora,
            "诺维备号".to_string(),
            None,
            None,
            "https://api.nuviora.pro/v1".to_string(),
            "sk-nuv-222222".to_string(),
            "gpt-6.1-sol".to_string(),
            None,
        )
        .unwrap();

        assert_ne!(p1.id, p2.id);
        switch_profile_on_disk(&dir, &mut vault, &p1.id, true, None).unwrap();

        // Pin + rename only -> should NOT resync disk
        let (u1, resync1) = update_account_profile_in_vault(
            &dir,
            &mut vault,
            &p1.id,
            UpdateProfilePatch {
                label: Some("主力大额钱包".to_string()),
                pinned: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(u1.label, "主力大额钱包");
        assert!(u1.pinned);
        assert!(!resync1);

        // Upsert by same key must preserve pinned = true
        let re_upserted = upsert_relay_profile(
            &mut vault,
            Some(p1.id.clone()),
            AccountKind::Nuviora,
            "主力大额钱包".to_string(),
            None,
            None,
            "https://api.nuviora.pro/v1".to_string(),
            "sk-nuv-111111".to_string(),
            "gpt-6.1-sol".to_string(),
            None,
        )
        .unwrap();
        assert!(re_upserted.pinned);

        // Collision guard: changing p1 key to p2's key must fail
        let collision = update_account_profile_in_vault(
            &dir,
            &mut vault,
            &p1.id,
            UpdateProfilePatch {
                api_key: Some("sk-nuv-222222".to_string()),
                ..Default::default()
            },
        );
        assert!(collision.is_err());

        // Changing active profile's api_key + model MUST resync config.toml so no ghost profile appears
        let (u2, resync2) = update_account_profile_in_vault(
            &dir,
            &mut vault,
            &p1.id,
            UpdateProfilePatch {
                api_key: Some("sk-nuv-999999".to_string()),
                model: Some("gpt-6.2-sol".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(resync2);
        assert_eq!(u2.relay.as_ref().unwrap().api_key, "sk-nuv-999999");
        let cfg_raw = fs::read_to_string(dir.join("config.toml")).unwrap();
        assert!(cfg_raw.contains("sk-nuv-999999"));
        assert!(cfg_raw.contains("model = \"gpt-6.2-sol\""));
        ensure_current_config_enrolled(&dir, &mut vault);
        assert_eq!(vault.profiles.len(), 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_update_relay_site_batch_sync_and_nuviora_protection() {
        let dir = make_temp_dir("update_site");
        let mut vault = ProfileVault::default();

        // Protect Nuviora URL
        let nuv_err = update_relay_site_in_vault(
            &dir,
            &mut vault,
            "https://api.nuviora.pro/v1",
            Some("改名".to_string()),
            None,
            None,
        );
        assert!(nuv_err.is_err());

        let c1 = upsert_relay_profile(
            &mut vault,
            None,
            AccountKind::Custom,
            "公司一号Key".to_string(),
            Some("老站点".to_string()),
            None,
            "https://old-relay.example.com/v1".to_string(),
            "sk-c1".to_string(),
            "gpt-6.1-sol".to_string(),
            None,
        )
        .unwrap();
        let c2 = upsert_relay_profile(
            &mut vault,
            None,
            AccountKind::Custom,
            "公司二号Key".to_string(),
            Some("老站点".to_string()),
            None,
            "https://old-relay.example.com".to_string(),
            "sk-c2".to_string(),
            "gpt-6.1-sol".to_string(),
            None,
        )
        .unwrap();
        let old_pid = c1.relay.as_ref().unwrap().provider_id.clone();

        switch_profile_on_disk(&dir, &mut vault, &c1.id, true, None).unwrap();

        let (cnt, resynced) = update_relay_site_in_vault(
            &dir,
            &mut vault,
            "https://old-relay.example.com",
            Some("自建高速站".to_string()),
            Some("https://new-relay.example.com/v1".to_string()),
            Some(true),
        )
        .unwrap();
        assert_eq!(cnt, 2);
        assert!(resynced);
        assert!(vault.managed_provider_ids.contains(&old_pid));

        let updated_c2 = vault.profiles.iter().find(|p| p.id == c2.id).unwrap();
        assert_eq!(updated_c2.relay.as_ref().unwrap().provider_name, "自建高速站");
        assert_eq!(
            updated_c2.relay.as_ref().unwrap().base_url,
            "https://new-relay.example.com/v1"
        );

        let cfg_raw = fs::read_to_string(dir.join("config.toml")).unwrap();
        assert!(cfg_raw.contains("https://new-relay.example.com/v1"));
        assert!(!cfg_raw.contains(&format!("[model_providers.{}]", old_pid)));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_prepare_next_official_login_backup_cancel_restore_and_second_capture() {
        let dir = make_temp_dir("next_official");
        let mut vault = ProfileVault::default();

        // Seed Official Account #1
        let auth1 = make_official_auth_json(
            "first@gmail.com",
            "pro",
            "acct-off-1",
            "rt_first_1",
            "2026-12-06T01:00:00Z",
        );
        fs::write(dir.join("auth.json"), &auth1).unwrap();

        // Prepare login for #2 -> backs up #1, creates initial backup, removes active auth.json
        let backed = clear_active_official_for_next_login(&dir, &mut vault)
            .unwrap()
            .unwrap();
        assert_eq!(backed.kind, AccountKind::Official);
        assert!(dir.join(INITIAL_AUTH_BACKUP).exists());
        assert!(!dir.join("auth.json").exists());
        assert_eq!(vault.active_profile_id, None);

        // Scenario A: user cancels and 1-click restores Account #1!
        switch_profile_on_disk(&dir, &mut vault, &backed.id, true, None).unwrap();
        assert_eq!(fs::read(dir.join("auth.json")).unwrap(), auth1);

        // Scenario B: user prepares again and signs in Official Account #2!
        let _ = clear_active_official_for_next_login(&dir, &mut vault).unwrap();
        let auth2 = make_official_auth_json(
            "second@gmail.com",
            "team",
            "acct-off-2",
            "rt_second_2",
            "2026-12-06T02:00:00Z",
        );
        fs::write(dir.join("auth.json"), &auth2).unwrap();
        let id2 = sync_active_official_snapshot_if_present(&dir, &mut vault, Some("公司 Team 号"))
            .unwrap()
            .unwrap();
        assert_ne!(id2, backed.id);
        assert_eq!(vault.profiles.len(), 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_v1_4_json_deserializes_with_v1_5_defaults() {
        let v14_json = r#"{
            "schema_version": 2,
            "active_profile_id": "nuv_1",
            "managed_provider_ids": ["nuviora"],
            "profiles": [{
                "id": "nuv_1",
                "kind": "nuviora",
                "label": "旧版密钥",
                "updated_at": "2026-12-05 12:00",
                "relay": {
                    "provider_id": "nuviora",
                    "provider_name": "Nuviora AI",
                    "base_url": "https://api.nuviora.pro/v1",
                    "api_key": "sk-old",
                    "model": "gpt-6.1-sol",
                    "cached_models": []
                }
            }]
        }"#;
        let parsed: ProfileVault = serde_json::from_str(v14_json).unwrap();
        assert_eq!(parsed.profiles.len(), 1);
        assert!(!parsed.profiles[0].pinned);
        assert!(parsed.profiles[0].target_clients.is_empty());
        assert!(parsed.client_active_profiles.is_empty());
    }

    #[test]
    fn test_is_nuviora_url_dual_domain_compat() {
        assert_eq!(DEFAULT_BASE_URL, "https://api.nwai.asia/v1");
        assert!(is_nuviora_url("https://api.nwai.asia/v1"));
        assert!(is_nuviora_url("https://API.NWAI.ASIA"));
        assert!(is_nuviora_url("https://api.nuviora.pro/v1"));
        assert!(!is_nuviora_url("https://openrouter.ai/api/v1"));
        assert_eq!(
            sanitize_provider_id(None, "https://api.nwai.asia/v1"),
            "nuviora"
        );
        assert_eq!(
            sanitize_provider_id(None, "https://api.nuviora.pro/v1"),
            "nuviora"
        );
    }
}
