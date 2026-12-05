use chrono::Local;
#[cfg(target_os = "macos")]
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
#[cfg(target_os = "macos")]
use std::path::Path;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const DEFAULT_BASE_URL: &str = "https://api.nuviora.pro/v1";
const DEFAULT_MODEL: &str = "gpt-6.1-sol";
#[cfg(target_os = "windows")]
const MS_STORE_PRODUCT_ID: &str = "9PLM9XGG6VKS";
#[cfg(target_os = "macos")]
const MAC_OFFICIAL_DMG_URL: &str = "https://persistent.oaistatic.com/codex-app-prod/Codex.dmg";
const GITHUB_REPO: &str = "tangchengjiao/anuo-ai-toolbox";

const EMBEDDED_CATALOG_JSON: &str = include_str!("../../../catalog/skills.json");
const EMBEDDED_SKILL_ECOMMERCE: &str =
    include_str!("../../../catalog/skills/ecommerce-product-studio/SKILL.md");
const EMBEDDED_SKILL_VIRAL: &str =
    include_str!("../../../catalog/skills/viral-content-repurposer/SKILL.md");
const EMBEDDED_SKILL_DOCTOR: &str =
    include_str!("../../../catalog/skills/social-account-doctor/SKILL.md");
const EMBEDDED_SKILL_OFFICE: &str =
    include_str!("../../../catalog/skills/daily-office-copilot/SKILL.md");

fn silent_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn codex_home_dir() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or_else(|| "无法获取当前用户主目录".to_string())?;
    Ok(home.join(".codex"))
}

fn codex_skills_dir() -> Result<PathBuf, String> {
    Ok(codex_home_dir()?.join("skills"))
}

fn normalize_base_url(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return DEFAULT_BASE_URL.to_string();
    }
    if trimmed.ends_with("/v1") {
        trimmed.to_string()
    } else {
        format!("{}/v1", trimmed)
    }
}

#[derive(Serialize)]
struct SystemInfo {
    os: String,
    app_version: String,
    config_path: String,
    skills_dir: String,
    default_base_url: String,
}

#[derive(Serialize, Clone)]
struct CodexDetectResult {
    installed: bool,
    app_name: Option<String>,
    version: Option<String>,
    winget_available: bool,
}

#[derive(Serialize, Clone)]
struct InstallProgressEvent {
    stage: String,
    percent: u8,
    message: String,
    done: bool,
    success: bool,
    fallback_needed: bool,
}

#[derive(Serialize)]
struct ExistingConfig {
    exists: bool,
    base_url: String,
    api_key: String,
    model: String,
    enable_features: bool,
}

#[derive(Serialize)]
struct VerifyResult {
    ok: bool,
    models: Vec<String>,
    balance_text: Option<String>,
    usage_summary: Option<String>,
    error: Option<String>,
}

#[derive(Serialize)]
struct ApplyResult {
    ok: bool,
    config_path: String,
    launched: bool,
    message: String,
}

#[derive(Serialize, Deserialize, Clone)]
struct SkillCatalogFile {
    version: String,
    updated_at: String,
    skills: Vec<SkillRawItem>,
}

#[derive(Serialize, Deserialize, Clone)]
struct SkillRawItem {
    id: String,
    name: String,
    category: String,
    badge: String,
    summary: String,
    prompt_example: String,
    author: String,
    file_path: String,
}

#[derive(Serialize, Clone)]
struct SkillItemView {
    id: String,
    name: String,
    category: String,
    badge: String,
    summary: String,
    prompt_example: String,
    author: String,
    file_path: String,
    installed: bool,
}

#[derive(Serialize)]
struct SkillCatalogResponse {
    source: String,
    updated_at: String,
    skills: Vec<SkillItemView>,
}

#[derive(Serialize)]
struct ToolboxUpdateInfo {
    has_update: bool,
    current_version: String,
    latest_version: Option<String>,
    release_url: String,
}

#[tauri::command]
fn get_system_info() -> Result<SystemInfo, String> {
    let os = if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    };
    let cfg_path = codex_home_dir()?.join("config.toml");
    let skills_dir = codex_skills_dir()?;
    Ok(SystemInfo {
        os: os.to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        config_path: cfg_path.to_string_lossy().to_string(),
        skills_dir: skills_dir.to_string_lossy().to_string(),
        default_base_url: DEFAULT_BASE_URL.to_string(),
    })
}

