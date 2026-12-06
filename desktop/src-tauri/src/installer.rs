use base64::{engine::general_purpose::STANDARD as BASE64_STD, Engine as _};
use chrono::{Duration as ChronoDuration, Utc};
use futures_util::StreamExt;
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};

#[allow(dead_code)]
pub const MS_STORE_PRODUCT_ID: &str = "9PLM9XGG6VKS";
#[allow(dead_code)]
pub const DEFAULT_CODEX_WU_CATEGORY_ID: &str = "fdf7dba1-a7bc-4592-ad8e-04aa3b974675";
#[allow(dead_code)]
pub const DISPLAY_CATALOG_URL_TEMPLATE: &str =
    "https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds={pid}&market=US&languages=en-us";
#[allow(dead_code)]
pub const FE3_ENDPOINT: &str =
    "https://fe3.delivery.mp.microsoft.com/ClientWebService/client.asmx";
#[allow(dead_code)]
pub const FE3_SECURED_ENDPOINT: &str =
    "https://fe3.delivery.mp.microsoft.com/ClientWebService/client.asmx/secured";
#[allow(dead_code)]
pub const MAC_OFFICIAL_DMG_URL: &str =
    "https://persistent.oaistatic.com/codex-app-prod/Codex.dmg";
#[allow(dead_code)]
pub const DEFAULT_MAC_TEAM_ID: &str = "2DC432GLL2";

const MANIFEST_CN_SERVER_URL: &str =
    "http://39.100.73.101:8087/release-manifest.json";
const MANIFEST_PRIMARY_URL: &str =
    "https://tangchengjiao.github.io/nuviora-hub/release-manifest.json";
const MANIFEST_JSDELIVR_URL: &str =
    "https://cdn.jsdelivr.net/gh/tangchengjiao/nuviora-hub@main/docs/release-manifest.json";

/// Cloud hot-updatable Codex install configuration (zero app rebuild needed if Microsoft/OpenAI changes IDs/URLs!)
#[derive(Clone, Debug)]
pub struct CodexRemoteConfig {
    pub win_product_id: String,
    pub win_wu_category_id: String,
    pub win_allowed_signers: Vec<String>,
    pub mac_dmg_url: String,
    pub mac_team_id: String,
}

impl Default for CodexRemoteConfig {
    fn default() -> Self {
        Self {
            win_product_id: MS_STORE_PRODUCT_ID.to_string(),
            win_wu_category_id: DEFAULT_CODEX_WU_CATEGORY_ID.to_string(),
            win_allowed_signers: vec![
                "50BDFD77-8903-4850-9FFE-6E8522F64D5B".to_string(),
                "OpenAI OpCo, LLC".to_string(),
            ],
            mac_dmg_url: MAC_OFFICIAL_DMG_URL.to_string(),
            mac_team_id: DEFAULT_MAC_TEAM_ID.to_string(),
        }
    }
}

pub fn format_eta_zh(remaining_bytes: u64, speed_mb_s: f64) -> String {
    if remaining_bytes == 0 || speed_mb_s < 0.08 {
        return String::new();
    }
    let rem_mb = remaining_bytes as f64 / (1024.0 * 1024.0);
    let secs = (rem_mb / speed_mb_s).ceil() as u64;
    if secs <= 1 {
        "即将完成".to_string()
    } else if secs < 60 {
        format!("约剩 {} 秒", secs)
    } else {
        let mins = secs / 60;
        let rem_s = secs % 60;
        if rem_s == 0 {
            format!("约剩 {} 分钟", mins)
        } else {
            format!("约剩 {} 分 {} 秒", mins, rem_s)
        }
    }
}

pub async fn fetch_remote_codex_config(my_gen: u64) -> CodexRemoteConfig {
    let mut cfg = CodexRemoteConfig::default();
    let urls = [
        MANIFEST_CN_SERVER_URL,
        MANIFEST_PRIMARY_URL,
        MANIFEST_JSDELIVR_URL,
    ];

    for url in urls {
        if is_gen_cancelled(my_gen) {
            return cfg;
        }
        if let Ok(client) = build_http_client(false, 4, 6) {
            if let Ok(resp) = client.get(url).send().await {
                if resp.status().is_success() {
                    if let Ok(val) = resp.json::<serde_json::Value>().await {
                        if let Some(obj) = val.get("codex_install_config").and_then(|v| v.as_object()) {
                            if let Some(pid) = obj.get("win_product_id").and_then(|v| v.as_str()) {
                                if !pid.trim().is_empty() {
                                    cfg.win_product_id = pid.trim().to_string();
                                }
                            }
                            if let Some(wu) = obj.get("win_wu_category_id").and_then(|v| v.as_str()) {
                                if !wu.trim().is_empty() {
                                    cfg.win_wu_category_id = wu.trim().to_string();
                                }
                            }
                            if let Some(arr) = obj.get("win_allowed_signers").and_then(|v| v.as_array()) {
                                let list: Vec<String> = arr
                                    .iter()
                                    .filter_map(|v| v.as_str())
                                    .map(|s| s.trim().to_string())
                                    .filter(|s| !s.is_empty())
                                    .collect();
                                if !list.is_empty() {
                                    cfg.win_allowed_signers = list;
                                }
                            }
                            if let Some(dmg) = obj.get("mac_dmg_url").and_then(|v| v.as_str()) {
                                if dmg.starts_with("https://") {
                                    cfg.mac_dmg_url = dmg.trim().to_string();
                                }
                            }
                            if let Some(tid) = obj.get("mac_team_id").and_then(|v| v.as_str()) {
                                if !tid.trim().is_empty() && tid.chars().all(|c| c.is_ascii_alphanumeric()) {
                                    cfg.mac_team_id = tid.trim().to_string();
                                }
                            }
                            return cfg;
                        }
                    }
                }
            }
        }
    }
    cfg
}

