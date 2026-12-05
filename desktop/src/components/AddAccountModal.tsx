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
  Server,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import type {
  AccountKind,
  SupportScenario,
  VerifyResult,
} from "../types";
import { verifyApiKey } from "../lib/tauriApi";

interface AddAccountModalProps {
  open: boolean;
  initialKind?: AccountKind;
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
  onOpenSupport: (scenario: SupportScenario) => void;
}

const DEFAULT_NUVIORA_URL = "https://api.nuviora.pro/v1";

export const AddAccountModal: React.FC<AddAccountModalProps> = ({
  open,
  initialKind = "nuviora",
  officialAuthPresent,
  officialEmailMasked,
  officialPlanLabel,
  onClose,
  onCaptureOfficial,
  onSaveRelay,
  onOpenSupport,
}) => {
  const [tab, setTab] = useState<AccountKind>(initialKind);

  // Official tab state
  const [officialLabel, setOfficialLabel] = useState("");
  const [capturing, setCapturing] = useState(false);

  // Relay (Nuviora + Custom) state
  const [label, setLabel] = useState("");
  const [providerName, setProviderName] = useState("");
  const [baseUrl, setBaseUrl] = useState(DEFAULT_NUVIORA_URL);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState("gpt-6.1-sol");
  const [verifying, setVerifying] = useState(false);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialKind);
      setLocalErr(null);
      setVerifyRes(null);
      if (initialKind === "nuviora") {
        setBaseUrl(DEFAULT_NUVIORA_URL);
      } else if (initialKind === "custom" && baseUrl === DEFAULT_NUVIORA_URL) {
        setBaseUrl("");
      }
    }
  }, [open, initialKind]);

  if (!open) return null;

  const switchTab = (next: AccountKind) => {
    setTab(next);
    setLocalErr(null);
    setVerifyRes(null);
    if (next === "nuviora") {
      setBaseUrl(DEFAULT_NUVIORA_URL);
    } else if (next === "custom" && baseUrl === DEFAULT_NUVIORA_URL) {
      setBaseUrl("");
    }
  };

  const handleVerify = async (): Promise<VerifyResult | null> => {
    const targetUrl = tab === "nuviora" ? DEFAULT_NUVIORA_URL : baseUrl.trim();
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
    setVerifying(true);
    try {
      const res = await verifyApiKey(targetUrl, cleanKey);
      setVerifyRes(res);
      if (res.ok && res.models.length > 0) {
        const preferred =
          res.models.find((m) => m === "gpt-6.1-sol") ||
          res.models.find((m) => m.includes("gpt-6.2")) ||
          res.models[0];
        if (preferred) setModel(preferred);
      } else if (!res.ok) {
        setLocalErr(res.error || "接口连通或密钥验真未通过");
      }
      return res;
    } catch (e) {
      setLocalErr(String(e));
      return null;
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveRelayClick = async (switchImmediately: boolean) => {
    const targetUrl = tab === "nuviora" ? DEFAULT_NUVIORA_URL : baseUrl.trim();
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
      if (!verified || !verified.ok) {
        verified = await handleVerify();
        if (!verified || !verified.ok) {
          return;
        }
      }
      const resolvedModel = (() => {
        const cur = model.trim();
        if (verified.models.length > 0) {
          if (cur && verified.models.includes(cur)) return cur;
          return (
            verified.models.find((m) => m === "gpt-6.1-sol") ||
            verified.models.find((m) => m.includes("gpt-6.2")) ||
            verified.models[0]
          );
        }
        return cur || "gpt-6.1-sol";
      })();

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
        cachedModels: verified.models,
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

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              添加通行证 / 接入中转站
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              官方会员号、诺维算力与任意第三方中转站统一管理，一键切换互不覆盖
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Way Type Selector */}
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

        {/* Body */}
        <div className="p-5 space-y-3.5">
          {tab === "official" ? (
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
                  账号备注名（选填）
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
                💡 想添加第 2 个官方账号？先在 Codex 内退出并登录新账号，再回来点一次收录，两个官方号即可随时一键互切。所有凭证仅存于本机，绝不上传。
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
                      服务商名称 / 备注
                    </label>
                    <input
                      type="text"
                      value={providerName}
                      onChange={(e) => {
                        setProviderName(e.target.value);
                        if (!label) setLabel(e.target.value);
                      }}
                      placeholder="如：OneAPI / OpenRouter / 自建站"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      卡片显示名称（选填）
                    </label>
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="如：备用第三方算力"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-blue-900">
                  <span>已预设诺维高速节点（支持免登录直查美元余额）</span>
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
                      placeholder="https://api.example.com/v1（末尾 /v1 可自动补齐）"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500 outline-none text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {tab === "nuviora" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    密钥备注名（选填）
                  </label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="如：诺维主力钱包 / 1 美元体验卡"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 outline-none text-xs"
                  />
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
                      placeholder="粘贴 sk- 开头的密钥..."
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
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shrink-0"
                  >
                    {verifying ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    ) : (
                      "检测连通"
                    )}
                  </button>
                </div>
              </div>

              {verifyRes?.ok && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-2">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      验证通过！自动拉取 {verifyRes.models.length} 个 Codex 可选模型
                    </span>
                    {verifyRes.usage?.remaining !== null &&
                      verifyRes.usage?.remaining !== undefined && (
                        <span className="font-mono text-emerald-700">
                          ${verifyRes.usage.remaining.toFixed(2)} USD
                        </span>
                      )}
                  </div>
                  {verifyRes.models.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-emerald-700 shrink-0">
                        默认主力模型：
                      </span>
                      <select
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        className="flex-1 px-2 py-1 rounded-lg border border-emerald-200 bg-white text-[11px] font-mono text-slate-800 outline-none"
                      >
                        {verifyRes.models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {localErr && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{localErr}</span>
                </div>
              )}

              <div className="text-[11px] text-slate-400">
                ✨ 保存并切换后会自动合成 Codex 本地模型目录，彻底解决「自定义 中」无法选模型的问题。
              </div>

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
                  onClick={() => handleSaveRelayClick(false)}
                  disabled={saving}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                >
                  仅保存入库
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveRelayClick(true)}
                  disabled={saving}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm ${
                    tab === "custom"
                      ? "bg-violet-600 hover:bg-violet-700"
                      : "bg-blue-600 hover:bg-blue-700"
                  }`}
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  验证并立即切换
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
