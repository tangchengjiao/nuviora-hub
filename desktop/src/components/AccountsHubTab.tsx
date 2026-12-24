import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Globe,
  Headphones,
  KeyRound,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import type {
  AccountKind,
  AccountProfile,
  CodexDetectResult,
  ProfileUsageCacheEntry,
  SupportScenario,
} from "../types";
import {
  AddAccountModal,
  type AccountModalMode,
  type EditSiteTarget,
} from "./AddAccountModal";
import { getNuvioraSiteMeta } from "../lib/nuvioraSites";

interface AccountsHubTabProps {
  codexState: CodexDetectResult | null;
  profiles: AccountProfile[];
  activeProfileId: string | null;
  activeMode: AccountKind;
  initialBay?: AccountKind;
  officialAuthPresent: boolean;
  officialEmailMasked: string | null;
  officialPlanLabel: string | null;
  autoRestartOnSwitch: boolean;
  onToggleAutoRestart: (next: boolean) => void;
  usageCache: Record<string, ProfileUsageCacheEntry>;
  batchRefreshingNuviora: boolean;
  onRefreshSingleProfileUsage: (profile: AccountProfile) => Promise<void>;
  onBatchRefreshNuvioraUsage: () => Promise<void>;
  onSwitchProfile: (p: AccountProfile, autoRestart: boolean) => Promise<void>;
  onCaptureOfficial: (label?: string) => Promise<void>;
  onPrepareNextOfficialLogin: () => Promise<{
    backedUpProfile: AccountProfile | null;
  }>;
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
  onUpdateProfile: (params: {
    id: string;
    label?: string;
    pinned?: boolean;
    preferredModel?: string;
    providerName?: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    cachedModels?: string[];
  }) => Promise<void>;
  onUpdateRelaySite: (params: {
    oldBaseUrl: string;
    newProviderName?: string;
    newBaseUrl?: string;
  }) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onGoWorkspace: () => void;
  onOpenSupport: (scenario: SupportScenario) => void;
}

function maskKey(key: string): string {
  const k = key.trim();
  if (k.length <= 12) return k;
  return `${k.slice(0, 7)}...${k.slice(-4)}`;
}

function normBaseUrl(url: string): string {
  const t = url.trim().replace(/\/+$/, "").toLowerCase();
  if (!t) return "https://api.nwai.asia/v1";
  return t.endsWith("/v1") ? t : `${t}/v1`;
}

