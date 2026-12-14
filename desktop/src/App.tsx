import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  Blocks,
  CheckCircle2,
  Compass,
  ExternalLink,
  Headphones,
  Info,
  Layers,
  LayoutDashboard,
} from "lucide-react";
import { Logo } from "./components/Logo";
import { WorkspaceTab } from "./components/WorkspaceTab";
import { AccountsHubTab } from "./components/AccountsHubTab";
import { SkillMarketTab } from "./components/SkillMarketTab";
import { SupportModal } from "./components/SupportModal";
import { OnboardingWizard } from "./components/OnboardingWizard";
import {
  UpdateModal,
  type UpdateDownloadState,
} from "./components/UpdateModal";
import type {
  AccountKind,
  AccountProfile,
  CodexDetectResult,
  ExistingConfig,
  ProfileUsageCacheEntry,
  RuntimeConfig,
  SkillCatalogResponse,
  SupportScenario,
  SystemInfo,
  ToolboxUpdateInfo,
  UsageSnapshot,
  VerifyResult,
} from "./types";
import {
  captureCurrentOfficialAccount,
  checkNativeAppUpdate,
  checkToolboxUpdate,
  deleteAccountProfile,
  detectCodexApp,
  fetchRuntimeConfig,
  fetchSkillCatalog,
  getSystemInfo,
  launchCodexApp,
  listAccountProfiles,
  openExternalUrl,
  prepareNextOfficialLogin,
  readExistingConfig,
  relaunchApp,
  restartCodexApp,
  saveRelayAccount,
  switchAccountProfile,
  updateAccountProfile,
  updateRelaySite,
  verifyApiKey,
  type NativeAppUpdate,
} from "./lib/tauriApi";

type TopTab = "workspace" | "accounts" | "skills";