fn detect_codex_sync() -> CodexDetectResult {
    #[cfg(target_os = "windows")]
    {
        let winget_available = silent_command("winget")
            .arg("--version")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false);

        let ps_script = r#"
$pkg = Get-AppxPackage -Name "*OpenAI.Codex*" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $pkg) {
    $pkg = Get-AppxPackage -Name "*OpenAI.ChatGPT*" -ErrorAction SilentlyContinue | Select-Object -First 1
}
if ($pkg) {
    Write-Output ($pkg.Name + "|" + $pkg.Version)
}
"#;
        let output = silent_command("powershell.exe")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                ps_script,
            ])
            .output();

        if let Ok(out) = output {
            let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !text.is_empty() {
                let mut parts = text.split('|');
                let name = parts.next().map(|s| s.trim().to_string());
                let ver = parts.next().map(|s| s.trim().to_string());
                return CodexDetectResult {
                    installed: true,
                    app_name: name,
                    version: ver,
                    winget_available,
                };
            }
        }

        CodexDetectResult {
            installed: false,
            app_name: None,
            version: None,
            winget_available,
        }
    }

    #[cfg(target_os = "macos")]
    {
        let candidates = [
            ("/Applications/Codex.app", "Codex"),
            ("/Applications/ChatGPT.app", "ChatGPT"),
        ];
        for (app_path, label) in candidates {
            let p = Path::new(app_path);
            if p.exists() {
                let plist = p.join("Contents/Info.plist");
                let version = silent_command("defaults")
                    .args(["read", &plist.to_string_lossy(), "CFBundleShortVersionString"])
                    .output()
                    .ok()
                    .and_then(|o| {
                        let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
                        if s.is_empty() {
                            None
                        } else {
                            Some(s)
                        }
                    });
                return CodexDetectResult {
                    installed: true,
                    app_name: Some(label.to_string()),
                    version,
                    winget_available: false,
                };
            }
        }
        CodexDetectResult {
            installed: false,
            app_name: None,
            version: None,
            winget_available: false,
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        CodexDetectResult {
            installed: false,
            app_name: None,
            version: None,
            winget_available: false,
        }
    }
}

#[tauri::command]
async fn detect_codex_app() -> Result<CodexDetectResult, String> {
    tokio::task::spawn_blocking(detect_codex_sync)
        .await
        .map_err(|e| format!("检测任务异常: {}", e))
}

fn emit_progress(
    app: &AppHandle,
    stage: &str,
    percent: u8,
    message: &str,
    done: bool,
    success: bool,
    fallback_needed: bool,
) {
    let _ = app.emit(
        "install-progress",
        InstallProgressEvent {
            stage: stage.to_string(),
            percent,
            message: message.to_string(),
            done,
            success,
            fallback_needed,
        },
    );
}