/// Official Microsoft Root Certificate Authority 2010 (valid until 2035-06-24)
/// Needed by rustls/webpki-roots to strictly verify Microsoft Update FE3 TLS chain
/// (`Microsoft Update Secure Server CA 2.1`) without ever disabling TLS verification!
const MS_ROOT_CA_2010_PEM: &str = r#"-----BEGIN CERTIFICATE-----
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
-----END CERTIFICATE-----"#;

/// Official Microsoft Root Certificate Authority 2011 (valid until 2036-03-23)
const MS_ROOT_CA_2011_PEM: &str = r#"-----BEGIN CERTIFICATE-----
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
-----END CERTIFICATE-----"#;

static ACTIVE_INSTALL_GEN: AtomicU64 = AtomicU64::new(1);
static INSTALL_IN_FLIGHT: AtomicBool = AtomicBool::new(false);

pub struct InstallTaskGuard {
    pub gen: u64,
}

impl Drop for InstallTaskGuard {
    fn drop(&mut self) {
        INSTALL_IN_FLIGHT.store(false, Ordering::SeqCst);
    }
}

pub fn begin_install_task() -> Result<InstallTaskGuard, String> {
    if INSTALL_IN_FLIGHT
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("当前已有安装任务正在运行，请等待完成或先点击取消".to_string());
    }
    let gen = ACTIVE_INSTALL_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    Ok(InstallTaskGuard { gen })
}

pub fn request_cancel_download() {
    ACTIVE_INSTALL_GEN.fetch_add(1, Ordering::SeqCst);
}

pub fn is_gen_cancelled(my_gen: u64) -> bool {
    ACTIVE_INSTALL_GEN.load(Ordering::SeqCst) != my_gen
}

#[allow(dead_code)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fe3UpdateCandidate {
    pub moniker: String,
    pub update_id: String,
    pub revision: String,
    pub version: (u64, u64, u64, u64),
}

#[allow(dead_code)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fe3FileLocation {
    pub url: String,
    pub digest_b64: Option<String>,
}

#[allow(dead_code)]
#[derive(Clone, Debug)]
pub struct ResolvedMsixPackage {
    pub moniker: String,
    pub download_url: String,
    pub expected_sha1_b64: Option<String>,
    pub total_bytes: u64,
}

#[derive(Clone, Debug)]
pub struct DownloadStats {
    pub downloaded: u64,
    pub total: u64,
    pub speed_mb_s: f64,
}

// ============================================================================
// Pure XML / String / Version Helpers (Zero Regex Bloat, 100% Unit-Testable)
// ============================================================================

