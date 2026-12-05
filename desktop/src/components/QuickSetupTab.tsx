import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Loader2,
  RefreshCw,
  Rocket,
  Settings2,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
  AlertCircle,
} from "lucide-react";
import type {
  CodexDetectResult,
  InstallProgressEvent,
  SystemInfo,
  VerifyResult,
} from "../types";
import {
  applyAndLaunch,
  detectCodexApp,
  installCodexApp,
  listenInstallProgress,
  openExternalUrl,
  pickAndInstallLocalPackage,
  readExistingConfig,
  verifyApiKey,
} from "../lib/tauriApi";

const DEFAULT_MODELS = [
  "gpt-6.1-sol",
  "gpt-6.2-astra-pro",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6-astra",
  "gpt-6-sol",
  "gpt-5.6-sol",
  "codex-auto-review",
];

interface QuickSetupTabProps {
  sysInfo: SystemInfo | null;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

export const QuickSetupTab: React.FC<QuickSetupTabProps> = ({
  sysInfo,
  onNotify,
}) => {
  const [detecting, setDetecting] = useState(true);
  const [codexState, setCodexState] = useState<CodexDetectResult | null>(null);

  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<InstallProgressEvent | null>(null);
  const [showFallback, setShowFallback] = useState(false);

  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState("https://api.nuviora.pro/v1");
  const [model, setModel] = useState("gpt-6.1-sol");
  const [enableFeatures, setEnableFeatures] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [applying, setApplying] = useState(false);
  const [applySuccessMsg, setApplySuccessMsg] = useState<string | null>(null);

  const debounceRef = useRef<number | null>(null);

  const runDetect = async (silent = false) => {
    if (!silent) setDetecting(true);
    try {
      const res = await detectCodexApp();
      setCodexState(res);
    } catch {
      // ignore
    } finally {
      setDetecting(false);
    }
  };

  useEffect(() => {
    runDetect();
    readExistingConfig()
      .then((cfg) => {
        if (cfg.base_url) setBaseUrl(cfg.base_url);
        if (cfg.model) setModel(cfg.model);
        setEnableFeatures(cfg.enable_features);
        if (cfg.api_key) {
          setApiKey(cfg.api_key);
        }
      })
      .catch(() => {});

    let unlisten: (() => void) | null = null;
    listenInstallProgress((evt) => {
      setProgress(evt);
      if (evt.fallback_needed) {
        setShowFallback(true);
      }
      if (evt.done) {
        setInstalling(false);
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  // Auto-verify API key after pasting/typing pauses
  useEffect(() => {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      setVerifyRes(null);
      return;
    }
    if (trimmed.length < 12) return;

    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      handleVerify(baseUrl, trimmed, true);
    }, 650);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [apiKey, baseUrl]);

  const handleInstall = async (isUpgrade = false) => {
    setInstalling(true);
    setShowFallback(false);
    setProgress({
      stage: "prepare",
      percent: 8,
      message: isUpgrade
        ? "正在连接官方渠道检查最新桌面端..."
        : "正在准备原地下载并安装最新桌面端...",
      done: false,
      success: false,
      fallback_needed: false,
    });
    try {
      const detected = await installCodexApp(isUpgrade);
      setCodexState(detected);
      if (detected.installed) {
        onNotify(
          isUpgrade ? "桌面端已更新至最新版本" : "桌面端安装完成，可以直接填密钥啦！",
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

  const handlePickLocal = async () => {
    try {
      const detected = await pickAndInstallLocalPackage();
      setCodexState(detected);
      if (detected.installed) {
        setShowFallback(false);
        onNotify("本地安装包已安装完成！", "success");
      } else {
        onNotify("已拉起系统安装界面，确认安装后点刷新状态即可", "info");
      }
    } catch (err) {
      const msg = String(err);
      if (!msg.includes("取消")) {
        onNotify(msg, "error");
      }
    }
  };

  const handleVerify = async (
    targetBase = baseUrl,
    targetKey = apiKey,
    silent = false
  ) => {
    const cleanKey = targetKey.trim();
    if (!cleanKey) {
      if (!silent) onNotify("请先粘贴 API 密钥", "error");
      return;
    }
    setVerifying(true);
    try {
      const res = await verifyApiKey(targetBase, cleanKey);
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
    } catch (err) {
      if (!silent) onNotify(String(err), "error");
    } finally {
      setVerifying(false);
    }
  };

  const handleApplyAndLaunch = async () => {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      onNotify("请先在第 2 步粘贴你的 API 密钥", "error");
      return;
    }
    setApplying(true);
    setApplySuccessMsg(null);
    try {
      // Quick verify if not verified yet
      if (!verifyRes || !verifyRes.ok) {
        await handleVerify(baseUrl, cleanKey, true);
      }
      const res = await applyAndLaunch({
        baseUrl,
        apiKey: cleanKey,
        model,
        enableFeatures,
        shouldLaunch: true,
      });
      setApplySuccessMsg(res.message);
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
  const portalUrl = (() => {
    try {
      const u = new URL(baseUrl);
      return `${u.protocol}//${u.host}`;
    } catch {
      return "https://api.nuviora.pro";
    }
  })();

  return (
    <div className="space-y-3.5 pb-2">
      {/* STEP 1: Desktop App Detection & Zero-Redirect Direct Install */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft overflow-hidden transition-all">
        {detecting ? (
          <div className="px-4 py-3.5 flex items-center gap-2.5 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>正在自动检测本机 Codex 桌面端状态...</span>
          </div>
        ) : codexState?.installed && !installing ? (
          <div className="px-4 py-3 flex items-center justify-between gap-3 bg-emerald-50/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-emerald-950">
                    第 1 步已完成：桌面端已就绪
                  </span>
                  {codexState.version && (
                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700">
                      v{codexState.version}
                    </span>
                  )}
                </div>
                <p className="text-xs text-emerald-700/90 truncate">
                  无需重复安装，直接看下方第 2 步粘贴密钥即可一键启动
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => handleInstall(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-700 hover:bg-emerald-100/80 transition-colors"
                title="通过官方源检查并更新到最新版本"
              >
                <Download className="w-3.5 h-3.5" />
                检查更新
              </button>
              <button
                onClick={() => runDetect(false)}
                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-100/80 transition-colors"
                title="重新检测状态"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    安装最新官方桌面端（原地自动完成，无需跳转网页）
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isWin
                      ? "调用系统官方应用商店通道自动拉取最新版，始终保持官方正版更新。"
                      : "直连官方最新版本包原地下载并装入「应用程序」，若网络受限可选择本地包导入。"}
                  </p>
                </div>
              </div>
              {!installing && (
                <button
                  onClick={() => runDetect(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
                  title="刷新检测状态"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {installing || (progress && !progress.done) ? (
              <div className="mt-3.5 rounded-xl bg-blue-50/70 border border-blue-100 p-3">
                <div className="flex items-center justify-between text-xs font-medium text-blue-900 mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    {progress?.message || "正在自动安装中..."}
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
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleInstall(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-xs font-semibold shadow-sm transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  一键原地自动安装最新版
                </button>
                <button
                  onClick={() => setShowFallback((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  备用安装方式
                  {showFallback ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}

            {showFallback && !installing && (
              <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                {isWin && (
                  <button
                    onClick={() =>
                      openExternalUrl(
                        "ms-windows-store://pdp/?ProductId=9PLM9XGG6VKS"
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors"
                  >
                    <Store className="w-3.5 h-3.5 text-blue-600" />
                    直接打开微软商店安装
                  </button>
                )}
                <button
                  onClick={handlePickLocal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-indigo-600" />
                  导入本地安装包自动装 (.Msix / .dmg)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* STEP 2: Paste API Key + Auto Verify + Balance Probe */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <h2 className="text-sm font-semibold text-slate-900">
              粘贴专属 API 密钥
            </h2>
          </div>
          <button
            onClick={() => openExternalUrl(portalUrl)}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors"
          >
            控制台查余额
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>

        <div className="relative flex items-center gap-2">
          <div className="relative flex-1">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="粘贴 sk- 开头的 API 密钥，贴完自动检测连通与模型..."
              className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 outline-none text-sm font-mono text-slate-800 placeholder:font-sans placeholder:text-slate-400 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 transition-colors"
              title={showKey ? "隐藏密钥" : "显示密钥"}
            >
              {showKey ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleVerify(baseUrl, apiKey, false)}
            disabled={verifying || !apiKey.trim()}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 shrink-0 transition-all"
          >
            {verifying ? (
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            ) : (
              "检测连通"
            )}
          </button>
        </div>

        {/* Live Verify & Balance Feedback Pill */}
        {verifying && (
          <div className="mt-2.5 flex items-center gap-1.5 text-xs text-blue-600">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>正在实时检测节点连通性、可用模型与额度状态...</span>
          </div>
        )}

        {!verifying && verifyRes && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {verifyRes.ok ? (
              <>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/70 text-xs font-medium text-emerald-700">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  节点已连通 · 已解锁 {verifyRes.models.length || "全系"} 个模型
                </span>
                {verifyRes.balance_text && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200/70 text-xs font-semibold text-indigo-700">
                    <Wallet className="w-3.5 h-3.5" />
                    可用额度 {verifyRes.balance_text}
                  </span>
                )}
                {verifyRes.usage_summary && !verifyRes.balance_text && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-medium text-slate-600">
                    {verifyRes.usage_summary}
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200/80 text-xs font-medium text-amber-800">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {verifyRes.error || "连接校验未通过，请核对密钥"}
              </span>
            )}
          </div>
        )}

        {/* Collapsible Advanced Settings (Keeps UI ultra-minimal for beginners + 100% open & compliant for pros) */}
        <div className="mt-3 pt-2.5 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between text-xs text-slate-500 hover:text-slate-800 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5" />
              高级配置（默认已自动优化：{model} · 支持自由切换任意兼容节点）
            </span>
            {showAdvanced ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/80 p-3 rounded-xl border border-slate-200/70">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  自定义接口地址 (Base URL)
                </label>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://api.nuviora.pro/v1"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-700 focus:border-blue-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  默认启动模型（软件内仍可随时切换）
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
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enableFeatures}
                  onChange={(e) => setEnableFeatures(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  自动开启全系模型下拉发现 + 原生图像生成 + 实时联网搜索特性
                </span>
              </label>
            </div>
          )}
        </div>
      </section>

      {/* STEP 3: Single Confident Primary CTA */}
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-4 text-white shadow-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-full bg-blue-500 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">
                一键写入配置并启动桌面端
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                自动备份原有配置，2 秒完成写入并直接拉起软件开始使用。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleApplyAndLaunch}
            disabled={applying}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-blue-950/40 shrink-0 transition-all"
          >
            {applying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                正在写入并启动...
              </>
            ) : (
              <>
                <Rocket className="w-4 h-4" />
                一键配置并启动
              </>
            )}
          </button>
        </div>

        {applySuccessMsg && (
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center gap-2 text-xs text-emerald-300">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{applySuccessMsg}</span>
          </div>
        )}
      </section>
    </div>
  );
};
