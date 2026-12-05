import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type {
  AccountKind,
  AccountProfile,
  AccountVaultView,
  ApplyResult,
  CodexDetectResult,
  ExistingConfig,
  InstallProgressEvent,
  KeyProfile,
  LocalInstalledSkill,
  LocalInstallerCandidate,
  SkillCatalogResponse,
  SkillHubInstallResult,
  SkillHubSearchResponse,
  SwitchAccountResult,
  SystemInfo,
  ToolboxUpdateInfo,
  VerifyResult,
} from "../types";

export const isTauriEnv = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const MOCK_SKILLS: SkillCatalogResponse = {
  source: "演示模式",
  updated_at: "2026-12-05",
  skills: [
    {
      id: "ecommerce-product-studio",
      name: "电商棚拍主图与带货编导",
      category: "电商出图",
      badge: "电商卖家必装",
      summary:
        "随手拍产品图一键生成 4 套商业棚拍主图方案、原生出图与 3 条 30 秒带货口播脚本。",
      prompt_example:
        "用 ecommerce-product-studio 技能，帮我为这款产品生成 4 张棚拍场景主图并写 3 条带货口播稿",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/ecommerce-product-studio/SKILL.md",
      installed: true,
    },
    {
      id: "viral-content-repurposer",
      name: "自媒体爆款拆解与一鱼多吃",
      category: "自媒体运营",
      badge: "起号利器",
      summary:
        "拖入爆款数据或对标文案，一键输出爆款规律提炼、小红书图文、抖音分镜脚本与封面提示词。",
      prompt_example:
        "用 viral-content-repurposer 技能，结合我的业务拆解这份对标文案并生成小红书和抖音成品稿",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/viral-content-repurposer/SKILL.md",
      installed: true,
    },
    {
      id: "social-account-doctor",
      name: "对标账号体检与仿写工作流",
      category: "内容增长",
      badge: "实战推荐",
      summary:
        "快速拆解同行高转化账号的人设定位、前 3 秒留人钩子与评论区承接逻辑，输出可落地的仿写框架。",
      prompt_example:
        "用 social-account-doctor 技能，帮我体检这个同行账号的爆款结构，并给出 3 个适合我的选题方向",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/social-account-doctor/SKILL.md",
      installed: false,
    },
    {
      id: "daily-office-copilot",
      name: "会议纪要与周报方案提炼助手",
      category: "效率办公",
      badge: "职场通用",
      summary:
        "把杂乱的语音转写、聊天记录、PDF 或表格资料，一键整理成结构化会议纪要、行动清单与周报。",
      prompt_example:
        "用 daily-office-copilot 技能，帮我把这份零散会议记录整理成标准会议纪要和负责人待办表",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/daily-office-copilot/SKILL.md",
      installed: false,
    },
    {
      id: "ecommerce-detail-copywriter",
      name: "详情页策划与高情商客服话术",
      category: "电商卖货",
      badge: "转化翻倍",
      summary:
        "输入商品参数或差评痛点，一键生成 6 屏高转化详情页卖点文案与催付、砍价、差评回复话术。",
      prompt_example:
        "用 ecommerce-detail-copywriter 技能，为这款产品生成 6 屏详情页卖点文案和高情商售后话术",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/ecommerce-detail-copywriter/SKILL.md",
      installed: false,
    },
    {
      id: "wechat-article-writer",
      name: "公众号长文与 10 组爆款标题",
      category: "自媒体运营",
      badge: "去 AI 味",
      summary:
        "把语音草稿或零散想法扩写成顺畅自然的深度长文，彻底去除翻译腔并附 10 组高打开率标题。",
      prompt_example:
        "用 wechat-article-writer 技能，把这段口语草稿写成 2000 字公众号长文并配 10 个爆款标题",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/wechat-article-writer/SKILL.md",
      installed: false,
    },
    {
      id: "data-excel-analyst",
      name: "Excel 账单数据一键透视洞察",
      category: "效率办公",
      badge: "小白算表",
      summary:
        "拖入销售表、投流账单或经营流水，不会写函数也能自动算毛利和 ROI，一眼揪出亏损异常项。",
      prompt_example:
        "用 data-excel-analyst 技能，分析这份月度销售表，找出高利润爆品和亏损 SKU 并给出调整建议",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/data-excel-analyst/SKILL.md",
      installed: false,
    },
    {
      id: "ppt-deck-architect",
      name: "商业提案与汇报 PPT 大纲设计",
      category: "效率办公",
      badge: "汇报神器",
      summary:
        "把 Word 方案一键拆成 12–15 页逻辑严密的逐页标题、精炼要点、配图建议与上台口播演讲词。",
      prompt_example:
        "用 ppt-deck-architect 技能，把这份合作方案整理成 12 页招商汇报 PPT 逐页大纲与演讲词",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/ppt-deck-architect/SKILL.md",
      installed: false,
    },
    {
      id: "private-domain-sales",
      name: "朋友圈种草与私域成交 SOP",
      category: "私域与经营",
      badge: "高客单必备",
      summary:
        "为实体店、美业、知识付费与顾问生成 7 天不刷屏朋友圈文案日历与破冰、跟进、复购成交话术。",
      prompt_example:
        "用 private-domain-sales 技能，为我的业务设计 7 天不刷屏朋友圈种草文案和一对一跟进话术",
      author: "诺维严选 · 开源免费",
      file_path: "catalog/skills/private-domain-sales/SKILL.md",
      installed: false,
    },
  ],
};