#[allow(dead_code)]
pub fn html_unescape_basic(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

#[allow(dead_code)]
pub fn extract_tag_value(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{}>", tag);
    let close = format!("</{}>", tag);
    let start = xml.find(&open)? + open.len();
    let rest = &xml[start..];
    let end = rest.find(&close)?;
    Some(rest[..end].trim().to_string())
}

#[allow(dead_code)]
pub fn extract_attr_value(fragment: &str, attr: &str) -> Option<String> {
    let needle = format!("{}=\"", attr);
    let start = fragment.find(&needle)? + needle.len();
    let rest = &fragment[start..];
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

#[allow(dead_code)]
pub fn parse_four_part_version(moniker: &str) -> (u64, u64, u64, u64) {
    // Format: OpenAI.Codex_26.1201.5006.0_x64__2p2nqsd0c76g0
    let parts: Vec<&str> = moniker.split('_').collect();
    if parts.len() >= 2 {
        let nums: Vec<u64> = parts[1]
            .split('.')
            .filter_map(|n| n.parse::<u64>().ok())
            .collect();
        if nums.len() == 4 {
            return (nums[0], nums[1], nums[2], nums[3]);
        }
    }
    (0, 0, 0, 0)
}

#[allow(dead_code)]
pub fn parse_fe3_update_candidates(sync_xml: &str, target_arch_token: &str) -> Vec<Fe3UpdateCandidate> {
    let mut results = Vec::new();
    let mut cursor = sync_xml;
    while let Some(start) = cursor.find("<UpdateInfo>") {
        let after_start = &cursor[start + "<UpdateInfo>".len()..];
        let Some(end) = after_start.find("</UpdateInfo>") else {
            break;
        };
        let block = &after_start[..end];
        cursor = &after_start[end + "</UpdateInfo>".len()..];

        let unesc = html_unescape_basic(block);
        let Some(moniker) = extract_attr_value(&unesc, "PackageMoniker") else {
            continue;
        };
        let lower_mon = moniker.to_lowercase();
        // Strictly match main GUI Codex app (skip PrimaryRuntime / frameworks)
        if !lower_mon.starts_with("openai.codex_") {
            continue;
        }
        if !lower_mon.contains(target_arch_token) {
            continue;
        }
        let Some(update_id) = extract_attr_value(&unesc, "UpdateID") else {
            continue;
        };
        let revision = extract_attr_value(&unesc, "RevisionNumber")
            .unwrap_or_else(|| "1".to_string());
        let version = parse_four_part_version(&moniker);

        results.push(Fe3UpdateCandidate {
            moniker,
            update_id,
            revision,
            version,
        });
    }

    // Sort highest version first
    results.sort_by(|a, b| b.version.cmp(&a.version));
    results
}

#[allow(dead_code)]
pub fn parse_fe3_file_locations(ext_xml: &str) -> Vec<Fe3FileLocation> {
    let unesc = html_unescape_basic(ext_xml);
    let mut locs = Vec::new();
    let mut cursor = unesc.as_str();
    while let Some(start) = cursor.find("<FileLocation>") {
        let after_start = &cursor[start + "<FileLocation>".len()..];
        let Some(end) = after_start.find("</FileLocation>") else {
            break;
        };
        let block = &after_start[..end];
        cursor = &after_start[end + "</FileLocation>".len()..];

        if let Some(url) = extract_tag_value(block, "Url") {
            let digest_b64 = extract_tag_value(block, "FileDigest").filter(|s| !s.is_empty());
            locs.push(Fe3FileLocation { url, digest_b64 });
        }
    }
    locs
}

#[allow(dead_code)]
pub fn safe_trim_utf8_log(buf: &mut String, max_bytes: usize, keep_bytes: usize) {
    if buf.len() <= max_bytes {
        return;
    }
    let mut drain = buf.len().saturating_sub(keep_bytes);
    while drain < buf.len() && !buf.is_char_boundary(drain) {
        drain += 1;
    }
    if drain > 0 && drain <= buf.len() {
        buf.drain(..drain);
    }
}

/// Self-contained FIPS 180-4 SHA-1 streaming hasher (zero external crate dependency)
#[allow(dead_code)]
struct Sha1Hasher {
    state: [u32; 5],
    buf: [u8; 64],
    buf_len: usize,
    total_bits: u64,
}

impl Sha1Hasher {
    fn new() -> Self {
        Self {
            state: [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0],
            buf: [0u8; 64],
            buf_len: 0,
            total_bits: 0,
        }
    }

    fn process_block(state: &mut [u32; 5], block: &[u8; 64]) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                block[i * 4],
                block[i * 4 + 1],
                block[i * 4 + 2],
                block[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = *state;
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDCu32),
                _ => (b ^ c ^ d, 0xCA62C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        state[0] = state[0].wrapping_add(a);
        state[1] = state[1].wrapping_add(b);
        state[2] = state[2].wrapping_add(c);
        state[3] = state[3].wrapping_add(d);
        state[4] = state[4].wrapping_add(e);
    }

    fn update(&mut self, mut data: &[u8]) {
        self.total_bits = self.total_bits.wrapping_add((data.len() as u64) * 8);
        if self.buf_len > 0 {
            let take = (64 - self.buf_len).min(data.len());
            self.buf[self.buf_len..self.buf_len + take].copy_from_slice(&data[..take]);
            self.buf_len += take;
            data = &data[take..];
            if self.buf_len == 64 {
                let block = self.buf;
                Self::process_block(&mut self.state, &block);
                self.buf_len = 0;
            }
        }
        while data.len() >= 64 {
            let block: &[u8; 64] = data[..64].try_into().unwrap();
            Self::process_block(&mut self.state, block);
            data = &data[64..];
        }
        if !data.is_empty() {
            self.buf[..data.len()].copy_from_slice(data);
            self.buf_len = data.len();
        }
    }

    fn finalize(mut self) -> [u8; 20] {
        self.buf[self.buf_len] = 0x80;
        self.buf_len += 1;
        if self.buf_len > 56 {
            for b in &mut self.buf[self.buf_len..64] {
                *b = 0;
            }
            let block = self.buf;
            Self::process_block(&mut self.state, &block);
            self.buf_len = 0;
        }
        for b in &mut self.buf[self.buf_len..56] {
            *b = 0;
        }
        self.buf[56..64].copy_from_slice(&self.total_bits.to_be_bytes());
        let block = self.buf;
        Self::process_block(&mut self.state, &block);

        let mut out = [0u8; 20];
        for (i, &word) in self.state.iter().enumerate() {
            out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
        }
        out
    }
}

#[allow(dead_code)]
pub fn compute_file_sha1_b64(path: &Path) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(|e| format!("打开文件校验失败: {}", e))?;
    let mut hasher = Sha1Hasher::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("读取文件校验失败: {}", e))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Ok(BASE64_STD.encode(digest))
}

pub fn downloads_cache_dir() -> Result<PathBuf, String> {
    let base = dirs::data_local_dir()
        .or_else(dirs::home_dir)
        .ok_or_else(|| "无法定位本地缓存目录".to_string())?;
    let dir = base.join("NuvioraHub").join("downloads");
    fs::create_dir_all(&dir).map_err(|e| format!("创建下载缓存目录失败: {}", e))?;
    Ok(dir)
}

// ============================================================================
// HTTP Clients (Direct No-Proxy Primary for China Edge CDN + Proxy Fallback)
// ============================================================================

fn build_http_client(no_proxy: bool, connect_secs: u64, total_secs: u64) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(connect_secs))
        .timeout(Duration::from_secs(total_secs))
        .http1_only()
        .user_agent("Nuviora-Hub/1.4.0");
    if let Ok(c2010) = reqwest::Certificate::from_pem(MS_ROOT_CA_2010_PEM.as_bytes()) {
        builder = builder.add_root_certificate(c2010);
    }
    if let Ok(c2011) = reqwest::Certificate::from_pem(MS_ROOT_CA_2011_PEM.as_bytes()) {
        builder = builder.add_root_certificate(c2011);
    }
    if no_proxy {
        builder = builder.no_proxy();
    }
    builder
        .build()
        .map_err(|e| format!("初始化网络客户端失败: {}", e))
}