#[tauri::command]
async fn install_codex_app(app: AppHandle, is_upgrade: Option<bool>) -> Result<CodexDetectResult, String> {
    let upgrade_mode = is_upgrade.unwrap_or(false);

    #[cfg(target_os = "windows")]
    {
        let app_clone = app.clone();
        let res = tokio::task::spawn_blocking(move || -> Result<CodexDetectResult, String> {
            emit_progress(
                &app_clone,
                "prepare",
                12,
                "正在连接微软官方应用商店源...",
                false,
                false,
                false,
            );

            let has_winget = silent_command("winget")
                .arg("--version")
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false);

            if !has_winget {
                emit_progress(
                    &app_clone,
                    "fallback",
                    0,
                    "当前精简版系统未检测到 winget，可使用下方微软商店或本地安装包导入。",
                    true,
                    false,
                    true,
                );
                return Err("系统未检测到 winget，请点击微软商店安装或选择本地安装包。".to_string());
            }

            let subcmd = if upgrade_mode { "upgrade" } else { "install" };
            emit_progress(
                &app_clone,
                "downloading",
                32,
                if upgrade_mode {
                    "正在通过微软官方源检查并更新最新桌面端..."
                } else {
                    "正在通过微软官方源原地下载最新桌面端（全程无需跳转网页）..."
                },
                false,
                false,
                false,
            );

            let mut child = silent_command("winget")
                .args([
                    subcmd,
                    "--id",
                    MS_STORE_PRODUCT_ID,
                    "--source",
                    "msstore",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                ])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .map_err(|e| format!("启动系统安装服务失败: {}", e))?;

            // Periodically pulse progress while winget runs so UI feels alive & responsive
            let mut progress: u8 = 36;
            loop {
                match child.try_wait() {
                    Ok(Some(_status)) => break,
                    Ok(None) => {
                        std::thread::sleep(Duration::from_millis(900));
                        if progress < 86 {
                            progress = (progress + 4).min(86);
                            let tip = if progress < 60 {
                                "正在从微软官方 CDN 高速下载最新版本..."
                            } else {
                                "下载完成，正在自动校验签名并安装到本机..."
                            };
                            emit_progress(&app_clone, "installing", progress, tip, false, false, false);
                        }
                    }
                    Err(e) => {
                        return Err(format!("等待安装进程异常: {}", e));
                    }
                }
            }

            emit_progress(
                &app_clone,
                "verify",
                94,
                "正在核验桌面端安装状态...",
                false,
                false,
                false,
            );

            let detected = detect_codex_sync();
            if detected.installed {
                emit_progress(
                    &app_clone,
                    "done",
                    100,
                    "安装完成！已自动检测到最新版桌面端，直接进入第 2 步粘贴密钥即可。",
                    true,
                    true,
                    false,
                );
                Ok(detected)
            } else {
                emit_progress(
                    &app_clone,
                    "fallback",
                    0,
                    "微软商店自动通道受网络波动影响，可点击下方「打开微软商店」或「导入本地安装包」完成。",
                    true,
                    false,
                    true,
                );
                Err("微软商店自动安装未能完成，请尝试下方备用方式。".to_string())
            }
        })
        .await
        .map_err(|e| format!("安装线程异常: {}", e))?;

        res
    }

    #[cfg(target_os = "macos")]
    {
        let _ = upgrade_mode;
        emit_progress(
            &app,
            "prepare",
            10,
            "正在连接官方直链拉取最新 macOS 安装包...",
            false,
            false,
            false,
        );

        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(300))
            .build()
            .map_err(|e| format!("网络客户端初始化失败: {}", e))?;

        let resp = match client.get(MAC_OFFICIAL_DMG_URL).send().await {
            Ok(r) if r.status().is_success() => r,
            _ => {
                emit_progress(
                    &app,
                    "fallback",
                    0,
                    "当前网络直连官方源超时，请点击「导入本地安装包」直接拖入已下载的 .dmg/.zip 自动安装。",
                    true,
                    false,
                    true,
                );
                return Err("当前网络直连官方下载源受限，请使用「导入本地安装包」完成安装。".to_string());
            }
        };

        let total_size = resp.content_length().unwrap_or(0);
        let tmp_dmg = PathBuf::from("/tmp/anuo_codex_latest.dmg");
        let mut file = fs::File::create(&tmp_dmg)
            .map_err(|e| format!("创建临时下载文件失败: {}", e))?;
        let mut downloaded: u64 = 0;
        let mut stream = resp.bytes_stream();
        let mut last_pct: u8 = 10;

        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res.map_err(|e| format!("下载中断: {}", e))?;
            use std::io::Write;
            file.write_all(&chunk)
                .map_err(|e| format!("写入临时文件失败: {}", e))?;
            downloaded += chunk.len() as u64;
            if total_size > 0 {
                let pct = (10 + (downloaded * 75 / total_size)) as u8;
                if pct > last_pct {
                    last_pct = pct;
                    let mb_done = downloaded as f64 / (1024.0 * 1024.0);
                    let mb_total = total_size as f64 / (1024.0 * 1024.0);
                    emit_progress(
                        &app,
                        "downloading",
                        pct.min(85),
                        &format!("正在高速下载最新版 ({:.1} / {:.1} MB)...", mb_done, mb_total),
                        false,
                        false,
                        false,
                    );
                }
            }
        }
        drop(file);

        emit_progress(
            &app,
            "installing",
            90,
            "下载完成，正在自动安装到「应用程序」...",
            false,
            false,
            false,
        );

        let install_script = r#"
