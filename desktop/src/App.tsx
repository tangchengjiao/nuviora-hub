import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  Blocks,
  CheckCircle2,
  ExternalLink,
  Headphones,
  Info,
  LayoutDashboard,
} from "lucide-react";
import { Logo } from "./components/Logo";
import { WorkspaceTab } from "./components/WorkspaceTab";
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

type TopTab = "workspace" | "skills";

interface ToastState {
  message: string;
  tone: "success" | "error" | "info";
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TopTab>("workspace");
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
      })
      .catch(() => {
        setDetecting(false);
      });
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
    showToast(`已切换至「${p.label}」，点「重启 Codex」即可立即生效！`, "success");
  };

  const handleAddProfile = async (label: string, newKey: string) => {
    const res = await verifyApiKey(baseUrl, newKey);
    if (!res.ok) {
      showToast(res.error || "密钥验证未通过，请核对后再添加", "error");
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
        ? "已重启外部 Codex 桌面端，最新配置与技能已生效！"
        : "未能重启外部 Codex，请检查是否已安装",
      ok ? "success" : "error"
    );
  };

  const installedSkills = catalog?.skills.filter((s) => s.installed) ?? [];
  const osLabel = sysInfo?.os === "macos" ? "Mac" : "Win";
  const portalUrl = (() => {
    try {
      const u = new URL(baseUrl);
      return `${u.protocol}//${u.host}`;
    } catch {
      return "https://api.nuviora.pro";
    }
  })();

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 select-none overflow-hidden">
      {/* Sleek Modern Horizontal SaaS Top Navbar (Zero empty sidebar!) */}
      <header className="shrink-0 h-14 px-6 bg-white/95 backdrop-blur border-b border-slate-200/85 flex items-center justify-between gap-4">
        {/* Left: Brand + Live Codex Pill */}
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
                v{sysInfo?.app_version || "1.2.0"}
              </span>
            </div>
          </div>

          <span
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              codexState?.installed
                ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                : "bg-amber-50 border-amber-200 text-amber-700"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                codexState?.installed ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {codexState?.installed ? "Codex 已就绪" : "待安装 Codex"}
          </span>
        </div>

        {/* Center: Clean 2-Tab SaaS Switcher */}
        <nav className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
          <button
            onClick={() => setActiveTab("workspace")}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === "workspace"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-blue-600" />
            工作台
          </button>
          <button
            onClick={() => setActiveTab("skills")}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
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
          {updateInfo?.has_update && (
            <button
              onClick={() => openExternalUrl(updateInfo.release_url)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              新版 v{updateInfo.latest_version}
            </button>
          )}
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
                sysInfo?.pages_url ||
                  "https://tangchengjiao.github.io/nuviora-hub/"
              )
            }
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-blue-600 transition-colors"
            title="打开诺维 AI 官网"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Fluid Full-Width Main Content (Zero ugly side margins even at 1920x1080!) */}
      <main className="flex-1 overflow-y-auto">
        <div className="w-full max-w-[1400px] mx-auto px-6 py-5">
          {activeTab === "workspace" ? (
            <WorkspaceTab
              sysInfo={sysInfo}
              codexState={codexState}
              detecting={detecting}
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
              onRefreshDetect={refreshDetect}
              onRefreshUsage={refreshUsage}
              onConfigSaved={handleConfigSaved}
              onLaunchCodex={handleLaunchCodex}
              onRestartCodex={handleRestartCodex}
              onSwitchProfile={handleSwitchProfile}
              onAddProfile={handleAddProfile}
              onDeleteProfile={handleDeleteProfile}
              onGoSkills={() => setActiveTab("skills")}
              onOpenSupport={openSupport}
              onNotify={showToast}
            />
          ) : (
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
        <span>诺维 AI · Nuviora Hub · MIT 开源免费 · 配置安全存于本机</span>
        <span>独立第三方配置助手，与官方无关联</span>
      </footer>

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