#[allow(dead_code)]
async fn post_soap_with_retry(url: &str, body: &str, my_gen: u64) -> Result<String, String> {
    // Try direct connection first (Microsoft WU/FE3 is directly reachable in China and avoids dead proxies),
    // then fall back to system proxy if direct fails.
    let clients = [
        build_http_client(true, 12, 25)?,
        build_http_client(false, 12, 25)?,
    ];

    let mut last_err = String::from("微软分发接口连接失败");
    for (c_idx, client) in clients.iter().enumerate() {
        let max_attempts = if c_idx == 0 { 3 } else { 2 };
        for attempt in 0..max_attempts {
            if is_gen_cancelled(my_gen) {
                return Err("已取消下载".to_string());
            }
            let resp = client
                .post(url)
                .header("Content-Type", "application/soap+xml; charset=utf-8")
                .header("Connection", "close")
                .body(body.to_string())
                .send()
                .await;

            if is_gen_cancelled(my_gen) {
                return Err("已取消下载".to_string());
            }

            match resp {
                Ok(r) if r.status().is_success() => match r.text().await {
                    Ok(txt) if !txt.is_empty() => return Ok(txt),
                    Ok(_) => last_err = "微软接口返回空内容".to_string(),
                    Err(e) => last_err = format!("读取响应失败: {}", e),
                },
                Ok(r) => {
                    last_err = format!("微软接口返回 HTTP {}", r.status().as_u16());
                }
                Err(e) => {
                    last_err = format!("连接微软接口失败: {}", e);
                }
            }
            if attempt + 1 < max_attempts {
                tokio::time::sleep(Duration::from_millis(600)).await;
            }
        }
    }
    Err(last_err)
}

#[allow(dead_code)]
async fn resolve_wu_category_id(my_gen: u64, cfg: &CodexRemoteConfig) -> String {
    let url = DISPLAY_CATALOG_URL_TEMPLATE.replace("{pid}", &cfg.win_product_id);
    for no_proxy in [true, false] {
        if is_gen_cancelled(my_gen) {
            break;
        }
        if let Ok(client) = build_http_client(no_proxy, 6, 10) {
            if let Ok(resp) = client.get(&url).send().await {
                if resp.status().is_success() {
                    if let Ok(val) = resp.json::<serde_json::Value>().await {
                        if let Some(cat) = val
                            .pointer("/Products/0/DisplaySkuAvailabilities/0/Sku/Properties/FulfillmentData/WuCategoryId")
                            .and_then(|v| v.as_str())
                        {
                            if !cat.trim().is_empty() {
                                return cat.trim().to_string();
                            }
                        }
                    }
                }
            }
        }
    }
    cfg.win_wu_category_id.clone()
}