MOUNT_POINT=$(hdiutil attach /tmp/anuo_codex_latest.dmg -nobrowse | grep -o '/Volumes/.*' | head -n 1)
if [ -n "$MOUNT_POINT" ]; then
  APP_SRC=$(find "$MOUNT_POINT" -maxdepth 2 -name "*.app" | head -n 1)
  if [ -n "$APP_SRC" ]; then
    APP_NAME=$(basename "$APP_SRC")
    rm -rf "/Applications/$APP_NAME"
    cp -R "$APP_SRC" "/Applications/$APP_NAME"
  fi
  hdiutil detach "$MOUNT_POINT" -quiet || true
fi
rm -f /tmp/anuo_codex_latest.dmg
"#;
        let _ = silent_command("bash").args(["-c", install_script]).status();

        let detected = detect_codex_sync();
        if detected.installed {
            emit_progress(
                &app,
                "done",
                100,
                "macOS 桌面端已自动安装完成！",
                true,
                true,
                false,
            );
            Ok(detected)
        } else {
            emit_progress(
                &app,
                "fallback",
                0,
                "安装包挂载未完成，可使用「导入本地安装包」手动完成安装。",
                true,
                false,
                true,
            );
            Err("自动挂载安装未完成，请重试或选择本地安装包。".to_string())
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = (app, upgrade_mode);
        Err("当前系统暂不支持自动安装".to_string())
    }
}

#[tauri::command]
async fn pick_and_install_local_package(app: AppHandle) -> Result<CodexDetectResult, String> {
    let app_clone = app.clone();
    tokio::task::spawn_blocking(move || -> Result<CodexDetectResult, String> {
        #[cfg(target_os = "windows")]
        {
            let pick_script = r#"
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = "选择已下载的桌面端安装包 (.Msix / .exe)"
$dlg.Filter = "安装包 (*.msix;*.msixbundle;*.appx;*.exe;*.msi)|*.msix;*.msixbundle;*.appx;*.exe;*.msi|所有文件 (*.*)|*.*"
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dlg.FileName
}
"#;
            let pick_out = silent_command("powershell.exe")
                .args([
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-STA",
                    "-Command",
                    pick_script,
                ])
                .output()
                .map_err(|e| format!("打开文件选择器失败: {}", e))?;

            let selected = String::from_utf8_lossy(&pick_out.stdout).trim().to_string();
            if selected.is_empty() {
                return Err("已取消选择文件".to_string());
            }

            emit_progress(
                &app_clone,
                "installing",
                50,
                "正在自动安装你选择的本地安装包...",
                false,
                false,
                false,
            );

            let lower = selected.to_lowercase();
            if lower.ends_with(".msix") || lower.ends_with(".msixbundle") || lower.ends_with(".appx")
            {
                let escaped = selected.replace('\'', "''");
                let status = silent_command("powershell.exe")
                    .args([
                        "-NoProfile",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-Command",
                        &format!("Add-AppxPackage -Path '{}'", escaped),
                    ])
                    .status()
                    .map_err(|e| format!("安装 Msix 失败: {}", e))?;
                if !status.success() {
                    let _ = silent_command("cmd")
                        .args(["/C", "start", "", &selected])
                        .spawn();
                }
            } else {
                let _ = silent_command("cmd")
                    .args(["/C", "start", "", &selected])
                    .spawn();
            }

            std::thread::sleep(Duration::from_secs(2));
            let detected = detect_codex_sync();
            if detected.installed {
                emit_progress(
                    &app_clone,
                    "done",
                    100,
                    "本地安装包已安装完成！",
                    true,
                    true,
                    false,
                );
            } else {
                emit_progress(
                    &app_clone,
                    "done",
                    100,
                    "已为你拉起系统安装界面，点击确认安装后点击刷新状态即可。",
                    true,
                    true,
                    false,
                );
            }
            Ok(detected)
        }

        #[cfg(target_os = "macos")]
        {
            let pick_out = silent_command("osascript")
                .args([
                    "-e",
                    r#"POSIX path of (choose file with prompt "选择已下载的 macOS 安装包 (.dmg / .zip)")"#,
                ])
                .output()
                .map_err(|e| format!("打开文件选择器失败: {}", e))?;
            let selected = String::from_utf8_lossy(&pick_out.stdout).trim().to_string();
            if selected.is_empty() {
                return Err("已取消选择文件".to_string());
            }
            emit_progress(
                &app_clone,
                "installing",
                60,
                "正在为你打开并安装所选安装包...",
                false,
                false,
                false,
            );
            let _ = silent_command("open").arg(&selected).status();
            std::thread::sleep(Duration::from_secs(2));
            let detected = detect_codex_sync();
            emit_progress(
                &app_clone,
                "done",
                100,
                "已打开安装包，将图标拖入「应用程序」后刷新即可！",
                true,
                true,
                false,
            );
            Ok(detected)
        }

        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            let _ = app_clone;
            Err("暂不支持此系统".to_string())
        }
    })
    .await
    .map_err(|e| format!("本地安装任务异常: {}", e))?
}

