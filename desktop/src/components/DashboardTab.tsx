import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  RotateCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  CodexDetectResult,
  KeyProfile,
  SkillItemView,
  SupportScenario,
  UsageSnapshot,
} from "../types";
import { QuotaDashboardCard } from "./QuotaDashboardCard";

interface DashboardTabProps {
  codexState: CodexDetectResult | null;
  activeKey: string;
  activeBaseUrl: string;
  activeModel: string;
  models: string[];
  usage: UsageSnapshot | null;
  verifying: boolean;
  verifyError: string | null;
  profiles: KeyProfile[];
  installedSkills: SkillItemView[];
  portalUrl: string;
  onRefreshUsage: () => void;
  onLaunchCodex: () => Promise<void>;
  onRestartCodex: () => Promise<void>;
  onSwitchProfile: (profile: KeyProfile) => Promise<void>;
  onAddProfile: (label: string, apiKey: string) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onNavigate: (tab: "setup" | "skills") => void;
  onOpenSupport: (scenario: SupportScenario) => void;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

function maskKey(k: string): string {
  const s = k.trim();
  if (s.length <= 12) return "sk-****";
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  codexState,
  activeKey,
  activeModel,
  models,
  usage,
  verifying,
  verifyError,
  profiles,
  installedSkills,
  portalUrl,
  onRefreshUsage,
  onLaunchCodex,
  onRestartCodex,
  onSwitchProfile,
  onAddProfile,
  onDeleteProfile,
  onNavigate,
  onOpenSupport,
  onNotify,
}) => {
  const [launching, setLaunching] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newKey, setNewKey] = useState("");
  const [adding, setAdding] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleLaunch = async () => {
    setLaunching(true);
    try {
      await onLaunchCodex();
    } finally {
      setLaunching(false);
    }
  };

  const handleRestart = async () => {
    setRestarting(true);
    try {
      await onRestartCodex();
    } finally {
      setRestarting(false);
    }
  };

  const handleSwitch = async (p: KeyProfile) => {
    setSwitchingId(p.id);
    try {
      await onSwitchProfile(p);
    } finally {
      setSwitchingId(null);
    }
  };

  const handleCreateProfile = async () => {
    if (!newKey.trim()) {
      onNotify("请输入新密钥", "error");
      return;
    }
    setAdding(true);
    try {
      await onAddProfile(newLabel.trim() || "新保存密钥", newKey.trim());
      setNewLabel("");
      setNewKey("");
      setShowAdd(false);
    } finally {
      setAdding(false);
    }
  };

  const handleCopyPrompt = async (skill: SkillItemView) => {
    try {
      await navigator.clipboard.writeText(skill.prompt_example);
      setCopiedId(skill.id);
      onNotify("已复制示例指令，打开 AI 桌面端直接粘贴发送即可！", "success");
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify("复制失败", "error");
    }
  };

  return (
    <div className="space-y-4 pb-2">
      {/* Top Action Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-5 py-4 text-white shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                codexState?.installed ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="text-sm font-bold tracking-tight">
              {codexState?.installed
                ? "AI 桌面端已就绪"
                : "尚未检测到 AI 桌面端"}
            </span>
            {codexState?.version && (
              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-sky-200">
                v{codexState.version}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-300 mt-1">
            当前默认主力模型：
            <span className="font-mono text-sky-300 ml-1">{activeModel}</span>
            <span className="mx-2 text-slate-500">|</span>
            支持对话、原生生图与实时联网
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {codexState?.installed ? (
            <>
              <button
                onClick={handleRestart}
                disabled={restarting}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-100 transition-colors"
                title="切换密钥或装完新技能后重启桌面端立即生效"
              >
                <RotateCw
                  className={`w-3.5 h-3.5 ${restarting ? "animate-spin" : ""}`}
                />
                重启生效
              </button>
              <button
                onClick={handleLaunch}
                disabled={launching}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 text-white text-xs font-bold shadow-lg shadow-blue-950/40 transition-all"
              >
                {launching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Rocket className="w-3.5 h-3.5" />
                )}
                立即打开 AI 桌面端
              </button>
            </>
          ) : (
            <button
              onClick={() => onNavigate("setup")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold transition-colors"
            >
              前往 3 步快速安装
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Hero Real-Time Dual-Mode Quota Dashboard */}
      <QuotaDashboardCard
        apiKey={activeKey}
        models={models}
        usage={usage}
        loading={verifying}
        error={verifyError}
        portalUrl={portalUrl}
        onRefresh={onRefreshUsage}
        onGoSetup={() => onNavigate("setup")}
        onOpenSupport={onOpenSupport}
      />

      {/* Bottom 2-Column Cockpit Area: Multi-Key Vault + Installed Skills */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Multi-Key Switcher Vault */}
        <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">
                我的密钥凭证夹
              </h3>
            </div>
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              添加密钥
            </button>
          </div>

          {showAdd && (
            <div className="mb-3 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="起个好记的名字（如：主力钱包 / 体验卡）"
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
                  onClick={() => setShowAdd(false)}
                  className="px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-200/60"
                >
                  取消
                </button>
                <button
                  onClick={handleCreateProfile}
                  disabled={adding}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  {adding && <Loader2 className="w-3 h-3 animate-spin" />}
                  保存并验证
                </button>
              </div>
            </div>
          )}

          {profiles.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-slate-400">
              <p>保存多个密钥后可在此一键切换（如体验号 ↔ 主力钱包）</p>
              <button
                onClick={() => onOpenSupport("trial")}
                className="mt-2 text-blue-600 font-semibold hover:underline"
              >
                还没有密钥？联系顾问领体验 Key →
              </button>
            </div>
          ) : (
            <div className="space-y-2 max-h-[175px] overflow-y-auto pr-1">
              {profiles.map((p) => {
                const isActive = p.api_key === activeKey;
                const isSwitching = switchingId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                      isActive
                        ? "bg-blue-50/70 border-blue-200"
                        : "bg-slate-50/60 border-slate-200/70 hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {p.label}
                        </span>
                        {isActive && (
                          <span className="px-1.5 py-0.2 rounded bg-blue-600 text-white text-[10px] font-semibold shrink-0">
                            使用中
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {maskKey(p.api_key)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isActive && (
                        <button
                          onClick={() => handleSwitch(p)}
                          disabled={isSwitching}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-600 text-[11px] font-semibold text-slate-700 transition-colors"
                        >
                          {isSwitching ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            "切换使用"
                          )}
                        </button>
                      )}
                      {profiles.length > 1 && (
                        <button
                          onClick={() => onDeleteProfile(p.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="从凭证夹移除"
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

        {/* Installed Skills Quick Panel */}
        <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  已装技能快捷触发
                </h3>
              </div>
              <button
                onClick={() => onNavigate("skills")}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-0.5"
              >
                全部技能
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {installedSkills.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                <p>暂未安装精选技能，去技能库一键装入电商出图与爆款拆解！</p>
                <button
                  onClick={() => onNavigate("skills")}
                  className="mt-2.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 font-semibold hover:bg-indigo-100 transition-colors"
                >
                  探索 25 万+ 免费技能库 →
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {installedSkills.slice(0, 3).map((s) => (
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
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-600 text-[11px] font-semibold text-slate-600 shrink-0 transition-colors"
                      title="复制触发话术"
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
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>内置诺维严选 + 腾讯 SkillHub 开放生态</span>
            <button
              onClick={() => onNavigate("skills")}
              className="text-indigo-600 font-semibold hover:underline"
            >
              逛技能广场 →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