interface ToastState {
  message: string;
  tone: "success" | "error" | "info";
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TopTab>("workspace");
  const [accountsInitialBay, setAccountsInitialBay] = useState<
    AccountKind | undefined
  >(undefined);
  const [autoRestartOnSwitch, setAutoRestartOnSwitch] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem("nuviora_auto_restart_v1");
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });
  const [usageCache, setUsageCache] = useState<
    Record<string, ProfileUsageCacheEntry>
  >({});
  const [batchRefreshingNuviora, setBatchRefreshingNuviora] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardAutoChecked, setWizardAutoChecked] = useState(false);
  const [showWayfindingTip, setShowWayfindingTip] = useState(false);
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [detecting, setDetecting] = useState(true);
  const [codexState, setCodexState] = useState<CodexDetectResult | null>(null);

  const [activeMode, setActiveMode] = useState<AccountKind>("nuviora");
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [providerName, setProviderName] = useState("Nuviora AI");
  const [baseUrl, setBaseUrl] = useState("https://api.nwai.asia/v1");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gpt-6.1-sol");
  const [enableFeatures, setEnableFeatures] = useState(true);

  const [officialAuthPresent, setOfficialAuthPresent] = useState(false);
  const [officialEmailMasked, setOfficialEmailMasked] = useState<string | null>(
    null
  );
  const [officialPlanLabel, setOfficialPlanLabel] = useState<string | null>(
    null
  );
  const [catalogReady, setCatalogReady] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<AccountProfile[]>([]);
  const [catalog, setCatalog] = useState<SkillCatalogResponse | null>(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<ToolboxUpdateInfo | null>(null);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | null>(null);
  const [nativeUpdate, setNativeUpdate] = useState<NativeAppUpdate | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateDownloadState, setUpdateDownloadState] =
    useState<UpdateDownloadState>("available");
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateDownloadedBytes, setUpdateDownloadedBytes] = useState(0);
  const [updateTotalBytes, setUpdateTotalBytes] = useState<number | null>(null);
  const [updateErrorMsg, setUpdateErrorMsg] = useState<string | null>(null);

  const [supportOpen, setSupportOpen] = useState(false);
  const [supportScenario, setSupportScenario] =
    useState<SupportScenario>("trial");
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = (
    message: string,
    tone: "success" | "error" | "info" = "info"
  ) => {
    setToast({ message, tone });
  };

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(id);
  }, [toast]);

  const openSupport = (scenario: SupportScenario = "trial") => {
    setSupportScenario(scenario);
    setSupportOpen(true);
  };

  const applyConfigToState = (cfg: ExistingConfig) => {
    setActiveMode(cfg.active_mode);
    setActiveProfileId(cfg.active_profile_id);
    setProviderName(cfg.provider_name || "Nuviora AI");
    if (cfg.base_url) setBaseUrl(cfg.base_url);
    setApiKey(cfg.api_key || "");
    if (cfg.model) setModel(cfg.model);
    setEnableFeatures(cfg.enable_features);
    setOfficialAuthPresent(cfg.official_auth_present);
    setOfficialEmailMasked(cfg.official_email_masked);
    setOfficialPlanLabel(cfg.official_plan_label);
    setCatalogReady(cfg.catalog_ready);
  };

  const refreshDetect = async () => {
    setDetecting(true);
    try {
      const res = await detectCodexApp();
      setCodexState(res);
    } finally {
      setDetecting(false);
    }
  };

  const usageReqSeqRef = useRef(0);

  const handleToggleAutoRestart = (next: boolean) => {
    setAutoRestartOnSwitch(next);
    try {
      window.localStorage.setItem("nuviora_auto_restart_v1", next ? "1" : "0");
    } catch {
      // ignore storage restriction
    }
  };

  const refreshUsage = async (
    targetBase = baseUrl,
    targetKey = apiKey,
    targetProfileId: string | null = activeProfileId
  ) => {
    if (!targetKey.trim()) return;
    const seq = ++usageReqSeqRef.current;
    setVerifying(true);
    setVerifyError(null);
    if (targetProfileId) {
      setUsageCache((prev) => ({
        ...prev,
        [targetProfileId]: {
          loading: true,
          result: prev[targetProfileId]?.result || null,
          error: null,
          checkedAt: prev[targetProfileId]?.checkedAt || null,
        },
      }));
    }
    try {
      const res = await verifyApiKey(targetBase, targetKey);
      if (targetProfileId) {
        setUsageCache((prev) => ({
          ...prev,
          [targetProfileId]: {
            loading: false,
            result: res.ok ? res : null,
            error: res.ok ? null : res.error || "密钥验证未通过",
            checkedAt: res.usage?.synced_at || new Date().toLocaleTimeString(),
          },
        }));
      }
      if (seq !== usageReqSeqRef.current) return;
      if (res.ok) {
        setModels(res.models);
        setUsage(res.usage);
        setVerifyError(null);
      } else {
        setUsage(res.usage);
        setVerifyError(res.error || "密钥验证未通过");
      }
    } catch (err) {
      if (targetProfileId) {
        setUsageCache((prev) => ({
          ...prev,
          [targetProfileId]: {
            loading: false,
            result: null,
            error: String(err),
            checkedAt: null,
          },
        }));
      }
      if (seq !== usageReqSeqRef.current) return;
      setVerifyError(String(err));
    } finally {
      if (seq === usageReqSeqRef.current) {
        setVerifying(false);
      }
    }
  };

  const handleRefreshSingleProfileUsage = async (profile: AccountProfile) => {
    if (!profile.relay?.api_key) return;
    setUsageCache((prev) => ({
      ...prev,
      [profile.id]: {
        loading: true,
        result: prev[profile.id]?.result || null,
        error: null,
        checkedAt: prev[profile.id]?.checkedAt || null,
      },
    }));
    try {
      const res = await verifyApiKey(
        profile.relay.base_url,
        profile.relay.api_key
      );
      setUsageCache((prev) => ({
        ...prev,
        [profile.id]: {
          loading: false,
          result: res.ok ? res : null,
          error: res.ok ? null : res.error || "密钥验证未通过",
          checkedAt: res.usage?.synced_at || new Date().toLocaleTimeString(),
        },
      }));
      if (profile.id === activeProfileId) {
        if (res.ok) {
          setModels(res.models);
          setUsage(res.usage);
          setVerifyError(null);
        } else {
          setUsage(res.usage);
          setVerifyError(res.error || "密钥验证未通过");
        }
      }
    } catch (err) {
      setUsageCache((prev) => ({
        ...prev,
        [profile.id]: {
          loading: false,
          result: null,
          error: String(err),
          checkedAt: null,
        },
      }));
    }
  };

  const handleBatchRefreshNuvioraUsage = async () => {
    const nuvKeys = profiles.filter(
      (p) => p.kind === "nuviora" && p.relay?.api_key
    );
    if (nuvKeys.length === 0) return;
    setBatchRefreshingNuviora(true);
    try {
      // Concurrency-capped worker pool (max 3 concurrent requests)
      const queue = [...nuvKeys];
      const workers = Array.from(
        { length: Math.min(3, queue.length) },
        async () => {
          while (queue.length > 0) {
            const next = queue.shift();
            if (next) {
              await handleRefreshSingleProfileUsage(next);
            }
          }
        }
      );
      await Promise.all(workers);
      showToast(`已完成 ${nuvKeys.length} 把诺维密钥的实时美元余额查询！`, "success");
    } finally {
      setBatchRefreshingNuviora(false);
    }
  };

  const loadSkills = async () => {
    setSkillsLoading(true);
    try {
      const data = await fetchSkillCatalog();
      setCatalog(data);
    } finally {
      setSkillsLoading(false);
    }
  };

  const loadVault = async () => {
    try {
      const v = await listAccountProfiles();
      setProfiles(v.profiles);
      setActiveProfileId(v.active_profile_id);
      setOfficialAuthPresent(v.official_auth_present);
      setCatalogReady(v.catalog_ready);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    getSystemInfo().then(setSysInfo).catch(() => {});
    fetchRuntimeConfig()
      .then((rc) => {
        setRuntimeConfig(rc);
      })
      .catch(() => {});
    loadSkills();
    checkToolboxUpdate().then(setUpdateInfo).catch(() => {});

    // Check signed native updater silently 1.8s after boot
    const updaterTimer = window.setTimeout(() => {
      checkNativeAppUpdate()
        .then((upd) => {
          if (upd) {
            setNativeUpdate(upd);
            setUpdateInfo((prev) => ({
              has_update: true,
              current_version: prev?.current_version || upd.currentVersion || "1.7.0",
              latest_version: upd.version,
              release_url: prev?.release_url || "https://nwai.asia/hub/",
            }));
            setUpdateModalOpen(true);
          }
        })
        .catch(() => {});
    }, 1800);

    Promise.all([detectCodexApp(), readExistingConfig(), listAccountProfiles()])
      .then(([detected, cfg, vault]) => {
        setCodexState(detected);
        setDetecting(false);
        applyConfigToState(cfg);
        setProfiles(vault.profiles);
        if (cfg.active_mode !== "official" && cfg.api_key) {
          refreshUsage(cfg.base_url, cfg.api_key, cfg.active_profile_id);
        }
        // Auto-open friendly 3-step onboarding wizard ONLY for first-time unconfigured users who haven't skipped
        const readyNow =
          !!detected.installed &&
          (cfg.active_mode === "official" || cfg.api_key.trim().length > 0);
        let skipped = false;
        try {
          skipped =
            window.localStorage.getItem("nuviora_wizard_skipped_v1") === "1";
        } catch {
          skipped = false;
        }
        if (!readyNow && !skipped) {
          setWizardOpen(true);
        }
        setWizardAutoChecked(true);
      })
      .catch(() => {
        setDetecting(false);
        setWizardAutoChecked(true);
      });

    return () => window.clearTimeout(updaterTimer);
  }, []);

  const handleConfigSaved = async (params: {
    baseUrl: string;
    apiKey: string;
    model: string;
    enableFeatures: boolean;
    label: string;
    verifyResult: VerifyResult | null;
  }) => {
    setBaseUrl(params.baseUrl);
    setApiKey(params.apiKey);
    setModel(params.model);
    setEnableFeatures(params.enableFeatures);
    const [cfg, vault] = await Promise.all([
      readExistingConfig(),
      listAccountProfiles(),
    ]);
    applyConfigToState(cfg);
    setProfiles(vault.profiles);
    if (params.verifyResult?.ok) {
      setModels(params.verifyResult.models);
      setUsage(params.verifyResult.usage);
      setVerifyError(null);
      if (cfg.active_profile_id) {
        setUsageCache((prev) => ({
          ...prev,
          [cfg.active_profile_id as string]: {
            loading: false,
            result: params.verifyResult,
            error: null,
            checkedAt:
              params.verifyResult?.usage?.synced_at ||
              new Date().toLocaleTimeString(),
          },
        }));
      }
    } else if (cfg.active_mode !== "official" && cfg.api_key) {
      refreshUsage(cfg.base_url, cfg.api_key, cfg.active_profile_id);
    }
  };

  const handleSwitchProfile = async (
    p: AccountProfile,
    autoRestart: boolean
  ) => {
    try {
      usageReqSeqRef.current += 1;
      setVerifying(false);
      setUsage(null);
      setVerifyError(null);
      const launchMode = autoRestart ? "restart" : "none";
      const res = await switchAccountProfile({
        id: p.id,
        launchMode,
        enableFeatures,
      });
      applyConfigToState(res.config);
      setProfiles(res.vault.profiles);
      if (res.config.active_mode === "official") {
        setUsage(null);
        setModels([]);
        setVerifyError(null);
      } else if (res.config.api_key) {
        setModels(p.relay?.cached_models?.length ? p.relay.cached_models : []);
        refreshUsage(
          res.config.base_url,
          res.config.api_key,
          res.config.active_profile_id
        );
      }
      showToast(res.message, "success");
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleCaptureOfficial = async (label?: string) => {
    try {
      const vault = await captureCurrentOfficialAccount(label);
      const cfg = await readExistingConfig();
      applyConfigToState(cfg);
      setProfiles(vault.profiles);
      showToast("已安全收录当前官方会员账号到本地隔离快照仓！", "success");
    } catch (err) {
      showToast(String(err), "error");
      throw err;
    }
  };

  const handleSaveRelayAccount = async (params: {
    kind: "nuviora" | "custom";
    label: string;
    providerName?: string;
    baseUrl: string;
    apiKey: string;
    model: string;
    cachedModels: string[];
    switchImmediately: boolean;
    autoRestart: boolean;
  }) => {
    const vault = await saveRelayAccount({
      kind: params.kind,
      label: params.label,
      providerName: params.providerName,
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      model: params.model,
      cachedModels: params.cachedModels,
    });
    setProfiles(vault.profiles);

    if (params.switchImmediately) {
      const normUrl = (u: string) => {
        const t = u.trim().replace(/\/+$/, "").toLowerCase();
        return t.endsWith("/v1") ? t : `${t}/v1`;
      };
      const targetUrl = normUrl(params.baseUrl);
      const cleanKey = params.apiKey.replace(/[\r\n]+/g, "").trim();
      const created = vault.profiles.find(
        (p) =>
          p.relay &&
          p.relay.api_key === cleanKey &&
          normUrl(p.relay.base_url) === targetUrl
      );
      if (created) {
        await handleSwitchProfile(created, params.autoRestart);
        return;
      }
    }
    showToast(`已保存「${params.label}」到通行证切换台！`, "success");
  };

  const handleDeleteProfile = async (id: string) => {
    try {
      const vault = await deleteAccountProfile(id);
      setProfiles(vault.profiles);
      setActiveProfileId(vault.active_profile_id);
      setUsageCache((prev) => {
        if (!(id in prev)) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      showToast("已从本地账号仓移除", "info");
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleUpdateProfile = async (params: {
    id: string;
    label?: string;
    pinned?: boolean;
    preferredModel?: string;
    providerName?: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    cachedModels?: string[];
  }) => {
    try {
      const res = await updateAccountProfile({
        ...params,
        enableFeatures,
      });
      applyConfigToState(res.config);
      setProfiles(res.vault.profiles);
      if (params.apiKey !== undefined || params.baseUrl !== undefined) {
        setUsageCache((prev) => {
          if (!(params.id in prev)) return prev;
          const copy = { ...prev };
          delete copy[params.id];
          return copy;
        });
      }
      if (
        res.resynced_disk &&
        res.config.active_mode !== "official" &&
        res.config.api_key
      ) {
        refreshUsage(
          res.config.base_url,
          res.config.api_key,
          res.config.active_profile_id
        );
      } else if (
        (params.apiKey !== undefined || params.baseUrl !== undefined) &&
        res.profile.kind === "nuviora" &&
        res.profile.relay?.api_key
      ) {
        handleRefreshSingleProfileUsage(res.profile);
      }
      if (params.pinned !== undefined && !params.label && !params.apiKey && !params.baseUrl && !params.model && !params.providerName) {
        showToast(
          params.pinned
            ? `已将「${res.profile.label}」置顶到工作台快捷切换！`
            : `已取消「${res.profile.label}」的快捷置顶`,
          "info"
        );
      } else {
        showToast(
          res.resynced_disk
            ? `已保存「${res.profile.label}」并实时同步到 Codex 配置！`
            : `已更新「${res.profile.label}」！`,
          "success"
        );
      }
    } catch (err) {
      showToast(String(err), "error");
      throw err;
    }
  };

  const handleUpdateRelaySite = async (params: {
    oldBaseUrl: string;
    newProviderName?: string;
    newBaseUrl?: string;
  }) => {
    try {
      const res = await updateRelaySite({
        ...params,
        enableFeatures,
      });
      applyConfigToState(res.config);
      setProfiles(res.vault.profiles);
      if (params.newBaseUrl !== undefined) {
        const affectedIds = new Set(
          res.vault.profiles
            .filter((p) => p.kind === "custom")
            .map((p) => p.id)
        );
        setUsageCache((prev) => {
          let changed = false;
          const copy = { ...prev };
          for (const id of affectedIds) {
            if (id in copy) {
              delete copy[id];
              changed = true;
            }
          }
          return changed ? copy : prev;
        });
      }
      if (
        res.resynced_disk &&
        res.config.active_mode !== "official" &&
        res.config.api_key
      ) {
        refreshUsage(
          res.config.base_url,
          res.config.api_key,
          res.config.active_profile_id
        );
      }
      showToast(
        `已批量更新该站点下 ${res.updated_count} 把密钥配置${
          res.resynced_disk ? "，并已同步到当前 Codex！" : "！"
        }`,
        "success"
      );
    } catch (err) {
      showToast(String(err), "error");
      throw err;
    }
  };

  const handlePrepareNextOfficialLogin = async () => {
    try {
      const res = await prepareNextOfficialLogin(true);
      applyConfigToState(res.config);
      setProfiles(res.vault.profiles);
      showToast(res.message, "success");
      return { backedUpProfile: res.backed_up_profile };
    } catch (err) {
      showToast(String(err), "error");
      throw err;
    }
  };

  const goToAccountsTab = (bay?: AccountKind) => {
    setAccountsInitialBay(bay || activeMode);
    setActiveTab("accounts");
  };

  const handleLaunchCodex = async () => {
    const ok = await launchCodexApp();
    showToast(
      ok
        ? "已为你拉起外部 Codex 桌面端！"
        : "未能拉起外部 Codex，请确认第 1 步已安装完成",
      ok ? "success" : "error"
    );
  };

  const handleRestartCodex = async () => {
    const ok = await restartCodexApp();
    showToast(
      ok
        ? "已重启外部 Codex 桌面端，最新通行证与模型列表已生效！"
        : "未能重启外部 Codex，请检查是否已安装",
      ok ? "success" : "error"
    );
  };

  const handleStartNativeUpdate = async () => {
    if (!nativeUpdate) return;
    setUpdateDownloadState("downloading");
    setUpdateProgress(0);
    setUpdateDownloadedBytes(0);
    setUpdateTotalBytes(null);
    setUpdateErrorMsg(null);
    let downloaded = 0;
    let total: number | null = null;
    try {
      await nativeUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? null;
          setUpdateTotalBytes(total);
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setUpdateDownloadedBytes(downloaded);
          if (total && total > 0) {
            setUpdateProgress(Math.min(99, Math.round((downloaded / total) * 100)));
          }
        } else if (event.event === "Finished") {
          setUpdateProgress(100);
          setUpdateDownloadState("installing");
        }
      });
      setUpdateDownloadState("ready");
      await relaunchApp();
    } catch (e) {
      setUpdateDownloadState("error");
      setUpdateErrorMsg(String(e));
    }
  };

  const installedSkills = catalog?.skills.filter((s) => s.installed) ?? [];
  const osLabel = sysInfo?.os === "macos" ? "Mac" : "Win";
  const portalUrl = (() => {
    try {
      const u = new URL(baseUrl);
      return `${u.protocol}//${u.host}`;
    } catch {
      return "https://api.nwai.asia";
    }
  })();

  const modeBadgeLabel =
    activeMode === "official"
      ? `官方直连${officialPlanLabel ? ` · ${officialPlanLabel}` : ""}`
      : activeMode === "custom"
      ? `第三方中转 · ${providerName}`
      : "诺维算力";

  const modeBadgeStyle =
    activeMode === "official"
      ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
      : activeMode === "custom"
      ? "bg-violet-50 border-violet-200/80 text-violet-700"
      : "bg-blue-50 border-blue-200/80 text-blue-700";

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 select-none overflow-hidden">
      {/* Sleek Modern Horizontal SaaS Top Navbar */}
      <header className="shrink-0 h-14 px-4 sm:px-6 bg-white/95 backdrop-blur border-b border-slate-200/85 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Brand + Active Route Pill */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5">
            <Logo className="w-7 h-7 shadow-sm shrink-0" />
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-extrabold tracking-tight text-slate-900">
                诺维 AI
              </span>
              <span className="text-[11px] font-semibold text-slate-400 hidden sm:inline">
                Nuviora Hub
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-500">
                v{sysInfo?.app_version || "1.7.0"}
              </span>
            </div>
          </div>

          <span
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              codexState?.installed
                ? modeBadgeStyle
                : "bg-amber-50 border-amber-200 text-amber-700"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                !codexState?.installed
                  ? "bg-amber-500"
                  : activeMode === "official"
                  ? "bg-emerald-500"
                  : activeMode === "custom"
                  ? "bg-violet-500"
                  : "bg-blue-500"
              }`}
            />
            {codexState?.installed ? modeBadgeLabel : "待安装 Codex"}
          </span>
        </div>

        {/* Center: Clean 3-Tab SaaS Switcher */}
        <nav className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
          <button
            onClick={() => setActiveTab("workspace")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === "workspace"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-blue-600" />
            工作台
          </button>
          <button
            onClick={() => {
              setAccountsInitialBay(undefined);
              setActiveTab("accounts");
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === "accounts"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            账号与中转
            {profiles.length > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-slate-200/80 text-slate-700 text-[10px] font-bold">
                {profiles.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("skills")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === "skills"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Blocks className="w-3.5 h-3.5 text-indigo-600" />
            精选技能库
            {installedSkills.length > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                {installedSkills.length}
              </span>
            )}
          </button>
        </nav>

        {/* Right: Restrained Utility Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {(updateInfo?.has_update || nativeUpdate) && (
            <button
              onClick={() => setUpdateModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shadow-sm"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              新版 v{nativeUpdate?.version || updateInfo?.latest_version}
            </button>
          )}
          <button
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 text-slate-600 hover:text-blue-700 text-xs font-semibold transition-colors"
            title="打开 3 步新手启航向导"
          >
            <Compass className="w-3.5 h-3.5 text-blue-600" />
            <span className="hidden lg:inline">新手向导</span>
          </button>
          <button
            onClick={() => openSupport("trial")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
          >
            <Headphones className="w-3.5 h-3.5 text-sky-300" />
            领 Key / 客服
          </button>
          <button
            onClick={() =>
              openExternalUrl(
                runtimeConfig?.portal_url || sysInfo?.pages_url || "https://nwai.asia/hub/"
              )
            }
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-blue-600 transition-colors"
            title="打开诺维 AI 官网"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Fluid Adaptive Full-Height Main Content (Keep Workspace & Accounts mounted via CSS hidden to preserve wizard & download progress!) */}
      <main className="flex-1 overflow-y-auto">
        <div className="w-full min-h-full max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col">
          {/* Optional Cloud Runtime Notice Banner */}
          {runtimeConfig?.notice_banner && (
            <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200/90 px-4 py-2 flex items-center gap-2 text-xs text-amber-950">
              <Info className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-medium">{runtimeConfig.notice_banner}</span>
            </div>
          )}

          {/* Gentle One-Time Wayfinding Tip after Completing Onboarding Wizard */}
          {showWayfindingTip && activeTab === "workspace" && (
            <div className="mb-3 rounded-xl bg-blue-50 border border-blue-200/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  <strong>小贴士：</strong>以后多账号切换、改名与批量查额在顶部{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setShowWayfindingTip(false);
                      goToAccountsTab();
                    }}
                    className="font-bold text-blue-700 underline"
                  >
                    「账号与中转」
                  </button>
                  ，25 万+ 实战技能在{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setShowWayfindingTip(false);
                      setActiveTab("skills");
                    }}
                    className="font-bold text-indigo-700 underline"
                  >
                    「精选技能库」
                  </button>
                  。
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowWayfindingTip(false)}
                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold"
              >
                知道了
              </button>
            </div>
          )}

          <div
            className={
              activeTab === "workspace" ? "flex-1 flex flex-col" : "hidden"
            }
          >
            <WorkspaceTab
              sysInfo={sysInfo}
              codexState={codexState}
              detecting={detecting}
              activeMode={activeMode}
              activeProfileId={activeProfileId}
              providerName={providerName}
              officialAuthPresent={officialAuthPresent}
              officialEmailMasked={officialEmailMasked}
              officialPlanLabel={officialPlanLabel}
              catalogReady={catalogReady}
              activeBaseUrl={baseUrl}
              activeKey={apiKey}
              activeModel={model}
              enableFeatures={enableFeatures}
              models={models}
              usage={usage}
              verifying={verifying}
              verifyError={verifyError}
              profiles={profiles}
              installedSkills={installedSkills}
              portalUrl={portalUrl}
              autoRestartOnSwitch={autoRestartOnSwitch}
              onToggleAutoRestart={handleToggleAutoRestart}
              usageCache={usageCache}
              onRefreshDetect={refreshDetect}
              onRefreshUsage={(b, k) => refreshUsage(b, k, activeProfileId)}
              onRefreshVault={loadVault}
              onRefreshSkills={loadSkills}
              onConfigSaved={handleConfigSaved}
              onLaunchCodex={handleLaunchCodex}
              onRestartCodex={handleRestartCodex}
              onSwitchProfile={handleSwitchProfile}
              onCaptureOfficial={handleCaptureOfficial}
              onSaveRelayAccount={handleSaveRelayAccount}
              onDeleteProfile={handleDeleteProfile}
              onGoAccounts={goToAccountsTab}
              onGoSkills={() => setActiveTab("skills")}
              onOpenWizard={() => setWizardOpen(true)}
              onOpenSupport={openSupport}
              onNotify={showToast}
            />
          </div>
          <div className={activeTab === "accounts" ? "" : "hidden"}>
            <AccountsHubTab
              codexState={codexState}
              profiles={profiles}
              activeProfileId={activeProfileId}
              activeMode={activeMode}
              initialBay={accountsInitialBay}
              officialAuthPresent={officialAuthPresent}
              officialEmailMasked={officialEmailMasked}
              officialPlanLabel={officialPlanLabel}
              autoRestartOnSwitch={autoRestartOnSwitch}
              onToggleAutoRestart={handleToggleAutoRestart}
              usageCache={usageCache}
              batchRefreshingNuviora={batchRefreshingNuviora}
              onRefreshSingleProfileUsage={handleRefreshSingleProfileUsage}
              onBatchRefreshNuvioraUsage={handleBatchRefreshNuvioraUsage}
              onSwitchProfile={handleSwitchProfile}
              onCaptureOfficial={handleCaptureOfficial}
              onPrepareNextOfficialLogin={handlePrepareNextOfficialLogin}
              onSaveRelayAccount={handleSaveRelayAccount}
              onUpdateProfile={handleUpdateProfile}
              onUpdateRelaySite={handleUpdateRelaySite}
              onDeleteProfile={handleDeleteProfile}
              onGoWorkspace={() => setActiveTab("workspace")}
              onOpenSupport={openSupport}
            />
          </div>
          {activeTab === "skills" && (
            <SkillMarketTab
              catalog={catalog}
              loading={skillsLoading}
              onRefreshCurated={loadSkills}
              onNotify={showToast}
            />
          )}
        </div>
      </main>

      {/* Ultra-slim Compliant Footer Strip */}
      <footer className="shrink-0 h-7 px-6 bg-white border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-400">
        <span>
          诺维 AI · Nuviora Hub · 版权所有（仅供个人免费使用）· 官方快照与中转密钥均仅存于本机
        </span>
        <span>独立第三方配置助手，与官方无关联</span>
      </footer>

      {/* 3-Step Interactive Beginner Onboarding Wizard */}
      {wizardAutoChecked && (
        <OnboardingWizard
          open={wizardOpen}
          sysInfo={sysInfo}
          codexState={codexState}
          activeMode={activeMode}
          activeKey={apiKey}
          activeBaseUrl={baseUrl}
          enableFeatures={enableFeatures}
          onRefreshDetect={refreshDetect}
          onRefreshSkills={loadSkills}
          onConfigSaved={handleConfigSaved}
          onLaunchCodex={handleLaunchCodex}
          onOpenAddModal={(kind) => goToAccountsTab(kind)}
          onComplete={() => {
            try {
              window.localStorage.setItem("nuviora_wizard_skipped_v1", "1");
            } catch {
              // ignore
            }
            setWizardOpen(false);
            setShowWayfindingTip(true);
          }}
          onSkip={() => {
            try {
              window.localStorage.setItem("nuviora_wizard_skipped_v1", "1");
            } catch {
              // ignore
            }
            setWizardOpen(false);
          }}
          onNotify={showToast}
        />
      )}

      {/* Native Signed Auto-Updater Modal */}
      <UpdateModal
        open={updateModalOpen}
        currentVersion={
          sysInfo?.app_version ||
          nativeUpdate?.currentVersion ||
          updateInfo?.current_version ||
          "1.7.0"
        }
        latestVersion={
          nativeUpdate?.version || updateInfo?.latest_version || "1.7.0"
        }
        releaseNotes={nativeUpdate?.body}
        releaseUrl={
          updateInfo?.release_url ||
          runtimeConfig?.portal_url ||
          "https://nwai.asia/hub/"
        }
        nativeSupported={Boolean(nativeUpdate)}
        downloadState={updateDownloadState}
        progressPercent={updateProgress}
        downloadedBytes={updateDownloadedBytes}
        totalBytes={updateTotalBytes}
        errorMessage={updateErrorMsg}
        onStartUpdate={handleStartNativeUpdate}
        onManualDownload={() =>
          openExternalUrl(
            updateInfo?.release_url ||
              runtimeConfig?.portal_url ||
              "https://nwai.asia/hub/"
          )
        }
        onClose={() => setUpdateModalOpen(false)}
      />

      {/* Support Modal */}
      <SupportModal
        open={supportOpen}
        initialScenario={supportScenario}
        osLabel={osLabel}
        portalUrl={portalUrl}
        onClose={() => setSupportOpen(false)}
        onNotify={showToast}
      />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-10 right-6 z-50 px-3.5 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 bg-white/95 backdrop-blur max-w-md">
          {toast.tone === "success" && (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          {toast.tone === "error" && (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          {toast.tone === "info" && (
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
          )}
          <span className="text-slate-800">{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default App;