fn extract_toml_string(content: &str, key: &str) -> Option<String> {
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('#') {
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix(key) {
            let rest = rest.trim_start();
            if let Some(val_part) = rest.strip_prefix('=') {
                let val = val_part.trim();
                if val.starts_with('"') && val.ends_with('"') && val.len() >= 2 {
                    return Some(val[1..val.len() - 1].to_string());
                }
            }
        }
    }
    None
}

#[tauri::command]
fn read_existing_config() -> Result<ExistingConfig, String> {
    let cfg_path = codex_home_dir()?.join("config.toml");
    if !cfg_path.exists() {
        return Ok(ExistingConfig {
            exists: false,
            base_url: DEFAULT_BASE_URL.to_string(),
            api_key: String::new(),
            model: DEFAULT_MODEL.to_string(),
            enable_features: true,
        });
    }

    let text = fs::read_to_string(&cfg_path).unwrap_or_default();
    let base_url =
        extract_toml_string(&text, "base_url").unwrap_or_else(|| DEFAULT_BASE_URL.to_string());
    let api_key = extract_toml_string(&text, "experimental_bearer_token").unwrap_or_default();
    let model = extract_toml_string(&text, "model").unwrap_or_else(|| DEFAULT_MODEL.to_string());
    let enable_features = text.contains("image_generation = true");

    Ok(ExistingConfig {
        exists: true,
        base_url,
        api_key,
        model,
        enable_features,
    })
}

fn find_number_field(val: &Value, keys: &[&str]) -> Option<f64> {
    if let Some(obj) = val.as_object() {
        for k in keys {
            if let Some(v) = obj.get(*k) {
                if let Some(n) = v.as_f64() {
                    return Some(n);
                }
                if let Some(s) = v.as_str() {
                    if let Ok(n) = s.parse::<f64>() {
                        return Some(n);
                    }
                }
            }
        }
        for (_, child) in obj {
            if child.is_object() {
                if let Some(found) = find_number_field(child, keys) {
                    return Some(found);
                }
            }
        }
    }
    None
}

