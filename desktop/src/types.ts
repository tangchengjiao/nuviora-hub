export interface SystemInfo {
  os: "windows" | "macos" | "linux";
  app_version: string;
  config_path: string;
  skills_dir: string;
  default_base_url: string;
}

export interface CodexDetectResult {
  installed: boolean;
  app_name: string | null;
  version: string | null;
  winget_available: boolean;
}

export interface InstallProgressEvent {
  stage: string;
  percent: number;
  message: string;
  done: boolean;
  success: boolean;
  fallback_needed: boolean;
}

export interface ExistingConfig {
  exists: boolean;
  base_url: string;
  api_key: string;
  model: string;
  enable_features: boolean;
}

export interface VerifyResult {
  ok: boolean;
  models: string[];
  balance_text: string | null;
  usage_summary: string | null;
  error: string | null;
}

export interface ApplyResult {
  ok: boolean;
  config_path: string;
  launched: boolean;
  message: string;
}

export interface SkillItemView {
  id: string;
  name: string;
  category: string;
  badge: string;
  summary: string;
  prompt_example: string;
  author: string;
  file_path: string;
  installed: boolean;
}

export interface SkillCatalogResponse {
  source: string;
  updated_at: string;
  skills: SkillItemView[];
}

export interface ToolboxUpdateInfo {
  has_update: boolean;
  current_version: string;
  latest_version: string | null;
  release_url: string;
}
