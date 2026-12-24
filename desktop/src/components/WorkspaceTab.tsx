import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  Headphones,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  RotateCw,
  Save,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Star,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import type {
  AccountKind,
  AccountProfile,
  CodexDetectResult,
  InstallProgressEvent,
  LocalInstallerCandidate,
  ProfileUsageCacheEntry,
  SkillItemView,
  SupportScenario,
  SystemInfo,
  UsageSnapshot,
  VerifyResult,
} from "../types";
import {
  applyAndLaunch,
  cancelCodexInstall,
  installCodexApp,
  installCodexFromUrl,
  installLocalPackagePath,
  installSkill,
  listenFileDrop,
  listenInstallProgress,
  pickLocalPackageFile,
  scanLocalInstallers,
  verifyApiKey,
} from "../lib/tauriApi";
import { QuotaDashboardCard } from "./QuotaDashboardCard";
import { AddAccountModal } from "./AddAccountModal";
import { getNuvioraSiteMeta, isAnyNuvioraUrl } from "../lib/nuvioraSites";

const MODEL_HINTS: Record<string, string> = {
  "gpt-6.1-sol": "推荐主力 · 综合速度最快",
  "gpt-6.2-astra-pro": "深度推理 · 复杂方案首选",
  "gpt-6.2-astra": "高性价比 · 日常创作分析",
  "gpt-6.2-sol": "高速响应 · 轻量对话",
  "codex-auto-review": "专业代码与流程审查",
};

const DEFAULT_MODELS = [
  "gpt-6.1-sol",
  "gpt-6.2-astra-pro",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6-astra",
  "gpt-5.6-sol",
  "codex-auto-review",
];

const AHA_SCENARIOS = [
  {
    id: "boss-3d-dashboard",
    tag: "老板王炸",
    title: "3D 经营驾驶舱大屏",
    desc: "丢进销售表或财务流水，2 分钟生成双击即开的 3D 交互 BI 经营大屏",
    filePath: "catalog/skills/boss-3d-dashboard/SKILL.md",
    prompt:
      "用 boss-3d-dashboard 技能，把这份月度销售表做成可交互的 3D 经营驾驶舱 HTML 大屏，标出亏损项",
  },
  {
    id: "boss-local-workspace",
    tag: "省 SaaS 费",
    title: "本地 HTML 业务工作台",
    desc: "口述业务规则，2 分钟造出纯本地进销存 / CRM 工作台并导出 Excel",
    filePath: "catalog/skills/boss-local-workspace/SKILL.md",
    prompt:
      "用 boss-local-workspace 技能，按我的生意规则做一个带库存预警和 Excel 导出的本地进销存 HTML 工作台",
  },
  {
    id: "boss-smart-quote",
    tag: "谈单神器",
    title: "智能报价单生成器",
    desc: "自动算阶梯折扣与老板私密毛利，打印隐藏底价，一键导出 A4 PDF",
    filePath: "catalog/skills/boss-smart-quote/SKILL.md",
    prompt:
      "用 boss-smart-quote 技能，按我的产品价目表做一个带老板毛利透视、可一键导出 A4 PDF 的智能报价工作台",
  },
  {
    id: "ecommerce-product-studio",
    tag: "电商卖货",
    title: "电商棚拍主图与编导",
    desc: "随手拍产品图一键生成 4 套商业棚拍主图方案 + 3 条带货口播脚本",
    filePath: "catalog/skills/ecommerce-product-studio/SKILL.md",
    prompt:
      "用 ecommerce-product-studio 技能，帮我为这款产品生成 4 张棚拍场景主图并写 3 条带货口播稿",
  },
];

const QUICK_STARTER_SKILLS = [
  {
    id: "data-excel-analyst",
    tag: "零函数算表",
    title: "Excel 账单数据一键透视",
    desc: "拖入账单自动算毛利、ROI 并标红亏损 SKU",
    filePath: "catalog/skills/data-excel-analyst/SKILL.md",
    prompt:
      "用 data-excel-analyst 技能，分析这份月度销售表，找出高利润爆品和亏损 SKU 并给出调整建议",
  },
  {
    id: "daily-office-copilot",
    tag: "职场通用",
    title: "会议纪要与周报提炼助手",
    desc: "零散语音与聊天记录一键整理为结论纪要与待办",
    filePath: "catalog/skills/daily-office-copilot/SKILL.md",
    prompt:
      "用 daily-office-copilot 技能，帮我把这份零散会议记录整理成标准会议纪要和负责人待办表",
  },
  {
    id: "viral-content-repurposer",
    tag: "自媒体起号",
    title: "自媒体爆款拆解与一鱼多吃",
    desc: "对标文案一键生成小红书图文与抖音分镜脚本",
    filePath: "catalog/skills/viral-content-repurposer/SKILL.md",
    prompt:
      "用 viral-content-repurposer 技能，结合我的业务拆解这份对标文案并生成小红书和抖音成品稿",
  },
];

function maskKey(k: string): string {
  const s = k.trim();
  if (s.length <= 12) return "sk-****";
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

function getHostLabel(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0] || url;
  }
}