#[tauri::command]
async fn verify_api_key(base_url: String, api_key: String) -> Result<VerifyResult, String> {
    let clean_key = api_key.trim().to_string();
    if clean_key.is_empty() {
        return Ok(VerifyResult {
            ok: false,
            models: vec![],
            balance_text: None,
            usage_summary: None,
            error: Some("请输入 API 密钥".to_string()),
        });
    }

    let base = normalize_base_url(&base_url);
    let models_url = format!("{}/models", base);
    let usage_url = format!("{}/usage", base);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("初始化请求失败: {}", e))?;

    let models_fut = client
        .get(&models_url)
        .header("Authorization", format!("Bearer {}", clean_key))
        .send();

    let usage_fut = client
        .get(&usage_url)
        .header("Authorization", format!("Bearer {}", clean_key))
        .timeout(Duration::from_secs(7))
        .send();

    let (models_res, usage_res) = tokio::join!(models_fut, usage_fut);

    let mut balance_text: Option<String> = None;
    let mut usage_summary: Option<String> = None;

    if let Ok(resp) = usage_res {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                let remaining = find_number_field(
                    &json,
                    &[
                        "remaining",
                        "balance",
                        "remaining_balance",
                        "available_balance",
                        "quota_remaining",
                        "credit_balance",
                    ],
                );
                let used = find_number_field(
                    &json,
                    &["used", "total_usage", "total_cost", "used_quota", "cost"],
                );
                let total = find_number_field(&json, &["quota", "limit", "hard_limit_usd", "total"]);

                if let Some(rem) = remaining {
                    balance_text = Some(format!("${:.2}", rem));
                } else if let (Some(tot), Some(u)) = (total, used) {
                    if tot > 0.0 {
                        balance_text = Some(format!("${:.2}", (tot - u).max(0.0)));
                    }
                }
                if let Some(u) = used {
                    usage_summary = Some(format!("已消耗 ${:.2}", u));
                }
            }
        }
    }

    match models_res {
        Ok(resp) => {
            let status = resp.status();
            if !status.is_success() {
                let body = resp.text().await.unwrap_or_default();
                let short_err = if status.as_u16() == 401 || status.as_u16() == 403 {
                    "密钥无效或已停用，请核对是否复制完整".to_string()
                } else {
                    format!("节点返回状态码 {} {}", status.as_u16(), &body.chars().take(120).collect::<String>())
                };
                return Ok(VerifyResult {
                    ok: false,
                    models: vec![],
                    balance_text,
                    usage_summary,
                    error: Some(short_err),
                });
            }

            let json: Value = resp
                .json()
                .await
                .map_err(|e| format!("解析模型列表失败: {}", e))?;

            let mut models: Vec<String> = Vec::new();
            if let Some(arr) = json.get("data").and_then(|v| v.as_array()) {
                for item in arr {
                    if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                        models.push(id.to_string());
                    }
                }
            } else if let Some(arr) = json.get("models").and_then(|v| v.as_array()) {
                for item in arr {
                    if let Some(id) = item
                        .get("id")
                        .or_else(|| item.get("slug"))
                        .and_then(|v| v.as_str())
                    {
                        models.push(id.to_string());
                    }
                }
            }
            models.sort();
            models.dedup();

            Ok(VerifyResult {
                ok: true,
                models,
                balance_text,
                usage_summary,
                error: None,
            })
        }
        Err(e) => Ok(VerifyResult {
            ok: false,
            models: vec![],
            balance_text: None,
            usage_summary: None,
            error: Some(format!("无法连接到节点，请检查网络设置 ({})", e)),
        }),
    }
}

fn launch_codex_sync() -> bool {
    #[cfg(target_os = "windows")]
    {
        let ps_script = r#"
$pkg = Get-AppxPackage -Name "*OpenAI.Codex*" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $pkg) {
    $pkg = Get-AppxPackage -Name "*OpenAI.ChatGPT*" -ErrorAction SilentlyContinue | Select-Object -First 1
}
if ($pkg) {
    $manifestPath = Join-Path $pkg.InstallLocation "AppxManifest.xml"
    $appId = "App"
    if (Test-Path $manifestPath) {
        [xml]$xml = Get-Content $manifestPath -Raw -Encoding UTF8
        $idAttr = $xml.Package.Applications.Application | Select-Object -First 1 -ExpandProperty Id
        if ($idAttr) { $appId = $idAttr }
    }
    Start-Process "explorer.exe" "shell:AppsFolder\$($pkg.PackageFamilyName)!$appId"
    Write-Output "LAUNCHED"
}
"#;
        silent_command("powershell.exe")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                ps_script,
            ])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).contains("LAUNCHED"))
            .unwrap_or(false)
    }

    #[cfg(target_os = "macos")]
    {
        if Path::new("/Applications/Codex.app").exists() {
            return silent_command("open")
                .args(["-a", "Codex"])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
        }
        if Path::new("/Applications/ChatGPT.app").exists() {
            return silent_command("open")
                .args(["-a", "ChatGPT"])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
        }
        false
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        false
    }
}

#[tauri::command]
async fn launch_codex_app() -> Result<bool, String> {
    tokio::task::spawn_blocking(launch_codex_sync)
        .await
        .map_err(|e| format!("启动失败: {}", e))
}

