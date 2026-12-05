import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  Loader2,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type {
  LocalInstalledSkill,
  SkillCatalogResponse,
  SkillHubItem,
  SkillItemView,
} from "../types";
import {
  installSkill,
  installSkillHubSkill,
  listLocalInstalledSkills,
  openExternalUrl,
  openSkillsFolder,
  restartCodexApp,
  searchSkillHub,
  uninstallSkill,
} from "../lib/tauriApi";

const HOT_KEYWORDS = ["小红书", "PPT", "电商", "Excel", "写作", "公众号", "视频"];

type SortMode = "downloads" | "stars" | "updatedAt";

function formatCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

interface SkillMarketTabProps {
  catalog: SkillCatalogResponse | null;
  loading: boolean;
  onRefreshCurated: () => Promise<void>;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

export const SkillMarketTab: React.FC<SkillMarketTabProps> = ({
  catalog,
  loading,
  onRefreshCurated,
  onNotify,
}) => {
  const [zone, setZone] = useState<"curated" | "skillhub" | "installed">(
    "curated"
  );
  const [selectedCategory, setSelectedCategory] = useState("全部");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [needRestartTip, setNeedRestartTip] = useState(false);
  const [restarting, setRestarting] = useState(false);

  // Local all installed skills (curated + SkillHub + user custom skills!)
  const [localSkills, setLocalSkills] = useState<LocalInstalledSkill[]>([]);
  const [localLoading, setLocalLoading] = useState(false);

  // SkillHub state with real pagination & sorting
  const [hubKeyword, setHubKeyword] = useState("");
  const [hubSort, setHubSort] = useState<SortMode>("downloads");
  const [hubPage, setHubPage] = useState(1);
  const [hubHasMore, setHubHasMore] = useState(false);
  const [hubLoading, setHubLoading] = useState(false);
  const [hubLoadingMore, setHubLoadingMore] = useState(false);
  const [hubTotal, setHubTotal] = useState(0);
  const [hubItems, setHubItems] = useState<SkillHubItem[]>([]);
  const [hubError, setHubError] = useState<string | null>(null);
  const [hubLoadedOnce, setHubLoadedOnce] = useState(false);

  // Security confirmation modal for community skills containing scripts
  const [confirmDialog, setConfirmDialog] = useState<{
    slug: string;
    name: string;
    warnings: string[];
    scriptFiles: string[];
  } | null>(null);

  const searchTimerRef = useRef<number | null>(null);
  const reqSeqRef = useRef<number>(0);

  const loadLocalSkills = async () => {
    setLocalLoading(true);
    try {
      const list = await listLocalInstalledSkills();
      setLocalSkills(list);
    } catch {
      // ignore
    } finally {
      setLocalLoading(false);
    }
  };

  useEffect(() => {
    loadLocalSkills();
  }, [catalog]);

  const loadSkillHub = async (
    kw = hubKeyword,
    pageNum = 1,
    sort: SortMode = hubSort,
    append = false
  ) => {
    const seq = ++reqSeqRef.current;
    if (append) {
      setHubLoadingMore(true);
    } else {
      setHubLoading(true);
      setHubError(null);
    }
    try {
      const res = await searchSkillHub({
        keyword: kw,
        page: pageNum,
        pageSize: 24,
        sortBy: sort,
      });
      if (seq !== reqSeqRef.current) return;
      if (res.ok) {
        setHubTotal(res.total);
        setHubPage(res.page);
        setHubHasMore(res.has_more);
        if (append) {
          setHubItems((prev) => {
            const seen = new Set(prev.map((x) => x.slug));
            const merged = [...prev];
            for (const item of res.items) {
              if (!seen.has(item.slug)) {
                seen.add(item.slug);
                merged.push(item);
              }
            }
            return merged;
          });
        } else {
          setHubItems(res.items);
        }
      } else {
        if (!append) setHubError(res.error || "加载 SkillHub 失败");
        else onNotify(res.error || "加载下一页失败，请稍后重试", "error");
      }
      setHubLoadedOnce(true);
    } catch (err) {
      if (seq === reqSeqRef.current) {
        if (!append) setHubError(String(err));
        else onNotify(String(err), "error");
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setHubLoading(false);
        setHubLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    if (zone === "skillhub" && !hubLoadedOnce) {
      loadSkillHub("", 1, hubSort, false);
    } else if (zone === "installed") {
      loadLocalSkills();
    }
  }, [zone]);

  const clearSearchTimer = () => {
    if (searchTimerRef.current) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearSearchTimer();
  }, []);

  const handleHubSearchInput = (val: string) => {
    setHubKeyword(val);
    clearSearchTimer();
    searchTimerRef.current = window.setTimeout(() => {
      loadSkillHub(val, 1, hubSort, false);
    }, 380);
  };

  const handleSortChange = (nextSort: SortMode) => {
    clearSearchTimer();
    setHubSort(nextSort);
    loadSkillHub(hubKeyword, 1, nextSort, false);
  };

  const handleInstallCurated = async (skill: SkillItemView) => {
    setBusyId(skill.id);
    try {
      await installSkill(skill.id, skill.file_path);
      await Promise.all([onRefreshCurated(), loadLocalSkills()]);
      setNeedRestartTip(true);
      onNotify(`已安装「${skill.name}」，重启桌面端即可立即使用！`, "success");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstallAny = async (id: string, name: string) => {
    setBusyId(id);
    try {
      await uninstallSkill(id);
      await Promise.all([onRefreshCurated(), loadLocalSkills()]);
      setHubItems((prev) =>
        prev.map((item) =>
          item.slug === id ? { ...item, installed: false } : item
        )
      );
      onNotify(`已卸载技能「${name}」`, "info");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleInstallHub = async (item: SkillHubItem, forceConfirm = false) => {
    setBusyId(item.slug);
    try {
      const res = await installSkillHubSkill(item.slug, forceConfirm);
      if (res.status === "installed") {
        setConfirmDialog(null);
        setNeedRestartTip(true);
        setHubItems((prev) =>
          prev.map((x) =>
            x.slug === item.slug ? { ...x, installed: true } : x
          )
        );
        await Promise.all([onRefreshCurated(), loadLocalSkills()]);
        onNotify(`已安全安装「${item.name}」到本地技能目录！`, "success");
      } else if (res.status === "needs_confirm") {
        setConfirmDialog({
          slug: item.slug,
          name: item.name,
          warnings: res.warnings,
          scriptFiles: res.script_files,
        });
      } else {
        setConfirmDialog(null);
        onNotify(
          `${res.message}${res.warnings[0] ? `：${res.warnings[0]}` : ""}`,
          "error"
        );
      }
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify("已复制触发指令，打开 Codex 直接粘贴发送即可！", "success");
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify("复制失败", "error");
    }
  };

  const handleRestartCodex = async () => {
    setRestarting(true);
    try {
      const ok = await restartCodexApp();
      setNeedRestartTip(false);
      onNotify(
        ok ? "已为你重启 Codex 桌面端，新技能已生效！" : "请手动重新打开 Codex 桌面端",
        ok ? "success" : "info"
      );
    } finally {
      setRestarting(false);
    }
  };

  const curatedSkills = catalog?.skills ?? [];
  const categories = [
    "全部",
    ...Array.from(new Set(curatedSkills.map((s) => s.category))),
  ];
  const filteredCurated =
    selectedCategory === "全部"
      ? curatedSkills
      : curatedSkills.filter((s) => s.category === selectedCategory);

  return (
    <div className="space-y-3.5 pb-8">
      {/* Sub-zone Switcher + Utility Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-slate-200/70">
          <button
            onClick={() => setZone("curated")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              zone === "curated"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            诺维严选（开箱即用）
          </button>
          <button
            onClick={() => setZone("skillhub")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              zone === "skillhub"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-blue-600" />
            SkillHub 广场
            <span className="px-1.5 py-0.2 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">
              {hubTotal >= 10000
                ? `${Math.floor(hubTotal / 10000)}万+`
                : "25万+"}
            </span>
          </button>
          <button
            onClick={() => setZone("installed")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              zone === "installed"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            我的已装技能
            {localSkills.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                {localSkills.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => openSkillsFolder()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600"
            title="打开本地 ~/.codex/skills 技能目录"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            技能目录
          </button>
          <button
            onClick={() => {
              if (zone === "curated") onRefreshCurated();
              else if (zone === "skillhub") loadSkillHub(hubKeyword, 1, hubSort, false);
              else loadLocalSkills();
            }}
            disabled={loading || hubLoading || localLoading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                loading || hubLoading || localLoading
                  ? "animate-spin text-blue-600"
                  : ""
              }`}
            />
            刷新
          </button>
        </div>
      </div>

      {/* Restart Codex Helper Banner after installing new skill */}
      {needRestartTip && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900">
          <span>
            ✅ 新技能已写入本地目录！若 Codex 桌面端正在运行，点右侧一键重启即可立即识别生效。
          </span>
          <button
            onClick={handleRestartCodex}
            disabled={restarting}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0"
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${restarting ? "animate-spin" : ""}`}
            />
            一键重启 Codex
          </button>
        </div>
      )}

      {/* ZONE 1: Curated Nuviora Skills */}
      {zone === "curated" ? (
        <>
          <div className="flex items-center gap-1.5 flex-wrap">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                  selectedCategory === cat
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {cat}
              </button>
            ))}
            {catalog && (
              <span className="ml-auto text-[11px] text-slate-400">
                来源：{catalog.source}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredCurated.map((skill) => {
              const isBusy = busyId === skill.id;
              return (
                <article
                  key={skill.id}
                  className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 flex flex-col justify-between hover:border-blue-300 transition-all"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                        {skill.category}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-600">
                        <Sparkles className="w-3 h-3" />
                        {skill.badge}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {skill.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {skill.summary}
                    </p>
                    <div className="mt-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-2">
                      <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                        <span className="font-semibold text-slate-700">
                          触发话术：
                        </span>
                        {skill.prompt_example}
                      </p>
                      <button
                        onClick={() =>
                          handleCopyPrompt(skill.id, skill.prompt_example)
                        }
                        className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white shrink-0"
                        title="复制触发话术"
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
                          onClick={() =>
                            handleUninstallAny(skill.id, skill.name)
                          }
                          disabled={isBusy}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="卸载该技能"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleInstallCurated(skill)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm"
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
        </>
      ) : zone === "installed" ? (
        /* ZONE 3: All Locally Installed Skills (Curated + SkillHub + User Custom) */
        <div className="space-y-3">
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-3.5 py-2 flex items-center justify-between gap-2 text-[11.5px] text-emerald-900">
            <span>
              自动同步本机 <span className="font-mono">~/.codex/skills</span> 目录下的全部技能（含诺维严选、SkillHub 安装包及你自建的技能）。
            </span>
            <button
              onClick={() => openSkillsFolder()}
              className="font-semibold text-emerald-700 hover:underline shrink-0"
            >
              打开本地文件夹 →
            </button>
          </div>

          {localLoading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
              <span>正在扫描本机已装技能...</span>
            </div>
          ) : localSkills.length === 0 ? (
            <div className="py-12 text-center space-y-2.5 bg-white rounded-2xl border border-slate-200/80">
              <p className="text-xs text-slate-500">
                本机还没有安装任何技能，去「诺维严选」或「SkillHub 广场」一键装几个试试！
              </p>
              <button
                onClick={() => setZone("curated")}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                去诺维严选看看
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {localSkills.map((sk) => {
                const isBusy = busyId === sk.id;
                const trigger = `请使用 ${sk.id} 技能帮我处理下面的任务：`;
                return (
                  <article
                    key={sk.id}
                    className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-4 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md ${
                            sk.is_curated
                              ? "bg-indigo-50 text-indigo-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {sk.is_curated ? "诺维严选" : "社区 / 自建技能"}
                        </span>
                        <span className="text-[10.5px] font-mono text-slate-400 truncate max-w-[140px]">
                          {sk.id}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {sk.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                        {sk.description}
                      </p>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        onClick={() => handleCopyPrompt(sk.id, trigger)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-[11px] font-semibold text-slate-700 hover:text-blue-700"
                      >
                        {copiedId === sk.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            已复制触发词
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            复制触发词
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => handleUninstallAny(sk.id, sk.name)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        卸载
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ZONE 2: Tencent SkillHub Open Community (250k+ Chinese Skills with Real Pagination!) */
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={hubKeyword}
                onChange={(e) => handleHubSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    clearSearchTimer();
                    loadSkillHub(hubKeyword, 1, hubSort, false);
                  }
                }}
                placeholder="实时搜索腾讯 SkillHub 25 万+ 技能（输入任意关键词回车即可全库检索）..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white focus:border-blue-500 outline-none text-xs text-slate-800"
              />
              {hubKeyword && (
                <button
                  type="button"
                  onClick={() => {
                    clearSearchTimer();
                    setHubKeyword("");
                    loadSkillHub("", 1, hubSort, false);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title="清空搜索"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {HOT_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  onClick={() => {
                    clearSearchTimer();
                    setHubKeyword(kw);
                    loadSkillHub(kw, 1, hubSort, false);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                    hubKeyword === kw
                      ? "bg-blue-600 border-blue-600 text-white"
                      : "bg-white border-slate-200 hover:border-blue-400 hover:text-blue-600 text-slate-600"
                  }`}
                >
                  {kw}
                </button>
              ))}
            </div>
          </div>

          {/* Sort + Live Counter Bar */}
          <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-900">
            <div className="flex items-center gap-2 flex-wrap">
              <span>排序：</span>
              {(
                [
                  { id: "downloads", label: "最多下载" },
                  { id: "stars", label: "最多收藏" },
                  { id: "updatedAt", label: "最新发布" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSortChange(opt.id)}
                  className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                    hubSort === opt.id
                      ? "bg-blue-600 text-white"
                      : "bg-white/80 text-blue-800 hover:bg-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {hubTotal > 0 && (
                <span className="text-blue-700/80 ml-1">
                  已加载 <strong>{hubItems.length}</strong> / 共{" "}
                  <strong>{hubTotal.toLocaleString()}</strong> 款
                </span>
              )}
            </div>
            <button
              onClick={() => openExternalUrl("https://skillhub.cn")}
              className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline shrink-0"
            >
              SkillHub 官网 (安全安检已开启)
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          {hubLoading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>正在从国内高速通道检索 SkillHub 技能...</span>
            </div>
          ) : hubError ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-amber-700">{hubError}</p>
              <button
                onClick={() => loadSkillHub(hubKeyword, 1, hubSort, false)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                重试加载
              </button>
            </div>
          ) : hubItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              未找到匹配技能，试试换个关键词（如“写作”“PPT”“电商”）
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {hubItems.map((item) => {
                  const isBusy = busyId === item.slug;
                  return (
                    <article
                      key={item.slug}
                      className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-3.5 flex flex-col justify-between hover:border-blue-300 transition-all"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {item.icon_url ? (
                              <img
                                src={item.icon_url}
                                alt=""
                                className="w-8 h-8 rounded-lg object-cover border border-slate-100 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0">
                                S
                              </div>
                            )}
                            <div className="min-w-0">
                              <h3 className="text-xs font-bold text-slate-900 truncate">
                                {item.name}
                              </h3>
                              <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 mt-0.5">
                                <span className="truncate max-w-[120px]">
                                  作者：{item.author}
                                </span>
                                {item.certified_org && (
                                  <BadgeCheck
                                    className="w-3.5 h-3.5 text-blue-500 shrink-0"
                                    aria-label={item.certified_org}
                                  />
                                )}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10.5px] font-mono text-slate-400 shrink-0">
                            v{item.version}
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 mt-2 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-[11px] text-slate-400">
                          <span className="inline-flex items-center gap-0.5">
                            <Download className="w-3 h-3" />
                            {formatCount(item.downloads)}
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <Star className="w-3 h-3 text-amber-400" />
                            {formatCount(item.stars)}
                          </span>
                          {item.homepage && (
                            <button
                              onClick={() => openExternalUrl(item.homepage!)}
                              className="hover:text-blue-600"
                              title="查看 SkillHub 原页面"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {item.installed ? (
                          <div className="flex items-center gap-1">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                              <Check className="w-3 h-3" />
                              已装
                            </span>
                            <button
                              onClick={() =>
                                handleUninstallAny(item.slug, item.name)
                              }
                              disabled={isBusy}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => handleInstallHub(item, false)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-semibold"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Download className="w-3 h-3" />
                            )}
                            安全安装
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Real Infinite Load-More Pagination Button! */}
              <div className="pt-2 flex flex-col items-center gap-1.5">
                {hubHasMore ? (
                  <button
                    type="button"
                    onClick={() =>
                      loadSkillHub(hubKeyword, hubPage + 1, hubSort, true)
                    }
                    disabled={hubLoadingMore}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-bold text-slate-700 shadow-xs transition-all"
                  >
                    {hubLoadingMore ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                        正在加载第 {hubPage + 1} 页...
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-4 h-4 text-blue-600" />
                        加载更多技能（再看 24 款 · 当前第 {hubPage} 页）
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    已展示当前检索条件下的全部 {hubItems.length} 款技能
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Community Script Security Confirmation Dialog */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-700">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold">
                  社区技能安全确认：{confirmDialog.name}
                </h3>
              </div>
              <button
                onClick={() => setConfirmDialog(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <div className="font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                静态安检未发现已知恶意规则，但包内含以下本地脚本：
              </div>
              <ul className="list-disc pl-5 font-mono text-[11px] text-amber-800 max-h-24 overflow-y-auto">
                {confirmDialog.scriptFiles.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>

            <p className="text-xs text-slate-500">
              如信任该开源社区作者并确认需要脚本能力，点击「确认安装」继续；若只需要纯提示词技能，建议取消。
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setConfirmDialog(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                取消安装
              </button>
              <button
                onClick={() => {
                  const found = hubItems.find(
                    (i) => i.slug === confirmDialog.slug
                  );
                  if (found) handleInstallHub(found, true);
                }}
                disabled={busyId === confirmDialog.slug}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                确认继续安装
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