interface WorkspaceTabProps {
  sysInfo: SystemInfo | null;
  codexState: CodexDetectResult | null;
  detecting: boolean;
  activeMode: AccountKind;
  activeProfileId: string | null;
  providerName: string;
  officialAuthPresent: boolean;
  officialEmailMasked: string | null;
  officialPlanLabel: string | null;
  catalogReady: boolean;
  activeBaseUrl: string;
  activeKey: string;
  activeModel: string;
  enableFeatures: boolean;
  models: string[];
  usage: UsageSnapshot | null;
  verifying: boolean;
  verifyError: string | null;
  profiles: AccountProfile[];
  installedSkills: SkillItemView[];
  portalUrl: string;
  autoRestartOnSwitch: boolean;
  onToggleAutoRestart: (next: boolean) => void;
  usageCache: Record<string, ProfileUsageCacheEntry>;
  onRefreshDetect: () => Promise<void>;
  onRefreshUsage: (base?: string, key?: string) => Promise<void>;
  onRefreshVault: () => Promise<void>;
  onRefreshSkills: () => Promise<void>;
  onConfigSaved: (params: {
    baseUrl: string;
    apiKey: string;
    model: string;
    enableFeatures: boolean;
    label: string;
    verifyResult: VerifyResult | null;
  }) => Promise<void>;
  onLaunchCodex: () => Promise<void>;
  onRestartCodex: () => Promise<void>;
  onSwitchProfile: (
    profile: AccountProfile,
    autoRestart: boolean
  ) => Promise<void>;
  onCaptureOfficial: (label?: string) => Promise<void>;
  onSaveRelayAccount: (params: {
    kind: "nuviora" | "custom";
    label: string;
    providerName?: string;
    baseUrl: string;
    apiKey: string;
    model: string;
    cachedModels: string[];
    switchImmediately: boolean;
    autoRestart: boolean;
  }) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onGoAccounts: (bay?: AccountKind) => void;
  onGoSkills: () => void;
  onOpenWizard: () => void;
  onOpenSupport: (scenario: SupportScenario) => void;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

export const WorkspaceTab: React.FC<WorkspaceTabProps> = ({
  sysInfo,
  codexState,
  detecting,
  activeMode,
  activeProfileId,
  providerName,
  officialAuthPresent,
  officialEmailMasked,
  officialPlanLabel,
  catalogReady,
  activeBaseUrl,
  activeKey,
  activeModel,
  enableFeatures: initialEnableFeatures,
  models,
  usage,
  verifying,
  verifyError,
  profiles,
  installedSkills,
  portalUrl,
  autoRestartOnSwitch,
  onToggleAutoRestart,
  usageCache,
  onRefreshDetect,
  onRefreshUsage,
  onRefreshSkills,
  onConfigSaved,
  onLaunchCodex,
  onRestartCodex,
  onSwitchProfile,
  onCaptureOfficial,
  onSaveRelayAccount,
  onGoAccounts,
  onGoSkills,
  onOpenWizard,
  onOpenSupport,
  onNotify,
}) => {
  const isReady =
    !!codexState?.installed &&
    (activeMode === "official" || activeKey.trim().length > 0);

  // Local editable form state
  const [apiKey, setApiKey] = useState(activeKey);
  const [keyAlias, setKeyAlias] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState(activeBaseUrl);
  const [model, setModel] = useState(activeModel);
  const [enableFeatures, setEnableFeatures] = useState(initialEnableFeatures);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [maintenanceModalOpen, setMaintenanceModalOpen] = useState(false);

  // Local verify state when typing in editor
  const [localVerifying, setLocalVerifying] = useState(false);
  const [localVerifyRes, setLocalVerifyRes] = useState<VerifyResult | null>(
    null
  );
  const [savingMode, setSavingMode] = useState<"none" | "save" | "launch">(
    "none"
  );

  // Install state
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<InstallProgressEvent | null>(null);
  const [showFallback, setShowFallback] = useState(false);
  const [directUrl, setDirectUrl] = useState("");
  const [scanning, setScanning] = useState(false);
  const [localCandidates, setLocalCandidates] = useState<
    LocalInstallerCandidate[]
  >([]);

  // Launcher & 3-way profile switcher state
  const [launching, setLaunching] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalInitialKind, setAddModalInitialKind] =
    useState<AccountKind>("nuviora");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ahaBusyId, setAhaBusyId] = useState<string | null>(null);

  const debounceRef = useRef<number | null>(null);
  const verifySeqRef = useRef<number>(0);

  useEffect(() => {
    setApiKey(activeKey);
  }, [activeKey]);
  useEffect(() => {
    setBaseUrl(activeBaseUrl);
  }, [activeBaseUrl]);
  useEffect(() => {
    setModel(activeModel);
  }, [activeModel]);
  useEffect(() => {
    setEnableFeatures(initialEnableFeatures);
  }, [initialEnableFeatures]);
  useEffect(() => {
    setLocalVerifyRes(null);
  }, [activeProfileId, activeMode, activeKey, activeBaseUrl]);

  useEffect(() => {
    let unlistenProg: (() => void) | null = null;
    let unlistenDrop: (() => void) | null = null;

    listenInstallProgress((evt) => {
      setProgress(evt);
      if (evt.fallback_needed) setShowFallback(true);
      if (evt.done) {
        setInstalling(false);
        if (evt.success) onRefreshDetect();
      }
    }).then((fn) => {
      unlistenProg = fn;
    });

    listenFileDrop((paths) => {
      const target = paths.find((p) => {
        const l = p.toLowerCase();
        return (
          l.endsWith(".msix") ||
          l.endsWith(".msixbundle") ||
          l.endsWith(".appx") ||
          l.endsWith(".exe") ||
          l.endsWith(".dmg") ||
          l.endsWith(".zip")
        );
      });
      if (target) handleInstallLocalPath(target);
    }).then((fn) => {
      unlistenDrop = fn;
    });

    return () => {
      if (unlistenProg) unlistenProg();
      if (unlistenDrop) unlistenDrop();
    };
  }, []);

  // Auto-verify while editing a new key
  useEffect(() => {
    const trimmed = apiKey.trim();
    if (!trimmed || trimmed.length < 12) {
      setLocalVerifyRes(null);
      return;
    }
    if (trimmed === activeKey && baseUrl === activeBaseUrl) return;

    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      runVerify(baseUrl, trimmed, true);
    }, 600);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [apiKey, baseUrl]);

  const runVerify = async (
    targetBase = baseUrl,
    targetKey = apiKey,
    silent = false
  ): Promise<VerifyResult | null> => {
    const cleanKey = targetKey.trim();
    if (!cleanKey) {
      if (!silent) onNotify("请先粘贴 API 密钥", "error");
      return null;
    }
    const seq = ++verifySeqRef.current;
    setLocalVerifying(true);
    try {
      const res = await verifyApiKey(targetBase, cleanKey);
      if (seq !== verifySeqRef.current) return null;
      setLocalVerifyRes(res);
      if (res.ok && res.models.length > 0 && !res.models.includes(model)) {
        const preferred =
          res.models.find((m) => m.includes("gpt-6.1-sol")) ||
          res.models.find((m) => m.includes("gpt-6")) ||
          res.models[0];
        if (preferred) setModel(preferred);
      }
      if (!silent) {
        onNotify(
          res.ok
            ? `密钥有效！已解锁 ${res.models.length} 个 Codex 模型`
            : res.error || "密钥验证未通过",
          res.ok ? "success" : "error"
        );
      }
      return res;
    } catch (err) {
      if (seq === verifySeqRef.current && !silent)
        onNotify(String(err), "error");
      return null;
    } finally {
      if (seq === verifySeqRef.current) setLocalVerifying(false);
    }
  };

  const handleInstallOfficial = async (isUpgrade = false) => {
    setInstalling(true);
    setShowFallback(false);
    setProgress({
      stage: "prepare",
      percent: 6,
      message: isWin
        ? isUpgrade
          ? "正在直连微软国内高速节点检查最新版 Codex..."
          : "正在直连微软国内高速节点获取官方正版 Codex（免代理、免跳商店）..."
        : "正在直连官方高速通道下载最新版 Codex...",
      done: false,
      success: false,
      fallback_needed: false,
      region_hint: false,
    });
    try {
      const detected = await installCodexApp(isUpgrade);
      await onRefreshDetect();
      if (detected.installed) {
        onNotify(
          isUpgrade
            ? "Codex 桌面端已更新至官方最新版！"
            : "官方正版 Codex 桌面端安装成功！",
          "success"
        );
      }
    } catch (err) {
      const msg = String(err);
      if (!msg.includes("已取消")) {
        setShowFallback(true);
      }
      onNotify(msg, msg.includes("已取消") ? "info" : "error");
    } finally {
      setInstalling(false);
    }
  };

  const handleCancelInstall = async () => {
    await cancelCodexInstall();
    onNotify("正在取消下载（已下进度将自动保留支持断点续传）", "info");
  };

  const handleInstallFromDirectUrl = async () => {
    const u = directUrl.trim();
    if (!u) {
      onNotify("请先粘贴安装包直链地址（http:// 或 https://）", "error");
      return;
    }
    setInstalling(true);
    setProgress({
      stage: "downloading",
      percent: 8,
      message: "正在连接所填直链下载安装包并校验官方数字签名...",
      done: false,
      success: false,
      fallback_needed: false,
      region_hint: false,
    });
    try {
      const detected = await installCodexFromUrl(u);
      await onRefreshDetect();
      if (detected.installed) {
        setDirectUrl("");
        setShowFallback(false);
        onNotify("官方签名校验通过，Codex 已安装完成！", "success");
      } else {
        onNotify(
          "已通过官方签名校验并启动安装程序，请按屏幕提示完成安装后点击刷新。",
          "info"
        );
      }
    } catch (err) {
      setProgress(null);
      onNotify(String(err), "error");
    } finally {
      setInstalling(false);
    }
  };

  const handleScanDownloads = async () => {
    setScanning(true);
    try {
      const list = await scanLocalInstallers();
      setLocalCandidates(list);
      onNotify(
        list.length > 0
          ? `自动找到 ${list.length} 个离线安装包，点一下即可安装！`
          : "未在「下载」或「桌面」发现安装包，可联系顾问领取国内离线包",
        list.length > 0 ? "success" : "info"
      );
    } finally {
      setScanning(false);
    }
  };

  const handlePickLocal = async () => {
    try {
      const picked = await pickLocalPackageFile();
      if (picked) await handleInstallLocalPath(picked);
    } catch (err) {
      onNotify(String(err), "error");
    }
  };

  const handleInstallLocalPath = async (filePath: string) => {
    setInstalling(true);
    setProgress({
      stage: "installing",
      percent: 30,
      message: "正在安装所选本地离线包...",
      done: false,
      success: false,
      fallback_needed: false,
      region_hint: false,
    });
    try {
      const detected = await installLocalPackagePath(filePath);
      await onRefreshDetect();
      if (detected.installed) {
        setShowFallback(false);
        onNotify("离线安装包已成功装入本机！", "success");
      }
    } catch (err) {
      setProgress(null);
      onNotify(String(err), "error");
    } finally {
      setInstalling(false);
    }
  };

  const handleSaveConfig = async (
    shouldOpenCodex: boolean,
    forceSave = false
  ) => {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      onNotify("请先粘贴你的专属 API 密钥", "error");
      return;
    }
    setSavingMode(shouldOpenCodex ? "launch" : "save");
    try {
      let verified = localVerifyRes;
      const keyUnchangedAndValid =
        cleanKey === activeKey &&
        baseUrl === activeBaseUrl &&
        !verifyError &&
        !!usage;

      if (!forceSave && !keyUnchangedAndValid && (!verified || !verified.ok)) {
        verified = await runVerify(baseUrl, cleanKey, true);
        if (!verified || !verified.ok) {
          onNotify(
            verified?.error ||
              "密钥验真未通过，为保护原有配置已暂缓写入（可核对密钥或点“强制保存”）",
            "error"
          );
          return;
        }
      }

      const autoLabel =
        keyAlias.trim() ||
        profiles.find((p) => p.relay?.api_key === cleanKey)?.label ||
        (verified?.usage?.mode === "quota_limited"
          ? "诺维限额体验密钥"
          : verified?.usage?.mode === "unrestricted"
          ? "诺维主力钱包"
          : isAnyNuvioraUrl(baseUrl)
          ? "诺维算力密钥"
          : `${getHostLabel(baseUrl)} 中转`);

      const effectiveModel = (() => {
        if (verified?.ok && verified.models.length > 0) {
          if (verified.models.includes(model)) return model;
          return (
            verified.models.find((m) => m.includes("gpt-6.1-sol")) ||
            verified.models.find((m) => m.includes("gpt-6")) ||
            verified.models[0]
          );
        }
        return model;
      })();

      const curProfile = profiles.find((p) => p.id === activeProfileId);
      const res = await applyAndLaunch({
        baseUrl,
        apiKey: cleanKey,
        model: effectiveModel,
        enableFeatures,
        shouldLaunch: shouldOpenCodex,
        shouldRestart: shouldOpenCodex && !!codexState?.running,
        label: autoLabel,
        providerName: curProfile?.relay?.provider_name,
        providerId: curProfile?.relay?.provider_id,
        models: verified?.models?.length ? verified.models : models,
      });

      await onConfigSaved({
        baseUrl,
        apiKey: cleanKey,
        model: effectiveModel,
        enableFeatures,
        label: autoLabel,
        verifyResult: verified,
      });

      if (codexState?.installed) {
        setMaintenanceModalOpen(false);
      }
      await onRefreshDetect();
      onNotify(
        res.message,
        shouldOpenCodex && !res.launched ? "info" : "success"
      );
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSavingMode("none");
    }
  };

  // Inline quick model switch on top ready bar (relay modes)
  const handleQuickModelChange = async (newModel: string) => {
    setModel(newModel);
    if (activeMode === "official" || !activeKey.trim()) return;
    const curProfile = profiles.find((p) => p.id === activeProfileId);
    try {
      await applyAndLaunch({
        baseUrl: activeBaseUrl,
        apiKey: activeKey,
        model: newModel,
        enableFeatures,
        shouldLaunch: false,
        providerName: curProfile?.relay?.provider_name,
        providerId: curProfile?.relay?.provider_id,
        models: availableModels,
      });
      await onConfigSaved({
        baseUrl: activeBaseUrl,
        apiKey: activeKey,
        model: newModel,
        enableFeatures,
        label: curProfile?.label || "当前配置",
        verifyResult: null,
      });
      onNotify(
        `已切换默认模型为 ${newModel} 并同步 Codex 模型目录（重启 Codex 生效）`,
        "success"
      );
    } catch (err) {
      onNotify(String(err), "error");
    }
  };

  const handleLaunchClick = async () => {
    setLaunching(true);
    try {
      await onLaunchCodex();
      await onRefreshDetect();
    } finally {
      setLaunching(false);
    }
  };

  const handleRestartClick = async () => {
    setRestarting(true);
    try {
      await onRestartCodex();
      await onRefreshDetect();
    } finally {
      setRestarting(false);
    }
  };

  const handleCopyPrompt = async (skill: SkillItemView) => {
    try {
      await navigator.clipboard.writeText(skill.prompt_example);
      setCopiedId(skill.id);
      onNotify("已复制示例指令，打开 Codex 直接粘贴发送即可！", "success");
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify("复制失败", "error");
    }
  };

  // 30-second Aha-Moment loop: install skill + copy battle-tested prompt + launch Codex in 1 click!
  const handleRunAhaScenario = async (sc: {
    id: string;
    title: string;
    filePath: string;
    prompt: string;
  }) => {
    setAhaBusyId(sc.id);
    try {
      const alreadyInstalled = installedSkills.some((s) => s.id === sc.id);
      if (!alreadyInstalled) {
        await installSkill(sc.id, sc.filePath);
        await onRefreshSkills();
      }
      const pasteShortcut = isWin ? "Ctrl+V" : "Cmd+V";
      try {
        await navigator.clipboard.writeText(sc.prompt);
      } catch {
        // ignore clipboard denial in headless preview
      }
      await onLaunchCodex();
      onNotify(
        `已装好「${sc.title}」并复制实战指令，在 Codex 输入框按 ${pasteShortcut} 回车即可看到效果！`,
        "success"
      );
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setAhaBusyId(null);
    }
  };

  const availableModels =
    localVerifyRes?.ok && localVerifyRes.models.length > 0
      ? localVerifyRes.models
      : models.length > 0
      ? models
      : DEFAULT_MODELS;

  const isWin = !sysInfo || sysInfo.os === "windows";
  const activeProfile = profiles.find((p) => p.id === activeProfileId) || null;
  const hasOfficialInVault = profiles.some((p) => p.kind === "official");

  const displayedUsage =
    localVerifyRes?.ok && localVerifyRes.usage ? localVerifyRes.usage : usage;
  const displayedModels =
    localVerifyRes?.ok && localVerifyRes.models.length > 0
      ? localVerifyRes.models
      : models;
  const displayedError =
    localVerifyRes && !localVerifyRes.ok ? localVerifyRes.error : verifyError;
  const displayedKey = apiKey.trim() || activeKey;

  const openAddModal = (kind: AccountKind) => {
    setAddModalInitialKind(kind);
    setAddModalOpen(true);
  };

  // Reusable Config Form Block (pass includeKeyForm=false inside Ready cockpit drawer to avoid duplicate editor)
  const renderConfigEditor = (includeKeyForm = true) => (
    <div className="space-y-4">
      {/* Step 1: Codex Desktop Install Status */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft overflow-hidden">
        {detecting ? (
          <div className="px-4 py-3.5 flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>正在检测本机 Codex 桌面端安装状态...</span>
          </div>
        ) : codexState?.installed && !installing && !showFallback ? (
          <div className="px-4 py-3 flex items-center justify-between gap-2 bg-emerald-50/70">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-xs font-bold text-emerald-950 truncate">
                第 1 步已完成：官方 Codex 桌面端已就绪
              </span>
              {codexState.version && (
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 shrink-0">
                  v{codexState.version}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => handleInstallOfficial(true)}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
              >
                检查更新
              </button>
              <button
                onClick={() => onRefreshDetect()}
                className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-100"
                title="刷新状态"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    安装官方最新 Codex 桌面端
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isWin
                      ? "直连微软官方国内高速边缘节点下载正版签名包（免代理、免跳微软商店、支持断点续传）。"
                      : "直连官方高速通道下载安装（支持断点续传、粘贴直链或拖入离线包自动验签安装）。"}
                  </p>
                </div>
              </div>
              {!installing && (
                <button
                  onClick={() => onRefreshDetect()}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
                  title="刷新检测"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {installing || (progress && !progress.done) ? (
              <div className="mt-3 rounded-xl bg-blue-50/70 border border-blue-100 p-3">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-blue-900 mb-1.5">
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
                    <span className="truncate">
                      {progress?.message || "正在高速下载中..."}
                    </span>
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-blue-700">
                      {progress?.percent ?? 10}%
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelInstall}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white/90 hover:bg-white border border-blue-200 text-[11px] font-semibold text-slate-600 hover:text-rose-600"
                    >
                      <X className="w-3 h-3" />
                      取消
                    </button>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all duration-300"
                    style={{ width: `${Math.max(6, progress?.percent ?? 10)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleInstallOfficial(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  一键高速安装最新版
                </button>
                <button
                  onClick={() => setShowFallback((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  离线包 / 直链备用安装
                  {showFallback ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}

            {showFallback && !installing && (
              <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5">
                {/* Direct URL Download + Official Signature Gate */}
                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={directUrl}
                      onChange={(e) => setDirectUrl(e.target.value)}
                      placeholder={`粘贴安装包直链（${isWin ? ".msix / .exe" : ".dmg / .zip"}），自动验签直装...`}
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs font-mono placeholder:font-sans"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleInstallFromDirectUrl}
                    disabled={!directUrl.trim()}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold shrink-0"
                  >
                    直链安装
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleScanDownloads}
                    disabled={scanning}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700"
                  >
                    <Search className="w-3.5 h-3.5" />
                    扫描「下载」目录
                  </button>
                  <button
                    onClick={handlePickLocal}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    选择本地安装包
                  </button>
                  <button
                    onClick={() => onOpenSupport("install")}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700"
                  >
                    <Headphones className="w-3.5 h-3.5" />
                    找顾问领国内网盘包
                  </button>
                </div>

                {localCandidates.length > 0 && (
                  <div className="space-y-1.5 flex-1 pb-3">
                    {localCandidates.map((c) => (
                      <div
                        key={c.path}
                        className="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-semibold text-slate-800 truncate">
                          {c.name} ({c.size_mb} MB)
                        </span>
                        <button
                          onClick={() => handleInstallLocalPath(c.path)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-semibold shrink-0"
                        >
                          立即安装
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2 flex items-center gap-2 text-[11.5px] text-slate-500">
                  <Upload className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>
                    已拿到离线包？直接把{" "}
                    <strong className="text-slate-700">
                      {isWin ? ".msix / .exe" : ".dmg / .zip"}
                    </strong>{" "}
                    拖进本窗口即可自动安装。
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step 2: Key & Config + Clear Dual Actions (Beginner Onboarding Only) */}
      {includeKeyForm ? (
        <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
              2
            </span>
            <h3 className="text-sm font-bold text-slate-900">
              粘贴诺维或第三方中转 API 密钥
            </h3>
          </div>
          <button
            onClick={() => onOpenSupport("trial")}
            className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
          >
            <Headphones className="w-3.5 h-3.5" />
            还没有密钥？领体验 Key
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-8 relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="粘贴 sk- 开头密钥，自动验真并生成 Codex 完整模型下拉目录..."
              className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs font-mono text-slate-800 placeholder:font-sans"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
            >
              {showKey ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          <div className="sm:col-span-4 flex gap-2">
            <input
              type="text"
              value={keyAlias}
              onChange={(e) => setKeyAlias(e.target.value)}
              placeholder="备注名(选填)"
              className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs"
            />
            <button
              type="button"
              onClick={() => runVerify(baseUrl, apiKey, false)}
              disabled={localVerifying || !apiKey.trim()}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 shrink-0"
            >
              {localVerifying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              ) : (
                "检测"
              )}
            </button>
          </div>
        </div>

        {/* Inline compact verify feedback with live USD balance preview */}
        {!localVerifying && localVerifyRes && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {localVerifyRes.ok ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                验证通过
                {localVerifyRes.usage?.remaining !== null &&
                  localVerifyRes.usage?.remaining !== undefined && (
                    <span className="font-mono text-emerald-800">
                      · 可用余额 ${localVerifyRes.usage.remaining.toFixed(2)} USD
                    </span>
                  )}
                <span>· 解锁 {localVerifyRes.models.length || 19} 个模型</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-medium">
                <AlertCircle className="w-3.5 h-3.5" />
                {localVerifyRes.error}
              </span>
            )}
          </div>
        )}

        {/* Collapsible Advanced Settings */}
        <div className="pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between text-xs text-slate-500 hover:text-slate-800"
          >
            <span className="inline-flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5" />
              进阶设置（新手无需修改 · 默认模型：{model}）
            </span>
            {showAdvanced ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200/70">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  自定义接口地址 (Base URL)
                </label>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  默认主力模型
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono outline-none focus:border-blue-500"
                >
                  {!availableModels.includes(model) && (
                    <option value={model}>{model}</option>
                  )}
                  {availableModels.map((m) => (
                    <option key={m} value={m}>
                      {MODEL_HINTS[m] ? `${m}（${MODEL_HINTS[m]}）` : m}
                    </option>
                  ))}
                </select>
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableFeatures}
                  onChange={(e) => setEnableFeatures(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>
                  自动生成 Codex 完整模型下拉目录 + 开启生图/联网（无损保留原 MCP 与官方登录快照）
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Crystal-Clear Dual Action Row */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-[11px] text-slate-400">
            自动备份官方登录态并生成 <span className="font-mono">nuviora_model_catalog.json</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {localVerifyRes && !localVerifyRes.ok && (
              <button
                type="button"
                onClick={() => handleSaveConfig(false, true)}
                disabled={savingMode !== "none"}
                className="px-2.5 py-2 rounded-xl text-xs font-medium text-amber-700 hover:bg-amber-50"
              >
                强制保存
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSaveConfig(false, false)}
              disabled={savingMode !== "none"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700 transition-colors"
            >
              {savingMode === "save" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              仅保存配置
            </button>
            <button
              type="button"
              onClick={() => handleSaveConfig(true, false)}
              disabled={savingMode !== "none"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all"
            >
              {savingMode === "launch" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Rocket className="w-3.5 h-3.5" />
              )}
              {codexState?.running ? "保存并重启 Codex" : "保存并启动 Codex"}
            </button>
          </div>
        </div>
      </div>
      ) : (
        <div className="rounded-xl bg-white border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-600">
            需要给账号改名、管理多把密钥或切换第三方中转站？
          </div>
          <button
            type="button"
            onClick={() => onGoAccounts(activeMode)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
          >
            打开「账号与中转」管理舱
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );

  // Ultra-Clean Quick-Switch Card (Strictly max 3 compact zero-clip rows -> entire cockpit fits above 800px fold!)
  const renderAccountSwitcher = () => {
    const activeItem = profiles.find((p) => p.id === activeProfileId) || null;
    const rest = profiles.filter((p) => p.id !== activeProfileId);
    const orderedRest = [
      ...rest.filter((p) => p.pinned),
      ...rest.filter((p) => !p.pinned),
    ];
    const quickList = activeItem
      ? [activeItem, ...orderedRest.slice(0, 2)]
      : orderedRest.slice(0, 3);

    return (
      <section className="h-full flex flex-col rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">常用通道快捷切换</h3>
            <span className="px-1.5 py-0.2 rounded-md bg-slate-100 text-[10.5px] font-bold text-slate-500">
              {profiles.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <label
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer select-none mr-1"
              title="切换通道后自动重启 Codex 立即生效"
            >
              <input
                type="checkbox"
                checked={autoRestartOnSwitch}
                onChange={(e) => onToggleAutoRestart(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>自动重启</span>
            </label>
            <button
              type="button"
              onClick={() => openAddModal("nuviora")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11.5px] font-semibold text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              添加
            </button>
          </div>
        </div>

        {quickList.length === 0 ? (
          <div className="py-5 text-center space-y-2.5">
            <p className="text-xs text-slate-400">
              可同时收纳多个官方会员号、诺维密钥与第三方中转站，随时一键互切
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => openAddModal("official")}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
              >
                收录官方会员
              </button>
              <button
                type="button"
                onClick={() => openAddModal("custom")}
                className="px-3 py-1.5 rounded-lg bg-violet-50 text-violet-700 text-xs font-semibold hover:bg-violet-100"
              >
                接第三方中转
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5 flex-1 pb-3">
            {quickList.map((p) => {
              const isAct = p.id === activeProfileId;
              const isSw = switchingId === p.id;
              const isOfficial = p.kind === "official";
              const isCustom = p.kind === "custom";
              const cachedRem = usageCache[p.id]?.result?.usage?.remaining;

              const cardStyle = isAct
                ? isOfficial
                  ? "bg-emerald-50/75 border-emerald-300"
                  : isCustom
                  ? "bg-violet-50/75 border-violet-300"
                  : "bg-blue-50/75 border-blue-300"
                : "bg-slate-50/70 border-slate-200/75 hover:bg-white hover:border-slate-300";

              const nuvSite =
                p.kind === "nuviora"
                  ? getNuvioraSiteMeta(p.relay?.base_url)
                  : null;

              const kindTag = isOfficial
                ? `官方 · ${p.official?.plan_label || "会员"}`
                : isCustom
                ? p.relay?.provider_name || "第三方中转"
                : nuvSite?.shortLabel || "诺维算力";

              const subLine = isOfficial
                ? `${kindTag} · ${p.official?.email_masked || "OAuth 快照"}`
                : p.kind === "nuviora" && typeof cachedRem === "number"
                ? `${nuvSite?.label || "诺维算力"} · 可用 $${cachedRem.toFixed(2)} USD`
                : `${kindTag} · ${getHostLabel(p.relay?.base_url || "")}`;

              return (
                <div
                  key={p.id}
                  className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors ${cardStyle}`}
                >
                  <div className="min-w-0 flex items-center gap-2.5 flex-1">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isOfficial
                          ? "bg-emerald-100 text-emerald-700"
                          : isCustom
                          ? "bg-violet-100 text-violet-700"
                          : "bg-blue-100 text-blue-700"
                      }`}
                    >
                      {isOfficial ? (
                        <UserCheck className="w-3.5 h-3.5" />
                      ) : isCustom ? (
                        <Server className="w-3.5 h-3.5" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {p.label}
                        </span>
                        {p.pinned && (
                          <Star
                            className="w-3 h-3 text-amber-500 shrink-0"
                            fill="currentColor"
                          />
                        )}
                        {isAct && (
                          <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white text-[10px] font-semibold shrink-0">
                            使用中
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {subLine}
                      </div>
                    </div>
                  </div>

                  {!isAct && (
                    <button
                      type="button"
                      onClick={async () => {
                        setSwitchingId(p.id);
                        try {
                          await onSwitchProfile(p, autoRestartOnSwitch);
                        } finally {
                          setSwitchingId(null);
                        }
                      }}
                      disabled={isSw}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-600 text-[11px] font-bold text-slate-700 shadow-xs transition-colors shrink-0"
                    >
                      {isSw ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        "切换"
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => onGoAccounts(activeMode)}
          className="mt-auto w-full py-2 rounded-xl bg-slate-50 hover:bg-blue-50/70 border border-slate-200/80 hover:border-blue-200 text-xs font-bold text-slate-700 hover:text-blue-700 transition-colors inline-flex items-center justify-center gap-1.5"
        >
          <span>管理全部账号与中转（{profiles.length} 个通道 · 改名 / 分组 / 批量查额）</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>
    );
  };

  // Adaptive Installed Skills / Starter Recommendations Card (Always rich & equal-height!)
  const renderQuickSkills = () => (
    <section className="h-full flex flex-col rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">
            {installedSkills.length > 0 ? "已装技能快捷触发" : "高频实战技能推荐"}
          </h3>
          {installedSkills.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-md bg-indigo-50 text-[10.5px] font-bold text-indigo-600">
              {installedSkills.length}
            </span>
          )}
        </div>
        <button
          onClick={onGoSkills}
          className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-0.5 shrink-0"
        >
          技能库 (9 严选 + 25 万+)
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {installedSkills.length === 0 ? (
        <div className="flex-1 flex flex-col justify-between gap-2">
          <div className="space-y-2">
            {QUICK_STARTER_SKILLS.map((sc) => (
              <div
                key={sc.id}
                className="p-2.5 rounded-xl bg-slate-50/80 hover:bg-indigo-50/40 border border-slate-200/75 hover:border-indigo-200 flex items-center justify-between gap-2.5 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {sc.title}
                    </span>
                    <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold shrink-0">
                      {sc.tag}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {sc.desc}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={ahaBusyId !== null}
                  onClick={() => handleRunAhaScenario(sc)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-50 text-[11px] font-bold text-slate-700 shrink-0 transition-colors"
                >
                  {ahaBusyId === sc.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Rocket className="w-3 h-3 text-indigo-600" />
                  )}
                  装入并用
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onGoSkills}
            className="mt-auto w-full py-2 rounded-xl bg-indigo-50/80 hover:bg-indigo-100/80 border border-indigo-200/70 text-xs font-bold text-indigo-700 transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <span>打开精选技能库（浏览全部 9 严选 + 25 万+ 广场）</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-2 flex-1">
            {installedSkills.slice(0, 4).map((s) => (
              <div
                key={s.id}
                className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/70 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {s.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {s.prompt_example}
                  </div>
                </div>
                <button
                  onClick={() => handleCopyPrompt(s)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-600 text-[11px] font-semibold text-slate-600 shrink-0"
                >
                  {copiedId === s.id ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      已复制
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      复制指令
                    </>
                  )}
                </button>
              </div>
            ))}
            {installedSkills.length < 4 &&
              QUICK_STARTER_SKILLS.filter(
                (sc) => !installedSkills.some((s) => s.id === sc.id)
              )
                .slice(0, 4 - installedSkills.length)
                .map((sc) => (
                  <div
                    key={sc.id}
                    className="p-2.5 rounded-xl bg-white hover:bg-indigo-50/40 border border-dashed border-slate-200 hover:border-indigo-300 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-700 truncate">
                          {sc.title}
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold shrink-0">
                          推荐装入
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {sc.desc}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={ahaBusyId !== null}
                      onClick={() => handleRunAhaScenario(sc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-50 text-[11px] font-semibold text-slate-600 shrink-0 transition-colors"
                    >
                      {ahaBusyId === sc.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Rocket className="w-3 h-3 text-indigo-600" />
                      )}
                      装入并用
                    </button>
                  </div>
                ))}
          </div>

          <button
            type="button"
            onClick={onGoSkills}
            className="mt-auto w-full py-2 rounded-xl bg-slate-50 hover:bg-indigo-50/70 border border-slate-200/80 hover:border-indigo-200 text-xs font-bold text-slate-700 hover:text-indigo-700 transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <span>管理已装技能与 25 万+ SkillHub 广场</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );

  const bannerGradient =
    activeMode === "official"
      ? "from-slate-900 via-emerald-950 to-teal-950"
      : activeMode === "custom"
      ? "from-slate-900 via-violet-950 to-indigo-950"
      : "from-slate-900 via-blue-950 to-indigo-950";

  const isLowBalance =
    activeMode !== "official" &&
    !!usage &&
    usage.mode !== "unsupported" &&
    (usage.status === "exhausted" ||
      (usage.remaining !== null && usage.remaining <= 0.2));

  return (
    <div className="flex-1 flex flex-col gap-4 pb-1">
      {/* Gentle Low-Balance Care Strip (Only when truly running low/exhausted!) */}
      {isReady && isLowBalance && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>当前算力额度即将用尽</strong>（剩余{" "}
              <span className="font-mono font-bold">
                ${(usage?.remaining ?? 0).toFixed(2)} USD
              </span>
              ），为避免 Codex 对话突然报错中断，建议提前续费或切至右侧其他可用通行证。
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenSupport("recharge")}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
          >
            联系顾问续费
          </button>
        </div>
      )}

      {/* Ready Top Full-Width Launch Strip */}
      {isReady && (
        <div
          className={`rounded-2xl bg-gradient-to-r ${bannerGradient} px-5 py-3.5 text-white shadow-card flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              <span className="text-sm font-bold">
                {activeMode === "official"
                  ? `Codex 官方直连 · ${officialPlanLabel || "会员模式"}`
                  : activeMode === "custom"
                  ? `Codex 第三方中转 · ${providerName}`
                  : "Codex 桌面端已就绪"}
              </span>
              {codexState?.version && (
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-sky-200">
                  v{codexState.version}
                </span>
              )}
            </div>

            {activeMode !== "official" ? (
              <>
                <span className="text-slate-500 hidden sm:inline">|</span>
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  <span>主力模型：</span>
                  <select
                    value={model}
                    onChange={(e) => handleQuickModelChange(e.target.value)}
                    className="bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg px-2 py-1 text-xs font-mono text-sky-200 outline-none cursor-pointer"
                  >
                    {!availableModels.includes(model) && (
                      <option value={model} className="text-slate-900">
                        {model}
                      </option>
                    )}
                    {availableModels.map((m) => (
                      <option key={m} value={m} className="text-slate-900">
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <span className="text-xs text-emerald-200/90 hidden sm:inline">
                | 官方限流时点右侧 1 秒切诺维算力无缝续命
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMaintenanceModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 transition-colors"
              title="检查 Codex 更新、重装或导入离线安装包"
            >
              <Settings2 className="w-3.5 h-3.5 text-sky-300" />
              <span className="hidden md:inline">更新 / 维护</span>
            </button>
            <button
              onClick={handleRestartClick}
              disabled={restarting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-100 transition-colors"
              title="切换账号/中转或装完新技能后重启 Codex 立即生效"
            >
              <RotateCw
                className={`w-3.5 h-3.5 ${restarting ? "animate-spin" : ""}`}
              />
              重启 Codex
            </button>
            <button
              onClick={handleLaunchClick}
              disabled={launching}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 text-white text-xs font-bold shadow-lg shadow-blue-950/40 transition-all"
            >
              {launching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Rocket className="w-3.5 h-3.5" />
              )}
              立即启动 Codex
            </button>
          </div>
        </div>
      )}

      {/* Main Content: Balanced Equal-Height 2-Row Adaptive Bento Cockpit for Ready Users */}
      {isReady ? (
        <div className="flex-1 flex flex-col gap-4">
          {/* Row 1: Hero Account/Quota Card (7 cols) + Quick Switcher (5 cols), pixel-aligned equal height */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7 flex flex-col">
              <QuotaDashboardCard
                activeMode={activeMode}
                providerName={providerName}
                officialEmailMasked={officialEmailMasked}
                officialPlanLabel={officialPlanLabel}
                catalogReady={catalogReady}
                apiKey={displayedKey}
                models={displayedModels}
                usage={displayedUsage}
                loading={verifying || localVerifying}
                error={displayedError}
                portalUrl={portalUrl}
                onRefresh={() => onRefreshUsage(activeBaseUrl, activeKey)}
                onCaptureOfficial={() => onCaptureOfficial()}
                onGoSetup={() => onGoAccounts(activeMode)}
                onOpenSupport={onOpenSupport}
              />
            </div>

            <div className="lg:col-span-5 flex flex-col">
              {renderAccountSwitcher()}
            </div>
          </div>

          {/* Row 2: 30-Second Flagship Scenario Launchpad (7 cols) + Quick Skills (5 cols), stretches cleanly on tall screens */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1">
            <section className="lg:col-span-7 h-full flex flex-col rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 shrink-0">
                    30 秒开箱实战 · 老板王炸场景
                  </h3>
                  <span className="hidden xl:inline-block text-[11px] text-slate-400 truncate">
                    点即装技能 + 复制指令（{isWin ? "Ctrl+V" : "Cmd+V"} 出成品）
                  </span>
                </div>
              </div>

              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 sm:auto-rows-fr gap-2.5">
                {AHA_SCENARIOS.map((sc) => {
                  const isInstalled = installedSkills.some(
                    (s) => s.id === sc.id
                  );
                  return (
                    <div
                      key={sc.id}
                      className="p-3 rounded-xl bg-slate-50/80 hover:bg-blue-50/45 border border-slate-200/80 hover:border-blue-200 flex flex-col justify-between gap-2 transition-all"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {sc.title}
                          </span>
                          <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold shrink-0">
                            {sc.tag}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 leading-relaxed line-clamp-2">
                          {sc.desc}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10.5px] text-slate-400">
                          {isInstalled ? "✓ 已就绪" : "免费内置严选"}
                        </span>
                        <button
                          type="button"
                          disabled={ahaBusyId !== null}
                          onClick={() => handleRunAhaScenario(sc)}
                          className="group inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-blue-600 hover:text-white border border-slate-200 hover:border-blue-600 disabled:opacity-50 text-[11px] font-bold text-slate-700 transition-colors"
                        >
                          {ahaBusyId === sc.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Rocket className="w-3 h-3 text-blue-600 group-hover:text-white" />
                          )}
                          {isInstalled ? "复制指令并用" : "一键装入试用"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Integrated Calm Utility Footer Strip inside Bento Card (Zero floating orphan bar!) */}
              <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  当前通道：
                  <strong className="text-slate-800">
                    {activeProfile?.label || providerName}
                  </strong>
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onGoAccounts(activeMode)}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200/80 text-slate-700 hover:text-blue-700 font-semibold transition-colors"
                  >
                    管理账号与中转
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaintenanceModalOpen(true)}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-700 font-semibold transition-colors"
                  >
                    检查 Codex 更新
                  </button>
                  <button
                    type="button"
                    onClick={onOpenWizard}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-600 font-semibold transition-colors"
                  >
                    重看新手引导
                  </button>
                </div>
              </div>
            </section>

            <div className="lg:col-span-5 flex flex-col">
              {renderQuickSkills()}
            </div>
          </div>
        </div>
      ) : (
        /* Ultra-Focused Beginner Single-Track Mode (65% less visual noise!) */
        <div className="max-w-3xl mx-auto space-y-4 pt-1">
          <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-5 py-4 text-white shadow-card flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold tracking-tight">
                2 分钟配通你的 AI 桌面工作台
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                只需按顺序完成下方 2 步，完成后自动解锁实时余额看板、三栖账号切换与 25 万+ 技能库
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold">
              <span
                className={`px-2.5 py-1 rounded-full ${
                  codexState?.installed
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                    : "bg-blue-500/25 text-sky-200 border border-sky-400/40"
                }`}
              >
                {codexState?.installed ? "✓ ① 已装 Codex" : "① 安装 Codex"}
              </span>
              <span className="text-slate-500">→</span>
              <span className="px-2.5 py-1 rounded-full bg-white/10 text-slate-200 border border-white/15">
                ② 激活算力
              </span>
            </div>
          </div>

          {renderConfigEditor()}

          {/* Quiet secondary shortcut for existing official ChatGPT Plus/Pro/Team members */}
          <div className="px-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              已有 ChatGPT 官方会员号（Plus / Pro / Team）？
              <button
                type="button"
                onClick={() => openAddModal("official")}
                className="ml-1 font-bold text-emerald-700 hover:underline"
              >
                一键收录官方号直接用 →
              </button>
            </span>
            <button
              type="button"
              onClick={() => openAddModal("custom")}
              className="text-slate-500 hover:text-violet-700 font-semibold"
            >
              接入其他第三方中转站 →
            </button>
          </div>
        </div>
      )}

      {/* Clean Codex Update & Maintenance Modal */}
      {maintenanceModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setMaintenanceModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Codex 客户端更新与离线包维护
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMaintenanceModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50/50 max-h-[75vh] overflow-y-auto">
              {renderConfigEditor(false)}
            </div>
          </div>
        </div>
      )}

      {/* 3-Way Add Account / Relay Modal */}
      <AddAccountModal
        open={addModalOpen}
        initialKind={addModalInitialKind}
        officialAuthPresent={officialAuthPresent}
        officialEmailMasked={officialEmailMasked}
        officialPlanLabel={officialPlanLabel}
        onClose={() => setAddModalOpen(false)}
        onCaptureOfficial={onCaptureOfficial}
        onSaveRelay={(params) =>
          onSaveRelayAccount({
            ...params,
            autoRestart: autoRestartOnSwitch,
          })
        }
        onOpenSupport={onOpenSupport}
      />
    </div>
  );
};
