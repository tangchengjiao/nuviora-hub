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
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import type { SupportScenario, UsageSnapshot } from "../types";
import { openExternalUrl } from "../lib/tauriApi";

interface QuotaDashboardCardProps {
  apiKey: string;
  models: string[];
  usage: UsageSnapshot | null;
  loading: boolean;
  error: string | null;
  portalUrl: string;
  onRefresh: () => void;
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
  apiKey,
  models,
  usage,
  loading,
  error,
  portalUrl,
  onRefresh,
  onGoSetup,
  onOpenSupport,
}) => {
  const [showModels, setShowModels] = useState(false);
  const [showUsdTip, setShowUsdTip] = useState(false);

  // Empty state: no key configured
  if (!apiKey.trim()) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-soft p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              待接入 API 密钥
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              粘贴密钥后，无需登录网页账号即可在此实时查看美元余额与可用模型。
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
            去粘贴密钥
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
    <section className="rounded-2xl bg-white border border-slate-200/90 shadow-soft overflow-hidden">
      {/* Top Bar */}
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
        <div className="flex items-center gap-2">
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
          {isUnsupported && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200/70 text-[11px] font-semibold text-blue-700">
              <ShieldCheck className="w-3 h-3" />
              第三方兼容节点 · 已连通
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
        </div>

        <div className="flex items-center gap-2">
          {usage?.synced_at && (
            <span className="text-[11px] text-slate-400 font-mono">
              同步于 {usage.synced_at}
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
      <div className="p-5">
        {isInvalid ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
            <div>
              <div className="text-sm font-bold text-rose-700">
                {error || "当前密钥无效或已停用"}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                请确认密钥是否复制完整，或联系专属顾问快速核查状态。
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span className="text-base font-bold text-slate-900">
                  节点连通正常 · 已解锁 {models.length || "全系"} 个模型
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                当前服务商未开放免登录自动查额接口，如需查看余额请前往对应网页控制台。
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
                  {models.length || 19} 个全系模型
                </div>
                <div className="text-[10.5px] text-blue-600 font-medium mt-0.5">
                  {showModels ? "收起清单" : "点击预览模型"}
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
            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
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