#[tauri::command]
async fn apply_and_launch(
    base_url: String,
    api_key: String,
    model: String,
    enable_features: bool,
    should_launch: bool,
) -> Result<ApplyResult, String> {
    let clean_key = api_key.trim().to_string();
    if clean_key.is_empty() {
        return Err("请先输入有效的 API 密钥".to_string());
    }

    let base = normalize_base_url(&base_url);
    let catalog_url = format!("{}/models", base);
    let selected_model = if model.trim().is_empty() {
        DEFAULT_MODEL.to_string()
    } else {
        model.trim().to_string()
    };

    let provider_id = if base.contains("nuviora") {
        "nuviora"
    } else {
        "custom_api"
    };
    let provider_name = if base.contains("nuviora") {
        "Nuviora API"
    } else {
        "Custom API Provider"
    };

    let codex_dir = codex_home_dir()?;
    fs::create_dir_all(&codex_dir).map_err(|e| format!("创建配置目录失败: {}", e))?;

    let config_path = codex_dir.join("config.toml");
    if config_path.exists() {
        let ts = Local::now().format("%Y%m%d_%H%M%S");
        let backup = codex_dir.join(format!("config.toml.bak_{}", ts));
        let _ = fs::copy(&config_path, backup);
    }

    let features_block = if enable_features {
        "[features]\napi_key_model_discovery = true\nimage_generation = true\ngoals = true\n"
    } else {
        "[features]\napi_key_model_discovery = true\n"
    };

    let toml_content = format!(
        "# Generated by Anuo AI Toolbox (阿诺 AI 工具箱)\n\
model_provider = \"{provider_id}\"\n\
model = \"{selected_model}\"\n\
model_reasoning_effort = \"medium\"\n\
disable_response_storage = true\n\n\
[model_providers.{provider_id}]\n\
name = \"{provider_name}\"\n\
base_url = \"{base}\"\n\
model_catalog_url = \"{catalog_url}\"\n\
wire_api = \"responses\"\n\
requires_openai_auth = false\n\
experimental_bearer_token = \"{clean_key}\"\n\
http_headers = {{ \"x-openai-actor-authorization\" = \"local-image-extension\" }}\n\n\
{features_block}"
    );

    fs::write(&config_path, toml_content.as_bytes())
        .map_err(|e| format!("写入配置文件失败: {}", e))?;

    let launched = if should_launch {
        tokio::task::spawn_blocking(launch_codex_sync)
            .await
            .unwrap_or(false)
    } else {
        false
    };

    let message = if launched {
        "配置已写入并已自动为你启动桌面端！".to_string()
    } else if should_launch {
        "配置已成功写入！未检测到本机桌面端，完成第 1 步安装后直接打开软件即可使用。".to_string()
    } else {
        "配置已成功保存！".to_string()
    };

    Ok(ApplyResult {
        ok: true,
        config_path: config_path.to_string_lossy().to_string(),
        launched,
        message,
    })
}

fn is_safe_skill_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn get_embedded_skill_content(skill_id: &str) -> Option<&'static str> {
    match skill_id {
        "ecommerce-product-studio" => Some(EMBEDDED_SKILL_ECOMMERCE),
        "viral-content-repurposer" => Some(EMBEDDED_SKILL_VIRAL),
        "social-account-doctor" => Some(EMBEDDED_SKILL_DOCTOR),
        "daily-office-copilot" => Some(EMBEDDED_SKILL_OFFICE),
        _ => None,
    }
}

#[tauri::command]
async fn fetch_skill_catalog() -> Result<SkillCatalogResponse, String> {
    let urls = [
        format!(
            "https://cdn.jsdelivr.net/gh/{}@main/catalog/skills.json",
            GITHUB_REPO
        ),
        format!(
            "https://raw.githubusercontent.com/{}/main/catalog/skills.json",
            GITHUB_REPO
        ),
    ];

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .ok();

    let mut catalog: Option<SkillCatalogFile> = None;
    let mut source = "内置精选库".to_string();

    if let Some(c) = client {
        for (idx, url) in urls.iter().enumerate() {
            if let Ok(resp) = c.get(url).send().await {
                if resp.status().is_success() {
                    if let Ok(parsed) = resp.json::<SkillCatalogFile>().await {
                        catalog = Some(parsed);
                        source = if idx == 0 {
                            "云端最新库 (CDN)".to_string()
                        } else {
                            "云端最新库 (GitHub)".to_string()
                        };
                        break;
                    }
                }
            }
        }
    }

    let final_catalog = match catalog {
        Some(c) => c,
        None => serde_json::from_str::<SkillCatalogFile>(EMBEDDED_CATALOG_JSON)
            .map_err(|e| format!("解析内置技能清单失败: {}", e))?,
    };

    let skills_dir = codex_skills_dir()?;
    let skills = final_catalog
        .skills
        .into_iter()
        .map(|s| {
            let installed = skills_dir.join(&s.id).join("SKILL.md").exists();
            SkillItemView {
                id: s.id,
                name: s.name,
                category: s.category,
                badge: s.badge,
                summary: s.summary,
                prompt_example: s.prompt_example,
                author: s.author,
                file_path: s.file_path,
                installed,
            }
        })
        .collect();

    Ok(SkillCatalogResponse {
        source,
        updated_at: final_catalog.updated_at,
        skills,
    })
}

