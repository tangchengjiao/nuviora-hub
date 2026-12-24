import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Loader2,
  MessageCircle,
  Rocket,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import type {
  AccountKind,
  CodexDetectResult,
  InstallProgressEvent,
  LocalInstallerCandidate,
  SystemInfo,
  VerifyResult,
} from "../types";
import {
  applyAndLaunch,
  cancelCodexInstall,
  installCodexApp,
  installCodexFromUrl,
  installLocalPackagePath,
  installSkill,
  listenInstallProgress,
  pickLocalPackageFile,
  scanLocalInstallers,
} from "../lib/tauriApi";
import {
  NUVIORA_SITES,
  getNuvioraSiteMeta,
  normalizeNuvioraSiteUrl,
  verifyNuvioraKeyWithAutoFallback,
} from "../lib/nuvioraSites";
import qrWechat from "../assets/qr-wechat.png";
import qrQq from "../assets/qr-qq.png";

const WECHAT_ID = "SK10209";
const QQ_ID = "2693763435";

const STARTER_SCENARIOS = [
  {
    id: "ecommerce-product-studio",
    tag: "电商卖货",
    title: "电商棚拍主图",
    desc: "随手拍产品图生成 4 套棚拍主图方案 + 带货口播稿",
    filePath: "catalog/skills/ecommerce-product-studio/SKILL.md",
    prompt:
      "用 ecommerce-product-studio 技能，帮我为我的产品规划 4 套高转化商业棚拍主图方案，并写 3 条 30 秒带货口播脚本",
  },
  {
    id: "viral-content-repurposer",
    tag: "自媒体起号",
    title: "爆款文案拆解",
    desc: "1 份行业选题自动拆出小红书图文 + 抖音分镜脚本",
    filePath: "catalog/skills/viral-content-repurposer/SKILL.md",
    prompt:
      "用 viral-content-repurposer 技能，帮我把一个热门行业选题一鱼多吃，生成小红书爆款图文 + 抖音分镜脚本 + 封面标题",
  },
  {
    id: "data-excel-analyst",
    tag: "效率办公",
    title: "Excel 小白算表",
    desc: "拖入销售/账单表，自动算毛利、ROI 与异常亏损项",
    filePath: "catalog/skills/data-excel-analyst/SKILL.md",
    prompt:
      "用 data-excel-analyst 技能，我马上发你一份销售/账单表，帮我自动算毛利、ROI 并挑出最赚钱和亏损的异常项",
  },
  {
    id: "ppt-deck-architect",
    tag: "商业汇报",
    title: "周报 / PPT 大纲",
    desc: "快速生成 12 页汇报 PPT 逐页大纲、配图建议与演讲词",
    filePath: "catalog/skills/ppt-deck-architect/SKILL.md",
    prompt:
      "用 ppt-deck-architect 技能，帮我把接下来的汇报主题拆成 12 页逻辑清晰的 PPT 逐页大纲、配图建议和演讲口播词",
  },
];

