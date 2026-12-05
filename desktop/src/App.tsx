import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  Blocks,
  CheckCircle2,
  Headphones,
  Info,
  LayoutDashboard,
  SlidersHorizontal,
} from "lucide-react";
import { Logo } from "./components/Logo";
import { DashboardTab } from "./components/DashboardTab";
import { QuickSetupTab } from "./components/QuickSetupTab";
import { SkillMarketTab } from "./components/SkillMarketTab";
import { SupportModal } from "./components/SupportModal";
import type {
  CodexDetectResult,
  KeyProfile,
  SkillCatalogResponse,
  SupportScenario,
  SystemInfo,
  ToolboxUpdateInfo,
  UsageSnapshot,
  VerifyResult,
} from "./types";
import {
  applyAndLaunch,
  checkToolboxUpdate,
  deleteKeyProfile,
  detectCodexApp,
  fetchSkillCatalog,
  getSystemInfo,
  launchCodexApp,
  listKeyProfiles,
  openExternalUrl,
  readExistingConfig,
  restartCodexApp,
  saveKeyProfile,
  verifyApiKey,
} from "./lib/tauriApi";

type NavTab = "dashboard" | "setup" | "skills";

interface ToastState {
  message: string;
  tone: "success" | "error" | "info";
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>("setup");
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [detecting, setDetecting] = useState(true);
  const [codexState, setCodexState] = useState<CodexDetectResult | null>(null);

  const [baseUrl, setBaseUrl] = useState("https://api.nuviora.pro/v1");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gpt-6.1-sol");
  const [enableFeatures, setEnableFeatures] = useState(true);