#[allow(dead_code)]
pub async fn resolve_microsoft_codex_msix(
    my_gen: u64,
    cfg: &CodexRemoteConfig,
) -> Result<ResolvedMsixPackage, String> {
    if is_gen_cancelled(my_gen) {
        return Err("已取消下载".to_string());
    }
    let wu_cat = resolve_wu_category_id(my_gen, cfg).await;
    let now = Utc::now();
    let created = now.format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let expires = (now + ChronoDuration::hours(24))
        .format("%Y-%m-%dT%H:%M:%SZ")
        .to_string();

    let is_arm64 = cfg!(target_arch = "aarch64");
    let os_arch = if is_arm64 { "ARM64" } else { "AMD64" };
    let arch_token = if is_arm64 { "_arm64_" } else { "_x64_" };

    // Step 1: FE3 GetCookie
    let cookie_soap = format!(
        r#"<s:Envelope xmlns:a="http://www.w3.org/2005/08/addressing" xmlns:s="http://www.w3.org/2003/05/soap-envelope">
<s:Header>
  <a:Action s:mustUnderstand="1">http://www.microsoft.com/SoftwareDistribution/Server/ClientWebService/GetCookie</a:Action>
  <a:MessageID>urn:uuid:5754a03d-d8d5-489f-b24d-efc31b3fd32d</a:MessageID>
  <a:To s:mustUnderstand="1">{fe3}</a:To>
  <o:Security s:mustUnderstand="1" xmlns:o="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
    <Timestamp xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">
      <Created>{created}</Created><Expires>{expires}</Expires>
    </Timestamp>
    <wuws:WindowsUpdateTicketsToken wsu:id="ClientMSA" xmlns:wsu="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd" xmlns:wuws="http://schemas.microsoft.com/msus/2014/10/WindowsUpdateAuthorization">
      <TicketType Name="MSA" Version="1.0" Policy="MBI_SSL"><user/></TicketType>
    </wuws:WindowsUpdateTicketsToken>
  </o:Security>
</s:Header>
<s:Body>
  <GetCookie xmlns="http://www.microsoft.com/SoftwareDistribution/Server/ClientWebService">
    <oldCookie><Expiration>{created}</Expiration></oldCookie>
    <lastChange>{created}</lastChange>
    <currentTime>{created}</currentTime>
    <protocolVersion>1.81</protocolVersion>
  </GetCookie>
</s:Body>
</s:Envelope>"#,
        fe3 = FE3_ENDPOINT,
        created = created,
        expires = expires
    );

    let cookie_xml = post_soap_with_retry(FE3_ENDPOINT, &cookie_soap, my_gen).await?;
    let encrypted_data = extract_tag_value(&cookie_xml, "EncryptedData")
        .ok_or_else(|| "微软分发握手未返回有效会话凭证".to_string())?;
    let cookie_exp = extract_tag_value(&cookie_xml, "Expiration").unwrap_or_else(|| expires.clone());

    // Step 2: FE3 SyncUpdates
    let sync_soap = format!(
        r#"<s:Envelope xmlns:a="http://www.w3.org/2005/08/addressing" xmlns:s="http://www.w3.org/2003/05/soap-envelope">
<s:Header>
  <a:Action s:mustUnderstand="1">http://www.microsoft.com/SoftwareDistribution/Server/ClientWebService/SyncUpdates</a:Action>
  <a:MessageID>urn:uuid:5754a03d-d8d5-489f-b24d-efc31b3fd32e</a:MessageID>
  <a:To s:mustUnderstand="1">{fe3}</a:To>
  <o:Security s:mustUnderstand="1" xmlns:o="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
    <Timestamp xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">
      <Created>{created}</Created><Expires>{expires}</Expires>
    </Timestamp>
    <wuws:WindowsUpdateTicketsToken wsu:id="ClientMSA" xmlns:wsu="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd" xmlns:wuws="http://schemas.microsoft.com/msus/2014/10/WindowsUpdateAuthorization">
      <TicketType Name="MSA" Version="1.0" Policy="MBI_SSL"><user/></TicketType>
    </wuws:WindowsUpdateTicketsToken>
  </o:Security>
</s:Header>
<s:Body>
  <SyncUpdates xmlns="http://www.microsoft.com/SoftwareDistribution/Server/ClientWebService">
    <cookie><Expiration>{cookie_exp}</Expiration><EncryptedData>{encrypted_data}</EncryptedData></cookie>
    <parameters>
      <ExpressQuery>false</ExpressQuery>
      <InstalledNonLeafUpdateIDs>
        <int>1</int><int>2</int><int>3</int><int>11</int><int>19</int><int>2359974</int><int>5169044</int><int>8788830</int>
        <int>23110993</int><int>23110994</int><int>59830006</int><int>59830007</int><int>59830008</int>
        <int>60484010</int><int>62450018</int><int>62450019</int><int>62450020</int>
        <int>98959022</int><int>98959023</int><int>98959024</int><int>98959025</int><int>98959026</int>
        <int>129905029</int><int>130040030</int><int>130040031</int><int>130040032</int><int>130040033</int>
        <int>138372035</int><int>138372036</int><int>139536037</int>
        <int>158941041</int><int>158941042</int><int>158941043</int><int>158941044</int>
      </InstalledNonLeafUpdateIDs>
      <SkipSoftwareSync>false</SkipSoftwareSync>
      <NeedTwoGroupOutOfScopeUpdates>true</NeedTwoGroupOutOfScopeUpdates>
      <FilterAppCategoryIds><CategoryIdentifier><Id>{wu_cat}</Id></CategoryIdentifier></FilterAppCategoryIds>
      <TreatAppCategoryIdsAsInstalled>true</TreatAppCategoryIdsAsInstalled>
      <AlsoPerformRegularSync>false</AlsoPerformRegularSync>
      <ComputerSpec/>
      <ExtendedUpdateInfoParameters>
        <XmlUpdateFragmentTypes><XmlUpdateFragmentType>Extended</XmlUpdateFragmentType></XmlUpdateFragmentTypes>
        <Locales><string>en-US</string></Locales>
      </ExtendedUpdateInfoParameters>
      <ClientPreferredLanguages><string>en-US</string></ClientPreferredLanguages>
      <ProductsParameters>
        <SyncCurrentVersionOnly>false</SyncCurrentVersionOnly>
        <DeviceAttributes>E:BranchReadinessLevel=CBB&amp;CurrentBranch=rs4_release&amp;FlightRing=Retail&amp;InstallLanguage=en-US&amp;OSUILocale=en-US&amp;InstallationType=Client&amp;OSSkuId=48&amp;App=WU&amp;AppVer=10.0.17134.471&amp;OSArchitecture={os_arch}&amp;UpdateManagementGroup=2&amp;DefaultUserRegion=244&amp;WuClientProtocolVersion=1.81&amp;OSVersion=10.0.22621.1&amp;DeviceFamily=Windows.Desktop</DeviceAttributes>
        <CallerAttributes>E:Interactive=1&amp;IsSeeker=1&amp;Acquisition=1&amp;SheddingConfirmation=1&amp;WuClientProtocolVersion=1.81</CallerAttributes>
        <Products/>
      </ProductsParameters>
    </parameters>
  </SyncUpdates>
</s:Body>
</s:Envelope>"#,
        fe3 = FE3_ENDPOINT,
        created = created,
        expires = expires,
        cookie_exp = cookie_exp,
        encrypted_data = encrypted_data,
        wu_cat = wu_cat,
        os_arch = os_arch
    );

    let sync_xml = post_soap_with_retry(FE3_ENDPOINT, &sync_soap, my_gen).await?;
    let candidates = parse_fe3_update_candidates(&sync_xml, arch_token);
    let best = candidates
        .first()
        .ok_or_else(|| "未能从微软分发目录匹配到适配当前架构的 Codex 安装包".to_string())?;

    // Step 3: FE3 GetExtendedUpdateInfo2
    let ext_soap = format!(
        r#"<s:Envelope xmlns:a="http://www.w3.org/2005/08/addressing" xmlns:s="http://www.w3.org/2003/05/soap-envelope">
<s:Header>
  <a:Action s:mustUnderstand="1">http://www.microsoft.com/SoftwareDistribution/Server/ClientWebService/GetExtendedUpdateInfo2</a:Action>
  <a:MessageID>urn:uuid:5754a03d-d8d5-489f-b24d-efc31b3fd32f</a:MessageID>
  <a:To s:mustUnderstand="1">{sec}</a:To>
  <o:Security s:mustUnderstand="1" xmlns:o="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
    <Timestamp xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">
      <Created>{created}</Created><Expires>{expires}</Expires>
    </Timestamp>
    <wuws:WindowsUpdateTicketsToken wsu:id="ClientMSA" xmlns:wsu="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd" xmlns:wuws="http://schemas.microsoft.com/msus/2014/10/WindowsUpdateAuthorization">
      <TicketType Name="MSA" Version="1.0" Policy="MBI_SSL"><user/></TicketType>
    </wuws:WindowsUpdateTicketsToken>
  </o:Security>
</s:Header>
<s:Body>
  <GetExtendedUpdateInfo2 xmlns="http://www.microsoft.com/SoftwareDistribution/Server/ClientWebService">
    <updateIDs><UpdateIdentity><UpdateID>{uid}</UpdateID><RevisionNumber>{rev}</RevisionNumber></UpdateIdentity></updateIDs>
    <infoTypes><XmlUpdateFragmentType>FileUrl</XmlUpdateFragmentType><XmlUpdateFragmentType>FileDecryption</XmlUpdateFragmentType></infoTypes>
    <deviceAttributes>E:BranchReadinessLevel=CBB&amp;FlightRing=Retail&amp;OSArchitecture={os_arch}&amp;OSVersion=10.0.22621.1&amp;DeviceFamily=Windows.Desktop</deviceAttributes>
  </GetExtendedUpdateInfo2>
</s:Body>
</s:Envelope>"#,
        sec = FE3_SECURED_ENDPOINT,
        created = created,
        expires = expires,
        uid = best.update_id,
        rev = best.revision,
        os_arch = os_arch
    );

    let ext_xml = post_soap_with_retry(FE3_SECURED_ENDPOINT, &ext_soap, my_gen).await?;
    let locs = parse_fe3_file_locations(&ext_xml);
    if locs.is_empty() {
        return Err("微软分发接口未返回有效下载地址".to_string());
    }

    // Probe HEAD on each dl.delivery.mp.microsoft.com candidate to strictly pick the main MSIX (>10MB),
    // skipping the small ~0.82MB BlockMap file!
    let head_client = build_http_client(true, 10, 15)?;
    let fallback_head_client = build_http_client(false, 10, 15)?;
    let mut best_loc: Option<(Fe3FileLocation, u64)> = None;

    for loc in locs {
        if is_gen_cancelled(my_gen) {
            return Err("已取消下载".to_string());
        }
        let lower = loc.url.to_lowercase();
        if !lower.contains("dl.delivery.mp.microsoft.com") {
            continue;
        }
        let head_res = match head_client.head(&loc.url).send().await {
            Ok(r) if r.status().is_success() => Ok(r),
            _ => fallback_head_client.head(&loc.url).send().await,
        };
        if let Ok(hr) = head_res {
            let sz = hr
                .headers()
                .get(reqwest::header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.trim().parse::<u64>().ok())
                .or_else(|| hr.content_length())
                .unwrap_or(0);
            if sz > 10 * 1024 * 1024 {
                if best_loc.as_ref().map(|(_, cur)| sz > *cur).unwrap_or(true) {
                    best_loc = Some((loc, sz));
                }
            }
        }
    }

    let (chosen, total_bytes) = best_loc
        .ok_or_else(|| "未能在微软 CDN 中找到主安装包文件（可能当前网络拦截了 Windows Update 域名）".to_string())?;

    Ok(ResolvedMsixPackage {
        moniker: best.moniker.clone(),
        download_url: chosen.url,
        expected_sha1_b64: chosen.digest_b64,
        total_bytes,
    })
}

