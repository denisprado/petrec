export interface AffiliatePartnerRule {
  domain: string;
  param: string;
  value: string;
}

export const MAX_PURCHASE_URL_LENGTH = 2048;

export function validatePurchaseUrl(rawUrl?: string | null): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  if (rawUrl == null || rawUrl.trim() === "") {
    return { valid: true, normalized: undefined };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length > MAX_PURCHASE_URL_LENGTH) {
    return {
      valid: false,
      error: `O link de recompra deve ter no máximo ${MAX_PURCHASE_URL_LENGTH} caracteres.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: "Informe uma URL válida iniciada por https://.",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      valid: false,
      error: "Apenas endereços seguros iniciados por https:// são aceitos.",
    };
  }

  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    return {
      valid: false,
      error: "Informe um domínio válido no link de recompra.",
    };
  }

  return { valid: true, normalized: parsed.toString() };
}

export function parseAffiliateRules(
  rulesJson = process.env.AFFILIATE_PARTNER_RULES_JSON
): AffiliatePartnerRule[] {
  if (!rulesJson || !rulesJson.trim()) return [];
  try {
    const parsed = JSON.parse(rulesJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (r): r is AffiliatePartnerRule =>
          Boolean(r) &&
          typeof r.domain === "string" &&
          typeof r.param === "string" &&
          typeof r.value === "string" &&
          r.domain.trim().length > 0 &&
          r.param.trim().length > 0 &&
          r.value.trim().length > 0
      )
      .map((r) => ({
        domain: r.domain.trim().toLowerCase(),
        param: r.param.trim(),
        value: r.value.trim(),
      }));
  } catch {
    return [];
  }
}

export function applyAffiliateTag(
  rawUrl: string,
  rulesJson = process.env.AFFILIATE_PARTNER_RULES_JSON
): {
  url: string;
  targetHost: string;
  affiliateTagApplied: boolean;
} {
  const validated = validatePurchaseUrl(rawUrl);
  if (!validated.valid || !validated.normalized) {
    throw new Error(validated.error || "URL de destino inválida.");
  }

  const parsed = new URL(validated.normalized);
  const host = parsed.hostname.toLowerCase();
  const rules = parseAffiliateRules(rulesJson);

  const matchedRule = rules.find(
    (rule) => host === rule.domain || host.endsWith(`.${rule.domain}`)
  );

  if (matchedRule) {
    parsed.searchParams.set(matchedRule.param, matchedRule.value);
    return {
      url: parsed.toString(),
      targetHost: host,
      affiliateTagApplied: true,
    };
  }

  return {
    url: parsed.toString(),
    targetHost: host,
    affiliateTagApplied: false,
  };
}

export function buildRecompraPath(
  itemId: string,
  channel: "web" | "whatsapp" = "web",
  userId?: string
): string {
  const params = new URLSearchParams({ channel });
  if (userId) params.set("uid", userId);
  return `/api/recompra/${encodeURIComponent(itemId)}?${params.toString()}`;
}

export function buildAbsoluteRecompraUrl(
  itemId: string,
  channel: "web" | "whatsapp" = "whatsapp",
  userId?: string
): string {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_HOST_URL ||
    "https://petrec.vercel.app"
  ).replace(/\/+$/, "");
  return `${base}${buildRecompraPath(itemId, channel, userId)}`;
}