function getHostLabel(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function fmtUsd(v: number): string {
  if (v >= 100) return `$${v.toFixed(1)}`;
  return `$${v.toFixed(2)}`;
}

export const AccountsHubTab: React.FC<AccountsHubTabProps> = ({
  codexState,
  profiles,
  activeProfileId,
  activeMode,
  initialBay,
  officialAuthPresent,
  officialEmailMasked,
  officialPlanLabel,
  autoRestartOnSwitch,
  onToggleAutoRestart,
  usageCache,
  batchRefreshingNuviora,
  onRefreshSingleProfileUsage,
  onBatchRefreshNuvioraUsage,
  onSwitchProfile,
  onCaptureOfficial,
  onPrepareNextOfficialLogin,
  onSaveRelayAccount,
  onUpdateProfile,
  onUpdateRelaySite,
  onDeleteProfile,
  onGoWorkspace,
  onOpenSupport,
}) => {
  const [bay, setBay] = useState<AccountKind>(initialBay || activeMode || "nuviora");
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inline rename state (Official cards & quick rename)
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameSaving, setRenameSaving] = useState(false);

  // Multi-Official 2-step add wizard state
  const [officialWizardStep, setOfficialWizardStep] = useState<
    "idle" | "ready_to_prepare" | "waiting_login"
  >("idle");
  const [wizardBusy, setWizardBusy] = useState(false);
  const [wizardBackedUpProfile, setWizardBackedUpProfile] =
    useState<AccountProfile | null>(null);
  const [preWizardActiveProfile, setPreWizardActiveProfile] =
    useState<AccountProfile | null>(null);
  const [wizardNewLabel, setWizardNewLabel] = useState("");

  // Custom relay sites collapse state (collapsed site normUrls)
  const [collapsedSites, setCollapsedSites] = useState<Record<string, boolean>>({});

  // Unified Create / Edit Key / Edit Site Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<AccountModalMode>("create");
  const [modalKind, setModalKind] = useState<AccountKind>("nuviora");
  const [modalPrefillUrl, setModalPrefillUrl] = useState<string | undefined>(
    undefined
  );
  const [modalPrefillProvider, setModalPrefillProvider] = useState<
    string | undefined
  >(undefined);
  const [editingProfile, setEditingProfile] = useState<AccountProfile | null>(
    null
  );
  const [editingSite, setEditingSite] = useState<EditSiteTarget | null>(null);

  useEffect(() => {
    if (initialBay) {
      setBay(initialBay);
    }
  }, [initialBay]);

  const officialProfiles = useMemo(
    () => profiles.filter((p) => p.kind === "official"),
    [profiles]
  );
  const nuvioraProfiles = useMemo(
    () => profiles.filter((p) => p.kind === "nuviora"),
    [profiles]
  );
  const customProfiles = useMemo(
    () => profiles.filter((p) => p.kind === "custom"),
    [profiles]
  );

  // Group custom 3rd-party profiles by normalized base_url
  const customSites = useMemo(() => {
    const map = new Map<
      string,
      {
        normUrl: string;
        displayUrl: string;
        providerName: string;
        host: string;
        hasActive: boolean;
        keys: AccountProfile[];
      }
    >();
    for (const p of customProfiles) {
      const rawUrl = p.relay?.base_url || "";
      const norm = normBaseUrl(rawUrl);
      const existing = map.get(norm);
      const isAct = p.id === activeProfileId;
      if (existing) {
        existing.keys.push(p);
        if (isAct) existing.hasActive = true;
      } else {
        map.set(norm, {
          normUrl: norm,
          displayUrl: rawUrl || norm,
          providerName: p.relay?.provider_name || getHostLabel(norm),
          host: getHostLabel(norm),
          hasActive: isAct,
          keys: [p],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.hasActive !== b.hasActive) return a.hasActive ? -1 : 1;
      return b.keys.length - a.keys.length;
    });
  }, [customProfiles, activeProfileId]);

  // Total known available USD across Nuviora keys in cache
  const nuvioraTotalSummary = useMemo(() => {
    let sum = 0;
    let count = 0;
    for (const p of nuvioraProfiles) {
      const entry = usageCache[p.id];
      const rem = entry?.result?.usage?.remaining;
      if (typeof rem === "number" && Number.isFinite(rem)) {
        sum += rem;
        count += 1;
      }
    }
    return { sum, count };
  }, [nuvioraProfiles, usageCache]);

  const openCreateModal = (
    kind: AccountKind,
    prefillUrl?: string,
    prefillProvider?: string
  ) => {
    setModalMode("create");
    setModalKind(kind);
    setModalPrefillUrl(prefillUrl);
    setModalPrefillProvider(prefillProvider);
    setEditingProfile(null);
    setEditingSite(null);
    setModalOpen(true);
  };

  const openEditKeyModal = (p: AccountProfile) => {
    setModalMode("editKey");
    setModalKind(p.kind);
    setEditingProfile(p);
    setEditingSite(null);
    setModalOpen(true);
  };

  const openEditSiteModal = (site: EditSiteTarget) => {
    setModalMode("editSite");
    setModalKind("custom");
    setEditingProfile(null);
    setEditingSite(site);
    setModalOpen(true);
  };

  const handleTogglePin = async (p: AccountProfile) => {
    setPinningId(p.id);
    try {
      await onUpdateProfile({ id: p.id, pinned: !p.pinned });
    } catch {
      // toast already shown in parent
    } finally {
      setPinningId(null);
    }
  };

  const startInlineRename = (p: AccountProfile) => {
    setRenamingId(p.id);
    setRenameDraft(p.label);
  };

  const commitInlineRename = async (p: AccountProfile) => {
    const clean = renameDraft.trim();
    if (!clean || clean === p.label) {
      setRenamingId(null);
      return;
    }
    setRenameSaving(true);
    try {
      await onUpdateProfile({ id: p.id, label: clean });
      setRenamingId(null);
    } catch {
      // toast already shown in parent
    } finally {
      setRenameSaving(false);
    }
  };

  const handleSwitch = async (p: AccountProfile) => {
    setSwitchingId(p.id);
    try {
      await onSwitchProfile(p, autoRestartOnSwitch);
    } catch {
      // toast already shown in parent
    } finally {
      setSwitchingId(null);
    }
  };

  const handlePrepareWizardStep1 = async () => {
    setWizardBusy(true);
    const activeBefore =
      profiles.find((p) => p.id === activeProfileId) || null;
    try {
      const res = await onPrepareNextOfficialLogin();
      setPreWizardActiveProfile(activeBefore);
      setWizardBackedUpProfile(res.backedUpProfile);
      setWizardNewLabel("");
      setOfficialWizardStep("waiting_login");
    } catch {
      // toast already shown in parent
    } finally {
      setWizardBusy(false);
    }
  };

  const handleCompleteWizardStep2 = async () => {
    setWizardBusy(true);
    try {
      await onCaptureOfficial(wizardNewLabel.trim() || undefined);
      setOfficialWizardStep("idle");
      setWizardBackedUpProfile(null);
      setPreWizardActiveProfile(null);
      setWizardNewLabel("");
    } catch {
      // toast already shown in parent
    } finally {
      setWizardBusy(false);
    }
  };

  const handleCancelWizardAndRestore = async () => {
    const restoreTarget = wizardBackedUpProfile || preWizardActiveProfile;
    setOfficialWizardStep("idle");
    setWizardBackedUpProfile(null);
    setPreWizardActiveProfile(null);
    setWizardNewLabel("");
    if (restoreTarget) {
      await handleSwitch(restoreTarget);
    }
  };

  const renderDeleteButton = (p: AccountProfile, isActive: boolean) => {
    if (isActive) {
      return (
        <span
          className="p-1.5 rounded-lg text-slate-300 cursor-not-allowed"
          title="当前使用中不可删除，请先切换其他通道"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (confirmDeleteId === p.id) {
      return (
        <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
          <span className="text-[10.5px] font-bold text-rose-700">
            {p.kind === "official" ? "删快照？" : "确认删？"}
          </span>
          <button
            type="button"
            onClick={async () => {
              setConfirmDeleteId(null);
              await onDeleteProfile(p.id);
            }}
            className="text-[10.5px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded"
          >
            确定
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteId(null)}
            className="text-[10.5px] font-semibold text-slate-500 hover:text-slate-700 px-1"
          >
            取消
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => setConfirmDeleteId(p.id)}
        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
        title="从账号仓移除"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    );
  };

  const renderPinButton = (p: AccountProfile) => (
    <button
      type="button"
      onClick={() => handleTogglePin(p)}
      disabled={pinningId === p.id}
      className={`p-1.5 rounded-lg transition-colors ${
        p.pinned
          ? "text-amber-500 bg-amber-50 hover:bg-amber-100"
          : "text-slate-300 hover:text-amber-500 hover:bg-slate-100"
      }`}
      title={p.pinned ? "已置顶到工作台快捷切换（点击取消）" : "置顶到工作台快捷切换"}
    >
      <Star
        className="w-3.5 h-3.5"
        fill={p.pinned ? "currentColor" : "none"}
      />
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Soft warning if Codex isn't installed yet */}
      {codexState && !codexState.installed && (
        <div className="rounded-xl bg-amber-50 border border-amber-200/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Codex 桌面端尚未安装，你可先在此预存密钥与中转站，装好后即刻一键生效。
            </span>
          </div>
          <button
            type="button"
            onClick={onGoWorkspace}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
          >
            前往工作台直装 Codex
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Top 3-Bay Segmented Bar + Auto-Restart Switch */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/60">
          <button
            type="button"
            onClick={() => setBay("official")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              bay === "official"
                ? "bg-white text-emerald-700 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
            官方会员账号
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
              {officialProfiles.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBay("nuviora")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              bay === "nuviora"
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            诺维算力密钥
            <span className="px-1.5 py-0.2 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">
              {nuvioraProfiles.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBay("custom")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              bay === "custom"
                ? "bg-white text-violet-700 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Server className="w-3.5 h-3.5 text-violet-600" />
            其他中转站
            <span className="px-1.5 py-0.2 rounded-full bg-violet-100 text-violet-700 text-[10px] font-bold">
              {customSites.length} 站 · {customProfiles.length} 钥
            </span>
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 font-medium cursor-pointer select-none px-2">
          <input
            type="checkbox"
            checked={autoRestartOnSwitch}
            onChange={(e) => onToggleAutoRestart(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>切换通道后自动重启 Codex 立即生效</span>
        </label>
      </div>

      {/* ===================================================================== */}
      {/* BAY 1: Official ChatGPT Multi-Account Pool                            */}
      {/* ===================================================================== */}
      {bay === "official" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">
                  官方 ChatGPT 会员多账号池
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-700">
                  本地隔离快照 · 互不覆盖
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                支持收纳多个官方 Plus / Pro / Team 账号一键互切，点铅笔即可自由改名，点星标置顶到工作台。
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  onCaptureOfficial().catch(() => {});
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                收录当前已登录官方号
              </button>
              <button
                type="button"
                onClick={() =>
                  setOfficialWizardStep((prev) =>
                    prev === "idle" ? "ready_to_prepare" : "idle"
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                添加下一个官方号
              </button>
            </div>
          </div>

          {/* Inline 2-Step Safe Multi-Official Account Wizard */}
          {officialWizardStep !== "idle" && (
            <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white border border-emerald-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-emerald-950">
                      添加新官方账号安全向导（2 步完成，绝不覆盖原账号）
                    </div>
                    <div className="text-[11.5px] text-emerald-800/90 mt-0.5 leading-relaxed">
                      {officialWizardStep === "ready_to_prepare"
                        ? "第 1 步：点击下方按钮，软件会先自动备份并校验当前官方号快照，再为你安全退出登录并打开 Codex 官方登录页。"
                        : "第 2 步：请在刚打开的 Codex 窗口登录你的下一个官方账号；登录成功后，给它起个好记的名字并点「确认收录新号」。"}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelWizardAndRestore}
                  className="p-1 rounded-lg text-emerald-700/70 hover:bg-emerald-100"
                  title="关闭向导"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {officialWizardStep === "ready_to_prepare" ? (
                <div className="flex flex-wrap items-center gap-2 pl-10">
                  <button
                    type="button"
                    onClick={handlePrepareWizardStep1}
                    disabled={wizardBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                  >
                    {wizardBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                    ① 安全备份当前号并打开 Codex 登录页
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfficialWizardStep("idle")}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-white/80"
                  >
                    暂不添加
                  </button>
                </div>
              ) : (
                <div className="pl-10 space-y-2.5">
                  {wizardBackedUpProfile && (
                    <div className="text-[11px] font-semibold text-emerald-800 bg-white/80 border border-emerald-200/70 rounded-lg px-3 py-1.5 inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      原账号「{wizardBackedUpProfile.label}」已安全落盘备份（随时可一键切回）
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={wizardNewLabel}
                      onChange={(e) => setWizardNewLabel(e.target.value)}
                      placeholder="给新官方号起个备注名（选填，如：备用 Plus 号 / 公司 Team）"
                      className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-emerald-200 bg-white focus:border-emerald-500 outline-none text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleCompleteWizardStep2}
                      disabled={wizardBusy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                    >
                      {wizardBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      ② 我已登录完成，立即收录新号
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelWizardAndRestore}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
                    >
                      {wizardBackedUpProfile || preWizardActiveProfile
                        ? "取消并恢复原通道"
                        : "取消"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {officialProfiles.length === 0 ? (
            <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-10 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                还没有收录官方 ChatGPT 会员账号
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                如果你本身有 ChatGPT Plus / Pro / Team 会员，可在 Codex 登录后点「收录当前已登录官方号」，官方号与中转站即可随时一键互切、触发官方 5 小时限流 1 秒切诺维续命。
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onCaptureOfficial().catch(() => {});
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  收录当前已登录官方号
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {officialProfiles.map((p) => {
                const isAct = p.id === activeProfileId;
                const isSw = switchingId === p.id;
                const isRenaming = renamingId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                      isAct
                        ? "bg-emerald-50/60 border-emerald-300 shadow-sm"
                        : "bg-white border-slate-200/90 hover:border-emerald-200 shadow-soft"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <UserCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          {isRenaming ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitInlineRename(p);
                                  if (e.key === "Escape") setRenamingId(null);
                                }}
                                autoFocus
                                className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-emerald-400 bg-white text-xs font-bold text-slate-900 outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitInlineRename(p)}
                                disabled={renameSaving}
                                className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                                title="保存名称"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingId(null)}
                                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
                                title="取消"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-extrabold text-slate-900 truncate max-w-[180px]">
                                {p.label}
                              </span>
                              <button
                                type="button"
                                onClick={() => startInlineRename(p)}
                                className="p-1 rounded-md text-slate-400 hover:text-emerald-700 hover:bg-emerald-100/70 transition-colors"
                                title="修改账号备注名"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              {isAct && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                                  使用中
                                </span>
                              )}
                            </div>
                          )}

                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                              官方 · {p.official?.plan_label || "ChatGPT"}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500 truncate">
                              {p.official?.email_masked || "本地 OAuth 快照"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {renderPinButton(p)}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        快照更新：{p.updated_at}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {!isAct && (
                          <button
                            type="button"
                            onClick={() => handleSwitch(p)}
                            disabled={isSw}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                          >
                            {isSw && <RefreshCw className="w-3 h-3 animate-spin" />}
                            一键切换
                          </button>
                        )}
                        {renderDeleteButton(p, isAct)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* BAY 2: Nuviora Multi-Key Wallet                                       */}
      {/* ===================================================================== */}
      {bay === "nuviora" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-extrabold text-slate-900">
                  诺维算力密钥仓
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[10.5px] font-bold text-blue-700">
                  新站 api.nwai.asia · 老站 api.nuviora.pro 双站免登录查额
                </span>
                {nuvioraTotalSummary.count > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-extrabold text-emerald-700 tabular-nums">
                    已查合计可用 {fmtUsd(nuvioraTotalSummary.sum)} USD
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                可存放多把诺维密钥（如主力钱包、团队专享、体验卡），自由改名、改默认模型，一键同时查看全部余额。
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onBatchRefreshNuvioraUsage}
                disabled={batchRefreshingNuviora || nuvioraProfiles.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    batchRefreshingNuviora ? "animate-spin text-blue-600" : ""
                  }`}
                />
                {batchRefreshingNuviora ? "查额中..." : "一键刷新全部余额"}
              </button>
              <button
                type="button"
                onClick={() => onOpenSupport("trial")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold"
              >
                <Headphones className="w-3.5 h-3.5" />
                领体验 Key / 续费
              </button>
              <button
                type="button"
                onClick={() => openCreateModal("nuviora")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                添加诺维密钥
              </button>
            </div>
          </div>

          {nuvioraProfiles.length === 0 ? (
            <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-10 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                还没有添加诺维算力密钥
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                国内直连免代理，支持免登录实时查看美元余额与今日消耗，解锁全系模型下拉。
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openCreateModal("nuviora")}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  + 添加诺维密钥
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSupport("trial")}
                  className="px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold"
                >
                  联系顾问领体验 Key
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {nuvioraProfiles.map((p) => {
                const isAct = p.id === activeProfileId;
                const isSw = switchingId === p.id;
                const cache = usageCache[p.id];
                const snap = cache?.result?.usage;
                const isQuota = snap?.mode === "quota_limited";
                const isWallet = snap?.mode === "unrestricted";
                const quotaPct =
                  isQuota && snap?.limit && snap.limit > 0
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          ((snap.remaining ?? 0) / snap.limit) * 100
                        )
                      )
                    : 0;

                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                      isAct
                        ? "bg-blue-50/55 border-blue-300 shadow-sm"
                        : "bg-white border-slate-200/90 hover:border-blue-200 shadow-soft"
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                            <KeyRound className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-extrabold text-slate-900 truncate max-w-[180px]">
                                {p.label}
                              </span>
                              {(() => {
                                const site = getNuvioraSiteMeta(p.relay?.base_url);
                                return (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                      site.id === "new"
                                        ? "bg-blue-50 border-blue-200 text-blue-700"
                                        : "bg-amber-50 border-amber-200 text-amber-800"
                                    }`}
                                  >
                                    {site.shortLabel}
                                  </span>
                                );
                              })()}
                              {isAct && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                                  使用中
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px]">
                              <span className="font-mono text-slate-500">
                                {maskKey(p.relay?.api_key || "")}
                              </span>
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10.5px]">
                                <Cpu className="w-3 h-3 text-slate-400" />
                                {p.relay?.model || "gpt-6.1-sol"}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {renderPinButton(p)}
                          <button
                            type="button"
                            onClick={() => onRefreshSingleProfileUsage(p)}
                            disabled={cache?.loading}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="刷新此密钥实时余额"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                cache?.loading ? "animate-spin text-blue-600" : ""
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Independent Live Balance Strip */}
                      <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3 py-2">
                        {cache?.loading ? (
                          <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                            <span>正在直连查询此密钥美元余额...</span>
                          </div>
                        ) : cache?.error ? (
                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-rose-600 font-semibold">
                            <span className="truncate">{cache.error}</span>
                            <button
                              type="button"
                              onClick={() => onRefreshSingleProfileUsage(p)}
                              className="text-[11px] underline shrink-0"
                            >
                              重试
                            </button>
                          </div>
                        ) : isWallet && typeof snap?.remaining === "number" ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-500">
                              钱包可用余额
                            </span>
                            <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                              {fmtUsd(snap.remaining)} USD
                            </span>
                          </div>
                        ) : isQuota && typeof snap?.remaining === "number" ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-500">
                                限额体验卡剩余
                              </span>
                              <span className="text-xs font-extrabold text-blue-700 tabular-nums">
                                {fmtUsd(snap.remaining)} /{" "}
                                {fmtUsd(snap.limit || 0)} USD
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  quotaPct <= 20 ? "bg-amber-500" : "bg-blue-600"
                                }`}
                                style={{ width: `${quotaPct}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-400">
                              点击右侧按钮直查此密钥实时余额
                            </span>
                            <button
                              type="button"
                              onClick={() => onRefreshSingleProfileUsage(p)}
                              className="text-[11px] font-bold text-blue-600 hover:underline"
                            >
                              立即查额
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openEditKeyModal(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        改名 / 编辑
                      </button>

                      <div className="flex items-center gap-1.5">
                        {!isAct && (
                          <button
                            type="button"
                            onClick={() => handleSwitch(p)}
                            disabled={isSw}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                          >
                            {isSw && <RefreshCw className="w-3 h-3 animate-spin" />}
                            一键切换
                          </button>
                        )}
                        {renderDeleteButton(p, isAct)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* BAY 3: 3rd-Party Relay Sites (Grouped Automatically by Base URL)      */}
      {/* ===================================================================== */}
      {bay === "custom" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">
                  其他第三方中转站（按站点自动聚合）
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-violet-50 border border-violet-200 text-[10.5px] font-bold text-violet-700">
                  兼容 OneAPI / NewAPI / OpenRouter
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                同一个中转站的多把密钥会自动收拢在同一个站点面板内，支持整站改名改址、单钥自由命名与一键互切。
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal("custom")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              新增第三方中转站
            </button>
          </div>

          {customSites.length === 0 ? (
            <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-10 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto">
                <Server className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                还没有接入其他第三方中转站
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                支持接入任意 OpenAI 兼容协议的自建站或第三方中转（OneAPI / NewAPI / OpenRouter 等），自动合成 Codex 模型下拉列表。
              </p>
              <button
                type="button"
                onClick={() => openCreateModal("custom")}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold"
              >
                + 接入第一个第三方中转站
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {customSites.map((site) => {
                const isCollapsed = !!collapsedSites[site.normUrl];
                return (
                  <div
                    key={site.normUrl}
                    className={`rounded-2xl bg-white border overflow-hidden shadow-soft ${
                      site.hasActive
                        ? "border-violet-300"
                        : "border-slate-200/90"
                    }`}
                  >
                    {/* Site Accordion Header */}
                    <div className="px-4 py-3 bg-slate-50/75 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedSites((prev) => ({
                            ...prev,
                            [site.normUrl]: !prev[site.normUrl],
                          }))
                        }
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                      >
                        <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                          <Server className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-slate-900 truncate">
                              {site.providerName}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10.5px] font-bold">
                              {site.keys.length} 把密钥
                            </span>
                            {site.hasActive && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                当前使用中
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                            <Globe className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{site.displayUrl}</span>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            openCreateModal(
                              "custom",
                              site.displayUrl,
                              site.providerName
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 text-[11.5px] font-bold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          在此站新增 Key
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openEditSiteModal({
                              baseUrl: site.displayUrl,
                              providerName: site.providerName,
                              keyCount: site.keys.length,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11.5px] font-semibold"
                        >
                          <Pencil className="w-3 h-3" />
                          编辑站点
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSites((prev) => ({
                              ...prev,
                              [site.normUrl]: !prev[site.normUrl],
                            }))
                          }
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200/60"
                          title={isCollapsed ? "展开密钥" : "收起密钥"}
                        >
                          {isCollapsed ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronUp className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Site Keys 2-Col Grid */}
                    {!isCollapsed && (
                      <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3">
                        {site.keys.map((p) => {
                          const isAct = p.id === activeProfileId;
                          const isSw = switchingId === p.id;
                          return (
                            <div
                              key={p.id}
                              className={`rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-2.5 ${
                                isAct
                                  ? "bg-violet-50/60 border-violet-300"
                                  : "bg-slate-50/50 border-slate-200/80 hover:bg-white hover:border-violet-200"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-extrabold text-slate-900 truncate max-w-[180px]">
                                      {p.label}
                                    </span>
                                    {isAct && (
                                      <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white text-[10px] font-bold">
                                        使用中
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px]">
                                    <span className="font-mono text-slate-500">
                                      {maskKey(p.relay?.api_key || "")}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-slate-200/80 text-slate-700 font-mono text-[10.5px]">
                                      <Cpu className="w-3 h-3 text-slate-400" />
                                      {p.relay?.model || "gpt-6.1-sol"}
                                    </span>
                                  </div>
                                </div>
                                {renderPinButton(p)}
                              </div>

                              <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditKeyModal(p)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-semibold text-slate-600 hover:text-violet-700 hover:bg-violet-50"
                                >
                                  <Pencil className="w-3 h-3" />
                                  改名 / 编辑
                                </button>
                                <div className="flex items-center gap-1.5">
                                  {!isAct && (
                                    <button
                                      type="button"
                                      onClick={() => handleSwitch(p)}
                                      disabled={isSw}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-[11.5px] font-bold"
                                    >
                                      {isSw && (
                                        <RefreshCw className="w-3 h-3 animate-spin" />
                                      )}
                                      一键切换
                                    </button>
                                  )}
                                  {renderDeleteButton(p, isAct)}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subtle Extensibility Footer */}
      <div className="px-3 py-2 rounded-xl bg-slate-100/80 border border-slate-200/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-slate-400" />
          当前生效目标：<strong className="text-slate-700">Codex 桌面端</strong> · 底层多端适配器架构已就绪（按本机环境自动探测，新手零干扰）
        </span>
        <span>所有官方快照与中转密钥均仅存储于本机</span>
      </div>

      {/* Unified Create / Edit Key / Edit Site Modal */}
      <AddAccountModal
        open={modalOpen}
        mode={modalMode}
        initialKind={modalKind}
        prefillBaseUrl={modalPrefillUrl}
        prefillProviderName={modalPrefillProvider}
        editingProfile={editingProfile}
        editingSite={editingSite}
        officialAuthPresent={officialAuthPresent}
        officialEmailMasked={officialEmailMasked}
        officialPlanLabel={officialPlanLabel}
        onClose={() => setModalOpen(false)}
        onCaptureOfficial={async (lbl) => {
          await onCaptureOfficial(lbl);
        }}
        onSaveRelay={async (params) => {
          await onSaveRelayAccount({
            ...params,
            autoRestart: autoRestartOnSwitch,
          });
        }}
        onUpdateProfile={onUpdateProfile}
        onUpdateRelaySite={onUpdateRelaySite}
        onOpenSupport={onOpenSupport}
      />
    </div>
  );
};
