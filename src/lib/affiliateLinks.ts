export interface AffiliatePartnerRule {
  domain: string;
  param: string;
  value: string;
}

export interface DefaultAffiliateStoreConfig {
  name: string;
  searchBaseUrl: string;
  queryParam: string;
}

export type RecompraSource = "manual" | "generated";

export const MAX_PURCHASE_URL_LENGTH = 2048;
export const MAX_SEARCH_TERM_LENGTH = 120;

const DEFAULT_STORE_FALLBACK: DefaultAffiliateStoreConfig = {
  name: "Amazon",
  searchBaseUrl: "https://www.amazon.com.br/s",
  queryParam: "k",
};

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
    "https://petrec-woad.vercel.app"
  ).replace(/\/+$/, "");
  return `${base}${buildRecompraPath(itemId, channel, userId)}`;
}

export function getDefaultStoreName(): string {
  return (
    process.env.NEXT_PUBLIC_DEFAULT_AFFILIATE_STORE_NAME?.trim() ||
    process.env.DEFAULT_AFFILIATE_STORE_NAME?.trim() ||
    DEFAULT_STORE_FALLBACK.name
  );
}

export function getDefaultAffiliateStoreConfig(): DefaultAffiliateStoreConfig {
  const name = getDefaultStoreName();
  const queryParam =
    process.env.DEFAULT_AFFILIATE_SEARCH_QUERY_PARAM?.trim() ||
    DEFAULT_STORE_FALLBACK.queryParam;

  const rawBaseUrl =
    process.env.DEFAULT_AFFILIATE_SEARCH_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_DEFAULT_AFFILIATE_SEARCH_BASE_URL?.trim();

  if (!rawBaseUrl) {
    return {
      name,
      searchBaseUrl: DEFAULT_STORE_FALLBACK.searchBaseUrl,
      queryParam,
    };
  }

  const validated = validatePurchaseUrl(rawBaseUrl);
  if (!validated.valid || !validated.normalized) {
    console.warn(
      `[AffiliateLinks] DEFAULT_AFFILIATE_SEARCH_BASE_URL inválido ("${rawBaseUrl}"); usando padrão ${DEFAULT_STORE_FALLBACK.searchBaseUrl}.`
    );
    return {
      name,
      searchBaseUrl: DEFAULT_STORE_FALLBACK.searchBaseUrl,
      queryParam,
    };
  }

  return {
    name,
    searchBaseUrl: validated.normalized,
    queryParam,
  };
}

export function sanitizeSearchTerm(name: string): string {
  const raw = String(name || "");
  const stripped = raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const candidate = stripped || raw.replace(/\s+/g, " ").trim();
  if (!candidate) return "";
  if (candidate.length <= MAX_SEARCH_TERM_LENGTH) return candidate;
  return candidate.slice(0, MAX_SEARCH_TERM_LENGTH).trim();
}

export function buildDefaultSearchUrl(itemName: string): {
  url: string;
  searchTerm: string;
  storeName: string;
} {
  const searchTerm = sanitizeSearchTerm(itemName);
  if (!searchTerm) {
    throw new Error("Nome do item vazio para gerar link de compra.");
  }

  const config = getDefaultAffiliateStoreConfig();
  const url = new URL(config.searchBaseUrl);
  url.searchParams.set(config.queryParam, searchTerm);

  return {
    url: url.toString(),
    searchTerm,
    storeName: config.name,
  };
}

export function getDefaultStorePreview(itemName: string): {
  storeName: string;
  searchTerm: string;
  previewUrl: string;
} | null {
  const searchTerm = sanitizeSearchTerm(itemName);
  if (!searchTerm) return null;

  const storeName = getDefaultStoreName();
  const rawBase =
    process.env.NEXT_PUBLIC_DEFAULT_AFFILIATE_SEARCH_BASE_URL?.trim() ||
    DEFAULT_STORE_FALLBACK.searchBaseUrl;
  const validated = validatePurchaseUrl(rawBase);
  const baseUrl =
    validated.valid && validated.normalized
      ? validated.normalized
      : DEFAULT_STORE_FALLBACK.searchBaseUrl;

  const url = new URL(baseUrl);
  url.searchParams.set(DEFAULT_STORE_FALLBACK.queryParam, searchTerm);

  return {
    storeName,
    searchTerm,
    previewUrl: url.toString(),
  };
}

export function resolveRecompraTarget(
  item: { name: string; purchaseUrl?: string | null },
  rulesJson = process.env.AFFILIATE_PARTNER_RULES_JSON
): {
  url: string;
  targetHost: string;
  affiliateTagApplied: boolean;
  source: RecompraSource;
  storeName?: string;
} {
  if (item.purchaseUrl && item.purchaseUrl.trim()) {
    const tagged = applyAffiliateTag(item.purchaseUrl, rulesJson);
    return {
      ...tagged,
      source: "manual",
    };
  }

  const generated = buildDefaultSearchUrl(item.name);
  const tagged = applyAffiliateTag(generated.url, rulesJson);
  return {
    ...tagged,
    source: "generated",
    storeName: generated.storeName,
  };
}
