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

export type AccountKind = "official" | "nuviora" | "custom";

export interface OfficialMeta {
  email_masked: string;
  plan_type: string | null;
  plan_label: string;
  account_id: string | null;
  snapshot_file: string;
  last_refresh: string | null;
  preferred_model: string | null;
}

export interface RelayMeta {
  provider_id: string;
  provider_name: string;
  base_url: string;
  api_key: string;
  model: string;
  cached_models: string[];
}

export interface AccountProfile {
  id: string;
  kind: AccountKind;
  label: string;
  updated_at: string;
  pinned?: boolean;
  target_clients?: string[];
  official?: OfficialMeta | null;
  relay?: RelayMeta | null;
}

export interface AccountVaultView {
  active_profile_id: string | null;
  active_mode: AccountKind;
  official_auth_present: boolean;
  catalog_ready: boolean;
  profiles: AccountProfile[];
}

export interface ExistingConfig {
  exists: boolean;
  active_mode: AccountKind;
  active_profile_id: string | null;
  provider_id: string;
  provider_name: string;
  base_url: string;
  api_key: string;
  model: string;
  enable_features: boolean;
  official_auth_present: boolean;
  official_email_masked: string | null;
  official_plan_label: string | null;
  catalog_ready: boolean;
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
  catalog_models_count: number;
  message: string;
}

export interface SwitchAccountResult {
  ok: boolean;
  launched: boolean;
  active_profile: AccountProfile;
  vault: AccountVaultView;
  config: ExistingConfig;
  catalog_models_count: number;
  message: string;
}

export interface UpdateProfileResult {
  profile: AccountProfile;
  vault: AccountVaultView;
  config: ExistingConfig;
  resynced_disk: boolean;
}

export interface UpdateRelaySiteResult {
  updated_count: number;
  resynced_disk: boolean;
  vault: AccountVaultView;
  config: ExistingConfig;
}

export interface PrepareOfficialLoginResult {
  ok: boolean;
  backed_up_profile: AccountProfile | null;
  launched: boolean;
  vault: AccountVaultView;
  config: ExistingConfig;
  message: string;
}

export interface ProfileUsageCacheEntry {
  loading: boolean;
  result: VerifyResult | null;
  error: string | null;
  checkedAt: string | null;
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
  page: number;
  page_size: number;
  has_more: boolean;
  items: SkillHubItem[];
  error: string | null;
}

export interface LocalInstalledSkill {
  id: string;
  name: string;
  description: string;
  path: string;
  is_curated: boolean;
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

export interface RuntimeConfig {
  default_base_url: string;
  default_model: string;
  notice_banner: string | null;
  portal_url: string;
}

export type SupportScenario = "trial" | "recharge" | "install" | "partner";
