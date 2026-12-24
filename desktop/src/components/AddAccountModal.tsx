import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  KeyRound,
  Loader2,
  Pencil,
  Server,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import type {
  AccountKind,
  AccountProfile,
  SupportScenario,
  VerifyResult,
} from "../types";
import { verifyApiKey } from "../lib/tauriApi";
import {
  DEFAULT_NUVIORA_URL,
  NUVIORA_SITES,
  getNuvioraSiteMeta,
  normalizeNuvioraSiteUrl,
  verifyNuvioraKeyWithAutoFallback,
} from "../lib/nuvioraSites";

export type AccountModalMode = "create" | "editKey" | "editSite";

export interface EditSiteTarget {
  baseUrl: string;
  providerName: string;
  keyCount: number;
}

interface AddAccountModalProps {
  open: boolean;
  mode?: AccountModalMode;
  initialKind?: AccountKind;
  prefillBaseUrl?: string;
  prefillProviderName?: string;
  editingProfile?: AccountProfile | null;
  editingSite?: EditSiteTarget | null;
  officialAuthPresent: boolean;
  officialEmailMasked: string | null;
  officialPlanLabel: string | null;
  onClose: () => void;
  onCaptureOfficial: (label: string) => Promise<void>;
  onSaveRelay: (params: {
    kind: "nuviora" | "custom";
    label: string;
    providerName?: string;
    baseUrl: string;
    apiKey: string;
    model: string;
    cachedModels: string[];
    switchImmediately: boolean;
  }) => Promise<void>;
  onUpdateProfile?: (params: {
    id: string;
    label?: string;
    providerName?: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    cachedModels?: string[];
  }) => Promise<void>;
  onUpdateRelaySite?: (params: {
    oldBaseUrl: string;
    newProviderName?: string;
    newBaseUrl?: string;
  }) => Promise<void>;
  onOpenSupport: (scenario: SupportScenario) => void;
}

