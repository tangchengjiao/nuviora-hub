import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  Headphones,
  KeyRound,
  Loader2,
  RefreshCw,
  Rocket,
  Search,
  Settings2,
  ShieldCheck,
  Store,
  Upload,
  Wallet,
} from "lucide-react";
import type {
  CodexDetectResult,
  InstallProgressEvent,
  LocalInstallerCandidate,
  SupportScenario,
  SystemInfo,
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

const MODEL_HINTS: Record<string, string> = {
  "gpt-6.1-sol": "推荐主力 · 综合均衡速度最快",
  "gpt-6.2-astra-pro": "深度推理 · 复杂方案与长文首选",
  "gpt-6.2-astra": "高性价比 · 日常创作与分析",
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

interface QuickSetupTabProps {
  sysInfo: SystemInfo | null;
  codexState: CodexDetectResult | null;
  detecting: boolean;
  initialBaseUrl: string;
  initialApiKey: string;
  initialModel: string;
  initialEnableFeatures: boolean;
  onRefreshDetect: () => Promise<void>;
  onConfigSaved: (params: {
    baseUrl: string;
    apiKey: string;
    model: string;
    label: string;
    verifyResult: VerifyResult | null;
  }) => Promise<void>;
  onOpenSupport: (scenario: SupportScenario) => void;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

export const QuickSetupTab: React.FC<QuickSetupTabProps> = ({
  sysInfo,
  codexState,
  detecting,
  initialBaseUrl,
  initialApiKey,
  initialModel,
  initialEnableFeatures,
  onRefreshDetect,
  onConfigSaved,
  onOpenSupport,
  onNotify,
}) => {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<InstallProgressEvent | null>(null);
  const [showFallback, setShowFallback] = useState(false);
  const [regionHint, setRegionHint] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [localCandidates, setLocalCandidates] = useState<
    LocalInstallerCandidate[]
  >([]);

  const [apiKey, setApiKey] = useState(initialApiKey);
  const [keyAlias, setKeyAlias] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState(initialBaseUrl);
  const [model, setModel] = useState(initialModel);
  const [enableFeatures, setEnableFeatures] = useState(initialEnableFeatures);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [applying, setApplying] = useState(false);

  const debounceRef = useRef<number | null>(null);
  const verifySeqRef = useRef<number>(0);

  useEffect(() => {
    if (initialBaseUrl) setBaseUrl(initialBaseUrl);
  }, [initialBaseUrl]);

  useEffect(() => {
    if (initialApiKey && !apiKey) setApiKey(initialApiKey);
  }, [initialApiKey]);

  useEffect(() => {
    if (initialModel) setModel(initialModel);
  }, [initialModel]);

  useEffect(() => {
    let unlistenProg: (() => void) | null = null;
    let unlistenDrop: (() => void) | null = null;

    listenInstallProgress((evt) => {
      setProgress(evt);
      if (evt.fallback_needed) setShowFallback(true);
      if (evt.region_hint) setRegionHint(true);
      if (evt.done) {
        setInstalling(false);
        if (evt.success) {
          onRefreshDetect();
        }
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
      if (target) {
        handleInstallLocalPath(target);
      }
    }).then((fn) => {
      unlistenDrop = fn;
    });

    return () => {
      if (unlistenProg) unlistenProg();
      if (unlistenDrop) unlistenDrop();
    };
  }, []);

  // Auto-verify API key with sequence guard (prevents stale slow responses overwriting newer results!)
  useEffect(() => {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      setVerifyRes(null);
      return;
    }
    if (trimmed.length < 12) return;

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
    setVerifying(true);
    try {
      const res = await verifyApiKey(targetBase, cleanKey);
      if (seq !== verifySeqRef.current) return null; // stale response guard
      setVerifyRes(res);
      if (res.ok && res.models.length > 0 && !res.models.includes(model)) {
        const preferred =
          res.models.find((m) => m.includes("gpt-6.1-sol")) ||
          res.models.find((m) => m.includes("gpt-6")) ||
          res.models[0];
        if (preferred) setModel(preferred);
      }
      if (!silent) {
        if (res.ok) {
          onNotify(`验证通过！已解锁 ${res.models.length} 个模型`, "success");
        } else {
          onNotify(res.error || "密钥验证未通过", "error");
        }
      }
      return res;
    } catch (err) {
      if (seq === verifySeqRef.current && !silent) {
        onNotify(String(err), "error");
      }
      return null;
    } finally {
      if (seq === verifySeqRef.current) setVerifying(false);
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
        ? "正在连接官方渠道检查最新桌面端..."
        : "正在准备原地下载并安装最新官方桌面端...",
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
          isUpgrade ? "桌面端已更新至最新版！" : "官方桌面端安装成功！",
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
      if (list.length === 0) {
        onNotify(
          "未在「下载」或「桌面」发现近 3 天下载的安装包，可联系客服领取离线包",
          "info"
        );
      } else {
        onNotify(`已自动找到 ${list.length} 个离线安装包，点一下即可安装！`, "success");
      }
    } finally {
      setScanning(false);
    }
  };

  const handlePickLocal = async () => {
    try {
      const picked = await pickLocalPackageFile();
      if (picked) {
        await handleInstallLocalPath(picked);
      }
    } catch (err) {
      onNotify(String(err), "error");
    }
  };

  const handleInstallLocalPath = async (filePath: string) => {
    setInstalling(true);
    setProgress({
      stage: "installing",
      percent: 30,
      message: "正在安装你选择的离线安装包...",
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
        onNotify("离线安装包已成功安装完成！", "success");
      }
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setInstalling(false);
    }
  };

  const handleSaveAndLaunch = async (force = false) => {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      onNotify("请先在第 2 步粘贴你的专属 API 密钥", "error");
      return;
    }

    setApplying(true);
    try {
      let currentVerify = verifyRes;
      if (!force && (!currentVerify || !currentVerify.ok)) {
        currentVerify = await runVerify(baseUrl, cleanKey, true);
        if (!currentVerify || !currentVerify.ok) {
          onNotify(
            currentVerify?.error ||
              "密钥验真未通过，为保护配置已暂缓写入（请核对密钥或联系顾问）",
            "error"
          );
          setApplying(false);
          return;
        }
      }

      const res = await applyAndLaunch({
        baseUrl,
        apiKey: cleanKey,
        model,
        enableFeatures,
        shouldLaunch: true,
        shouldRestart: !!codexState?.installed,
      });

      const autoLabel =
        keyAlias.trim() ||
        (currentVerify?.usage?.mode === "quota_limited"
          ? "限额体验密钥"
          : currentVerify?.usage?.mode === "unrestricted"
          ? "主力钱包密钥"
          : "诺维 AI 密钥");

      await onConfigSaved({
        baseUrl,
        apiKey: cleanKey,
        model,
        label: autoLabel,
        verifyResult: currentVerify,
      });
      onNotify(res.message, "success");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setApplying(false);
    }
  };

  const availableModels =
    verifyRes?.ok && verifyRes.models.length > 0
      ? verifyRes.models
      : DEFAULT_MODELS;
  const isWin = !sysInfo || sysInfo.os === "windows";

  const remainingText = (() => {
    const u = verifyRes?.usage;
    if (!u) return null;
    if (u.mode === "quota_limited" && u.remaining !== null) {
      return `限额剩余 $${u.remaining.toFixed(2)} / $${(u.limit ?? u.remaining).toFixed(2)} USD`;
    }
    if (u.mode === "unrestricted" && u.remaining !== null) {
      return `钱包可用余额 $${u.remaining.toFixed(2)} USD`;
    }
    return null;
  })();

  return (
    <div className="space-y-4 pb-2">
      {/* STEP 1: Install Official Desktop App */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft overflow-hidden">
        {detecting ? (
          <div className="px-5 py-4 flex items-center gap-2.5 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>正在检查电脑是否已安装 AI 桌面端（Codex）...</span>
          </div>
        ) : codexState?.installed && !installing ? (
          <div className="px-5 py-3.5 flex items-center justify-between gap-3 bg-emerald-50/70">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-emerald-950">
                    第 1 步已完成：官方 AI 桌面端已就绪
                  </span>
                  {codexState.version && (
                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                      v{codexState.version}
                    </span>
                  )}
                </div>
                <p className="text-xs text-emerald-700 mt-0.5">
                  直接看下方第 2 步粘贴密钥，即可一键查余额并启动使用
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => handleInstallOfficial(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                检查更新
              </button>
              <button
                onClick={() => onRefreshDetect()}
                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-100 transition-colors"
                title="重新检测"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    安装官方最新 AI 桌面端（支持自动安装与离线包拖入）
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isWin
                      ? "优先通过微软官方应用商店正版直装，无需跳转网页；若遇网络/地区限制，支持一键扫描或拖入离线包。"
                      : "5 秒快速探测官方下载通道；若国内直连受限，可联系顾问领国内离线包后直接拖入窗口一键安装。"}
                  </p>
                </div>
              </div>
              {!installing && (
                <button
                  onClick={() => onRefreshDetect()}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                  title="刷新检测状态"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {installing || (progress && !progress.done) ? (
              <div className="mt-4 rounded-xl bg-blue-50/70 border border-blue-100 p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-900 mb-2">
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
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleInstallOfficial(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  一键自动安装官方最新版
                </button>
                <button
                  onClick={() => setShowFallback((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                >
                  离线包导入 / 备用通道
                  {showFallback ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}

            {/* Zero-friction Offline & Region-Lock Fallback Drawer */}
            {showFallback && !installing && (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                {regionHint && isWin && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                    <span>
                      提示：微软商店中国区暂未上架该应用。将系统「国家或地区」切为香港/新加坡（不影响中文界面），3 秒即可解锁官方商店直装。
                    </span>
                    <button
                      onClick={() =>
                        openExternalUrl("ms-settings:regionformatting")
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      打开系统地区设置
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {isWin && (
                    <button
                      onClick={() =>
                        openExternalUrl(
                          "ms-windows-store://pdp/?ProductId=9PLM9XGG6VKS"
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
                    >
                      <Store className="w-3.5 h-3.5 text-blue-600" />
                      直接打开微软商店
                    </button>
                  )}
                  <button
                    onClick={handleScanDownloads}
                    disabled={scanning}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 text-xs font-semibold text-indigo-700"
                  >
                    {scanning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    自动扫描「下载」文件夹
                  </button>
                  <button
                    onClick={handlePickLocal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-slate-600" />
                    {isWin ? "手动选择本地安装包" : "选择 Mac 安装包 (.dmg / .zip)"}
                  </button>
                  <button
                    onClick={() => onOpenSupport("install")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-xs font-semibold text-emerald-700"
                  >
                    <Headphones className="w-3.5 h-3.5" />
                    找顾问领国内高速离线包
                  </button>
                </div>

                {/* Auto-scanned candidates */}
                {localCandidates.length > 0 && (
                  <div className="space-y-1.5">
                    {localCandidates.map((c) => (
                      <div
                        key={c.path}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 truncate">
                            {c.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {c.size_mb} MB · 下载于 {c.modified_label}
                          </div>
                        </div>
                        <button
                          onClick={() => handleInstallLocalPath(c.path)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                        >
                          立即安装
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Drag & Drop Dropzone Hint */}
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-500">
                  <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    已拿到离线安装包？直接把{" "}
                    <strong className="text-slate-700">
                      {isWin ? ".Msix / .exe" : ".dmg / .zip"}
                    </strong>{" "}
                    文件拖进本窗口任意位置即可自动安装！
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* STEP 2: Paste API Key + Real-time Balance Preview */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <h2 className="text-sm font-bold text-slate-900">
              粘贴你的专属 API 密钥
            </h2>
          </div>
          <button
            onClick={() => onOpenSupport("trial")}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            <Headphones className="w-3.5 h-3.5" />
            还没有密钥？领体验 Key
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-8 relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="粘贴 sk- 开头密钥，自动验真并读取实时美元额度..."
              className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 outline-none text-sm font-mono text-slate-800 placeholder:font-sans placeholder:text-slate-400"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600"
              title={showKey ? "隐藏密钥" : "显示密钥"}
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
              className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs text-slate-700"
            />
            <button
              type="button"
              onClick={() => runVerify(baseUrl, apiKey, false)}
              disabled={verifying || !apiKey.trim()}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 shrink-0"
            >
              {verifying ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              ) : (
                "检测"
              )}
            </button>
          </div>
        </div>

        {/* Live Verify Feedback */}
        {verifying && (
          <div className="mt-2.5 flex items-center gap-1.5 text-xs text-blue-600">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>正在验证密钥有效性、解锁模型清单与实时美元额度...</span>
          </div>
        )}

        {!verifying && verifyRes && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {verifyRes.ok ? (
              <>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/70 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  密钥有效 · 已解锁 {verifyRes.models.length || 19} 个模型
                </span>
                {remainingText && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200/80 text-xs font-bold text-indigo-700">
                    <Wallet className="w-3.5 h-3.5" />
                    {remainingText}
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {verifyRes.error || "验证未通过，请检查密钥"}
              </span>
            )}
          </div>
        )}

        {/* Collapsible Advanced Settings */}
        <div className="mt-3.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between text-xs text-slate-500 hover:text-slate-800"
          >
            <span className="inline-flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5" />
              进阶设置（新手无需修改 · 默认推荐主力模型：{model}）
            </span>
            {showAdvanced ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/70">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  自定义接口地址 (支持任意 OpenAI 兼容服务商)
                </label>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-700 focus:border-blue-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  默认启动模型（软件内随时可下拉切换）
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-700 focus:border-blue-500 outline-none"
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
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  自动开启全系模型发现 + 原生图像生成 + 实时联网搜索能力（无损保留你原有的 MCP 扩展）
                </span>
              </label>
            </div>
          )}
        </div>
      </section>

      {/* STEP 3: Save & Launch CTA */}
      <section className="rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 p-5 text-white shadow-card flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-6 h-6 rounded-full bg-blue-500 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
            3
          </span>
          <div>
            <h2 className="text-sm font-bold">
              保存配置并立即打开 AI 桌面端
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              无损写入配置并自动存入你的凭证夹，完成后切至总览工作台实时查看额度。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {verifyRes && !verifyRes.ok && (
            <button
              type="button"
              onClick={() => handleSaveAndLaunch(true)}
              disabled={applying}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200"
            >
              仍要强制保存
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSaveAndLaunch(false)}
            disabled={applying}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-blue-950/40 transition-all"
          >
            {applying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                正在保存并启动...
              </>
            ) : (
              <>
                <Rocket className="w-4 h-4" />
                保存并打开 AI 工作台
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
};