#[tauri::command]
async fn install_skill(skill_id: String, file_path: String) -> Result<String, String> {
    if !is_safe_skill_id(&skill_id) {
        return Err("非法的技能标识".to_string());
    }

    let mut content: Option<String> = None;
    let clean_rel = file_path.trim_start_matches('/');
    let urls = [
        format!(
            "https://cdn.jsdelivr.net/gh/{}@main/{}",
            GITHUB_REPO, clean_rel
        ),
        format!(
            "https://raw.githubusercontent.com/{}/main/{}",
            GITHUB_REPO, clean_rel
        ),
    ];

    if let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
    {
        for url in urls {
            if let Ok(resp) = client.get(&url).send().await {
                if resp.status().is_success() {
                    if let Ok(txt) = resp.text().await {
                        if !txt.trim().is_empty() {
                            content = Some(txt);
                            break;
                        }
                    }
                }
            }
        }
    }

    let final_content = match content {
        Some(c) => c,
        None => get_embedded_skill_content(&skill_id)
            .map(|s| s.to_string())
            .ok_or_else(|| "下载技能文件失败，请稍后重试".to_string())?,
    };

    let target_dir = codex_skills_dir()?.join(&skill_id);
    fs::create_dir_all(&target_dir).map_err(|e| format!("创建技能目录失败: {}", e))?;
    let target_file = target_dir.join("SKILL.md");
    fs::write(&target_file, final_content.as_bytes())
        .map_err(|e| format!("写入技能文件失败: {}", e))?;

    Ok(target_file.to_string_lossy().to_string())
}

#[tauri::command]
fn uninstall_skill(skill_id: String) -> Result<(), String> {
    if !is_safe_skill_id(&skill_id) {
        return Err("非法的技能标识".to_string());
    }
    let target_dir = codex_skills_dir()?.join(&skill_id);
    if target_dir.exists() {
        fs::remove_dir_all(&target_dir).map_err(|e| format!("移除技能失败: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn open_skills_folder() -> Result<(), String> {
    let dir = codex_skills_dir()?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建技能目录失败: {}", e))?;
    #[cfg(target_os = "windows")]
    {
        silent_command("explorer.exe")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("打开文件夹失败: {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        silent_command("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("打开文件夹失败: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let u = url.trim();
    if !(u.starts_with("https://")
        || u.starts_with("http://")
        || u.starts_with("ms-windows-store://"))
    {
        return Err("不支持的链接协议".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        silent_command("cmd")
            .args(["/C", "start", "", u])
            .spawn()
            .map_err(|e| format!("打开链接失败: {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        silent_command("open")
            .arg(u)
            .spawn()
            .map_err(|e| format!("打开链接失败: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
async fn check_toolbox_update() -> Result<ToolboxUpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let release_url = format!("https://github.com/{}/releases/latest", GITHUB_REPO);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("Anuo-AI-Toolbox")
        .build()
        .map_err(|e| e.to_string())?;

    let api_url = format!("https://api.github.com/repos/{}/releases/latest", GITHUB_REPO);
    if let Ok(resp) = client.get(&api_url).send().await {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(tag) = json.get("tag_name").and_then(|v| v.as_str()) {
                    let latest_clean = tag.trim_start_matches('v').to_string();
                    let has_update = !latest_clean.is_empty() && latest_clean != current;
                    return Ok(ToolboxUpdateInfo {
                        has_update,
                        current_version: current,
                        latest_version: Some(latest_clean),
                        release_url,
                    });
                }
            }
        }
    }

    Ok(ToolboxUpdateInfo {
        has_update: false,
        current_version: current,
        latest_version: None,
        release_url,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_system_info,
            detect_codex_app,
            install_codex_app,
            pick_and_install_local_package,
            read_existing_config,
            verify_api_key,
            apply_and_launch,
            launch_codex_app,
            fetch_skill_catalog,
            install_skill,
            uninstall_skill,
            open_skills_folder,
            open_external_url,
            check_toolbox_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Anuo AI Toolbox");
}
