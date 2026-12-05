import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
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
  SkillCatalogResponse,
  SkillHubItem,
  SkillItemView,
} from "../types";
import {
  installSkill,
  installSkillHubSkill,
  openExternalUrl,
  openSkillsFolder,
  restartCodexApp,
  searchSkillHub,
  uninstallSkill,
} from "../lib/tauriApi";

const HOT_KEYWORDS = ["小红书", "PPT", "电商", "Excel", "写作", "公众号", "视频"];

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
  const [zone, setZone] = useState<"curated" | "skillhub">("curated");
  const [selectedCategory, setSelectedCategory] = useState("全部");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [needRestartTip, setNeedRestartTip] = useState(false);
  const [restarting, setRestarting] = useState(false);

  // SkillHub state
  const [hubKeyword, setHubKeyword] = useState("");
  const [hubLoading, setHubLoading] = useState(false);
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

  const loadSkillHub = async (kw = hubKeyword) => {
    setHubLoading(true);
    setHubError(null);
    try {
      const res = await searchSkillHub({ keyword: kw, page: 1 });
      if (res.ok) {
        setHubItems(res.items);
        setHubTotal(res.total);
      } else {
        setHubError(res.error || "加载 SkillHub 失败");
      }
      setHubLoadedOnce(true);
    } catch (err) {
      setHubError(String(err));
    } finally {
      setHubLoading(false);
    }
  };

  useEffect(() => {
    if (zone === "skillhub" && !hubLoadedOnce) {
      loadSkillHub("");
    }
  }, [zone]);

  const handleHubSearchInput = (val: string) => {
    setHubKeyword(val);
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    searchTimerRef.current = window.setTimeout(() => {
      loadSkillHub(val);
    }, 400);
  };

  const handleInstallCurated = async (skill: SkillItemView) => {
    setBusyId(skill.id);
    try {
      await installSkill(skill.id, skill.file_path);
      await onRefreshCurated();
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
      await onRefreshCurated();
      if (zone === "skillhub") {
        setHubItems((prev) =>
          prev.map((item) =>
            item.slug === id ? { ...item, installed: false } : item
          )
        );
      }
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
        await onRefreshCurated();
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

  const handleRestartCodex = async () => {
    setRestarting(true);
    try {
      const ok = await restartCodexApp();
      setNeedRestartTip(false);
      onNotify(
        ok ? "已为你重启 AI 桌面端，新技能已生效！" : "请手动重新打开 AI 桌面端",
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
              {hubTotal > 0 ? `${Math.floor(hubTotal / 10000)}万+` : "25万+"}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => openSkillsFolder()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600"
            title="打开本地技能目录"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            技能目录
          </button>
          <button
            onClick={() =>
              zone === "curated" ? onRefreshCurated() : loadSkillHub(hubKeyword)
            }
            disabled={loading || hubLoading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                loading || hubLoading ? "animate-spin text-blue-600" : ""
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
            ✅ 新技能已写入本地目录！若 AI 桌面端正在运行，点右侧一键重启即可立即识别生效。
          </span>
          <button
            onClick={handleRestartCodex}
            disabled={restarting}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0"
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${restarting ? "animate-spin" : ""}`}
            />
            一键重启桌面端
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
                        onClick={() => handleCopyPrompt(skill)}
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
      ) : (
        /* ZONE 2: Tencent SkillHub Open Community (250k+ Chinese Skills) */
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={hubKeyword}
                onChange={(e) => handleHubSearchInput(e.target.value)}
                placeholder="搜索 25 万+ 开源中文技能（如：小红书、PPT、电商、Excel、公众号）..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-blue-500 outline-none text-xs text-slate-800"
              />
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {HOT_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  onClick={() => {
                    setHubKeyword(kw);
                    loadSkillHub(kw);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-600 text-[11px] font-medium text-slate-600"
                >
                  {kw}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] text-blue-900">
            <span>
              数据来自腾讯 <strong>SkillHub 开放社区 (skillhub.cn)</strong>，版权归各原作者所有；安装前将自动执行路径安全与脚本安检。
            </span>
            <button
              onClick={() => openExternalUrl("https://skillhub.cn")}
              className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline shrink-0"
            >
              官网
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
                onClick={() => loadSkillHub(hubKeyword)}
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