// Interactive stateful mock vault for browser preview QA
let mockActiveProfileId = "nuv_main";
let mockProfiles: AccountProfile[] = [
  {
    id: "off_prolite",
    kind: "official",
    label: "官方会员 · Pro Lite",
    updated_at: "2026-12-05 15:20",
    official: {
      email_masked: "al***@gmail.com",
      plan_type: "prolite",
      plan_label: "Pro Lite",
      account_id: "acct_demo_prolite",
      snapshot_file: "off_prolite.auth.json",
      last_refresh: "2026-12-05T07:20:00Z",
      preferred_model: "gpt-6.2-sol",
    },
  },
  {
    id: "nuv_main",
    kind: "nuviora",
    label: "诺维主力钱包",
    updated_at: "2026-12-05 15:18",
    relay: {
      provider_id: "nuviora",
      provider_name: "Nuviora AI",
      base_url: "https://api.nuviora.pro/v1",
      api_key: "sk-demo-unrestricted-wallet-key",
      model: "gpt-6.1-sol",
      cached_models: [
        "gpt-6.1-sol",
        "gpt-6.2-astra-pro",
        "gpt-6.2-astra",
        "gpt-6.2-sol",
        "gpt-6-astra",
        "codex-auto-review",
      ],
    },
  },
  {
    id: "cus_openrouter",
    kind: "custom",
    label: "自建 OneAPI 节点",
    updated_at: "2026-12-05 14:40",
    relay: {
      provider_id: "relay_oneapi",
      provider_name: "My OneAPI",
      base_url: "https://relay.example.com/v1",
      api_key: "sk-demo-thirdparty-node-key",
      model: "gpt-6.2-astra",
      cached_models: ["gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol"],
    },
  },
];

function buildMockConfig(): ExistingConfig {
  const active =
    mockProfiles.find((p) => p.id === mockActiveProfileId) || mockProfiles[0];
  if (active?.kind === "official") {
    return {
      exists: true,
      active_mode: "official",
      active_profile_id: active.id,
      provider_id: "openai",
      provider_name: "OpenAI 官方直连",
      base_url: "https://api.nuviora.pro/v1",
      api_key: "",
      model: active.official?.preferred_model || "gpt-6.2-sol",
      enable_features: true,
      official_auth_present: true,
      official_email_masked: active.official?.email_masked || "al***@gmail.com",
      official_plan_label: active.official?.plan_label || "Pro Lite",
      catalog_ready: true,
    };
  }
  const relay = active?.relay;
  return {
    exists: true,
    active_mode: active?.kind || "nuviora",
    active_profile_id: active?.id || null,
    provider_id: relay?.provider_id || "nuviora",
    provider_name: relay?.provider_name || "Nuviora AI",
    base_url: relay?.base_url || "https://api.nuviora.pro/v1",
    api_key: relay?.api_key || "",
    model: relay?.model || "gpt-6.1-sol",
    enable_features: true,
    official_auth_present: false,
    official_email_masked: null,
    official_plan_label: null,
    catalog_ready: true,
  };
}

function buildMockVaultView(): AccountVaultView {
  const cfg = buildMockConfig();
  return {
    active_profile_id: cfg.active_profile_id,
    active_mode: cfg.active_mode,
    official_auth_present: cfg.official_auth_present,
    catalog_ready: cfg.catalog_ready,
    profiles: [...mockProfiles],
  };
}