// ============================================================================
// Resumable Streaming Downloader (Supports Range Resume, 5 Retries, Speed, Cancel)
// ============================================================================

fn finalize_part_to_dest(part_path: &Path, dest_path: &Path) -> Result<(), String> {
    if dest_path.exists() {
        let _ = fs::remove_file(dest_path);
    }
    fs::rename(part_path, dest_path).map_err(|e| format!("完成安装包落盘失败: {}", e))
}

pub async fn download_file_resumable<F>(
    url: &str,
    dest_path: &Path,
    expected_total: Option<u64>,
    prefer_direct: bool,
    my_gen: u64,
    mut on_progress: F,
) -> Result<PathBuf, String>
where
    F: FnMut(DownloadStats),
{
    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建下载目录失败: {}", e))?;
    }

    let part_path = dest_path.with_extension(format!(
        "{}.part",
        dest_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("bin")
    ));

    let client_direct = build_http_client(true, 18, 900)?;
    let client_proxy = build_http_client(false, 18, 900)?;

    let mut total_size = expected_total.unwrap_or(0);
    let mut last_err = String::from("下载中断");

    for attempt in 0..5 {
        if is_gen_cancelled(my_gen) {
            return Err("已取消下载".to_string());
        }

        let mut downloaded = fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
        if total_size > 0 && downloaded > total_size {
            let _ = fs::remove_file(&part_path);
            downloaded = 0;
        }
        if total_size > 0 && downloaded == total_size {
            finalize_part_to_dest(&part_path, dest_path)?;
            return Ok(dest_path.to_path_buf());
        }

        // First 3 attempts use preferred route (direct for Microsoft China CDN),
        // last 2 attempts fall back to opposite route (e.g. system proxy).
        let use_direct = if attempt < 3 {
            prefer_direct
        } else {
            !prefer_direct
        };
        let client = if use_direct {
            &client_direct
        } else {
            &client_proxy
        };

        let mut req = client.get(url);
        if downloaded > 0 {
            req = req.header("Range", format!("bytes={}-", downloaded));
        }

        let resp = match req.send().await {
            Ok(r) => r,
            Err(e) => {
                if is_gen_cancelled(my_gen) {
                    return Err("已取消下载".to_string());
                }
                last_err = format!("网络连接异常: {}", e);
                tokio::time::sleep(Duration::from_millis(800)).await;
                continue;
            }
        };

        if is_gen_cancelled(my_gen) {
            return Err("已取消下载".to_string());
        }

        let status = resp.status();
        if status.as_u16() == 416 {
            // Check Content-Range: bytes */<total> to see if file is actually already complete,
            // otherwise remove stale .part and restart cleanly from byte 0 (prevents 416 deadlock!)
            let remote_total = resp
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.split('/').nth(1))
                .and_then(|n| n.trim().parse::<u64>().ok())
                .unwrap_or(total_size);
            if remote_total > 0 && downloaded == remote_total {
                finalize_part_to_dest(&part_path, dest_path)?;
                return Ok(dest_path.to_path_buf());
            }
            let _ = fs::remove_file(&part_path);
            last_err = "断点缓存已失效，正在重新从头下载".to_string();
            continue;
        }
        if !status.is_success() {
            last_err = format!("下载源返回 HTTP {}", status.as_u16());
            tokio::time::sleep(Duration::from_millis(800)).await;
            continue;
        }

        let is_partial = status.as_u16() == 206;
        if is_partial {
            // Strictly verify Content-Range starts at our requested offset `bytes <downloaded>-`!
            let cr_str = resp
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("");
            let expected_prefix = format!("bytes {}-", downloaded);
            if !cr_str.starts_with(&expected_prefix) {
                let _ = fs::remove_file(&part_path);
                last_err = "服务器返回的断点偏移异常，正在从头重试".to_string();
                continue;
            }
            if total_size == 0 {
                if let Some(total_str) = cr_str.split('/').nth(1) {
                    if let Ok(parsed) = total_str.trim().parse::<u64>() {
                        total_size = parsed;
                    }
                }
            }
        } else {
            // Server ignored Range and sent full 200 OK -> start fresh
            downloaded = 0;
            if let Some(cl) = resp
                .headers()
                .get(reqwest::header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.trim().parse::<u64>().ok())
                .or_else(|| resp.content_length())
            {
                total_size = cl;
            }
        }

        let mut file = OpenOptions::new()
            .create(true)
            .write(true)
            .append(is_partial && downloaded > 0)
            .truncate(!(is_partial && downloaded > 0))
            .open(&part_path)
            .map_err(|e| format!("打开本地缓存文件失败: {}", e))?;

        let mut stream = resp.bytes_stream();
        let mut last_tick = Instant::now();
        let mut bytes_since_tick: u64 = 0;
        let mut smooth_speed = 0.0_f64;
        let mut stream_ok = true;

        while let Some(chunk_res) = stream.next().await {
            if is_gen_cancelled(my_gen) {
                return Err("已取消下载".to_string());
            }
            match chunk_res {
                Ok(chunk) => {
                    file.write_all(&chunk)
                        .map_err(|e| format!("写入本地文件失败: {}", e))?;
                    let len = chunk.len() as u64;
                    downloaded += len;
                    bytes_since_tick += len;

                    let elapsed = last_tick.elapsed();
                    if elapsed >= Duration::from_millis(350) {
                        let inst_speed = (bytes_since_tick as f64 / (1024.0 * 1024.0))
                            / elapsed.as_secs_f64().max(0.001);
                        smooth_speed = if smooth_speed <= 0.0 {
                            inst_speed
                        } else {
                            smooth_speed * 0.65 + inst_speed * 0.35
                        };
                        on_progress(DownloadStats {
                            downloaded,
                            total: total_size,
                            speed_mb_s: smooth_speed,
                        });
                        last_tick = Instant::now();
                        bytes_since_tick = 0;
                    }
                }
                Err(e) => {
                    last_err = format!("下载流中断，正在自动断点续传: {}", e);
                    stream_ok = false;
                    break;
                }
            }
        }
        let _ = file.flush();
        drop(file);

        if stream_ok && (total_size == 0 || downloaded >= total_size) {
            on_progress(DownloadStats {
                downloaded,
                total: if total_size > 0 { total_size } else { downloaded },
                speed_mb_s: smooth_speed,
            });
            finalize_part_to_dest(&part_path, dest_path)?;
            return Ok(dest_path.to_path_buf());
        }

        tokio::time::sleep(Duration::from_millis(900)).await;
    }

    Err(format!("下载未能完成（已保留已下进度，可点击重试续传）：{}", last_err))
}

