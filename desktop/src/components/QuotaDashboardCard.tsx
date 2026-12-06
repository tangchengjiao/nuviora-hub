import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
} from "lucide-react";
import type {
  AccountKind,
  SupportScenario,
  UsageSnapshot,
} from "../types";
import { openExternalUrl } from "../lib/tauriApi";

interface QuotaDashboardCardProps {
  activeMode: AccountKind;
  providerName: string;
  officialEmailMasked: string | null;
  officialPlanLabel: string | null;
  catalogReady: boolean;
  apiKey: string;
  models: string[];
  usage: UsageSnapshot | null;
  loading: boolean;
  error: string | null;
  portalUrl: string;
  onRefresh: () => void;
  onCaptureOfficial: () => Promise<void>;
  onGoSetup: () => void;
  onOpenSupport: (scenario: SupportScenario) => void;
}

function formatUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "--";
  if (val === 0) return "$0.00";
  if (val > 0 && val < 0.01) return `< $0.01`;
  return `$${val.toFixed(2)}`;
}

function formatTokens(n: number | undefined): string {
  if (!n || n <= 0) return "0 Tokens";
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万 Tokens`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K Tokens`;
  return `${n} Tokens`;
}

export const QuotaDashboardCard: React.FC<QuotaDashboardCardProps> = ({
  activeMode,
  providerName,
  officialEmailMasked,
  officialPlanLabel,
  catalogReady,
  apiKey,
  models,
  usage,
  loading,
  error,
  portalUrl,
  onRefresh,
  onCaptureOfficial,
  onGoSetup,
  onOpenSupport,
}) => {
  const [showModels, setShowModels] = useState(false);
  const [showUsdTip, setShowUsdTip] = useState(false);
  const [syncingOfficial, setSyncingOfficial] = useState(false);

  // Mode 1: Official ChatGPT Membership Mode
  if (activeMode === "official") {
    return (
      <section className="h-full flex flex-col rounded-2xl bg-white border border-emerald-200/90 shadow-soft overflow-hidden">
        <div className="px-5 py-3 border-b border-emerald-100 flex items-center justify-between gap-2 bg-emerald-50/60">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              官方会员直连 · ChatGPT OAuth
            </span>
            {officialPlanLabel && (
              <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200/80 text-[11px] font-bold text-emerald-700">
                {officialPlanLabel}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={async () => {
              setSyncingOfficial(true);
              try {
                await onCaptureOfficial();
              } finally {
                setSyncingOfficial(false);
              }
            }}
            disabled={syncingOfficial}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 hover:bg-white border border-transparent hover:border-emerald-200 transition-all"
            title="将最新登录态同步到本地隔离快照仓"
          >
            <RefreshCw
              className={`w-3 h-3 ${syncingOfficial ? "animate-spin" : ""}`}
            />
            同步快照
          </button>
        </div>

        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <UserCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="text-lg font-extrabold text-slate-900 tracking-tight">
                  {officialEmailMasked || "官方 ChatGPT 账号"}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  当前直连 OpenAI 官方会员额度与原生模型列表，本地登录态已安全快照备份
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs font-bold text-emerald-700">
              <ShieldCheck className="w-4 h-4" />
              官方全系模型直连
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500">当前路由</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                官方直连
              </div>
              <div className="text-[10.5px] text-emerald-600 mt-0.5">
                未注入任何中转配置
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500">会员计划</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                {officialPlanLabel || "官方账号"}
              </div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                由 OpenAI 账号额度计费
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500">切回保护</div>
              <div className="mt-0.5 text-sm font-bold text-emerald-700">
                快照已锁存
              </div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                随时秒切诺维/第三方中转
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              💡 官方会员触发 5 小时限流？点右侧 <strong>1 秒切至诺维算力</strong> 无缝续命，登录态自动快照零丢失
            </span>
            <button
              type="button"
              onClick={() => openExternalUrl("https://chatgpt.com/codex/settings/usage")}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-emerald-600 transition-colors shrink-0 ml-2"
            >
              查看官方用量
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  // Empty state: relay mode but no key configured yet
  if (!apiKey.trim()) {
    return (
      <div className="h-full rounded-2xl bg-white border border-slate-200/90 shadow-soft p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              待接入 API 密钥或官方账号
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              粘贴诺维/第三方中转密钥，或在右侧一键收录官方会员号，即刻解锁完整 Codex 模型列表。
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => onOpenSupport("trial")}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
          >
            领体验密钥
          </button>
          <button
            onClick={onGoSetup}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            去配置密钥
          </button>
        </div>
      </div>
    );
  }

  const mode = usage?.mode;
  const isLimited = mode === "quota_limited";
  const isWallet = mode === "unrestricted";
  const isUnsupported = mode === "unsupported";
  const isInvalid = mode === "invalid" || (!!error && !usage);
  const isCustomRelay = activeMode === "custom";

  const remaining = usage?.remaining ?? usage?.balance ?? null;
  const limit = usage?.limit ?? null;
  const used = usage?.used ?? null;

  const pctRemaining =
    isLimited && limit && limit > 0 && remaining !== null
      ? Math.max(0, Math.min(100, Math.round((remaining / limit) * 100)))
      : null;

  const healthLevel: "healthy" | "warning" | "critical" = (() => {
    if (isInvalid) return "critical";
    if (isLimited && pctRemaining !== null) {
      if (pctRemaining <= 10 || (remaining !== null && remaining <= 0.1))
        return "critical";
      if (pctRemaining <= 30) return "warning";
      return "healthy";
    }
    if (isWallet && remaining !== null) {
      if (remaining < 0.5) return "critical";
      if (remaining < 2.0) return "warning";
      return "healthy";
    }
    return "healthy";
  })();

  return (
    <section className="h-full flex flex-col rounded-2xl bg-white border border-slate-200/90 shadow-soft overflow-hidden">
      {/* Top Bar */}
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
        <div className="flex items-center gap-2 flex-wrap">
          {isCustomRelay && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 border border-violet-200 text-[11px] font-bold text-violet-700">
              <Server className="w-3 h-3" />
              第三方中转 · {providerName}
            </span>
          )}
          {isLimited && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              限额体验密钥 · {usage?.status === "exhausted" ? "已用尽" : "使用中"}
            </span>
          )}
          {isWallet && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200/80 text-[11px] font-semibold text-indigo-700">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
              {usage?.plan_name || "钱包余额"} · 不限单钥上限
            </span>
          )}
          {isUnsupported && !isCustomRelay && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200/70 text-[11px] font-semibold text-blue-700">
              <ShieldCheck className="w-3 h-3" />
              兼容节点 · 已连通
            </span>
          )}
          {isInvalid && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
              <AlertTriangle className="w-3 h-3" />
              密钥验证未通过
            </span>
          )}
          {!usage && !error && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              正在同步实时额度...
            </span>
          )}
          {catalogReady && !isInvalid && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50/80 text-[10.5px] font-semibold text-emerald-700">
              <CheckCircle2 className="w-3 h-3" />
              Codex 模型列表已同步
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {usage?.synced_at && (
            <span className="text-[11px] text-slate-400 font-mono">
              {usage.synced_at}
            </span>
          )}
          <button
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-blue-600 hover:bg-white border border-transparent hover:border-slate-200 transition-all"
            title="刷新实时额度与模型列表"
          >
            <RefreshCw
              className={`w-3 h-3 ${loading ? "animate-spin text-blue-600" : ""}`}
            />
            刷新
          </button>
        </div>
      </div>

      {/* Main Balance Visual Body */}
      <div className="p-5 flex-1 flex flex-col">
        {isInvalid ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
            <div>
              <div className="text-sm font-bold text-rose-700">
                {error || "当前密钥无效或已停用"}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                请确认密钥是否复制完整，或在右侧切换至其他可用通行证。
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={onGoSetup}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                重新粘贴密钥
              </button>
              <button
                onClick={() => onOpenSupport("recharge")}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                联系顾问核查
              </button>
            </div>
          </div>
        ) : isUnsupported ? (
          <div className="space-y-3.5 py-0.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span className="text-base font-bold text-slate-900">
                    {providerName} 已连通 · 解锁 {models.length || "全系"} 个 Codex 下拉模型
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  已为 Codex 自动生成本地模型目录，重启 Codex 即可自由切换全部模型。该中转站未开放免登录查额接口，余额可前往对应控制台查看。
                </p>
              </div>
              <button
                onClick={() => openExternalUrl(portalUrl)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0"
              >
                前往控制台
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>

            {models.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex flex-wrap gap-1.5">
                {models.slice(0, 14).map((m) => (
                  <span
                    key={m}
                    className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-mono text-slate-700"
                  >
                    {m}
                  </span>
                ))}
                {models.length > 14 && (
                  <span className="px-2 py-0.5 text-[11px] text-slate-400">
                    +{models.length - 14} 个模型
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Primary USD Number + Status/Action */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1">
                  <span>
                    {isLimited
                      ? "当前密钥剩余额度（美元计价 · 官方 API 口径）"
                      : "账户钱包可用余额（美元计价 · 官方 API 口径）"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowUsdTip((v) => !v)}
                    className="text-slate-400 hover:text-blue-600 transition-colors"
                    title="了解美元计价说明"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-extrabold tracking-tight tabular-nums ${
                      healthLevel === "critical"
                        ? "text-rose-600"
                        : healthLevel === "warning"
                        ? "text-amber-600"
                        : "text-slate-900"
                    }`}
                  >
                    {formatUsd(remaining)}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[11px] font-mono font-semibold text-slate-500">
                    {usage?.unit || "USD"}
                  </span>
                </div>
              </div>

              {/* Right side contextual summary / badge */}
              <div className="flex flex-col items-end gap-1.5">
                {isLimited && limit !== null && (
                  <div className="text-xs font-medium text-slate-600 tabular-nums">
                    已用 <span className="font-semibold text-slate-900">{formatUsd(used ?? 0)}</span>{" "}
                    / 总额 <span className="font-semibold text-slate-900">{formatUsd(limit)}</span>
                    {pctRemaining !== null && (
                      <span
                        className={`ml-2 px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
                          healthLevel === "critical"
                            ? "bg-rose-100 text-rose-700"
                            : healthLevel === "warning"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        剩余 {pctRemaining}%
                      </span>
                    )}
                  </div>
                )}

                {isWallet && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      healthLevel === "critical"
                        ? "bg-rose-50 text-rose-700 border border-rose-200"
                        : healthLevel === "warning"
                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    {healthLevel === "critical"
                      ? "余额即将耗尽 · 建议立即续费"
                      : healthLevel === "warning"
                      ? "余额偏低 · 建议提前充值"
                      : "余额充足 · 随用随扣不过期"}
                  </span>
                )}

                {healthLevel !== "healthy" && (
                  <button
                    onClick={() => onOpenSupport("recharge")}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-sm"
                  >
                    <Sparkles className="w-3 h-3" />
                    联系顾问充值续费
                  </button>
                )}
              </div>
            </div>

            {showUsdTip && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 text-[11.5px] text-blue-900 leading-relaxed">
                所有 AI 模型均按官方美元（USD）标准按量计费。1 美元额度通常可支持日常数十次高质量问答或文案创作，实际消耗取决于单次对话长度与所选模型。
              </div>
            )}

            {/* Progress bar ONLY for quota_limited keys */}
            {isLimited && pctRemaining !== null && (
              <div className="mt-3.5">
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      healthLevel === "critical"
                        ? "bg-rose-500"
                        : healthLevel === "warning"
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.max(2, pctRemaining)}%` }}
                  />
                </div>
              </div>
            )}

            {/* 3 Clean Metric Tiles */}
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
                <div className="text-[11px] text-slate-500">今日消耗</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                  {formatUsd(usage?.today?.actual_cost ?? 0)}
                </div>
                <div className="text-[10.5px] text-slate-400 mt-0.5">
                  {usage?.today?.requests ?? 0} 次请求 ·{" "}
                  {formatTokens(usage?.today?.total_tokens)}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
                <div className="text-[11px] text-slate-500">累计消耗</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                  {formatUsd(usage?.total?.actual_cost ?? 0)}
                </div>
                <div className="text-[10.5px] text-slate-400 mt-0.5">
                  {usage?.total?.requests ?? 0} 次请求 ·{" "}
                  {formatTokens(usage?.total?.total_tokens)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowModels((v) => !v)}
                className="rounded-xl bg-slate-50 hover:bg-blue-50/60 border border-slate-100 hover:border-blue-200 px-3.5 py-2.5 text-left transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>已解锁模型</span>
                  {showModels ? (
                    <ChevronUp className="w-3.5 h-3.5 text-blue-600" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </div>
                <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                  {models.length > 0 ? `${models.length} 个全系模型` : "待同步模型"}
                </div>
                <div className="text-[10.5px] text-blue-600 font-medium mt-0.5">
                  {showModels ? "收起清单" : "Codex 下拉可选"}
                </div>
              </button>
            </div>

            {showModels && models.length > 0 && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex flex-wrap gap-1.5">
                {models.map((m) => (
                  <span
                    key={m}
                    className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-mono text-slate-700"
                  >
                    {m}
                  </span>
                ))}
              </div>
            )}

            {/* Subtle optional web portal link ONLY for users who have web account */}
            <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
              <span>本地密钥直连实时查额，无需登录网页账号</span>
              <button
                onClick={() => openExternalUrl(portalUrl)}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-600 transition-colors"
              >
                有网页账号？去官网控制台查看明细
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