export async function getSystemInfo(): Promise<SystemInfo> {
  if (!isTauriEnv()) {
    return {
      os: "windows",
      app_version: "1.4.0",
      config_path: "C:\\Users\\Demo\\.codex\\config.toml",
      skills_dir: "C:\\Users\\Demo\\.codex\\skills",
      default_base_url: "https://api.nuviora.pro/v1",
      pages_url: "https://tangchengjiao.github.io/nuviora-hub",
    };
  }
  return invoke<SystemInfo>("get_system_info");
}

export async function detectCodexApp(): Promise<CodexDetectResult> {
  if (!isTauriEnv()) {
    return {
      installed: true,
      running: true,
      app_name: "OpenAI.Codex",
      version: "26.1123.13983.0",
      winget_available: true,
    };
  }
  return invoke<CodexDetectResult>("detect_codex_app");
}

export async function installCodexApp(
  isUpgrade = false
): Promise<CodexDetectResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 900));
    return {
      installed: true,
      running: false,
      app_name: "OpenAI.Codex",
      version: "26.1123.13983.0",
      winget_available: true,
    };
  }
  return invoke<CodexDetectResult>("install_codex_app", { isUpgrade });
}

export async function cancelCodexInstall(): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("cancel_codex_install");
}

export async function installCodexFromUrl(
  url: string
): Promise<CodexDetectResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 900));
    return {
      installed: true,
      running: false,
      app_name: "OpenAI.Codex",
      version: "26.1201.5006.0",
      winget_available: true,
    };
  }
  return invoke<CodexDetectResult>("install_codex_from_url", { url });
}

export async function scanLocalInstallers(): Promise<LocalInstallerCandidate[]> {
  if (!isTauriEnv()) return [];
  return invoke<LocalInstallerCandidate[]>("scan_local_installers");
}

export async function pickLocalPackageFile(): Promise<string | null> {
  if (!isTauriEnv()) return null;
  return invoke<string | null>("pick_local_package_file");
}

export async function installLocalPackagePath(
  filePath: string
): Promise<CodexDetectResult> {
  if (!isTauriEnv()) {
    return {
      installed: true,
      running: false,
      app_name: "OpenAI.Codex",
      version: "26.1123.13983.0",
      winget_available: true,
    };
  }
  return invoke<CodexDetectResult>("install_local_package_path", { filePath });
}

export async function readExistingConfig(): Promise<ExistingConfig> {
  if (!isTauriEnv()) {
    return buildMockConfig();
  }
  return invoke<ExistingConfig>("read_existing_config");
}

export async function verifyApiKey(
  baseUrl: string,
  apiKey: string
): Promise<VerifyResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 320));
    const isLimited = apiKey.includes("limit");
    const isThirdParty = !baseUrl.toLowerCase().includes("nuviora");
    return {
      ok: apiKey.startsWith("sk-"),
      models: isThirdParty
        ? ["gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-5.6-sol"]
        : [
            "gpt-6.1-sol",
            "gpt-6.2-astra-pro",
            "gpt-6.2-astra",
            "gpt-6.2-sol",
            "gpt-6-astra",
            "codex-auto-review",
          ],
      usage: apiKey.startsWith("sk-")
        ? isThirdParty
          ? {
              mode: "unsupported",
              status: "active",
              plan_name: null,
              unit: "",
              limit: null,
              used: null,
              remaining: null,
              balance: null,
              today: null,
              total: null,
              synced_at: "17:42:00",
            }
          : isLimited
          ? {
              mode: "quota_limited",
              status: "active",
              plan_name: "限额密钥",
              unit: "USD",
              limit: 1,
              used: 0.18,
              remaining: 0.82,
              balance: null,
              today: { actual_cost: 0.18, requests: 6, total_tokens: 18400 },
              total: { actual_cost: 0.18, requests: 6, total_tokens: 18400 },
              synced_at: "17:42:00",
            }
          : {
              mode: "unrestricted",
              status: "active",
              plan_name: "钱包余额",
              unit: "USD",
              limit: null,
              used: null,
              remaining: 20,
              balance: 20,
              today: { actual_cost: 0.32, requests: 14, total_tokens: 48200 },
              total: { actual_cost: 5.8, requests: 210, total_tokens: 682000 },
              synced_at: "17:42:00",
            }
        : null,
      error: apiKey.startsWith("sk-") ? null : "请输入有效的 sk- 开头密钥",
    };
  }
  return invoke<VerifyResult>("verify_api_key", { baseUrl, apiKey });
}

