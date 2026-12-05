import React, { useState } from "react";
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { SkillCatalogResponse, SkillItemView } from "../types";
import {
  installSkill,
  openSkillsFolder,
  uninstallSkill,
} from "../lib/tauriApi";

interface SkillMarketTabProps {
  catalog: SkillCatalogResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

export const SkillMarketTab: React.FC<SkillMarketTabProps> = ({
  catalog,
  loading,
  onRefresh,
  onNotify,
}) => {
  const [selectedCategory, setSelectedCategory] = useState("全部");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const skills = catalog?.skills ?? [];
  const categories = [
    "全部",
    ...Array.from(new Set(skills.map((s) => s.category))),
  ];
  const filtered =
    selectedCategory === "全部"
      ? skills
      : skills.filter((s) => s.category === selectedCategory);

  const handleInstall = async (skill: SkillItemView) => {
    setBusyId(skill.id);
    try {
      await installSkill(skill.id, skill.file_path);
      await onRefresh();
      onNotify(`已安装技能「${skill.name}」，重启桌面端即可触发！`, "success");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (skill: SkillItemView) => {
    setBusyId(skill.id);
    try {
      await uninstallSkill(skill.id);
      await onRefresh();
      onNotify(`已移除技能「${skill.name}」`, "info");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyPrompt = async (skill: SkillItemView) => {
    try {
      await navigator.clipboard.writeText(skill.prompt_example);
      setCopiedId(skill.id);
      onNotify("已复制示例指令，直接粘贴到桌面端对话框即可使用", "success");
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify("复制失败，请手动选中复制", "error");
    }
  };

  return (
    <div className="space-y-3 pb-2">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                  active
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {catalog && (
            <span className="text-[11px] text-slate-400 mr-1 hidden sm:inline">
              {catalog.source}
            </span>
          )}
          <button
            onClick={() => openSkillsFolder()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 transition-colors"
            title="打开本地 ~/.codex/skills 目录"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            本地目录
          </button>
          <button
            onClick={() => onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 transition-colors"
            title="从云端同步最新免费 Skill"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`}
            />
            同步云端
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      {loading && skills.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span>正在加载精选开源 Skill 库...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map((skill) => {
            const isBusy = busyId === skill.id;
            return (
              <article
                key={skill.id}
                className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-3.5 flex flex-col justify-between hover:border-blue-300/80 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                      {skill.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-600">
                      <Sparkles className="w-3 h-3" />
                      {skill.badge}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900">
                    {skill.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {skill.summary}
                  </p>

                  <div className="mt-2.5 p-2 rounded-lg bg-slate-50 border border-slate-100 flex items-start justify-between gap-2">
                    <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                      <span className="font-semibold text-slate-700">用法：</span>
                      {skill.prompt_example}
                    </p>
                    <button
                      onClick={() => handleCopyPrompt(skill)}
                      className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white shrink-0 transition-colors"
                      title="复制触发指令"
                    >
                      {copiedId === skill.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 truncate">
                    {skill.author}
                  </span>
                  {skill.installed ? (
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        已安装
                      </span>
                      <button
                        onClick={() => handleUninstall(skill)}
                        disabled={isBusy}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="卸载该技能"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleInstall(skill)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm transition-all"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      一键安装
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
