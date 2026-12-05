import React, { useEffect, useState } from "react";
import {
  ArrowUpCircle,
  Blocks,
  ExternalLink,
  Rocket,
  CheckCircle2,
  AlertTriangle,
  Info,
} from "lucide-react";
import { Logo } from "./components/Logo";
import { QuickSetupTab } from "./components/QuickSetupTab";
import { SkillMarketTab } from "./components/SkillMarketTab";
import type {
  SkillCatalogResponse,
  SystemInfo,
  ToolboxUpdateInfo,
} from "./types";
import {
  checkToolboxUpdate,
  fetchSkillCatalog,
  getSystemInfo,
  openExternalUrl,
} from "./lib/tauriApi";

type ActiveTab = "setup" | "skills";

interface ToastState {
  message: string;
  tone: "success" | "error" | "info";
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>("setup");
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [catalog, setCatalog] = useState<SkillCatalogResponse | null>(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<ToolboxUpdateInfo | null>(null);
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

  const loadSkills = async () => {
    setSkillsLoading(true);
    try {
      const data = await fetchSkillCatalog();
      setCatalog(data);
    } catch {
      // fallback already handled in rust
    } finally {
      setSkillsLoading(false);
    }
  };

  useEffect(() => {
    getSystemInfo().then(setSysInfo).catch(() => {});
    loadSkills();
    checkToolboxUpdate().then(setUpdateInfo).catch(() => {});
  }, []);

  const installedSkillCount =
    catalog?.skills.filter((s) => s.installed).length ?? 0;

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 select-none">
      {/* Top Header */}
      <header className="shrink-0 bg-white/90 backdrop-blur border-b border-slate-200/80 px-5 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Logo className="w-8 h-8 shadow-sm" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-slate-900">
                阿诺 AI 工具箱
              </h1>
              <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">
                v{sysInfo?.app_version || "1.0.0"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              AI 桌面端极简配置与精选 Skill 管理器
            </p>
          </div>
        </div>

        {/* Sleek Segmented Switcher */}
        <nav className="inline-flex items-center p-1 rounded-xl bg-slate-100/90 border border-slate-200/60">
          <button
            onClick={() => setActiveTab("setup")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "setup"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Rocket className="w-3.5 h-3.5 text-blue-600" />
            快速上手
          </button>
          <button
            onClick={() => setActiveTab("skills")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "skills"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Blocks className="w-3.5 h-3.5 text-indigo-600" />
            Skill 技能库
            {installedSkillCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                {installedSkillCount}
              </span>
            )}
          </button>
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto px-5 py-4">
        <div className="max-w-3xl mx-auto">
          {activeTab === "setup" ? (
            <QuickSetupTab sysInfo={sysInfo} onNotify={showToast} />
          ) : (
            <SkillMarketTab
              catalog={catalog}
              loading={skillsLoading}
              onRefresh={loadSkills}
              onNotify={showToast}
            />
          )}
        </div>
      </main>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-xl shadow-lg border text-xs font-medium flex items-center gap-2 bg-white/95 backdrop-blur animate-fade-in max-w-md">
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

      {/* Subtle Compliant Footer */}
      <footer className="shrink-0 bg-white border-t border-slate-200/80 px-5 py-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-3">
          <button
            onClick={() => openExternalUrl("https://api.nuviora.pro")}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-600 transition-colors"
          >
            余额控制台
            <ExternalLink className="w-3 h-3" />
          </button>
          <button
            onClick={() =>
              openExternalUrl("https://tangchengjiao.github.io/anuo-ai-toolbox/")
            }
            className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-600 transition-colors"
          >
            官网与文档
            <ExternalLink className="w-3 h-3" />
          </button>
          {updateInfo?.has_update && (
            <button
              onClick={() => openExternalUrl(updateInfo.release_url)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 font-semibold hover:bg-blue-100 transition-colors"
            >
              <ArrowUpCircle className="w-3 h-3" />
              发现新版 v{updateInfo.latest_version}
            </button>
          )}
        </div>
        <span className="truncate">
          独立开源第三方配置助手（MIT）· 与官方无关联
        </span>
      </footer>
    </div>
  );
};

export default App;