export async function applyAndLaunch(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  enableFeatures: boolean;
  shouldLaunch: boolean;
  shouldRestart?: boolean;
  label?: string;
  providerName?: string;
  providerId?: string;
  models?: string[];
}): Promise<ApplyResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 300));
    return {
      ok: true,
      config_path: "~/.codex/config.toml",
      launched: params.shouldLaunch || !!params.shouldRestart,
      catalog_models_count: params.models?.length || 6,
      message: "配置已无损写入并生成 Codex 完整模型目录！",
    };
  }
  return invoke<ApplyResult>("apply_and_launch", params);
}

export async function listAccountProfiles(): Promise<AccountVaultView> {
  if (!isTauriEnv()) {
    return buildMockVaultView();
  }
  return invoke<AccountVaultView>("list_account_profiles");
}

export async function captureCurrentOfficialAccount(
  label?: string
): Promise<AccountVaultView> {
  if (!isTauriEnv()) {
    const existing = mockProfiles.find((p) => p.kind === "official");
    if (existing && label?.trim()) {
      existing.label = label.trim();
    }
    return buildMockVaultView();
  }
  return invoke<AccountVaultView>("capture_current_official_account", { label });
}

export async function saveRelayAccount(params: {
  id?: string | null;
  kind: AccountKind;
  label: string;
  providerName?: string;
  providerId?: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  cachedModels?: string[];
}): Promise<AccountVaultView> {
  if (!isTauriEnv()) {
    const newItem: AccountProfile = {
      id: params.id || `${params.kind}_${Date.now()}`,
      kind: params.baseUrl.toLowerCase().includes("nuviora")
        ? "nuviora"
        : "custom",
      label: params.label || "新中转配置",
      updated_at: "2026-12-05 17:45",
      relay: {
        provider_id: params.providerId || "custom_relay",
        provider_name: params.providerName || params.label || "第三方中转",
        base_url: params.baseUrl,
        api_key: params.apiKey,
        model: params.model,
        cached_models: params.cachedModels || ["gpt-6.1-sol", "gpt-6.2-astra"],
      },
    };
    mockProfiles = [...mockProfiles, newItem];
    return buildMockVaultView();
  }
  return invoke<AccountVaultView>("save_relay_account", params);
}

export async function switchAccountProfile(params: {
  id: string;
  launchMode?: "none" | "launch" | "restart";
  enableFeatures?: boolean;
}): Promise<SwitchAccountResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 250));
    mockActiveProfileId = params.id;
    const target =
      mockProfiles.find((p) => p.id === params.id) || mockProfiles[0];
    return {
      ok: true,
      launched: params.launchMode === "restart" || params.launchMode === "launch",
      active_profile: target,
      vault: buildMockVaultView(),
      config: buildMockConfig(),
      catalog_models_count: target.relay?.cached_models.length || 12,
      message:
        target.kind === "official"
          ? `已切换至官方直连「${target.label}」！`
          : `已切换至「${target.label}」并同步完整模型下拉列表！`,
    };
  }
  return invoke<SwitchAccountResult>("switch_account_profile", params);
}

export async function deleteAccountProfile(
  id: string
): Promise<AccountVaultView> {
  if (!isTauriEnv()) {
    mockProfiles = mockProfiles.filter((p) => p.id !== id);
    return buildMockVaultView();
  }
  return invoke<AccountVaultView>("delete_account_profile", { id });
}

export async function regenerateModelCatalog(
  models?: string[],
  activeModel?: string
): Promise<number> {
  if (!isTauriEnv()) return models?.length || 6;
  return invoke<number>("regenerate_model_catalog", { models, activeModel });
}

export async function launchCodexApp(): Promise<boolean> {
  if (!isTauriEnv()) return true;
  return invoke<boolean>("launch_codex_app");
}

export async function restartCodexApp(): Promise<boolean> {
  if (!isTauriEnv()) return true;
  return invoke<boolean>("restart_codex_app");
}

export async function listKeyProfiles(): Promise<KeyProfile[]> {
  if (!isTauriEnv()) return [];
  return invoke<KeyProfile[]>("list_key_profiles");
}

export async function saveKeyProfile(params: {
  id?: string | null;
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}): Promise<KeyProfile[]> {
  if (!isTauriEnv()) return [];
  return invoke<KeyProfile[]>("save_key_profile", params);
}

