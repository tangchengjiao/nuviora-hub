import type { VerifyResult } from "../types";
import { verifyApiKey } from "./tauriApi";

export interface NuvioraSiteOption {
  id: "new" | "legacy";
  label: string;
  shortLabel: string;
  host: string;
  baseUrl: string;
  badge: string;
}

export const NUVIORA_NEW_SITE: NuvioraSiteOption = {
  id: "new",
  label: "诺维新站",
  shortLabel: "新站 · nwai.asia",
  host: "api.nwai.asia",
  baseUrl: "https://api.nwai.asia/v1",
  badge: "推荐",
};

export const NUVIORA_LEGACY_SITE: NuvioraSiteOption = {
  id: "legacy",
  label: "诺维老站",
  shortLabel: "老站 · nuviora.pro",
  host: "api.nuviora.pro",
  baseUrl: "https://api.nuviora.pro/v1",
  badge: "兼容老客户",
};

export const NUVIORA_SITES: NuvioraSiteOption[] = [
  NUVIORA_NEW_SITE,
  NUVIORA_LEGACY_SITE,
];

export const DEFAULT_NUVIORA_URL = NUVIORA_NEW_SITE.baseUrl;

export function isLegacyNuvioraUrl(url?: string | null): boolean {
  return (url || "").toLowerCase().includes("nuviora.pro");
}

export function isNewNuvioraUrl(url?: string | null): boolean {
  return (url || "").toLowerCase().includes("nwai.asia");
}

export function isAnyNuvioraUrl(url?: string | null): boolean {
  const lower = (url || "").toLowerCase();
  return lower.includes("nwai.asia") || lower.includes("nuviora");
}

export function getNuvioraSiteMeta(url?: string | null): NuvioraSiteOption {
  return isLegacyNuvioraUrl(url) ? NUVIORA_LEGACY_SITE : NUVIORA_NEW_SITE;
}

export function normalizeNuvioraSiteUrl(url?: string | null): string {
  return isLegacyNuvioraUrl(url)
    ? NUVIORA_LEGACY_SITE.baseUrl
    : NUVIORA_NEW_SITE.baseUrl;
}

export function getAlternateNuvioraSite(
  url?: string | null
): NuvioraSiteOption {
  return isLegacyNuvioraUrl(url) ? NUVIORA_NEW_SITE : NUVIORA_LEGACY_SITE;
}

export interface NuvioraAutoVerifyResult {
  result: VerifyResult;
  resolvedSite: NuvioraSiteOption;
  autoSwitched: boolean;
}

/**
 * Verify a Nuviora API key against the preferred site first; if rejected,
 * automatically probe the other Nuviora site (new <-> legacy) so users never
 * get stuck pasting an old-site key into the new-site default or vice versa.
 */
export async function verifyNuvioraKeyWithAutoFallback(
  preferredBaseUrl: string,
  apiKey: string
): Promise<NuvioraAutoVerifyResult> {
  const primarySite = getNuvioraSiteMeta(preferredBaseUrl);
  const primaryRes = await verifyApiKey(primarySite.baseUrl, apiKey);
  if (primaryRes.ok) {
    return {
      result: primaryRes,
      resolvedSite: primarySite,
      autoSwitched: false,
    };
  }

  const altSite = getAlternateNuvioraSite(primarySite.baseUrl);
  try {
    const altRes = await verifyApiKey(altSite.baseUrl, apiKey);
    if (altRes.ok) {
      return {
        result: altRes,
        resolvedSite: altSite,
        autoSwitched: true,
      };
    }
  } catch {
    // Ignore secondary probe transport error; return clearer dual-site message below
  }

  return {
    result: {
      ...primaryRes,
      error:
        primaryRes.error &&
        !primaryRes.error.includes("新站") &&
        !primaryRes.error.includes("老站")
          ? `新站 (${NUVIORA_NEW_SITE.host}) 与老站 (${NUVIORA_LEGACY_SITE.host}) 均未验证通过：${primaryRes.error}`
          : primaryRes.error ||
            `新站 (${NUVIORA_NEW_SITE.host}) 与老站 (${NUVIORA_LEGACY_SITE.host}) 均未匹配到此密钥，请核对 Key 是否复制完整`,
    },
    resolvedSite: primarySite,
    autoSwitched: false,
  };
}
