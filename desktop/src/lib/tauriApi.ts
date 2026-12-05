import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  ApplyResult,
  CodexDetectResult,
  ExistingConfig,
  InstallProgressEvent,
  SkillCatalogResponse,
  SystemInfo,
  ToolboxUpdateInfo,
  VerifyResult,
} from "../types";

export const isTauriEnv = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const MOCK_SKILLS: SkillCatalogResponse = {
  source: "预览演示数据",
  updated_at: "2026-12-05",
  skills: [
    {
      id: "ecommerce-product-studio",
      name: "电商棚拍主图与带货编导",
      category: "电商出图",
      badge: "热门必装",
      summary:
        "随手拍产品图一键生成 4 套商业棚拍主图方案、原生出图与 3 条 30 秒带货口播脚本。",
      prompt_example:
        "用 ecommerce-product-studio 技能，帮我为这款产品生成 4 张棚拍场景主图并写 3 条带货口播稿",
      author: "阿诺精选 · 开源免费",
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
      author: "阿诺精选 · 开源免费",
      file_path: "catalog/skills/viral-content-repurposer/SKILL.md",
      installed: false,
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
      author: "阿诺精选 · 开源免费",
      file_path: "catalog/skills/social-account-doctor/SKILL.md",
      installed: false,
    },
    {
      id: "daily-office-copilot",
      name: "会议纪要与周报方案提炼助手",
      category: "效率办公",
      badge: "职场通用",
      summary:
        "把杂乱的语音转写、聊天记录、PDF 或表格资料，一键整理成结构化会议纪要、行动项清单与汇报周报。",
      prompt_example:
        "用 daily-office-copilot 技能，帮我把这份零散会议记录整理成标准会议纪要和负责人待办表",
      author: "阿诺精选 · 开源免费",
      file_path: "catalog/skills/daily-office-copilot/SKILL.md",
      installed: false,
    },
  ],
};

export async function getSystemInfo(): Promise<SystemInfo> {
  if (!isTauriEnv()) {
    return {
      os: "windows",
      app_version: "1.0.0",
      config_path: "C:\\Users\\Demo\\.codex\\config.toml",
      skills_dir: "C:\\Users\\Demo\\.codex\\skills",
      default_base_url: "https://api.nuviora.pro/v1",
    };
  }
  return invoke<SystemInfo>("get_system_info");
}

export async function detectCodexApp(): Promise<CodexDetectResult> {
  if (!isTauriEnv()) {
    return {
      installed: false,
      app_name: null,
      version: null,
      winget_available: true,
    };
  }
  return invoke<CodexDetectResult>("detect_codex_app");
}

export async function installCodexApp(
  isUpgrade = false
): Promise<CodexDetectResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 1200));
    return {
      installed: true,
      app_name: "OpenAI.ChatGPT",
      version: "1.2026.1201",
      winget_available: true,
    };
  }
  return invoke<CodexDetectResult>("install_codex_app", {
    isUpgrade,
  });
}

export async function pickAndInstallLocalPackage(): Promise<CodexDetectResult> {
  if (!isTauriEnv()) {
    return {
      installed: true,
      app_name: "OpenAI.Codex",
      version: "1.2026.1201",
      winget_available: true,
    };
  }
  return invoke<CodexDetectResult>("pick_and_install_local_package");
}

export async function readExistingConfig(): Promise<ExistingConfig> {
  if (!isTauriEnv()) {
    return {
      exists: false,
      base_url: "https://api.nuviora.pro/v1",
      api_key: "",
      model: "gpt-6.1-sol",
      enable_features: true,
    };
  }
  return invoke<ExistingConfig>("read_existing_config");
}

export async function verifyApiKey(
  baseUrl: string,
  apiKey: string
): Promise<VerifyResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 600));
    return {
      ok: apiKey.startsWith("sk-"),
      models: [
        "gpt-6.1-sol",
        "gpt-6.2-astra-pro",
        "gpt-6.2-astra",
        "gpt-6.2-sol",
        "gpt-6-astra",
        "codex-auto-review",
      ],
      balance_text: "$14.20",
      usage_summary: "已消耗 $0.80",
      error: apiKey.startsWith("sk-") ? null : "演示模式请输入 sk- 开头密钥",
    };
  }
  return invoke<VerifyResult>("verify_api_key", {
    baseUrl,
    apiKey,
  });
}

export async function applyAndLaunch(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  enableFeatures: boolean;
  shouldLaunch: boolean;
}): Promise<ApplyResult> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 500));
    return {
      ok: true,
      config_path: "~/.codex/config.toml",
      launched: true,
      message: "配置已写入并已自动为你启动桌面端！",
    };
  }
  return invoke<ApplyResult>("apply_and_launch", params);
}

export async function launchCodexApp(): Promise<boolean> {
  if (!isTauriEnv()) return true;
  return invoke<boolean>("launch_codex_app");
}

export async function fetchSkillCatalog(): Promise<SkillCatalogResponse> {
  if (!isTauriEnv()) {
    return MOCK_SKILLS;
  }
  return invoke<SkillCatalogResponse>("fetch_skill_catalog");
}

export async function installSkill(
  skillId: string,
  filePath: string
): Promise<string> {
  if (!isTauriEnv()) {
    await new Promise((r) => setTimeout(r, 400));
    return `~/.codex/skills/${skillId}/SKILL.md`;
  }
  return invoke<string>("install_skill", { skillId, filePath });
}

export async function uninstallSkill(skillId: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("uninstall_skill", { skillId });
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
      current_version: "1.0.0",
      latest_version: "1.0.0",
      release_url: "https://github.com/tangchengjiao/anuo-ai-toolbox/releases",
    };
  }
  return invoke<ToolboxUpdateInfo>("check_toolbox_update");
}

export async function listenInstallProgress(
  cb: (event: InstallProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriEnv()) {
    return () => {};
  }
  return listen<InstallProgressEvent>("install-progress", (e) => cb(e.payload));
}