export async function deleteKeyProfile(id: string): Promise<KeyProfile[]> {
  if (!isTauriEnv()) return [];
  return invoke<KeyProfile[]>("delete_key_profile", { id });
}

export async function fetchSkillCatalog(): Promise<SkillCatalogResponse> {
  if (!isTauriEnv()) return MOCK_SKILLS;
  return invoke<SkillCatalogResponse>("fetch_skill_catalog");
}

export async function installSkill(
  skillId: string,
  filePath: string
): Promise<string> {
  if (!isTauriEnv()) return `~/.codex/skills/${skillId}/SKILL.md`;
  return invoke<string>("install_skill", { skillId, filePath });
}

export async function uninstallSkill(skillId: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("uninstall_skill", { skillId });
}

export async function listLocalInstalledSkills(): Promise<
  LocalInstalledSkill[]
> {
  if (!isTauriEnv()) {
    return [
      {
        id: "ecommerce-product-studio",
        name: "电商棚拍主图与带货编导",
        description:
          "随手拍产品图一键生成 4 套商业棚拍主图方案、原生出图与 3 条 30 秒带货口播脚本。",
        path: "~/.codex/skills/ecommerce-product-studio",
        is_curated: true,
      },
      {
        id: "viral-content-repurposer",
        name: "自媒体爆款拆解与一鱼多吃",
        description:
          "拖入爆款数据或对标文案，一键输出爆款规律提炼、小红书图文与抖音分镜脚本。",
        path: "~/.codex/skills/viral-content-repurposer",
        is_curated: true,
      },
    ];
  }
  return invoke<LocalInstalledSkill[]>("list_local_installed_skills");
}

export async function searchSkillHub(params: {
  keyword?: string;
  category?: string;
  page?: number;
  pageSize?: number;
  sortBy?: "downloads" | "stars" | "updatedAt";
}): Promise<SkillHubSearchResponse> {
  if (!isTauriEnv()) {
    const pg = params.page || 1;
    const ps = params.pageSize || 24;
    return {
      ok: true,
      total: 254325,
      page: pg,
      page_size: ps,
      has_more: pg < 5,
      items: [
        {
          slug: `demo-skill-p${pg}-1`,
          name: `小红书爆款图文生成器 (第 ${pg} 页)`,
          description: "根据关键词自动规划小红书封面、痛点标题、正文排版与高互动标签。",
          category: "content",
          downloads: 184200,
          stars: 920,
          version: "2.1.0",
          author: "SkillHub 社区精选",
          certified_org: "认证开发者",
          icon_url: null,
          homepage: "https://skillhub.cn",
          installed: false,
        },
        {
          slug: `demo-skill-p${pg}-2`,
          name: `WPS / Excel 自动化报表助手 (第 ${pg} 页)`,
          description: "一键清洗杂乱财务与运营表格，自动生成透视摘要与可视化图表建议。",
          category: "office",
          downloads: 129800,
          stars: 640,
          version: "1.8.2",
          author: "效率工坊",
          certified_org: null,
          icon_url: null,
          homepage: "https://skillhub.cn",
          installed: false,
        },
      ],
      error: null,
    };
  }
  return invoke<SkillHubSearchResponse>("search_skillhub", params);
}

export async function installSkillHubSkill(
  slug: string,
  forceConfirm = false
): Promise<SkillHubInstallResult> {
  if (!isTauriEnv()) {
    return {
      status: "installed",
      message: "已通过安全扫描并安装成功",
      warnings: [],
      script_files: [],
      installed_path: `~/.codex/skills/${slug}`,
    };
  }
  return invoke<SkillHubInstallResult>("install_skillhub_skill", {
    slug,
    forceConfirm,
  });
}

export async function openSkillsFolder(): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("open_skills_folder");
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriEnv()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  return invoke<void>("open_external_url", { url });
}

export async function checkToolboxUpdate(): Promise<ToolboxUpdateInfo> {
  if (!isTauriEnv()) {
    return {
      has_update: false,
      current_version: "1.4.0",
      latest_version: "1.4.0",
      release_url: "https://tangchengjiao.github.io/nuviora-hub/",
    };
  }
  return invoke<ToolboxUpdateInfo>("check_toolbox_update");
}

export async function listenInstallProgress(
  cb: (event: InstallProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<InstallProgressEvent>("install-progress", (e) => cb(e.payload));
}

export async function listenFileDrop(
  cb: (paths: string[]) => void
): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type === "drop" && event.payload.paths.length > 0) {
      cb(event.payload.paths);
    }
  });
}
