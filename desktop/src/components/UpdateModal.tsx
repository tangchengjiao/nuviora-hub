import React from "react";
import {
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

export type UpdateDownloadState =
  | "available"
  | "downloading"
  | "installing"
  | "ready"
  | "error";

interface UpdateModalProps {
  open: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes?: string | null;
  releaseUrl: string;
  nativeSupported: boolean;
  downloadState: UpdateDownloadState;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number | null;
  errorMessage?: string | null;
  onStartUpdate: () => void;
  onManualDownload: () => void;
  onClose: () => void;
}

function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  currentVersion,
  latestVersion,
  releaseNotes,
  nativeSupported,
  downloadState,
  progressPercent,
  downloadedBytes,
  totalBytes,
  errorMessage,
  onStartUpdate,
  onManualDownload,
  onClose,
}) => {
  if (!open) return null;

  const busy = downloadState === "downloading" || downloadState === "installing";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200/90 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Banner */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold tracking-tight">
                  发现新版本 v{latestVersion}
                </h3>
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-[10px] font-bold text-sky-200">
                  推荐升级
                </span>
              </div>
              <p className="text-[11.5px] text-slate-300 mt-0.5">
                当前版本 v{currentVersion} → 最新版 v{latestVersion}
              </p>
            </div>
          </div>
          {!busy && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              title="稍后提醒"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Release Notes */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              更新内容
            </div>
            <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto">
              {releaseNotes?.trim() ||
                "• 优化线路连接稳定性与余额刷新体验\n• 修复已知客户端兼容性问题\n• 建议升级以获得最新功能与安全改进"}
            </div>
          </div>

          {/* Security Note */}
          <div className="flex items-center gap-2 text-[11.5px] text-emerald-700 bg-emerald-50/80 border border-emerald-200/70 rounded-xl px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {nativeSupported
                ? "内置 Ed25519 官方数字签名校验，更新期间本地密钥与技能 100% 完整保留。"
                : "前往诺维 AI 官网 HTTPS 加速通道下载最新版，本地密钥与技能无损保留。"}
            </span>
          </div>

          {/* Download Progress */}
          {(downloadState === "downloading" ||
            downloadState === "installing" ||
            downloadState === "ready") && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-700 inline-flex items-center gap-1.5">
                  {downloadState === "ready" ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      更新已就绪，正在自动重启...
                    </>
                  ) : downloadState === "installing" ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                      签名校验通过，正在安装更新...
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 text-blue-600 animate-bounce" />
                      正在高速下载更新包...
                    </>
                  )}
                </span>
                <span className="font-mono text-blue-600 tabular-nums">
                  {progressPercent}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all duration-200"
                  style={{ width: `${Math.max(4, Math.min(100, progressPercent))}%` }}
                />
              </div>
              {totalBytes && totalBytes > 0 && (
                <div className="text-[11px] text-slate-400 text-right font-mono tabular-nums">
                  {formatMB(downloadedBytes)} / {formatMB(totalBytes)}
                </div>
              )}
            </div>
          )}

          {/* Error Fallback */}
          {downloadState === "error" && (
            <div className="rounded-xl bg-rose-50 border border-rose-200/80 p-3 text-xs text-rose-700 space-y-1">
              <div className="font-bold">自动更新下载受阻，可一键前往官网手动升级：</div>
              {errorMessage && (
                <div className="text-[11px] text-rose-600/90 break-all">
                  {errorMessage}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            {!busy && (
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors"
              >
                暂不更新
              </button>
            )}

            {nativeSupported && downloadState !== "error" ? (
              <button
                type="button"
                disabled={busy || downloadState === "ready"}
                onClick={onStartUpdate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors"
              >
                <ArrowUpCircle className="w-4 h-4" />
                {busy
                  ? "正在更新..."
                  : downloadState === "ready"
                  ? "正在重启..."
                  : "立即更新并重启"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onManualDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                前往官网下载最新版
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