export const AddAccountModal: React.FC<AddAccountModalProps> = ({
  open,
  mode = "create",
  initialKind = "nuviora",
  prefillBaseUrl,
  prefillProviderName,
  editingProfile,
  editingSite,
  officialAuthPresent,
  officialEmailMasked,
  officialPlanLabel,
  onClose,
  onCaptureOfficial,
  onSaveRelay,
  onUpdateProfile,
  onUpdateRelaySite,
  onOpenSupport,
}) => {
  const [tab, setTab] = useState<AccountKind>(initialKind);

  // Official tab state
  const [officialLabel, setOfficialLabel] = useState("");
  const [capturing, setCapturing] = useState(false);

  // Relay (Nuviora + Custom) & Site edit state
  const [label, setLabel] = useState("");
  const [providerName, setProviderName] = useState("");
  const [baseUrl, setBaseUrl] = useState(DEFAULT_NUVIORA_URL);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState("gpt-6.1-sol");
  const [verifying, setVerifying] = useState(false);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [autoDetectedNote, setAutoDetectedNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLocalErr(null);
    setVerifyRes(null);
    setAutoDetectedNote(null);
    setShowKey(false);

    if (mode === "editKey" && editingProfile) {
      setTab(editingProfile.kind);
      setLabel(editingProfile.label || "");
      setProviderName(editingProfile.relay?.provider_name || "");
      setBaseUrl(
        editingProfile.kind === "nuviora"
          ? normalizeNuvioraSiteUrl(editingProfile.relay?.base_url)
          : editingProfile.relay?.base_url || ""
      );
      setApiKey(editingProfile.relay?.api_key || "");
      setModel(editingProfile.relay?.model || "gpt-6.1-sol");
    } else if (mode === "editSite" && editingSite) {
      setTab("custom");
      setProviderName(editingSite.providerName || "");
      setBaseUrl(editingSite.baseUrl || "");
      setLabel("");
      setApiKey("");
    } else {
      setTab(initialKind);
      setLabel("");
      setApiKey("");
      setModel("gpt-6.1-sol");
      if (initialKind === "nuviora") {
        setProviderName("Nuviora AI");
        setBaseUrl(
          prefillBaseUrl
            ? normalizeNuvioraSiteUrl(prefillBaseUrl)
            : DEFAULT_NUVIORA_URL
        );
      } else if (initialKind === "custom") {
        setProviderName(prefillProviderName || "");
        setBaseUrl(prefillBaseUrl || "");
      } else {
        setOfficialLabel("");
      }
    }
  }, [
    open,
    mode,
    initialKind,
    prefillBaseUrl,
    prefillProviderName,
    editingProfile,
    editingSite,
  ]);

  if (!open) return null;

  const switchTab = (next: AccountKind) => {
    setTab(next);
    setLocalErr(null);
    setVerifyRes(null);
    setAutoDetectedNote(null);
    if (next === "nuviora") {
      setProviderName("Nuviora AI");
      setBaseUrl(DEFAULT_NUVIORA_URL);
    } else if (next === "custom") {
      setProviderName(prefillProviderName || "");
      setBaseUrl(prefillBaseUrl || "");
    }
  };

  const handleVerify = async (): Promise<{
    res: VerifyResult;
    resolvedUrl: string;
  } | null> => {
    const targetUrl =
      tab === "nuviora" ? normalizeNuvioraSiteUrl(baseUrl) : baseUrl.trim();
    const cleanKey = apiKey.trim();
    if (!targetUrl) {
      setLocalErr("请填写第三方中转站的接口地址（如 https://api.xxx.com/v1）");
      return null;
    }
    if (!cleanKey) {
      setLocalErr("请粘贴 API 密钥");
      return null;
    }
    setLocalErr(null);
    setAutoDetectedNote(null);
    setVerifying(true);
    try {
      let res: VerifyResult;
      let resolvedUrl = targetUrl;
      if (tab === "nuviora") {
        const auto = await verifyNuvioraKeyWithAutoFallback(targetUrl, cleanKey);
        res = auto.result;
        resolvedUrl = auto.resolvedSite.baseUrl;
        if (auto.autoSwitched) {
          setBaseUrl(resolvedUrl);
          setAutoDetectedNote(
            `已自动识别为${auto.resolvedSite.label}（${auto.resolvedSite.host}）密钥`
          );
        }
      } else {
        res = await verifyApiKey(targetUrl, cleanKey);
      }

      setVerifyRes(res);
      if (res.ok && res.models.length > 0) {
        if (!model.trim() || !res.models.includes(model.trim())) {
          const preferred =
            res.models.find((m) => m === "gpt-6.1-sol") ||
            res.models.find((m) => m.includes("gpt-6.2")) ||
            res.models[0];
          if (preferred) setModel(preferred);
        }
      } else if (!res.ok) {
        setLocalErr(res.error || "接口连通或密钥验真未通过");
      }
      return { res, resolvedUrl };
    } catch (e) {
      setLocalErr(String(e));
      return null;
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveRelayClick = async (switchImmediately: boolean) => {
    let targetUrl =
      tab === "nuviora" ? normalizeNuvioraSiteUrl(baseUrl) : baseUrl.trim();
    const cleanKey = apiKey.trim();
    if (!targetUrl) {
      setLocalErr("请填写中转接口地址（Base URL）");
      return;
    }
    if (!cleanKey) {
      setLocalErr("请粘贴有效的 API 密钥");
      return;
    }
    setSaving(true);
    setLocalErr(null);
    try {
      let verified = verifyRes;
      if (mode === "create" && (!verified || !verified.ok)) {
        const checked = await handleVerify();
        if (!checked || !checked.res.ok) {
          return;
        }
        verified = checked.res;
        targetUrl = checked.resolvedUrl;
      }
      const resolvedModel = (() => {
        const cur = model.trim();
        if (verified?.ok && verified.models.length > 0) {
          if (cur && verified.models.includes(cur)) return cur;
          return (
            verified.models.find((m) => m === "gpt-6.1-sol") ||
            verified.models.find((m) => m.includes("gpt-6.2")) ||
            verified.models[0]
          );
        }
        return cur || "gpt-6.1-sol";
      })();

      if (mode === "editKey" && editingProfile && onUpdateProfile) {
        await onUpdateProfile({
          id: editingProfile.id,
          label:
            label.trim() ||
            editingProfile.label ||
            (tab === "nuviora" ? "诺维算力密钥" : "第三方中转站"),
          providerName:
            tab === "custom"
              ? providerName.trim() || editingProfile.relay?.provider_name
              : "Nuviora AI",
          baseUrl: targetUrl,
          apiKey: cleanKey,
          model: resolvedModel,
          cachedModels: verified?.ok ? verified.models : undefined,
        });
        onClose();
        return;
      }

      await onSaveRelay({
        kind: tab === "custom" ? "custom" : "nuviora",
        label:
          label.trim() ||
          providerName.trim() ||
          (tab === "nuviora" ? "诺维算力密钥" : "第三方中转站"),
        providerName:
          tab === "custom" ? providerName.trim() || label.trim() : "Nuviora AI",
        baseUrl: targetUrl,
        apiKey: cleanKey,
        model: resolvedModel,
        cachedModels: verified?.models || [],
        switchImmediately,
      });
      setLabel("");
      setProviderName("");
      setApiKey("");
      setVerifyRes(null);
      onClose();
    } catch (e) {
      setLocalErr(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSiteClick = async () => {
    if (!editingSite || !onUpdateRelaySite) return;
    const cleanName = providerName.trim();
    const cleanUrl = baseUrl.trim();
    if (!cleanName) {
      setLocalErr("请填写中转站名称");
      return;
    }
    if (!cleanUrl) {
      setLocalErr("请填写中转站接口地址（Base URL）");
      return;
    }
    setSaving(true);
    setLocalErr(null);
    try {
      await onUpdateRelaySite({
        oldBaseUrl: editingSite.baseUrl,
        newProviderName: cleanName,
        newBaseUrl: cleanUrl,
      });
      onClose();
    } catch (e) {
      setLocalErr(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleCaptureClick = async () => {
    setCapturing(true);
    setLocalErr(null);
    try {
      await onCaptureOfficial(officialLabel.trim());
      setOfficialLabel("");
      onClose();
    } catch (e) {
      setLocalErr(String(e));
    } finally {
      setCapturing(false);
    }
  };

  const availableModels =
    verifyRes?.ok && verifyRes.models.length > 0
      ? verifyRes.models
      : editingProfile?.relay?.cached_models?.length
      ? editingProfile.relay.cached_models
      : [];

  const headerTitle =
    mode === "editSite"
      ? "编辑第三方中转站信息"
      : mode === "editKey"
      ? tab === "nuviora"
        ? "编辑诺维算力密钥"
        : "编辑第三方中转密钥"
      : "添加通行证 / 接入中转站";

  const headerDesc =
    mode === "editSite"
      ? `修改将同步更新该站点下全部 ${editingSite?.keyCount || 1} 把密钥的名称与接口地址`
      : mode === "editKey"
      ? "可自由修改备注名称、默认模型或更新密钥，若为当前使用中通道将自动同步生效"
      : "官方会员号、诺维算力与任意第三方中转站统一管理，一键切换互不覆盖";

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode !== "create" && (
              <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Pencil className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 truncate">
                {headerTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{headerDesc}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Way Type Selector (Create mode only) */}
        {mode === "create" && (
          <div className="px-5 pt-4">
            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
              <button
                type="button"
                onClick={() => switchTab("official")}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  tab === "official"
                    ? "bg-white text-emerald-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                官方会员号
              </button>
              <button
                type="button"
                onClick={() => switchTab("nuviora")}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  tab === "nuviora"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                诺维算力 Key
              </button>
              <button
                type="button"
                onClick={() => switchTab("custom")}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  tab === "custom"
                    ? "bg-white text-violet-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Server className="w-3.5 h-3.5" />
                第三方中转站
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-5 space-y-3.5">
          {mode === "editSite" ? (
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  中转站显示名称
                </label>
                <input
                  type="text"
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value)}
                  placeholder="如：自建 OneAPI 高速站 / OpenRouter"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  站点统一接口地址 (Base URL)
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  若该站点更换了域名，直接改此处即可一键批量同步该站下所有密钥。
                </p>
              </div>

              {localErr && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{localErr}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveSiteClick}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  保存站点修改
                </button>
              </div>
            </div>
          ) : tab === "official" && mode === "create" ? (
            <div className="space-y-3.5">
              <div
                className={`p-3.5 rounded-xl border ${
                  officialAuthPresent
                    ? "bg-emerald-50/70 border-emerald-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      officialAuthPresent ? "text-emerald-600" : "text-slate-400"
                    }`}
                  />
                  <div className="text-xs leading-relaxed">
                    {officialAuthPresent ? (
                      <>
                        <div className="font-bold text-emerald-950">
                          已检测到本机官方 ChatGPT 登录态
                          {officialPlanLabel ? `（${officialPlanLabel}）` : ""}
                        </div>
                        <div className="text-emerald-800/90 mt-0.5">
                          当前账号：{officialEmailMasked || "官方已登录账号"}。点击下方按钮将安全快照到本地隔离仓，后续切去中转站时绝不丢失！
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-bold text-slate-800">
                          暂未检测到活跃的官方登录态
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          请先在 Codex 桌面端内正常登录一次你的 Plus / Pro / Team 官方账号，登录成功后回到这里点「一键收录当前官方账号」即可入库。
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  账号备注名（选填，后续随时可改）
                </label>
                <input
                  type="text"
                  value={officialLabel}
                  onChange={(e) => setOfficialLabel(e.target.value)}
                  placeholder="例如：个人 Pro Lite 主号 / 公司 Team 号"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-500 outline-none text-xs"
                />
              </div>

              <div className="text-[11px] text-slate-400 leading-relaxed">
                💡 想添加第 2 个或更多官方号？可在「账号与中转 → 官方会员账号」点「+ 添加下一个官方号」按向导一键备份并登录新号，互不覆盖。
              </div>

              {localErr && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{localErr}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleCaptureClick}
                  disabled={capturing}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                >
                  {capturing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserCheck className="w-3.5 h-3.5" />
                  )}
                  一键收录当前官方账号
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {tab === "custom" ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      所属中转站名称
                    </label>
                    <input
                      type="text"
                      value={providerName}
                      onChange={(e) => setProviderName(e.target.value)}
                      placeholder="如：自建 OneAPI / OpenRouter"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      密钥备注名（自由命名）
                    </label>
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="如：出图专用 Key / 备用额度"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs"
                    />
                  </div>
                </div>
              ) : (
                <>
                  {mode === "create" && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-blue-900">
                      <span>原生支持新站与老站密钥（粘贴 Key 自动识别线路）</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSupport("trial");
                        }}
                        className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline shrink-0"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                        领体验 Key
                      </button>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      所属诺维站点（不确定直接贴 Key，检测时自动匹配）
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {NUVIORA_SITES.map((site) => {
                        const selected =
                          getNuvioraSiteMeta(baseUrl).id === site.id;
                        return (
                          <button
                            key={site.id}
                            type="button"
                            onClick={() => {
                              setBaseUrl(site.baseUrl);
                              setVerifyRes(null);
                              setAutoDetectedNote(null);
                              setLocalErr(null);
                            }}
                            className={`px-3 py-2 rounded-xl border text-left transition-all ${
                              selected
                                ? site.id === "new"
                                  ? "bg-blue-50 border-blue-400 ring-1 ring-blue-200"
                                  : "bg-amber-50 border-amber-400 ring-1 ring-amber-200"
                                : "bg-slate-50/70 border-slate-200 hover:bg-white"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`text-xs font-bold ${
                                  selected
                                    ? site.id === "new"
                                      ? "text-blue-900"
                                      : "text-amber-900"
                                    : "text-slate-700"
                                }`}
                              >
                                {site.label}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  site.id === "new"
                                    ? "bg-blue-100 text-blue-700"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {site.badge}
                              </span>
                            </div>
                            <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">
                              {site.host}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      密钥备注名（可随时自定义修改）
                    </label>
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="如：诺维主力钱包 / 电商团队专用 / 体验测试 Key"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs"
                    />
                  </div>
                </>
              )}

              {tab === "custom" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    中转接口地址 (Base URL)
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={baseUrl}
                      onChange={(e) => {
                        setBaseUrl(e.target.value);
                        setVerifyRes(null);
                      }}
                      placeholder="https://api.example.com/v1（同地址多把 Key 将自动归入同一站点）"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  API 密钥 (API Key)
                </label>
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
                      placeholder="粘贴 sk- 开头的 API 密钥"
                      className="w-full pl-9 pr-9 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showKey ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={verifying}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shrink-0 inline-flex items-center gap-1"
                  >
                    {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {verifying ? "检测中" : "检测拉模型"}
                  </button>
                </div>
              </div>

              {verifyRes?.ok && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      连通成功 · 已拉取 {verifyRes.models.length} 个模型
                    </span>
                    {verifyRes.usage?.remaining !== null &&
                      verifyRes.usage?.remaining !== undefined && (
                        <span className="font-mono font-bold text-emerald-700">
                          余额 ${verifyRes.usage.remaining.toFixed(2)}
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

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  默认主力模型
                </label>
                {availableModels.length > 0 ? (
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-blue-500 outline-none text-xs font-mono"
                  >
                    {!availableModels.includes(model) && model && (
                      <option value={model}>{model}</option>
                    )}
                    {availableModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="gpt-6.1-sol"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs font-mono"
                  />
                )}
              </div>

              {localErr && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{localErr}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  取消
                </button>
                {mode === "editKey" ? (
                  <button
                    type="button"
                    onClick={() => handleSaveRelayClick(false)}
                    disabled={saving}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm disabled:opacity-50 ${
                      tab === "custom"
                        ? "bg-violet-600 hover:bg-violet-700"
                        : "bg-blue-600 hover:bg-blue-700"
                    }`}
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    保存修改
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleSaveRelayClick(false)}
                      disabled={saving}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-50"
                    >
                      仅保存到仓
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveRelayClick(true)}
                      disabled={saving}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm disabled:opacity-50 ${
                        tab === "custom"
                          ? "bg-violet-600 hover:bg-violet-700"
                          : "bg-blue-600 hover:bg-blue-700"
                      }`}
                    >
                      {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      保存并立即切换
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
