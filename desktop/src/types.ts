export interface SystemInfo {
  os: "windows" | "macos" | "linux";
  app_version: string;
  config_path: string;
  skills_dir: string;
  default_base_url: string;
  pages_url: string;
}

export interface CodexDetectResult {
  installed: boolean;
  running: boolean;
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
  region_hint: boolean;
}

export interface LocalInstallerCandidate {
  name: string;
  path: string;
  size_mb: number;
  modified_label: string;
}

export interface ExistingConfig {
  exists: boolean;
  base_url: string;
  api_key: string;
  model: string;
  enable_features: boolean;
}

export interface UsageMetric {
  actual_cost: number;
  requests: number;
  total_tokens: number;
}

export type QuotaMode =
  | "quota_limited"
  | "unrestricted"
  | "unsupported"
  | "invalid";

export interface UsageSnapshot {
  mode: QuotaMode;
  status: string;
  plan_name: string | null;
  unit: string;
  limit: number | null;
  used: number | null;
  remaining: number | null;
  balance: number | null;
  today: UsageMetric | null;
  total: UsageMetric | null;
  synced_at: string;
}

export interface VerifyResult {
  ok: boolean;
  models: string[];
  usage: UsageSnapshot | null;
  error: string | null;
}

export interface ApplyResult {
  ok: boolean;
  config_path: string;
  launched: boolean;
  message: string;
}

export interface KeyProfile {
  id: string;
  label: string;
  base_url: string;
  api_key: string;
  model: string;
  updated_at: string;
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

export interface SkillHubItem {
  slug: string;
  name: string;
  description: string;
  category: string;
  downloads: number;
  stars: number;
  version: string;
  author: string;
  certified_org: string | null;
  icon_url: string | null;
  homepage: string | null;
  installed: boolean;
}

export interface SkillHubSearchResponse {
  ok: boolean;
  total: number;
  items: SkillHubItem[];
  error: string | null;
}

export interface SkillHubInstallResult {
  status: "installed" | "needs_confirm" | "blocked";
  message: string;
  warnings: string[];
  script_files: string[];
  installed_path: string | null;
}

export interface ToolboxUpdateInfo {
  has_update: boolean;
  current_version: string;
  latest_version: string | null;
  release_url: string;
}

export type SupportScenario = "trial" | "recharge" | "install" | "partner";