// ============================================================================
// Unit Tests
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_fe3_update_candidates_picks_highest_non_runtime() {
        let sample = r#"
<UpdateInfo><ID>1</ID><Xml>&lt;UpdateIdentity UpdateID="old-id" RevisionNumber="1" /&gt;&lt;AppxPackageMetadata PackageMoniker="OpenAI.Codex_26.1120.1000.0_x64__2p2nqsd0c76g0" /&gt;</Xml></UpdateInfo>
<UpdateInfo><ID>2</ID><Xml>&lt;UpdateIdentity UpdateID="rt-id" RevisionNumber="1" /&gt;&lt;AppxPackageMetadata PackageMoniker="OpenAI.CodexPrimaryRuntime_26.1205.9999.0_x64__2p2nqsd0c76g0" /&gt;</Xml></UpdateInfo>
<UpdateInfo><ID>3</ID><Xml>&lt;UpdateIdentity UpdateID="new-id" RevisionNumber="2" /&gt;&lt;AppxPackageMetadata PackageMoniker="OpenAI.Codex_26.1201.5006.0_x64__2p2nqsd0c76g0" /&gt;</Xml></UpdateInfo>
<UpdateInfo><ID>4</ID><Xml>&lt;UpdateIdentity UpdateID="arm-id" RevisionNumber="1" /&gt;&lt;AppxPackageMetadata PackageMoniker="OpenAI.Codex_26.1209.1000.0_arm64__2p2nqsd0c76g0" /&gt;</Xml></UpdateInfo>
"#;
        let list = parse_fe3_update_candidates(sample, "_x64_");
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].update_id, "new-id");
        assert_eq!(list[0].revision, "2");
        assert_eq!(list[0].version, (26, 1201, 5006, 0));
    }

    #[test]
    fn test_parse_fe3_file_locations_extracts_url_and_digest() {
        let xml = r#"
<FileLocations>
  <FileLocation>
    <FileDigest>c7tZp7FsL84xQ0KmpebusUfa4/I=</FileDigest>
    <Url>http://tlu.dl.delivery.mp.microsoft.com/filestreamingservice/files/abc?P1=1&amp;P2=404</Url>
  </FileLocation>
  <FileLocation>
    <FileDigest>blockmap-digest</FileDigest>
    <Url>http://dl.delivery.mp.microsoft.com/filestreamingservice/files/bm</Url>
  </FileLocation>
</FileLocations>
"#;
        let locs = parse_fe3_file_locations(xml);
        assert_eq!(locs.len(), 2);
        assert_eq!(locs[0].digest_b64.as_deref(), Some("c7tZp7FsL84xQ0KmpebusUfa4/I="));
        assert!(locs[0].url.contains("P1=1&P2=404"));
    }

    #[test]
    fn test_safe_trim_utf8_log_never_panics_on_chinese() {
        let mut s = "正在下载微软官方正版安装包...".repeat(1000);
        safe_trim_utf8_log(&mut s, 16384, 8192);
        assert!(s.len() <= 8192);
        assert!(std::str::from_utf8(s.as_bytes()).is_ok());
    }

    #[test]
    fn test_compute_file_sha1_b64_nist_vectors() {
        // NIST FIPS 180-4 test vector: SHA1("abc") = a9993e364706816aba3e25717850c26c9cd0d89d -> "qZk+NkcGgWq6PiVxeFDCbJzQ2J0="
        let tmp = std::env::temp_dir().join("nuviora_sha1_test.bin");
        fs::write(&tmp, b"abc").unwrap();
        let b64 = compute_file_sha1_b64(&tmp).unwrap();
        let _ = fs::remove_file(&tmp);
        assert_eq!(b64, "qZk+NkcGgWq6PiVxeFDCbJzQ2J0=");

        // Empty string SHA1("") = da39a3ee5e6b4b0d3255bfef95601890afd80709 -> "2jmj7l5rSw0yVb/vlWAYkK/YBwk="
        let tmp_empty = std::env::temp_dir().join("nuviora_sha1_empty.bin");
        fs::write(&tmp_empty, b"").unwrap();
        let b64_empty = compute_file_sha1_b64(&tmp_empty).unwrap();
        let _ = fs::remove_file(&tmp_empty);
        assert_eq!(b64_empty, "2jmj7l5rSw0yVb/vlWAYkK/YBwk=");
    }

    #[test]
    fn test_format_eta_zh() {
        assert_eq!(format_eta_zh(100 * 1024 * 1024, 10.0), "约剩 10 秒");
        assert_eq!(format_eta_zh(750 * 1024 * 1024, 10.0), "约剩 1 分 15 秒");
        assert_eq!(format_eta_zh(100 * 1024 * 1024, 0.0), "");
    }

    #[tokio::test]
    #[ignore]
    async fn test_live_fe3_resolve_no_proxy() {
        let guard = begin_install_task().unwrap();
        let cfg = CodexRemoteConfig::default();
        let pkg = resolve_microsoft_codex_msix(guard.gen, &cfg)
            .await
            .expect("Live FE3 resolve must succeed without proxy");
        println!(
            "LIVE RUST FE3 OK! moniker={} size_mb={:.1} sha1={:?} url_prefix={}",
            pkg.moniker,
            pkg.total_bytes as f64 / 1048576.0,
            pkg.expected_sha1_b64,
            &pkg.download_url[..pkg.download_url.len().min(72)]
        );
        assert!(pkg.moniker.starts_with("OpenAI.Codex_"));
        assert!(pkg.total_bytes > 100 * 1024 * 1024);
        assert!(pkg.expected_sha1_b64.is_some());
    }
}
