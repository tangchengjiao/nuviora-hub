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
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  RotateCw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  CodexDetectResult,
  InstallProgressEvent,
  KeyProfile,
  LocalInstallerCandidate,
  SkillItemView,
  SupportScenario,
  SystemInfo,
  UsageSnapshot,
  VerifyResult,
} from "../types";
import {
  applyAndLaunch,
  installCodexApp,
  installLocalPackagePath,
  listenFileDrop,
  listenInstallProgress,
  openExternalUrl,
  pickLocalPackageFile,
  scanLocalInstallers,
  verifyApiKey,
} from "../lib/tauriApi";
import { QuotaDashboardCard } from "./QuotaDashboardCard";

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

function maskKey(k: string): string {
  const s = k.trim();
  if (s.length <= 12) return "sk-****";
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

interface WorkspaceTabProps {
  sysInfo: SystemInfo | null;
  codexState: CodexDetectResult | null;
  detecting: boolean;
  activeBaseUrl: string;
  activeKey: string;
  activeModel: string;
  enableFeatures: boolean;
  models: string[];
  usage: UsageSnapshot | null;
  verifying: boolean;
  verifyError: string | null;
  profiles: KeyProfile[];
  installedSkills: SkillItemView[];
  portalUrl: string;
  onRefreshDetect: () => Promise<void>;
  onRefreshUsage: (base?: string, key?: string) => Promise<void>;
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
  onSwitchProfile: (profile: KeyProfile) => Promise<void>;
  onAddProfile: (label: string, apiKey: string) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onGoSkills: () => void;
  onOpenSupport: (scenario: SupportScenario) => void;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

export const WorkspaceTab: React.FC<WorkspaceTabProps> = ({
  sysInfo,
  codexState,
  detecting,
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
  onRefreshDetect,
  onRefreshUsage,
  onConfigSaved,
  onLaunchCodex,
  onRestartCodex,
  onSwitchProfile,
  onAddProfile,
  onDeleteProfile,
  onGoSkills,
  onOpenSupport,
  onNotify,
}) => {
  const isReady = !!codexState?.installed && activeKey.trim().length > 8;

  // Local editable form state
  const [apiKey, setApiKey] = useState(activeKey);
  const [keyAlias, setKeyAlias] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState(activeBaseUrl);
  const [model, setModel] = useState(activeModel);
  const [enableFeatures, setEnableFeatures] = useState(initialEnableFeatures);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [expandEditor, setExpandEditor] = useState(!isReady);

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
  const [regionHint, setRegionHint] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [localCandidates, setLocalCandidates] = useState<
    LocalInstallerCandidate[]
  >([]);

  // Launcher & profile state
  const [launching, setLaunching] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [showAddProfile, setShowAddProfile] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newKey, setNewKey] = useState("");
  const [addingProfile, setAddingProfile] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
    setExpandEditor(!isReady);
  }, [isReady]);

  useEffect(() => {
    let unlistenProg: (() => void) | null = null;
    let unlistenDrop: (() => void) | null = null;

    listenInstallProgress((evt) => {
      setProgress(evt);
      if (evt.fallback_needed) setShowFallback(true);
      if (evt.region_hint) setRegionHint(true);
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
            ? `密钥有效！已解锁 ${res.models.length} 个模型`
            : res.error || "密钥验证未通过",
          res.ok ? "success" : "error"
        );
      }
      return res;
    } catch (err) {
      if (seq === verifySeqRef.current && !silent) onNotify(String(err), "error");
      return null;
    } finally {
      if (seq === verifySeqRef.current) setLocalVerifying(false);
    }
  };

  const handleInstallOfficial = async (isUpgrade = false) => {
    setInstalling(true);
    setShowFallback(false);
    setRegionHint(false);
    setProgress({
      stage: "prepare",
      percent: 10,
      message: isUpgrade
        ? "正在通过官方源检查最新 Codex 桌面端..."
        : "正在通过官方源原地下载并安装最新 Codex 桌面端...",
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
          isUpgrade ? "Codex 桌面端已更新至最新版！" : "官方 Codex 桌面端安装成功！",
          "success"
        );
      }
    } catch (err) {
      setShowFallback(true);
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
      onNotify(String(err), "error");
    } finally {
      setInstalling(false);
    }
  };

  // Distinct action: saveOnly vs saveAndLaunch (NEVER switches internal tabs!)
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
        cleanKey === activeKey && baseUrl === activeBaseUrl && !verifyError && !!usage;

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

      const res = await applyAndLaunch({
        baseUrl,
        apiKey: cleanKey,
        model,
        enableFeatures,
        shouldLaunch: shouldOpenCodex,
        shouldRestart: shouldOpenCodex && !!codexState?.running,
      });

      const autoLabel =
        keyAlias.trim() ||
        profiles.find((p) => p.api_key === cleanKey)?.label ||
        (verified?.usage?.mode === "quota_limited"
          ? "限额体验密钥"
          : verified?.usage?.mode === "unrestricted"
          ? "主力钱包密钥"
          : "诺维 AI 密钥");

      await onConfigSaved({
        baseUrl,
        apiKey: cleanKey,
        model,
        enableFeatures,
        label: autoLabel,
        verifyResult: verified,
      });

      if (codexState?.installed) {
        setExpandEditor(false);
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

  // Inline quick model switch on top ready bar
  const handleQuickModelChange = async (newModel: string) => {
    setModel(newModel);
    if (!activeKey.trim()) return;
    try {
      await applyAndLaunch({
        baseUrl: activeBaseUrl,
        apiKey: activeKey,
        model: newModel,
        enableFeatures,
        shouldLaunch: false,
      });
      await onConfigSaved({
        baseUrl: activeBaseUrl,
        apiKey: activeKey,
        model: newModel,
        enableFeatures,
        label:
          profiles.find((p) => p.api_key === activeKey)?.label || "当前密钥",
        verifyResult: null,
      });
      onNotify(`已切换默认模型为 ${newModel}（重启 Codex 生效）`, "success");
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

  const handleCreateProfile = async () => {
    if (!newKey.trim()) {
      onNotify("请输入新密钥", "error");
      return;
    }
    setAddingProfile(true);
    try {
      await onAddProfile(newLabel.trim() || "新保存密钥", newKey.trim());
      setNewLabel("");
      setNewKey("");
      setShowAddProfile(false);
    } finally {
      setAddingProfile(false);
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

  const availableModels =
    localVerifyRes?.ok && localVerifyRes.models.length > 0
      ? localVerifyRes.models
      : models.length > 0
      ? models
      : DEFAULT_MODELS;

  const isWin = !sysInfo || sysInfo.os === "windows";
  const activeProfileName =
    profiles.find((p) => p.api_key === activeKey)?.label || "当前配置密钥";

  // Effective preview usage for right-column mirror while typing
  const displayedUsage =
    localVerifyRes?.ok && localVerifyRes.usage ? localVerifyRes.usage : usage;
  const displayedModels =
    localVerifyRes?.ok && localVerifyRes.models.length > 0
      ? localVerifyRes.models
      : models;
  const displayedError =
    localVerifyRes && !localVerifyRes.ok ? localVerifyRes.error : verifyError;
  const displayedKey = apiKey.trim() || activeKey;

  // Reusable Config Form Block
  const renderConfigEditor = () => (
    <div className="space-y-4">
      {/* Step 1: Codex Desktop Install Status */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft overflow-hidden">
        {detecting ? (
          <div className="px-4 py-3.5 flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>正在检测本机 Codex 桌面端安装状态...</span>
          </div>
        ) : codexState?.installed && !installing ? (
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
                      ? "优先通过微软商店正版直装，无需跳网页；若受地区/网络限制，支持扫描或拖入离线包。"
                      : "5 秒探测官方直连通道；若国内受限可领离线包后拖入本窗口自动安装。"}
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
                <div className="flex items-center justify-between text-xs font-semibold text-blue-900 mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    {progress?.message || "正在安装中..."}
                  </span>
                  <span className="font-mono text-blue-700">
                    {progress?.percent ?? 15}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all duration-500"
                    style={{ width: `${Math.max(8, progress?.percent ?? 15)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleInstallOfficial(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  一键自动安装最新版
                </button>
                <button
                  onClick={() => setShowFallback((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  离线包导入 / 备用方式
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
                {regionHint && isWin && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                    <span>
                      微软商店中国区暂未上架该应用，改系统地区为香港/新加坡（不影响中文）即可解锁。
                    </span>
                    <button
                      onClick={() =>
                        openExternalUrl("ms-settings:regionformatting")
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      打开地区设置
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {isWin && (
                    <button
                      onClick={() =>
                        openExternalUrl(
                          "ms-windows-store://pdp/?ProductId=9PLM9XGG6VKS"
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
                    >
                      <Store className="w-3.5 h-3.5 text-blue-600" />
                      打开微软商店
                    </button>
                  )}
                  <button
                    onClick={handleScanDownloads}
                    disabled={scanning}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700"
                  >
                    <Search className="w-3.5 h-3.5" />
                    自动扫描「下载」目录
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
                    找顾问领国内离线包
                  </button>
                </div>

                {localCandidates.length > 0 && (
                  <div className="space-y-1.5">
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
                      {isWin ? ".Msix / .exe" : ".dmg / .zip"}
                    </strong>{" "}
                    拖进本窗口即可自动安装。
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step 2: Key & Config + Clear Dual Actions */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
              2
            </span>
            <h3 className="text-sm font-bold text-slate-900">
              粘贴专属 API 密钥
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
              placeholder="粘贴 sk- 开头密钥，自动验真并点亮右侧美元额度..."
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

        {/* Inline compact verify feedback */}
        {!localVerifying && localVerifyRes && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {localVerifyRes.ok ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                验证通过 · 解锁 {localVerifyRes.models.length || 19} 个模型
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
                  自动开启全系模型发现 + 原生图像生成 + 实时联网搜索（无损保留原 MCP 配置）
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Crystal-Clear Dual Action Row: Save Only vs Save & Launch Codex */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-[11px] text-slate-400">
            写入本地 <span className="font-mono">~/.codex/config.toml</span> 并存入凭证夹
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
    </div>
  );

  // Reusable Key Vault Card
  const renderKeyVault = () => (
    <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">我的密钥凭证夹</h3>
        </div>
        <button
          onClick={() => setShowAddProfile((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-700"
        >
          <Plus className="w-3.5 h-3.5" />
          添加密钥
        </button>
      </div>

      {showAddProfile && (
        <div className="mb-3 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="备注名（如：主力钱包 / 体验测试卡）"
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-blue-500"
          />
          <input
            type="password"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder="粘贴 sk- 开头的 API 密钥"
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono outline-none focus:border-blue-500"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setShowAddProfile(false)}
              className="px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-200/60"
            >
              取消
            </button>
            <button
              onClick={handleCreateProfile}
              disabled={addingProfile}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {addingProfile && <Loader2 className="w-3 h-3 animate-spin" />}
              验证并保存
            </button>
          </div>
        </div>
      )}

      {profiles.length === 0 ? (
        <div className="py-5 text-center text-xs text-slate-400">
          <p>保存多个密钥后可在此一键切换（如体验卡 ↔ 主力钱包）</p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[190px] overflow-y-auto pr-0.5">
          {profiles.map((p) => {
            const isAct = p.api_key === activeKey;
            const isSw = switchingId === p.id;
            return (
              <div
                key={p.id}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                  isAct
                    ? "bg-blue-50/70 border-blue-200"
                    : "bg-slate-50/70 border-slate-200/70 hover:bg-slate-50"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {p.label}
                    </span>
                    {isAct && (
                      <span className="px-1.5 py-0.2 rounded bg-blue-600 text-white text-[10px] font-semibold">
                        使用中
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {maskKey(p.api_key)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isAct && (
                    <button
                      onClick={async () => {
                        setSwitchingId(p.id);
                        try {
                          await onSwitchProfile(p);
                        } finally {
                          setSwitchingId(null);
                        }
                      }}
                      disabled={isSw}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-600 text-[11px] font-semibold text-slate-700"
                    >
                      {isSw ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        "切换"
                      )}
                    </button>
                  )}
                  {profiles.length > 1 && (
                    <button
                      onClick={() => onDeleteProfile(p.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="移除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  // Reusable Installed Skills Quick Panel
  const renderQuickSkills = () => (
    <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">已装技能快捷触发</h3>
        </div>
        <button
          onClick={onGoSkills}
          className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-0.5"
        >
          技能库 (9 严选 + 25 万+)
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {installedSkills.length === 0 ? (
        <div className="py-5 text-center text-xs text-slate-400">
          <p>去技能库一键装入电商出图、爆款拆解、Excel 算表等 9 款严选技能！</p>
          <button
            onClick={onGoSkills}
            className="mt-2 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 font-semibold hover:bg-indigo-100"
          >
            打开精选技能库 →
          </button>
        </div>
      ) : (
        <div className="space-y-2">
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
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-5 pb-3">
      {/* Ready Top Full-Width Launch Strip (Only when ready!) */}
      {isReady && (
        <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-5 py-3.5 text-white shadow-card flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              <span className="text-sm font-bold">Codex 桌面端已就绪</span>
              {codexState?.version && (
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-sky-200">
                  v{codexState.version}
                </span>
              )}
            </div>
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
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleRestartClick}
              disabled={restarting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-100 transition-colors"
              title="切换密钥或装完新技能后重启 Codex 立即生效"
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

      {/* Main Responsive 12-Col Cockpit (7:5 ratio, fills BOTH 1040px & 1920px cleanly!) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {isReady ? (
          <>
            {/* Returning User Left (7 cols): Hero Quota + Compact Collapsible Config */}
            <div className="lg:col-span-7 space-y-4">
              <QuotaDashboardCard
                apiKey={displayedKey}
                models={displayedModels}
                usage={displayedUsage}
                loading={verifying || localVerifying}
                error={displayedError}
                portalUrl={portalUrl}
                onRefresh={() => onRefreshUsage(activeBaseUrl, activeKey)}
                onGoSetup={() => setExpandEditor(true)}
                onOpenSupport={onOpenSupport}
              />

              {/* Compact Collapsible Config Editor */}
              <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandEditor((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Settings2 className="w-4 h-4 text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900">
                        修改密钥 / 接口与重装 Codex
                      </span>
                      <span className="ml-2 text-[11px] font-mono text-slate-400">
                        {activeProfileName} ({maskKey(activeKey)})
                      </span>
                    </div>
                  </div>
                  {expandEditor ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>
                {expandEditor && (
                  <div className="p-4 pt-1 border-t border-slate-100 bg-slate-50/40">
                    {renderConfigEditor()}
                  </div>
                )}
              </div>
            </div>

            {/* Returning User Right (5 cols): Key Vault + Quick Skills */}
            <div className="lg:col-span-5 space-y-4">
              {renderKeyVault()}
              {renderQuickSkills()}
            </div>
          </>
        ) : (
          <>
            {/* New User Left (7 cols): Ultra-simple 3-step setup */}
            <div className="lg:col-span-7">{renderConfigEditor()}</div>

            {/* New User Right (5 cols): Live Quota Mirror + Key Vault */}
            <div className="lg:col-span-5 space-y-4">
              <QuotaDashboardCard
                apiKey={displayedKey}
                models={displayedModels}
                usage={displayedUsage}
                loading={verifying || localVerifying}
                error={displayedError}
                portalUrl={portalUrl}
                onRefresh={() => runVerify(baseUrl, apiKey, false)}
                onGoSetup={() => {}}
                onOpenSupport={onOpenSupport}
              />
              {renderKeyVault()}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
