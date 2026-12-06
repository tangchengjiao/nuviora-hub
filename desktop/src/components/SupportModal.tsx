import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Headphones,
  MessageCircle,
  X,
} from "lucide-react";
import type { SupportScenario } from "../types";
import { openExternalUrl } from "../lib/tauriApi";
import qrWechat from "../assets/qr-wechat.png";
import qrQq from "../assets/qr-qq.png";

interface SupportModalProps {
  open: boolean;
  initialScenario: SupportScenario;
  osLabel: string;
  portalUrl: string;
  onClose: () => void;
  onNotify: (msg: string, tone?: "success" | "error" | "info") => void;
}

const WECHAT_ID = "SK10209";
const QQ_ID = "2693763435";

export const SupportModal: React.FC<SupportModalProps> = ({
  open,
  initialScenario,
  osLabel,
  portalUrl,
  onClose,
  onNotify,
}) => {
  const [scenario, setScenario] = useState<SupportScenario>(initialScenario);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    setScenario(initialScenario);
  }, [initialScenario, open]);

  if (!open) return null;

  const scenarios: { id: SupportScenario; label: string; remark: string }[] = [
    {
      id: "trial",
      label: "领体验密钥",
      remark: `【领体验Key-${osLabel}】已装Nuviora Hub，申请体验密钥`,
    },
    {
      id: "recharge",
      label: "查额 / 续费",
      remark: `【充值续费】咨询诺维AI算力套餐与余额充值`,
    },
    {
      id: "install",
      label: "安装 / 离线包",
      remark: `【安装求助-${osLabel}】官方源受限，领国内离线包`,
    },
    {
      id: "partner",
      label: "代理 / 分站",
      remark: `【代理分站】咨询团队批量额度与分站合作`,
    },
  ];

  const current = scenarios.find((s) => s.id === scenario) ?? scenarios[0];

  const copyText = async (text: string, key: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      onNotify(toastMsg, "success");
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      onNotify("复制失败，请手动选中复制", "error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[500px] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center">
              <Headphones className="w-4 h-4 text-sky-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold">诺维 AI 专属顾问服务</h3>
              <p className="text-[11px] text-slate-300">
                扫码秒加顾问 · 领体验密钥 · 余额充值 · 1 对 1 协助
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Scenario selector */}
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">
              选择你要咨询的问题（自动生成专属备注，优先通过）：
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setScenario(s.id)}
                  className={`px-2 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                    scenario === s.id
                      ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scannable WeChat & QQ QR Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-2xl border border-emerald-200/90 bg-emerald-50/50 flex flex-col items-center text-center">
              <div className="w-32 h-32 p-1.5 rounded-xl bg-white border border-emerald-100 shadow-xs">
                <img
                  src={qrWechat}
                  alt="微信二维码 赛科 SK10209"
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
              <div className="mt-2.5 flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                微信扫码 · 赛科
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(WECHAT_ID, "wx", `已复制客服微信号：${WECHAT_ID}`)
                }
                className="mt-1.5 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200 text-xs font-mono font-bold text-slate-800 transition-colors"
              >
                <span>{WECHAT_ID}</span>
                {copiedField === "wx" ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3 text-emerald-600" />
                )}
              </button>
            </div>

            <div className="p-3 rounded-2xl border border-blue-200/90 bg-blue-50/50 flex flex-col items-center text-center">
              <div className="w-32 h-32 p-1.5 rounded-xl bg-white border border-blue-100 shadow-xs">
                <img
                  src={qrQq}
                  alt="QQ 二维码 2693763435"
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
              <div className="mt-2.5 text-[11px] font-bold text-blue-800">
                QQ 扫码 · 专属顾问
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(QQ_ID, "qq", `已复制客服 QQ 号：${QQ_ID}`)
                }
                className="mt-1.5 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 border border-blue-200 text-xs font-mono font-bold text-slate-800 transition-colors"
              >
                <span>{QQ_ID}</span>
                {copiedField === "qq" ? (
                  <Check className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <Copy className="w-3 h-3 text-blue-600" />
                )}
              </button>
            </div>
          </div>

          {/* Copy Remark */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-700">
                加好友验证备注（备注清晰优先通过）：
              </span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex-1 text-xs font-medium text-slate-800 select-all truncate">
                {current.remark}
              </div>
              <button
                onClick={() =>
                  copyText(
                    current.remark,
                    "remark",
                    "已复制验证备注，添加好友时直接粘贴即可！"
                  )
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 transition-colors"
              >
                {copiedField === "remark" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    复制备注
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Optional Web Console Link */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>已有网页控制台账号密码？</span>
            <button
              onClick={() => openExternalUrl(portalUrl)}
              className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
            >
              前往官网控制台
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