interface OnboardingWizardProps {
  open: boolean;
  sysInfo: SystemInfo | null;
  codexState: CodexDetectResult | null;
  activeMode: AccountKind;
  activeKey: string;
  activeBaseUrl: string;
  enableFeatures: boolean;
  onRefreshDetect: () => Promise<void>;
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
  onOpenAddModal: (kind: AccountKind) => void;
  onComplete: (launched: boolean) => void;
  onSkip: () => void;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  open,
  sysInfo,
  codexState,
  activeMode,
  activeKey,
  activeBaseUrl,
  enableFeatures,
  onRefreshDetect,
  onRefreshSkills,
  onConfigSaved,
  onLaunchCodex,
  onOpenAddModal,
  onComplete,
  onSkip,
  onNotify,
}) => {
  const isWin = !sysInfo || sysInfo.os === "windows";
  const osLabel = isWin ? "Win" : "Mac";
  const hasKeyOrOfficial =
    activeMode === "official" || activeKey.trim().length > 0;

  // Smart auto-step calculation on open!
  const computeInitialStep = (): 1 | 2 | 3 => {
    if (!codexState?.installed) return 1;
    if (!hasKeyOrOfficial) return 2;
    return 3;
  };

  const [step, setStep] = useState<1 | 2 | 3>(computeInitialStep);

  // Step 1: Install state
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<InstallProgressEvent | null>(null);
  const [showFallback, setShowFallback] = useState(false);
  const [directUrl, setDirectUrl] = useState("");
  const [localCandidates, setLocalCandidates] = useState<
    LocalInstallerCandidate[]
  >([]);

  // Step 2: Key activation state
  const [selectedBaseUrl, setSelectedBaseUrl] = useState<string>(() =>
    normalizeNuvioraSiteUrl(activeBaseUrl)
  );
  const [apiKey, setApiKey] = useState(activeKey);
  const [showKey, setShowKey] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [autoDetectedNote, setAutoDetectedNote] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState(false);
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const verifySeqRef = useRef(0);

  // Step 3: Starter scenario & launch
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    STARTER_SCENARIOS[0].id
  );
  const [launching, setLaunching] = useState(false);

  // Re-initialize step smartly whenever wizard opens
  useEffect(() => {
    if (open) {
      setStep(computeInitialStep());
      setSelectedBaseUrl(normalizeNuvioraSiteUrl(activeBaseUrl));
      setApiKey(activeKey);
      setVerifyRes(null);
      setAutoDetectedNote(null);
    }
  }, [open]);

  // Listen to install progress events while wizard is open
  useEffect(() => {
    if (!open) return;
    let unlisten: (() => void) | null = null;
    listenInstallProgress((ev) => {
      setProgress(ev);
      if (ev.fallback_needed) setShowFallback(true);
      if (ev.done) {
        setInstalling(false);
        if (ev.success) {
          onRefreshDetect();
        }
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, [open]);

  // Auto-advance from Step 1 -> Step 2 once Codex gets installed
  useEffect(() => {
    if (open && step === 1 && codexState?.installed && !installing) {
      const t = window.setTimeout(() => {
        setStep(hasKeyOrOfficial ? 3 : 2);
      }, 600);
      return () => window.clearTimeout(t);
    }
  }, [open, step, codexState?.installed, installing, hasKeyOrOfficial]);

  // Debounced auto-verify (auto-detects both new nwai.asia & legacy nuviora.pro)
  useEffect(() => {
    if (!open || step !== 2) return;
    const clean = apiKey.trim();
    if (clean.length < 10) {
      setVerifyRes(null);
      setAutoDetectedNote(null);
      return;
    }
    const t = window.setTimeout(async () => {
      const seq = ++verifySeqRef.current;
      setVerifying(true);
      setAutoDetectedNote(null);
      try {
        const auto = await verifyNuvioraKeyWithAutoFallback(
          selectedBaseUrl,
          clean
        );
        if (seq === verifySeqRef.current) {
          setVerifyRes(auto.result);
          if (auto.autoSwitched) {
            setSelectedBaseUrl(auto.resolvedSite.baseUrl);
            setAutoDetectedNote(
              `已自动识别为${auto.resolvedSite.label}（${auto.resolvedSite.host}）密钥`
            );
          }
        }
      } catch {
        // ignore transient error while typing
      } finally {
        if (seq === verifySeqRef.current) setVerifying(false);
      }
    }, 450);
    return () => window.clearTimeout(t);
  }, [apiKey, selectedBaseUrl, open, step]);

  if (!open) return null;

  const trialRemark = `【领体验Key-${osLabel}】已装Nuviora Hub，申请体验密钥`;

  const copyText = async (val: string, tag: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedTag(tag);
      onNotify(msg, "success");
      window.setTimeout(() => setCopiedTag(null), 1600);
    } catch {
      onNotify("复制失败，请手动选中复制", "error");
    }
  };

  const handleInstallCodex = async () => {
    setInstalling(true);
    setShowFallback(false);
    setProgress({
      stage: "prepare",
      percent: 8,
      message: isWin
        ? "正在直连微软官方国内高速通道获取正版 Codex..."
        : "正在连接官方源下载 macOS 正版 Codex...",
      done: false,
      success: false,
      fallback_needed: false,
      region_hint: false,
    });
    try {
      const res = await installCodexApp(false);
      await onRefreshDetect();
      if (res.installed) {
        onNotify("官方 Codex 桌面端已装好！自动进入第 2 步。", "success");
        setStep(hasKeyOrOfficial ? 3 : 2);
      }
    } catch (err) {
      const msg = String(err);
      setProgress(null);
      if (!msg.includes("已取消")) setShowFallback(true);
      onNotify(msg, msg.includes("已取消") ? "info" : "error");
    } finally {
      setInstalling(false);
    }
  };

  const handleDirectUrlInstall = async () => {
    if (!directUrl.trim()) {
      onNotify("请先粘贴安装包直链地址", "error");
      return;
    }
    setInstalling(true);
    try {
      const res = await installCodexFromUrl(directUrl.trim());
      await onRefreshDetect();
      if (res.installed) {
        onNotify("官方签名校验通过，Codex 已装好！", "success");
        setStep(hasKeyOrOfficial ? 3 : 2);
      } else {
        onNotify("已通过验签并拉起安装程序，完成后请点击检测。", "info");
      }
    } catch (err) {
      setProgress(null);
      onNotify(String(err), "error");
    } finally {
      setInstalling(false);
    }
  };

  const handlePickLocalFile = async () => {
    const picked = await pickLocalPackageFile();
    if (!picked) return;
    setInstalling(true);
    try {
      const res = await installLocalPackagePath(picked);
      await onRefreshDetect();
      if (res.installed) {
        onNotify("离线安装包已验签并安装完成！", "success");
        setStep(hasKeyOrOfficial ? 3 : 2);
      }
    } catch (err) {
      setProgress(null);
      onNotify(String(err), "error");
    } finally {
      setInstalling(false);
    }
  };

  const handleScanLocal = async () => {
    const list = await scanLocalInstallers();
    setLocalCandidates(list);
    if (list.length === 0) {
      onNotify("未在「下载」或「桌面」发现离线包，可扫码找顾问领取", "info");
    }
  };

  const handleSaveAndNext = async () => {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      onNotify("请先粘贴你的 API 密钥，或扫码联系顾问领取体验 Key", "error");
      return;
    }
    setSavingKey(true);
    try {
      let targetBase = normalizeNuvioraSiteUrl(selectedBaseUrl);
      let verified = verifyRes;
      if (!verified || !verified.ok) {
        const auto = await verifyNuvioraKeyWithAutoFallback(
          targetBase,
          cleanKey
        );
        verified = auto.result;
        targetBase = auto.resolvedSite.baseUrl;
        setVerifyRes(verified);
        if (auto.autoSwitched) {
          setSelectedBaseUrl(targetBase);
          setAutoDetectedNote(
            `已自动识别为${auto.resolvedSite.label}（${auto.resolvedSite.host}）密钥`
          );
        }
        if (!verified.ok) {
          onNotify(verified.error || "密钥验证未通过，请核对后重试", "error");
          return;
        }
      }
      const chosenModel =
        verified.models.find((m) => m === "gpt-6.1-sol") ||
        verified.models.find((m) => m.includes("gpt-6.2")) ||
        verified.models[0] ||
        "gpt-6.1-sol";

      const siteMeta = getNuvioraSiteMeta(targetBase);
      const defaultLabel =
        siteMeta.id === "legacy" ? "诺维老站密钥" : "诺维主力密钥";

      await applyAndLaunch({
        baseUrl: targetBase,
        apiKey: cleanKey,
        model: chosenModel,
        enableFeatures,
        shouldLaunch: false,
        label: defaultLabel,
        models: verified.models,
      });
      await onConfigSaved({
        baseUrl: targetBase,
        apiKey: cleanKey,
        model: chosenModel,
        enableFeatures,
        label: defaultLabel,
        verifyResult: verified,
      });
      onNotify("算力密钥已激活！选 1 个场景马上开启体验。", "success");
      setStep(3);
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSavingKey(false);
    }
  };

  const handleFinishAndLaunch = async () => {
    setLaunching(true);
    try {
      const sc = STARTER_SCENARIOS.find((s) => s.id === selectedScenarioId);
      if (sc) {
        try {
          await installSkill(sc.id, sc.filePath);
          await onRefreshSkills();
        } catch {
          // best effort
        }
        try {
          await navigator.clipboard.writeText(sc.prompt);
        } catch {
          // ignore headless clipboard restriction
        }
      }
      await onLaunchCodex();
      const pasteKey = isWin ? "Ctrl+V" : "Cmd+V";
      onNotify(
        sc
          ? `Codex 已启动并装好「${sc.title}」，在对话框按 ${pasteKey} 回车即可看效果！`
          : "Codex 桌面端已启动！",
        "success"
      );
      onComplete(true);
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[3px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-[720px] rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Top Progress Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white flex items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-300">
              <Sparkles className="w-3.5 h-3.5" />
              诺维 AI 新手 3 步启航向导
            </div>
            <h2 className="text-base font-extrabold mt-0.5">
              {step === 1
                ? "第 1 步：1 分钟装好官方 Codex 桌面端"
                : step === 2
                ? "第 2 步：填入密钥，激活你的 AI 算力"
                : "第 3 步：选 1 个场景，一键启动看惊艳效果"}
            </h2>
          </div>

          <button
            type="button"
            onClick={onSkip}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-200 transition-colors shrink-0"
          >
            我是老手，跳过引导
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3-Step Visual Stepper */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 text-xs">
          {[
            { num: 1 as const, label: "安装 Codex", done: !!codexState?.installed },
            { num: 2 as const, label: "激活算力密钥", done: hasKeyOrOfficial },
            { num: 3 as const, label: "一键启动体验", done: false },
          ].map((item, idx) => {
            const active = step === item.num;
            return (
              <React.Fragment key={item.num}>
                <button
                  type="button"
                  onClick={() => setStep(item.num)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold transition-all ${
                    active
                      ? "bg-white text-blue-700 shadow-xs border border-blue-200"
                      : item.done
                      ? "text-emerald-700 hover:bg-white/60"
                      : "text-slate-400 hover:text-slate-600"
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] flex items-center justify-center font-extrabold ${
                      item.done
                        ? "bg-emerald-500 text-white"
                        : active
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {item.done ? <Check className="w-3 h-3" /> : item.num}
                  </span>
                  <span>{item.label}</span>
                </button>
                {idx < 2 && (
                  <div className="flex-1 h-px bg-slate-200 hidden sm:block" />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Body Content */}
        <div className="p-6">
          {/* ==================== STEP 1: INSTALL CODEX ==================== */}
          {step === 1 && (
            <div className="space-y-4">
              {codexState?.installed ? (
                <div className="p-6 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center space-y-3">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <div className="text-base font-extrabold text-emerald-950">
                    检测到你已经装好官方 Codex 桌面端！
                  </div>
                  <p className="text-xs text-emerald-800">
                    版本 v{codexState.version || "已就绪"}，无需重复下载，直接进入下一步激活密钥即可。
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep(hasKeyOrOfficial ? 3 : 2)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                  >
                    进入第 2 步：激活算力
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50/70 border border-slate-200/80 p-5 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto">
                    <Download className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      国内直连官方通道，一键装好 Codex
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
                      {isWin
                        ? "直连微软官方国内高速节点下载正版签名安装包（无需代理、无需跳转微软商店），自动校验官方数字签名并支持断点续传。"
                        : "直连官方通道下载 macOS 正版安装包，自动校验 Apple / OpenAI 签名并装入应用程序。"}
                    </p>
                  </div>

                  {!installing ? (
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleInstallCodex}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-extrabold shadow-md transition-all"
                      >
                        <Download className="w-4 h-4" />
                        一键国内极速安装（免代理）
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowFallback((v) => !v)}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
                      >
                        已有离线包 / 备用方式
                      </button>
                    </div>
                  ) : (
                    <div className="max-w-lg mx-auto p-4 rounded-xl bg-white border border-blue-200 text-left space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-blue-900">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
                          {progress?.message || "正在高速下载正版安装包..."}
                        </span>
                        <span className="font-mono text-blue-700 shrink-0">
                          {progress?.percent ?? 10}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-blue-100 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-300"
                          style={{ width: `${progress?.percent ?? 10}%` }}
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => cancelCodexInstall()}
                          className="text-[11px] font-semibold text-slate-500 hover:text-rose-600"
                        >
                          取消下载（已下进度自动保留）
                        </button>
                      </div>
                    </div>
                  )}

                  {showFallback && (
                    <div className="mt-3 p-3.5 rounded-xl bg-white border border-slate-200 text-left space-y-2.5">
                      <div className="text-xs font-bold text-slate-800">
                        离线包 / 直链备用安装（同样强制校验官方签名）
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={directUrl}
                          onChange={(e) => setDirectUrl(e.target.value)}
                          placeholder="粘贴官方直链或网盘直链 URL..."
                          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-blue-500"
                        />
                        <button
                          type="button"
                          onClick={handleDirectUrlInstall}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold shrink-0"
                        >
                          直链安装
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handlePickLocalFile}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          选择本地离线包
                        </button>
                        <button
                          type="button"
                          onClick={handleScanLocal}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                        >
                          <Search className="w-3.5 h-3.5" />
                          自动扫描下载目录
                        </button>
                      </div>
                      {localCandidates.length > 0 && (
                        <div className="space-y-1">
                          {localCandidates.map((c) => (
                            <div
                              key={c.path}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                            >
                              <span className="truncate font-mono text-slate-700">
                                {c.name} ({c.size_mb.toFixed(1)} MB)
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  setInstalling(true);
                                  try {
                                    const r = await installLocalPackagePath(c.path);
                                    await onRefreshDetect();
                                    if (r.installed) {
                                      onNotify("离线安装包已验签并安装完成！", "success");
                                      setStep(hasKeyOrOfficial ? 3 : 2);
                                    }
                                  } catch (err) {
                                    setProgress(null);
                                    onNotify(String(err), "error");
                                  } finally {
                                    setInstalling(false);
                                  }
                                }}
                                className="px-2.5 py-1 rounded bg-blue-600 text-white text-[11px] font-bold shrink-0"
                              >
                                安装此包
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                <span>已经通过其他方式装好 Codex？</span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="font-semibold text-blue-600 hover:underline"
                >
                  跳过安装，直接去填密钥 →
                </button>
              </div>
            </div>
          )}

          {/* ==================== STEP 2: ACTIVATE KEY + QR ADVISOR ==================== */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Top: Paste Key */}
              <div className="rounded-2xl bg-slate-50/80 border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-slate-900">
                    已有算力密钥？直接粘贴即可（新站/老站自动识别）：
                  </label>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200 text-[11px]">
                    {NUVIORA_SITES.map((site) => {
                      const active =
                        getNuvioraSiteMeta(selectedBaseUrl).id === site.id;
                      return (
                        <button
                          key={site.id}
                          type="button"
                          onClick={() => {
                            setSelectedBaseUrl(site.baseUrl);
                            setVerifyRes(null);
                            setAutoDetectedNote(null);
                          }}
                          className={`px-2 py-0.5 rounded-md font-bold transition-colors ${
                            active
                              ? site.id === "new"
                                ? "bg-blue-600 text-white"
                                : "bg-amber-500 text-white"
                              : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          {site.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {verifying && (
                  <div className="inline-flex items-center gap-1 text-[11px] text-blue-600 font-semibold">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    正在自动验真与识别所属站点...
                  </div>
                )}

                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showKey ? "text" : "password"}
                      value={apiKey}
                      onChange={(e) => {
                        setApiKey(e.target.value);
                        setVerifyRes(null);
                      }}
                      placeholder="粘贴 sk- 开头的诺维密钥，自动检测余额并解锁全系模型..."
                      className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-300 bg-white focus:border-blue-500 outline-none text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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
                    onClick={handleSaveAndNext}
                    disabled={savingKey || !apiKey.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-45 text-white text-xs font-extrabold shadow-sm shrink-0"
                  >
                    {savingKey ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                    保存并下一步
                  </button>
                </div>

                {verifyRes?.ok && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        验证通过（{getNuvioraSiteMeta(selectedBaseUrl).label}）· 已解锁 {verifyRes.models.length} 个模型
                      </span>
                      {typeof verifyRes.usage?.remaining === "number" && (
                        <span className="font-mono font-extrabold text-emerald-700">
                          可用余额 ${verifyRes.usage.remaining.toFixed(2)} USD
                        </span>
                      )}
                    </div>
                    {autoDetectedNote && (
                      <div className="text-[11px] font-semibold text-blue-700">
                        ✓ {autoDetectedNote}
                      </div>
                    )}
                  </div>
                )}
                {verifyRes && !verifyRes.ok && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{verifyRes.error || "密钥验证未通过，请确认复制完整"}</span>
                  </div>
                )}
              </div>

              {/* Bottom: Zero-Friction Scannable WeChat & QQ Advisor Box */}
              <div className="rounded-2xl bg-gradient-to-br from-blue-50/80 via-indigo-50/40 to-emerald-50/50 border border-blue-200/80 p-4">
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {/* Side-by-Side Cropped QR Codes */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="flex flex-col items-center">
                      <div className="w-24 h-24 p-1 rounded-xl bg-white border border-emerald-200 shadow-xs">
                        <img
                          src={qrWechat}
                          alt="微信扫码 赛科"
                          className="w-full h-full object-contain rounded-lg"
                        />
                      </div>
                      <span className="mt-1 text-[10.5px] font-bold text-emerald-800 inline-flex items-center gap-0.5">
                        <MessageCircle className="w-3 h-3" />
                        微信 · 赛科
                      </span>
                    </div>
                    <div className="flex flex-col items-center">
                      <div className="w-24 h-24 p-1 rounded-xl bg-white border border-blue-200 shadow-xs">
                        <img
                          src={qrQq}
                          alt="QQ 扫码"
                          className="w-full h-full object-contain rounded-lg"
                        />
                      </div>
                      <span className="mt-1 text-[10.5px] font-bold text-blue-800">
                        QQ 扫码咨询
                      </span>
                    </div>
                  </div>

                  {/* Warm Copy + 1-Click Copy Chips */}
                  <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                    <div className="text-xs font-extrabold text-slate-900">
                      还没有算力密钥？手机扫一扫，10 秒领体验 Key / 开通套餐
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      国内直连免代理，随用随扣不过期，支持实时看美元余额。加好友备注清晰优先通过！
                    </p>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          copyText(WECHAT_ID, "wx", `已复制微信号：${WECHAT_ID}`)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-50 text-[11px] font-mono font-bold text-emerald-800"
                      >
                        微信 {WECHAT_ID}
                        {copiedTag === "wx" ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(QQ_ID, "qq", `已复制 QQ 号：${QQ_ID}`)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 hover:bg-blue-50 text-[11px] font-mono font-bold text-blue-800"
                      >
                        QQ {QQ_ID}
                        {copiedTag === "qq" ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            trialRemark,
                            "rmk",
                            "已复制加好友备注，直接粘贴发送即可！"
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11px] font-bold text-white"
                      >
                        {copiedTag === "rmk" ? "已复制备注 ✓" : "复制加好友备注"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quiet Existing Power-User Shortcuts */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => {
                    onSkip();
                    onOpenAddModal("official");
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  已有 ChatGPT 官方会员号？一键收录直接用
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSkip();
                    onOpenAddModal("custom");
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline"
                >
                  <Server className="w-3.5 h-3.5" />
                  接入自己的第三方中转站 →
                </button>
              </div>
            </div>
          )}

          {/* ==================== STEP 3: PICK 1 SCENARIO & LAUNCH ==================== */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="text-center space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  全部配置已完成！挑 1 个你最想试的场景
                </div>
                <p className="text-xs text-slate-500">
                  点下方按钮将自动装好对应严选技能 + 复制首句实战指令 + 打开 Codex，按{" "}
                  <strong>{isWin ? "Ctrl+V" : "Cmd+V"}</strong> 回车 30 秒看成品！
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_SCENARIOS.map((sc) => {
                  const active = selectedScenarioId === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setSelectedScenarioId(sc.id)}
                      className={`p-3.5 rounded-2xl border text-left transition-all ${
                        active
                          ? "bg-blue-50/75 border-blue-400 shadow-xs"
                          : "bg-slate-50/60 border-slate-200 hover:bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900">
                          {sc.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            active
                              ? "bg-blue-600 text-white"
                              : "bg-slate-200/80 text-slate-600"
                          }`}
                        >
                          {active ? "已选 ✓" : sc.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        {sc.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onComplete(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  暂不启动，直接进入工作台
                </button>
                <button
                  type="button"
                  onClick={handleFinishAndLaunch}
                  disabled={launching}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-extrabold shadow-md transition-all"
                >
                  {launching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Rocket className="w-4 h-4" />
                  )}
                  一键启动 Codex 并开始体验
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