  const [verifying, setVerifying] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<KeyProfile[]>([]);
  const [catalog, setCatalog] = useState<SkillCatalogResponse | null>(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<ToolboxUpdateInfo | null>(null);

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
    const id = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const openSupport = (scenario: SupportScenario = "trial") => {
    setSupportScenario(scenario);
    setSupportOpen(true);
  };

  const refreshDetect = async () => {
    setDetecting(true);
    try {
      const res = await detectCodexApp();
      setCodexState(res);
      return res;
    } finally {
      setDetecting(false);
    }
  };

  const refreshUsage = async (targetBase = baseUrl, targetKey = apiKey) => {
    if (!targetKey.trim()) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await verifyApiKey(targetBase, targetKey);
      if (res.ok) {
        setModels(res.models);
        setUsage(res.usage);
        setVerifyError(null);
      } else {
        setUsage(res.usage);
        setVerifyError(res.error || "密钥验证未通过");
      }
    } catch (err) {
      setVerifyError(String(err));
    } finally {
      setVerifying(false);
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

  const loadProfiles = async () => {
    try {
      const list = await listKeyProfiles();
      setProfiles(list);
    } catch {
      // ignore
    }
  };

  // Smart dual-state cold start: returning users land straight on Dashboard!
  useEffect(() => {
    getSystemInfo().then(setSysInfo).catch(() => {});
    loadSkills();
    loadProfiles();
    checkToolboxUpdate().then(setUpdateInfo).catch(() => {});

    Promise.all([detectCodexApp(), readExistingConfig()])
      .then(([detected, cfg]) => {
        setCodexState(detected);
        setDetecting(false);
        if (cfg.base_url) setBaseUrl(cfg.base_url);
        if (cfg.model) setModel(cfg.model);
        setEnableFeatures(cfg.enable_features);
        if (cfg.api_key) {
          setApiKey(cfg.api_key);
          refreshUsage(cfg.base_url, cfg.api_key);
        }
        if (detected.installed && cfg.api_key.trim().length > 8) {
          setActiveTab("dashboard");
        } else {
          setActiveTab("setup");
        }
      })
      .catch(() => {
        setDetecting(false);
      });
  }, []);

  const handleConfigSaved = async (params: {
    baseUrl: string;
    apiKey: string;
    model: string;
    label: string;
    verifyResult: VerifyResult | null;
  }) => {
    setBaseUrl(params.baseUrl);
    setApiKey(params.apiKey);
    setModel(params.model);
    if (params.verifyResult?.ok) {
      setModels(params.verifyResult.models);
      setUsage(params.verifyResult.usage);
      setVerifyError(null);
    } else {
      refreshUsage(params.baseUrl, params.apiKey);
    }
    const updatedProfiles = await saveKeyProfile({
      label: params.label,
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      model: params.model,
    });
    setProfiles(updatedProfiles);
    setActiveTab("dashboard");
  };

  const handleSwitchProfile = async (p: KeyProfile) => {
    const res = await verifyApiKey(p.base_url, p.api_key);
    if (!res.ok) {
      showToast(res.error || "该密钥当前不可用，未切换配置", "error");
      return;
    }
    await applyAndLaunch({
      baseUrl: p.base_url,
      apiKey: p.api_key,
      model: p.model || model,
      enableFeatures,
      shouldLaunch: false,
    });
    setBaseUrl(p.base_url);
    setApiKey(p.api_key);
    setModel(p.model || model);
    setModels(res.models);
    setUsage(res.usage);
    setVerifyError(null);
    showToast(`已切换至「${p.label}」，重启 AI 桌面端即可生效！`, "success");
  };

  const handleAddProfile = async (label: string, newKey: string) => {
    const res = await verifyApiKey(baseUrl, newKey);
    if (!res.ok) {
      showToast(res.error || "密钥验证未通过，请检查后再添加", "error");
      return;
    }
    const updated = await saveKeyProfile({
      label,
      baseUrl,
      apiKey: newKey,
      model,
    });
    setProfiles(updated);
    showToast(`已验证并保存「${label}」到凭证夹！`, "success");
  };

  const handleDeleteProfile = async (id: string) => {
    const updated = await deleteKeyProfile(id);
    setProfiles(updated);
    showToast("已从本地凭证夹移除", "info");
  };

  const handleLaunchCodex = async () => {
    const ok = await launchCodexApp();
    showToast(
      ok ? "已为你启动 AI 桌面端！" : "未检测到桌面端，请先完成第 1 步安装",
      ok ? "success" : "error"
    );
  };

  const handleRestartCodex = async () => {
    const ok = await restartCodexApp();
    showToast(
      ok ? "已重启 AI 桌面端，最新配置与技能已生效！" : "未检测到桌面端",
      ok ? "success" : "error"
    );
  };

  const installedSkills = catalog?.skills.filter((s) => s.installed) ?? [];
  const needsSetupDot = !codexState?.installed || !apiKey.trim();
  const osLabel = sysInfo?.os === "macos" ? "Mac" : "Win";
  const portalUrl = (() => {
    try {
      const u = new URL(baseUrl);
      return `${u.protocol}//${u.host}`;
    } catch {
      return "https://api.nuviora.pro";
    }
  })();

  const pageTitle =
    activeTab === "dashboard"
      ? "总览工作台"
      : activeTab === "setup"
      ? "安装与配置"
      : "精选技能库";

  return (
    <div className="h-screen flex bg-slate-50 text-slate-900 select-none overflow-hidden">
      {/* Left Enterprise Sidebar (212px) */}
      <aside className="w-[212px] shrink-0 bg-white border-r border-slate-200/90 flex flex-col justify-between">
        <div>
          {/* Brand Header */}
          <div className="px-4 py-4 border-b border-slate-100 flex items-center gap-2.5">
            <Logo className="w-8 h-8 shadow-sm shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold tracking-tight text-slate-900 truncate">
                  诺维 AI
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-500">
                  v{sysInfo?.app_version || "1.1.0"}
                </span>
              </div>
              <div className="text-[11px] font-medium text-slate-400 tracking-wide">
                Nuviora Hub
              </div>
            </div>
          </div>

          {/* 3 Main Navigation Items */}
          <nav className="p-3 space-y-1">
            <button
              onClick={() => setActiveTab("dashboard")}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                activeTab === "dashboard"
                  ? "bg-blue-50 text-blue-700 shadow-sm shadow-blue-100/60"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <LayoutDashboard className="w-4 h-4" />
                总览工作台
              </span>
            </button>

            <button
              onClick={() => setActiveTab("setup")}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                activeTab === "setup"
                  ? "bg-blue-50 text-blue-700 shadow-sm shadow-blue-100/60"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4" />
                安装与配置
              </span>
              {needsSetupDot && (
                <span className="w-2 h-2 rounded-full bg-blue-500" />
              )}
            </button>

            <button
              onClick={() => setActiveTab("skills")}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                activeTab === "skills"
                  ? "bg-blue-50 text-blue-700 shadow-sm shadow-blue-100/60"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Blocks className="w-4 h-4" />
                精选技能库
              </span>
              {installedSkills.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                  {installedSkills.length}
                </span>
              )}
            </button>
          </nav>
        </div>

        {/* Bottom Pinned Advisor Card & Update Pill */}
        <div className="p-3 space-y-2.5 border-t border-slate-100">
          {updateInfo?.has_update && (
            <button
              onClick={() => openExternalUrl(updateInfo.release_url)}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shadow-sm transition-colors"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              发现新版 v{updateInfo.latest_version}
            </button>
          )}

          <button
            onClick={() => openSupport("recharge")}
            className="w-full text-left p-3 rounded-xl bg-gradient-to-br from-slate-900 to-indigo-950 hover:from-slate-800 hover:to-indigo-900 text-white shadow-sm transition-all"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Headphones className="w-3.5 h-3.5 text-sky-300" />
              领体验 Key / 续费
            </div>
            <p className="text-[10.5px] text-slate-300 mt-1 leading-snug">
              专属顾问 1 对 1 协助安装与查额
            </p>
          </button>

          <div className="px-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>MIT 开源 · 本地存储</span>
            <button
              onClick={() =>
                openExternalUrl(
                  sysInfo?.pages_url ||
                    "https://tangchengjiao.github.io/nuviora-hub/"
                )
              }
              className="hover:text-blue-600"
            >
              官网
            </button>
          </div>
        </div>
      </aside>

      {/* Right Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="shrink-0 h-14 px-6 bg-white/80 backdrop-blur border-b border-slate-200/80 flex items-center justify-between">
          <h1 className="text-sm font-bold text-slate-900">{pageTitle}</h1>
          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => openSupport("trial")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700 transition-colors"
            >
              <Headphones className="w-3.5 h-3.5 text-blue-600" />
              客服与支持
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-6 py-4">
          <div className="max-w-3xl mx-auto">
            {activeTab === "dashboard" && (
              <DashboardTab
                codexState={codexState}
                activeKey={apiKey}
                activeBaseUrl={baseUrl}
                activeModel={model}
                models={models}
                usage={usage}
                verifying={verifying}
                verifyError={verifyError}
                profiles={profiles}
                installedSkills={installedSkills}
                portalUrl={portalUrl}
                onRefreshUsage={() => refreshUsage(baseUrl, apiKey)}
                onLaunchCodex={handleLaunchCodex}
                onRestartCodex={handleRestartCodex}
                onSwitchProfile={handleSwitchProfile}
                onAddProfile={handleAddProfile}
                onDeleteProfile={handleDeleteProfile}
                onNavigate={setActiveTab}
                onOpenSupport={openSupport}
                onNotify={showToast}
              />
            )}

            {activeTab === "setup" && (
              <QuickSetupTab
                sysInfo={sysInfo}
                codexState={codexState}
                detecting={detecting}
                initialBaseUrl={baseUrl}
                initialApiKey={apiKey}
                initialModel={model}
                initialEnableFeatures={enableFeatures}
                onRefreshDetect={async () => {
                  await refreshDetect();
                }}
                onConfigSaved={handleConfigSaved}
                onOpenSupport={openSupport}
                onNotify={showToast}
              />
            )}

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
      </div>

      {/* Support & Customer Service Modal */}
      <SupportModal
        open={supportOpen}
        initialScenario={supportScenario}
        osLabel={osLabel}
        portalUrl={portalUrl}
        onClose={() => setSupportOpen(false)}
        onNotify={showToast}
      />

      {/* Floating Toast */}
      {toast && (
        <div className="fixed bottom-5 right-6 z-50 px-3.5 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 bg-white/95 backdrop-blur max-w-md">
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
