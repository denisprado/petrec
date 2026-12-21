import { ConvexHttpClient } from "convex/browser";
import { GoogleGenAI } from "@google/genai";
import { addDays, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { api } from "../../convex/_generated/api";
import { calculateStockForecast, StockCalculationResult } from "./stockCalculation";
import {
  ALL_NOTIFICATION_CATEGORY_KEYS,
  formatNotificationPreferencesSummary,
  getCategoryMeta,
  NotificationCategory,
  NotificationPreferences,
  parseNotificationCategoriesFromText,
  resolveNotificationPreferences,
} from "./notificationPreferences";
import {
  buildHealthSummaryResult,
  buildInventoryStatusResult,
  buildTodayOverview,
  PETREC_TOOL_KIND_MAP,
  PetRecToolExecutionResult,
  toGeminiFunctionTools,
} from "./petrecTools";

export const AI_TEXT_MODEL_NAME =
  process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
export const AI_MULTIMODAL_MODEL_NAME =
  process.env.GEMINI_MULTIMODAL_MODEL || AI_TEXT_MODEL_NAME;
export const AI_MODEL_NAME = AI_TEXT_MODEL_NAME;

export interface ConversationHistoryTurn {
  role: "user" | "assistant";
  content: string;
  timestamp?: number;
}

export interface AiTelemetry {
  aiEngine: "gemini" | "shortcut" | "nlu_fallback" | "fallback";
  aiModel?: string;
  toolsCalled?: string[];
  aiLatencyMs?: number;
  aiError?: string;
}

export interface InteractionsClientLike {
  interactions: {
    create: (params: any) => Promise<any>;
  };
}

export interface InventoryWithForecast {
  _id: any;
  name: string;
  category: string;
  unit: string;
  currentQuantity: number;
  dailyConsumption: number;
  purchaseLeadTimeDays: number;
  status: string;
  medicationId?: any;
  forecast: StockCalculationResult;
}

export interface PetContextSnapshot {
  pet: any;
  allPets: any[];
  inventory: InventoryWithForecast[];
  administrationsToday: any[];
  medications: any[];
  health: {
    weights: any[];
    vaccines: any[];
    appointments: any[];
    clinicalNotes: any[];
  };
  shoppingList: any[];
}

export interface AiAssistantResult {
  handled: boolean;
  replyText: string;
  actionTaken?: string;
  nextState: string;
  pendingActionPayload?: string;
  newActivePetId?: string;
  usedGemini: boolean;
  telemetry?: AiTelemetry;
}

interface PendingMedCandidate {
  id: string;
  name: string;
  time: string;
  status: string;
  quantity: number;
}

function normalizeText(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\burso\s+desoxicolico\b/g, "ursodesoxicolico")
    .replace(/\bcondro\s+plex\b/g, "condroplex")
    .trim();
}

function normalizeUnit(unit?: string): string {
  const u = normalizeText(unit || "");
  if (u === "kg" || u === "kilo" || u === "kilos" || u === "quilo" || u === "quilos") {
    return "kg";
  }
  if (u === "g" || u === "gr" || u === "grama" || u === "gramas") {
    return "g";
  }
  if (u.startsWith("comprimido") || u === "cp" || u === "cps" || u === "comp") {
    return "comprimidos";
  }
  if (u.startsWith("capsula") || u === "caps") {
    return "cápsulas";
  }
  if (u.startsWith("gota")) {
    return "gotas";
  }
  if (u === "ml" || u === "mililitro" || u === "mililitros") {
    return "ml";
  }
  if (u === "un" || u === "unid" || u.startsWith("unidade")) {
    return "unidades";
  }
  return u || "unidades";
}

function convertQuantityForTargetUnit(
  quantity: number,
  spokenUnit: string | undefined,
  targetUnit: string
): number {
  const from = normalizeUnit(spokenUnit);
  const to = normalizeUnit(targetUnit);

  if (from === "kg" && to === "g") {
    return Math.round(quantity * 1000);
  }
  if (from === "g" && to === "kg") {
    return Number((quantity / 1000).toFixed(3));
  }
  return quantity;
}

function extractScheduledTime(scheduledAt: string): string {
  const match = (scheduledAt || "").match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  try {
    return format(new Date(scheduledAt), "HH:mm");
  } catch {
    return "--:--";
  }
}

export interface PendingItemCandidate {
  id: string;
  name: string;
  unit: string;
  currentQuantity: number;
}

function stripDosageAndParens(raw: string): string {
  return normalizeText(raw)
    .replace(/\([^)]*\)/g, " ")
    .replace(
      /\b\d+(?:[.,]\d+)?\s*(?:mg\/ml|mcg\/ml|mg|mcg|g|kg|ml|ui|un|unidades?|comprimidos?|capsulas?|doses?)\b/g,
      " "
    )
    .replace(/\s{2,}/g, " ")
    .trim();
}

function hasWordInNormalizedText(normText: string, phrase: string): boolean {
  if (!phrase || phrase.length < 2) return false;
  const rx = new RegExp(`(?:^|\\b|\\s)${escapeRegex(phrase)}(?:$|\\b|\\s)`, "i");
  return rx.test(normText);
}

const INVENTORY_STOPWORDS = new Set([
  "de",
  "da",
  "do",
  "dos",
  "das",
  "um",
  "uma",
  "o",
  "a",
  "os",
  "as",
  "saco",
  "pacote",
  "caixa",
  "cartela",
  "frasco",
  "balde",
  "pote",
  "racao",
  "comida",
  "remedio",
  "medicamento",
  "comprimido",
  "comprimidos",
  "capsula",
  "capsulas",
  "estoque",
  "atual",
  "saldo",
  "qual",
  "quanto",
  "quantos",
  "para",
  "com",
  "sobre",
  "ainda",
  "tem",
]);

const MEDICATION_SYNONYM_GROUPS: string[][] = [
  [
    "syntroid",
    "synthroid",
    "levotiroxina",
    "levotiroxina sodica",
    "puran",
    "euthyrox",
  ],
  ["ursacol", "ursodesoxicolico", "acido ursodesoxicolico"],
  ["retemic", "retenic", "oxibutinina"],
  ["pressat", "anlodipino", "norvasc"],
  ["sepurim", "sepurin", "metenamina"],
  ["gaviz", "omeprazol"],
  ["cerenia", "maropitant"],
  ["lasix", "furosemida"],
  ["vetmedin", "pimobendan"],
  ["fortekor", "benazepril", "lotensin"],
  ["prediderm", "meticorten", "prednisolona", "prednisona"],
];

function getMedicationSynonyms(normText: string): string[] {
  const synonyms = new Set<string>();
  for (const group of MEDICATION_SYNONYM_GROUPS) {
    if (group.some((term) => hasWordInNormalizedText(normText, term))) {
      for (const term of group) {
        synonyms.add(term);
      }
    }
  }
  return Array.from(synonyms);
}

function extractNormalizedDosages(text: string): string[] {
  const norm = (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/,/g, ".");
  const matches = norm.match(
    /\b\d+(?:\.\d+)?\s*(?:mg\/ml|mcg\/ml|mg|mcg|ui)\b/g
  );
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, ""))));
}

function scoreInventoryCandidateMatch(
  item: InventoryWithForecast,
  rawQuery: string,
  medications?: any[]
): {
  score: number;
  dosageMatched: boolean;
  dosageConflict: boolean;
} {
  const normQuery = normalizeText(rawQuery);
  const baseQuery = stripDosageAndParens(rawQuery);
  if (!normQuery) {
    return { score: 0, dosageMatched: false, dosageConflict: false };
  }

  const linkedMed = medications?.find(
    (m: any) => String(m._id) === String(item.medicationId)
  );
  const fullName = normalizeText(item.name);
  const baseName = stripDosageAndParens(item.name);
  const activeIng = normalizeText(linkedMed?.activeIngredient || "");

  let score = 0;

  if (
    fullName === normQuery ||
    (baseName &&
      (baseName === normQuery || (baseQuery && baseName === baseQuery)))
  ) {
    score = 100;
  } else if (
    (fullName.length >= 3 && hasWordInNormalizedText(normQuery, fullName)) ||
    (baseName.length >= 3 && hasWordInNormalizedText(normQuery, baseName)) ||
    (baseQuery.length >= 3 &&
      baseName.length >= 3 &&
      (fullName.includes(baseQuery) || baseQuery.includes(baseName)))
  ) {
    score = 90;
  } else {
    const itemTokens = baseName
      .split(/[\s,.-]+/)
      .filter((t) => t.length >= 4 && !INVENTORY_STOPWORDS.has(t));
    if (itemTokens.some((tok) => hasWordInNormalizedText(normQuery, tok))) {
      score = 75;
    }
  }

  if (score === 0) {
    const querySynonyms = getMedicationSynonyms(normQuery);
    if (
      querySynonyms.length > 0 &&
      querySynonyms.some(
        (syn) =>
          hasWordInNormalizedText(fullName, syn) ||
          hasWordInNormalizedText(baseName, syn) ||
          (activeIng && hasWordInNormalizedText(activeIng, syn))
      )
    ) {
      score = 85;
    } else if (
      activeIng.length >= 4 &&
      hasWordInNormalizedText(normQuery, activeIng)
    ) {
      score = 85;
    }
  }

  if (score === 0) {
    return { score: 0, dosageMatched: false, dosageConflict: false };
  }

  const queryDosages = extractNormalizedDosages(rawQuery);
  const itemDosages = extractNormalizedDosages(
    `${item.name} ${linkedMed?.dosage || ""}`
  );

  let dosageMatched = false;
  let dosageConflict = false;

  if (queryDosages.length > 0 && itemDosages.length > 0) {
    if (queryDosages.some((d) => itemDosages.includes(d))) {
      dosageMatched = true;
      score += 60;
    } else {
      dosageConflict = true;
      score -= 60;
    }
  }

  return { score, dosageMatched, dosageConflict };
}

export function findInventoryMatchesInMessage(
  messageText: string,
  snapshot: PetContextSnapshot
): InventoryWithForecast[] {
  const normMsg = normalizeText(messageText);
  if (!normMsg || !snapshot.inventory.length) return [];

  const scored = snapshot.inventory
    .map((item) => ({
      item,
      ...scoreInventoryCandidateMatch(item, messageText, snapshot.medications),
    }))
    .filter((entry) => entry.score > 0 && !entry.dosageConflict)
    .sort((a, b) => b.score - a.score);

  if (scored.some((s) => s.dosageMatched)) {
    return scored.filter((s) => s.dosageMatched).map((s) => s.item);
  }

  return scored.map((s) => s.item);
}

function parseSpokenCount(raw: string): number {
  const norm = normalizeText(raw);
  const wordMap: Record<string, number> = {
    um: 1,
    uma: 1,
    dois: 2,
    duas: 2,
    tres: 3,
    quatro: 4,
    cinco: 5,
    seis: 6,
    sete: 7,
    oito: 8,
    nove: 9,
    dez: 10,
    meio: 0.5,
    meia: 0.5,
  };
  if (norm in wordMap) return wordMap[norm];
  return parseFloat(norm.replace(",", "."));
}

export interface ExtractedStockQuantity {
  quantity: number;
  unit?: string;
  packageCount?: number;
  perPackageQuantity?: number;
}

function extractStockQuantityAndUnit(
  cleanText: string
): ExtractedStockQuantity | null {
  const sanitized = normalizeText(cleanText)
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:mg\/ml|mcg\/ml|mg|mcg|ui)\b/gi, " ")
    .replace(/r\$\s*\d+(?:[.,]\d{1,2})?/gi, " ")
    .replace(/\b\d+(?:[.,]\d{1,2})?\s*reais\b/gi, " ")
    .replace(
      /\bpor\s+\d+(?:[.,]\d{1,2})?(?!\s*(?:kg|kilos?|quilos?|g|gr|gramas?|comprimidos?|cp|cps|comp|capsulas?|caps|doses?|gotas?|ml|unidades?|unid|un|dias?|caixas?|cartelas?|pacotes?|frascos?|sacos?))\b/gi,
      " "
    );

  const unitPattern =
    "kg|kilos?|quilos?|g|gr|gramas?|comprimidos?|cp|cps|comp|capsulas?|caps|doses?|gotas?|ml|unidades?|unid|un";

  // 1. Multiplicação de embalagens ("1 caixa com 30 comprimidos", "3 caixas de syntroid com 30 comprimidos cada", "2 pacotes de 15kg")
  const pkgMultiplierMatch = sanitized.match(
    new RegExp(
      `\\b(\\d+(?:[.,]\\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\\s*(?:caixas?|cx|cartelas?|blisters?|frascos?|pacotes?|potes?|sacos?|vidros?|tubos?)\\b[\\s\\S]*?\\b(?:com|de|contendo|c\\/)\\s*(\\d+(?:[.,]\\d+)?)\\s*(${unitPattern})\\b`,
      "i"
    )
  );
  if (pkgMultiplierMatch) {
    const pkgCount = parseSpokenCount(pkgMultiplierMatch[1]);
    const perPkg = parseFloat(pkgMultiplierMatch[2].replace(",", "."));
    if (!isNaN(pkgCount) && !isNaN(perPkg) && pkgCount > 0 && perPkg > 0) {
      return {
        quantity: Number((pkgCount * perPkg).toFixed(4)),
        unit: normalizeUnit(pkgMultiplierMatch[3]),
        packageCount: pkgCount,
        perPackageQuantity: perPkg,
      };
    }
  }

  // 1b. Multiplicação explícita ("3x30 comprimidos", "3 x 30 un")
  const explicitMultMatch = sanitized.match(
    new RegExp(
      `\\b(\\d+(?:[.,]\\d+)?)\\s*[x*]\\s*(\\d+(?:[.,]\\d+)?)\\s*(${unitPattern})\\b`,
      "i"
    )
  );
  if (explicitMultMatch) {
    const a = parseFloat(explicitMultMatch[1].replace(",", "."));
    const b = parseFloat(explicitMultMatch[2].replace(",", "."));
    if (!isNaN(a) && !isNaN(b) && a > 0 && b > 0) {
      return {
        quantity: Number((a * b).toFixed(4)),
        unit: normalizeUnit(explicitMultMatch[3]),
        packageCount: a,
        perPackageQuantity: b,
      };
    }
  }

  // 2. Número acompanhado OBRIGATORIAMENTE de unidade de estoque válida (prioriza "30 comprimidos" sobre números soltos como "1 caixa")
  const preferredWithUnitMatch = sanitized.match(
    new RegExp(
      `(?:para|como|em|:\\s*|=\\s*|\\be\\s+|\\bsao\\s+|\\btem\\s+|\\brestam\\s+|\\bsobr(?:ou|aram)\\s+|\\bsaldo(?:\\s+atual)?(?:\\s+de)?\\s+|\\bestoque(?:\\s+atual|\\s+inicial)?(?:\\s+de)?\\s+|compr(?:ei|amos)\\s+(?:mais\\s+)?|cheg(?:ou|aram)\\s+|adicionei\\s+|repus\\s+|\\bcom\\s+)\\s*(\\d+(?:[.,]\\d+)?)\\s*(${unitPattern})\\b`,
      "i"
    )
  );
  if (preferredWithUnitMatch) {
    const quantity = parseFloat(preferredWithUnitMatch[1].replace(",", "."));
    if (!isNaN(quantity)) {
      return { quantity, unit: normalizeUnit(preferredWithUnitMatch[2]) };
    }
  }

  const anyWithUnitMatch = sanitized.match(
    new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(${unitPattern})\\b`, "i")
  );
  if (anyWithUnitMatch) {
    const quantity = parseFloat(anyWithUnitMatch[1].replace(",", "."));
    if (!isNaN(quantity)) {
      return { quantity, unit: normalizeUnit(anyWithUnitMatch[2]) };
    }
  }

  // 3. Embalagem sem quantidade interna ("comprei 2 caixas de bravecto")
  const pkgOnlyMatch = sanitized.match(
    /\b(\d+(?:[.,]\d+)?|um|uma|dois|duas|tres|quatro|cinco)\s*(caixas?|cx|cartelas?|blisters?|frascos?|pacotes?|potes?|sacos?)\b/i
  );
  if (pkgOnlyMatch) {
    const pkgCount = parseSpokenCount(pkgOnlyMatch[1]);
    if (!isNaN(pkgCount) && pkgCount > 0) {
      return { quantity: pkgCount, unit: "unidades" };
    }
  }

  // 4. Fallback: número sem unidade após verbo/preposição ("atualiza o estoque de bezafibrato para 4")
  const unitlessPreferredMatch = sanitized.match(
    /(?:para|como|em|:\s*|=\s*|\be\s+|\bsao\s+|\btem\s+|\brestam\s+|\bsobr(?:ou|aram)\s+|compr(?:ei|amos)\s+(?:mais\s+)?|cheg(?:ou|aram)\s+|adicionei\s+|repus\s+)\s*(\d+(?:[.,]\d+)?)\b/i
  );
  const fallbackMatch =
    unitlessPreferredMatch || sanitized.match(/(\d+(?:[.,]\d+)?)\b/i);
  if (!fallbackMatch) return null;
  const quantity = parseFloat(fallbackMatch[1].replace(",", "."));
  if (isNaN(quantity)) return null;
  return { quantity, unit: undefined };
}

function formatInventoryItemDetail(
  item: InventoryWithForecast,
  petName: string
): string {
  const fc = item.forecast;
  const daysStr =
    fc.daysRemaining === Infinity
      ? "sob demanda"
      : `${Math.round(fc.daysRemaining)} dia(s)`;
  const endDateStr = fc.estimatedEndDate
    ? format(fc.estimatedEndDate, "dd/MM/yyyy", { locale: ptBR })
    : "não calculada";
  const icon =
    item.category === "racao" ? "🥣" : item.category === "medicamento" ? "💊" : "📦";

  return (
    `${icon} *Estoque de ${item.name} — ${petName}*\n\n` +
    `• Saldo atual: *${item.currentQuantity} ${item.unit}*\n` +
    `• Consumo diário: *${item.dailyConsumption} ${item.unit}/dia*\n` +
    `• Duração estimada: *${daysStr}*${
      fc.estimatedEndDate ? ` (término em *${endDateStr}*)` : ""
    }\n` +
    `• Comprar até: *${fc.comprarAteLabel}* • Status: *${fc.status}*\n\n` +
    `💡 _Para interagir, você pode enviar:_\n` +
    `• _"Comprei 30 ${item.unit} de ${item.name}"_\n` +
    `• _"Atualiza o estoque de ${item.name} para 20 ${item.unit}"_`
  );
}

function findMatchingInventoryCandidates(
  inventory: InventoryWithForecast[],
  itemName?: string,
  preferredCategory?: string,
  medications?: any[]
): InventoryWithForecast[] {
  if (!inventory.length) return [];

  if (itemName) {
    const cleanTarget = normalizeText(itemName);

    // Se o usuário citou termo genérico de ração/comida e existem várias rações, retornar todas para desambiguação
    if (
      cleanTarget === "racao" ||
      cleanTarget === "comida" ||
      cleanTarget === "alimento"
    ) {
      const racoes = inventory.filter((i) => i.category === "racao");
      if (racoes.length > 0) return racoes;
    }

    const scored = inventory
      .map((item) => ({
        item,
        ...scoreInventoryCandidateMatch(item, itemName, medications),
      }))
      .filter((entry) => entry.score > 0 && !entry.dosageConflict)
      .sort((a, b) => b.score - a.score);

    if (scored.length > 0) {
      if (scored.some((s) => s.dosageMatched)) {
        return scored.filter((s) => s.dosageMatched).map((s) => s.item);
      }
      const topScore = scored[0].score;
      if (topScore >= 95) {
        return scored.filter((s) => s.score === topScore).map((s) => s.item);
      }
      return scored.map((s) => s.item);
    }

    if (cleanTarget.includes("racao") || cleanTarget.includes("comida")) {
      const racoes = inventory.filter((i) => i.category === "racao");
      if (racoes.length > 0) return racoes;
    }
  }

  if (preferredCategory) {
    const byCat = inventory.filter((i) => i.category === preferredCategory);
    if (byCat.length > 0) return byCat;
  }

  return [];
}

function findMatchingInventoryItem(
  inventory: InventoryWithForecast[],
  itemName?: string,
  preferredCategory?: string
): InventoryWithForecast | undefined {
  return findMatchingInventoryCandidates(inventory, itemName, preferredCategory)[0];
}

function normalizeMedicationTimes(rawTimes?: string[], frequencyHint?: string): string[] {
  const valid: string[] = [];
  if (Array.isArray(rawTimes)) {
    for (const t of rawTimes) {
      const m = String(t).match(/(\d{1,2})(?:[:h](\d{2}))?/);
      if (m) {
        const hh = Math.min(23, parseInt(m[1], 10)).toString().padStart(2, "0");
        const mm = (m[2] || "00").padStart(2, "0");
        const formatted = `${hh}:${mm}`;
        if (!valid.includes(formatted)) valid.push(formatted);
      }
    }
  }
  if (valid.length > 0) return valid;

  const hint = normalizeText(frequencyHint || "");
  if (hint.includes("12 em 12") || hint.includes("2x") || hint.includes("duas vezes")) {
    return ["08:00", "20:00"];
  }
  if (hint.includes("8 em 8") || hint.includes("3x") || hint.includes("tres vezes")) {
    return ["08:00", "16:00", "23:59"];
  }
  if (hint.includes("6 em 6") || hint.includes("4x") || hint.includes("quatro vezes")) {
    return ["06:00", "12:00", "18:00", "23:59"];
  }
  return ["08:00"];
}

function parseBrOrIsoDateToIso(raw: string): string | undefined {
  const iso = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const br = raw.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/);
  if (br) {
    const d = br[1].padStart(2, "0");
    const m = br[2].padStart(2, "0");
    const y = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${y}-${m}-${d}`;
  }
  return undefined;
}

function parseVaccineFromText(messageText: string): {
  vaccineName: string;
  applicationDate: string;
  nextDueDate?: string;
  batch?: string;
  veterinarian?: string;
  notes?: string;
} | null {
  const clean = normalizeText(messageText);
  const isVaccineIntent =
    clean.includes("vacina") ||
    clean.includes("vacinei") ||
    clean.includes("antirrabica") ||
    clean.includes("v10") ||
    clean.includes("v8") ||
    clean.includes("v5") ||
    clean.includes("v4") ||
    clean.includes("v3") ||
    clean.includes("giardia") ||
    clean.includes("gripe") ||
    clean.includes("leishmaniose") ||
    clean.includes("carteira de vacinacao") ||
    ((clean.includes("tomou") || clean.includes("apliquei") || clean.includes("aplicou")) &&
      (clean.includes("vermifugo") || clean.includes("antipulgas") || clean.includes("rabica")));

  if (
    !isVaccineIntent ||
    /\b(?:agend(?:a|e|ar)|marc(?:a|e|ar)|exclu(?:i|a|ir)|apag(?:a|ue|ar)|delet(?:a|e|ar)|remov(?:a|e|er)|cancel(?:a|e|ar)|edit(?:a|e|ar)|alter(?:a|e|ar))\b/.test(
      clean
    )
  ) {
    return null;
  }

  let vaccineName = "Vacina";
  const knownPatterns: Array<[RegExp, string]> = [
    [/\bv10\b/i, "Vacina V10 (Polivalente)"],
    [/\bv8\b/i, "Vacina V8 (Polivalente)"],
    [/\bv5\b/i, "Vacina V5 (Felina)"],
    [/\bv4\b/i, "Vacina V4 (Quádrupla Felina)"],
    [/\bv3\b/i, "Vacina V3"],
    [/anti[-\s]?rr?[aá]bica|raiva/i, "Vacina Antirrábica"],
    [/gi[aá]rdia/i, "Vacina Giárdia"],
    [/gripe|tosse dos canis|bronchiguard/i, "Vacina Gripe Canina"],
    [/leishmaniose|leish/i, "Vacina Leishmaniose"],
    [/verm[ií]fugo/i, "Vermífugo"],
    [/antipulgas?|bravecto|simparic|nexgard/i, "Antipulgas / Ectoparasiticida"],
  ];

  for (const [rx, label] of knownPatterns) {
    if (rx.test(messageText)) {
      vaccineName = label;
      break;
    }
  }

  if (vaccineName === "Vacina") {
    const nameMatch = messageText.match(/vacina(?:ção)?\s+(?:de\s+|contra\s+)?([A-Za-zÀ-ú0-9\s-]{2,28}?)(?=,|\.|hoje|lote|refor|em\s+\d|$)/i);
    if (nameMatch && nameMatch[1]?.trim()) {
      vaccineName = `Vacina ${nameMatch[1].trim()}`;
    }
  }

  const today = new Date();
  const applicationDate = format(today, "yyyy-MM-dd");

  let nextDueDate: string | undefined;
  const yearMatch = clean.match(/(?:reforco|proximo|proxima|vencimento|revacinacao).*?(\d+)\s*anos?/);
  const monthMatch = clean.match(/(?:reforco|proximo|proxima|vencimento|revacinacao).*?(\d+)\s*mes(?:es)?/);
  const dayMatch = clean.match(/(?:reforco|proximo|proxima|vencimento|revacinacao).*?(\d+)\s*dias?/);
  const explicitDateAfterReforco = messageText.match(/(?:refor[çc]o|pr[oó]xim[oa]|vencimento).*?(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/i);

  if (explicitDateAfterReforco) {
    nextDueDate = parseBrOrIsoDateToIso(explicitDateAfterReforco[1]);
  } else if (yearMatch) {
    nextDueDate = format(addDays(today, parseInt(yearMatch[1], 10) * 365), "yyyy-MM-dd");
  } else if (monthMatch) {
    nextDueDate = format(addDays(today, parseInt(monthMatch[1], 10) * 30), "yyyy-MM-dd");
  } else if (dayMatch) {
    nextDueDate = format(addDays(today, parseInt(dayMatch[1], 10)), "yyyy-MM-dd");
  }

  const batchMatch = messageText.match(/\blote\s*[:#-]?\s*([A-Za-z0-9._-]+)/i);
  const vetMatch = messageText.match(/\b(?:dr\.?|dra\.?|vet\.?|veterin[aá]ri[oa])\s+([A-Za-zÀ-ú\s]{2,25}?)(?=,|\.|$)/i);

  return {
    vaccineName,
    applicationDate,
    nextDueDate,
    batch: batchMatch ? batchMatch[1].trim() : undefined,
    veterinarian: vetMatch ? vetMatch[1].trim() : undefined,
    notes: `Registrado via WhatsApp: "${messageText.trim()}"`,
  };
}

export interface ParsedMedicationInput {
  name: string;
  dosage?: string;
  unit?: string;
  times: string[];
  quantityPerAdministration: number;
  initialStockQuantity: number;
  veterinarian?: string;
  instructions?: string;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripPetReferences(text: string, petNames: string[] = []): string {
  let result = text.trim();
  const sortedPets = [...petNames]
    .filter((p) => p && p.trim().length > 0)
    .sort((a, b) => b.length - a.length);

  for (const pet of sortedPets) {
    const escaped = escapeRegex(pet.trim());
    result = result
      .replace(new RegExp(`^(?:o|a|para\\s+o|para\\s+a|pro|pra)?\\s*${escaped}\\s*[,:-]?\\s*`, "i"), "")
      .replace(new RegExp(`\\s*(?:para\\s+o|para\\s+a|pro|pra|no|na|do|da)\\s+${escaped}\\b.*$`, "i"), "")
      .trim();
  }
  return result;
}

function extractTimesAndFrequency(text: string): { times: string[]; hasExplicitHint: boolean } {
  const explicitTimes: string[] = [];
  const clean = normalizeText(text);
  const timeRegex = /(?<!em\s)(?<!cada\s)\b(\d{1,2})\s*(?:h\b|:(\d{2}))/gi;
  let tm: RegExpExecArray | null;
  while ((tm = timeRegex.exec(text)) !== null) {
    const h = parseInt(tm[1], 10);
    const min = tm[2] || "00";
    if (h >= 0 && h <= 23) {
      const hh = h.toString().padStart(2, "0");
      const slot = `${hh}:${min}`;
      if (!explicitTimes.includes(slot)) explicitTimes.push(slot);
    }
  }

  if (explicitTimes.length === 0) {
    if (clean.includes("de manha") && clean.includes("a noite")) {
      return { times: ["08:00", "20:00"], hasExplicitHint: true };
    }
    if (clean.includes("a noite") || clean.includes("de noite") || clean.includes("antes de dormir")) {
      return { times: ["20:00"], hasExplicitHint: true };
    }
    if (clean.includes("de tarde") || clean.includes("a tarde")) {
      return { times: ["14:00"], hasExplicitHint: true };
    }
  }

  const hasFreqHint =
    explicitTimes.length > 0 ||
    clean.includes("12 em 12") ||
    clean.includes("12/12") ||
    clean.includes("8 em 8") ||
    clean.includes("8/8") ||
    clean.includes("6 em 6") ||
    clean.includes("6/6") ||
    clean.includes("2x") ||
    clean.includes("duas vezes") ||
    clean.includes("3x") ||
    clean.includes("tres vezes") ||
    clean.includes("4x") ||
    clean.includes("quatro vezes");

  const normalizedHint = clean.replace(/\b12\/12h?\b/g, "12 em 12h").replace(/\b8\/8h?\b/g, "8 em 8h").replace(/\b6\/6h?\b/g, "6 em 6h");
  return {
    times: normalizeMedicationTimes(explicitTimes, normalizedHint),
    hasExplicitHint: hasFreqHint,
  };
}

function isScheduleOrModifierOnlyFragment(fragment: string): boolean {
  const clean = normalizeText(fragment)
    .replace(/\b(?:comprei|caixa\s+com|frasco\s+com|com|estoque\s+de)\s*\d+(?:[.,]\d+)?\s*(?:comprimidos?|capsulas?|doses?|gotas?|ml|unidades?)\b/gi, "")
    .replace(/\b(?:de|a\s+cada|cada)?\s*\d{1,2}(?:\/\d{1,2}|\s+em\s+\d{1,2})\s*h?(?:oras)?\b/gi, "")
    .replace(/\b(?:as|a|das|de|por|ao|no|na)?\s*\d{1,2}\s*(?:h\b|hs\b|horas\b|:\d{2})/gi, "")
    .replace(/\b(?:1x|2x|3x|4x|uma\s+vez|duas\s+vezes|tres\s+vezes|ao\s+dia|por\s+dia|todo\s+dia|diariamente|de\s+manha|pela\s+manha|a\s+tarde|de\s+tarde|a\s+noite|de\s+noite|antes\s+de\s+dormir|jejum|com\s+comida|apos\s+comer|meio|metade)\b/gi, "")
    .replace(/[^a-z]/g, "")
    .trim();
  return clean.length < 2;
}

function parseMedicationsFromText(
  messageText: string,
  petNames: string[] = []
): ParsedMedicationInput[] {
  const clean = normalizeText(messageText);

  // Ignorar perguntas e exceções/negações ("não toma", "não dei", "cuspiu", "pulei")
  if (
    clean.includes("?") ||
    /\b(?:nao|nunca|deixou\s+de|parou\s+de|pulei|esqueci|cuspiu|vomitou)\b/.test(clean)
  ) {
    return [];
  }

  const isPetRegistrationText =
    (/\b(?:novo\s+pet|nova\s+pet|pet\s+chamad[oa]|de\s+estimacao|adotei|resgatei)\b/.test(clean) ||
      /\b(?:cadastre|cadastra|cadastrar|adiciona|adicionar)\s+(?:o\s+|a\s+|um\s+|uma\s+)?(?:meu\s+|minha\s+)?(?:pet|animal|bich[oa]|bichinh[oa]|mascote)\b/.test(
        clean
      )) &&
    !clean.includes("remedio") &&
    !clean.includes("medicamento");

  if (isPetRegistrationText) {
    return [];
  }

  const hasFormalMedTrigger =
    clean.includes("receitou") ||
    clean.includes("prescreveu") ||
    clean.includes("prescricao") ||
    clean.startsWith("receita") ||
    clean.includes("novo remedio") ||
    clean.includes("novo medicamento") ||
    clean.includes("iniciar tratamento") ||
    clean.includes("comecar tratamento") ||
    /\b(?:cadastre|cadastra|cadastrar|adiciona|adicionar|registre|registra|registrar|inclui|inclua|incluir)\s+(?:o\s+|a\s+|os\s+|as\s+)?(?:remedios?|medicamentos?|suplementos?|tratamentos?)\b/.test(
      clean
    );

  const hasDosageOrMedUnit =
    /\b\d+(?:[.,]\d+)?\s*(?:mg\/ml|mcg\/ml|mg|ml|mcg|ui)\b/.test(clean) ||
    /\b(?:remedio|medicamento|suplemento|comprimidos?|cp|cps|capsulas?|gotas?|colirio|pomada|doses?|unidades?|un)\b/.test(
      clean
    );

  const isRoutineVerbWithMed =
    /\b(?:toma|tomando|tomar|faz\s+uso\s+de|usa|usando|cadastre|cadastra|cadastrar|registre|registra|registrar)\b/.test(
      clean
    ) &&
    hasDosageOrMedUnit &&
    !clean.includes("vacina") &&
    !clean.includes("antirrabica") &&
    !clean.includes("vermifugo") &&
    !clean.includes("antipulgas");

  if (!hasFormalMedTrigger && !isRoutineVerbWithMed) {
    return [];
  }

  // Extrair corpo após o verbo/gatilho principal
  let body = messageText.trim();
  const triggerRegex =
    /(?:receitou|prescreveu|prescri[çc][ãa]o\s*:?|receita\s*:?|novos?\s+rem[eé]dios?\s*:?|novos?\s+medicamentos?\s*:?|iniciar\s+tratamento\s+com|come[çc]ar\s+tratamento\s+com|(?:cadastre|cadastrar|registre|registrar)(?:\s+os?|\s+as?)?(?:\s+rem[eé]dios?|\s+medicamentos?|\s+suplementos?)?|faz\s+uso\s+de|est[aá]\s+tomando|come[çc]ou\s+a\s+tomar|toma(?:\s+atualmente|\s+todo\s+dia|\s+diariamente)?|tomando|usa(?:\s+atualmente)?)\s+(?:o\s+|a\s+|os\s+|as\s+)?(.+)$/i;
  const triggerMatch = body.match(triggerRegex);
  if (triggerMatch?.[1]) {
    body = triggerMatch[1].trim();
  }

  body = stripPetReferences(body, petNames);

  const vetMatch = messageText.match(
    /\b(?:dr\.?|dra\.?|vet\.?|veterin[aá]ri[oa])\s+([A-Za-zÀ-ú\s]{2,25}?)(?=,|\.|$)/i
  );
  if (vetMatch) {
    body = body.replace(vetMatch[0], "").trim();
  }

  const globalStockMatch = clean.match(
    /(?:comprei|caixa\s+com|frasco\s+com|saldo(?:\s+atual)?(?:\s+de)?|estoque(?:\s+atual|\s+inicial)?(?:\s+de)?|com)\s*(\d+(?:[.,]\d+)?)\s*(comprimidos?|cp|cps|capsulas?|doses?|gotas?|ml|unidades?|unid|un)\b/
  );
  const globalTimesInfo = extractTimesAndFrequency(messageText);

  // Separar múltiplos medicamentos por " e ", vírgula (fora de decimais como 5,4mg), ";" ou quebra de linha
  const rawParts = body
    .split(/\s+e\s+(?!(?:ele|ela)\s+toma\b)|(?<!\d)\s*,\s*(?!\d)|\s*;\s*|\s*\n+\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const mergedParts: string[] = [];
  for (const part of rawParts) {
    if (mergedParts.length > 0 && isScheduleOrModifierOnlyFragment(part)) {
      mergedParts[mergedParts.length - 1] = `${mergedParts[mergedParts.length - 1]} e ${part}`;
    } else {
      mergedParts.push(part);
    }
  }

  const parsedResults: ParsedMedicationInput[] = [];

  for (const part of mergedParts) {
    const cleanPart = normalizeText(part);
    const dosageMatch = part.match(
      /(\d+(?:[.,]\d+)?\s*(?:mg\/ml|mcg\/ml|mg|ml|mcg|ui))/i
    );
    const dosage = dosageMatch ? dosageMatch[1].replace(/\s+/g, "") : undefined;

    let medName = part
      .replace(/^(?:o|a|os|as|um|uma|comprimido\s+de|remedio\s+|medicamento\s+|suplemento\s+)\s*/i, "")
      .trim();

    const cutMatch = medName.match(
      /^([A-Za-zÀ-ú][A-Za-zÀ-ú0-9\s-]{1,32}?)(?=\s+\d|\s+de\s+\d|\s+(?:com\s+\d|saldo\b|estoque\b|cada|a\s+cada|todo\s+dia|diariamente|por\s+dia|ao\s+dia|em\s+\d|\(|às\b|as\b)|,|\.|$)/i
    );
    if (cutMatch?.[1]?.trim()) {
      medName = cutMatch[1].trim();
    }

    medName = stripPetReferences(medName, petNames).replace(/^(?:o|a)\s+/i, "").trim();
    if (!medName || medName.length < 2) continue;

    const partTimesInfo = extractTimesAndFrequency(part);
    const times = partTimesInfo.hasExplicitHint
      ? partTimesInfo.times
      : globalTimesInfo.times;

    const partStockMatch = cleanPart.match(
      /(?:comprei|caixa\s+com|frasco\s+com|saldo(?:\s+atual)?(?:\s+de)?|estoque(?:\s+atual|\s+inicial)?(?:\s+de)?|com)\s*(\d+(?:[.,]\d+)?)\s*(comprimidos?|cp|cps|capsulas?|doses?|gotas?|ml|unidades?|unid|un)\b/
    );
    const effectiveStock = partStockMatch || globalStockMatch;

    const unit = effectiveStock
      ? normalizeUnit(effectiveStock[2])
      : cleanPart.includes("gota")
      ? "gotas"
      : /\b\d+(?:[.,]\d+)?\s*ml\b/i.test(part)
      ? "ml"
      : "comprimidos";

    const initialStockQuantity = effectiveStock
      ? parseFloat(effectiveStock[1].replace(",", "."))
      : 10;

    const cleanWithoutStock = effectiveStock
      ? cleanPart.replace(effectiveStock[0], " ")
      : cleanPart;
    const dosePerAdminMatch =
      cleanWithoutStock.match(
        /(\d+(?:[.,]\d+)?)\s*(?:comprimido|capsula|dose|gota)/
      ) ||
      cleanWithoutStock.match(
        /\btoma(?:r|ndo)?\s+(\d+(?:[.,]\d+)?)\s*(?:por\s+dia|ao\s+dia|diariamente|vez(?:es)?)/
      );
    const quantityPerAdministration = dosePerAdminMatch
      ? parseFloat(dosePerAdminMatch[1].replace(",", "."))
      : cleanWithoutStock.includes("meio comprimido") || cleanWithoutStock.includes("1/2")
      ? 0.5
      : 1;

    parsedResults.push({
      name: medName.charAt(0).toUpperCase() + medName.slice(1),
      dosage,
      unit,
      times,
      quantityPerAdministration,
      initialStockQuantity,
      veterinarian: vetMatch ? vetMatch[1].trim() : undefined,
      instructions: messageText.trim(),
    });
  }

  return parsedResults;
}

const PET_SPECIES_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:sarues?|gambas?)\b/i, "Saruê"],
  [/\b(?:gat[oa]s?|felin[oa]s?|gatinh[oa]s?)\b/i, "Gato"],
  [/\b(?:cao|caes|cachorr[oa]s?|cadel[ao]s?|cachorrinh[oa]s?|canin[oa]s?)\b/i, "Cão"],
  [/\b(?:aves?|passaros?|passarinh[oa]s?|calopsitas?|papagaios?|periquitos?)\b/i, "Ave"],
  [/\b(?:coelhos?|hamsters?|roedor(?:es)?|porquinh[oa]s?(?:\s+da\s+india)?|chinchilas?)\b/i, "Roedor"],
  [/\b(?:jabutis?|tartarugas?|cagados?|rept(?:il|eis)|iguanas?)\b/i, "Réptil"],
  [/\b(?:furao|furoes|ferrets?)\b/i, "Furão"],
  [/\b(?:peixes?|bettas?)\b/i, "Peixe"],
];

function getDefaultPetPhoto(species: string): string {
  const s = normalizeText(species);
  if (s.includes("gato")) {
    return "https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=500&auto=format&fit=crop&q=80";
  }
  if (s.includes("ave")) {
    return "https://images.unsplash.com/photo-1522858547137-f1dcec554f55?w=500&auto=format&fit=crop&q=80";
  }
  if (s.includes("sarue") || s.includes("roedor") || s.includes("furao")) {
    return "https://images.unsplash.com/photo-1425082661705-1834bfd09dca?w=500&auto=format&fit=crop&q=80";
  }
  return "https://images.unsplash.com/photo-1552053831-71594a27632d?w=500&auto=format&fit=crop&q=80";
}

function hasPetProfileOrSpeciesIndicator(cleanText: string): boolean {
  if (
    /\b(?:pet|animal|bich[oa]|bichinh[oa]|de\s+estimacao|mascote|adotei|resgatei)\b/.test(
      cleanText
    )
  ) {
    return true;
  }
  return PET_SPECIES_PATTERNS.some(([rx]) => rx.test(cleanText));
}

export interface ParsedPetCreationInput {
  name: string;
  species: string;
  breed?: string;
  sex?: string;
  weightKg?: number;
  notes?: string;
}

export function parsePetCreationFromText(
  messageText: string,
  existingPetNames: string[] = []
): ParsedPetCreationInput | null {
  const trimmed = messageText.trim();
  const clean = normalizeText(trimmed);
  if (!clean || clean.includes("?")) return null;

  // Nunca roubar frases explícitas de medicamentos, vacinas, ração ou exclusão/edição
  if (
    /^(?:exclu|apag|delet|remov|edit|alter|mud|atualiz|agend|marc|trocar|mudar|vincular|entrar)\b/.test(
      clean
    ) ||
    /\b(?:remedio|medicamento|comprimid|capsul|gotas|vacina|racao|petisco|consulta|exame|lista\s+de\s+compras|no\s+estoque|em\s+estoque)\b/.test(
      clean
    )
  ) {
    return null;
  }

  const hasExplicitPetTrigger =
    /\b(?:novo\s+pet|nova\s+pet|pet\s+chamad[oa]|de\s+estimacao|adotei|resgatei)\b/.test(
      clean
    ) ||
    /\b(?:cadastre|cadastra|cadastrar|adiciona|adicionar|inclui|incluir|registra|registrar)\s+(?:o\s+|a\s+|um\s+|uma\s+)?(?:meu\s+|minha\s+)?(?:nov[oa]\s+)?(?:pet|animal|bich[oa]|bichinh[oa]|mascote)\b/.test(
      clean
    ) ||
    /\b(?:cadastre|cadastra|cadastrar|adiciona|adicionar|registra|registrar|tenho\s+um|tenho\s+uma|ganhei)\b/.test(
      clean
    ) && PET_SPECIES_PATTERNS.some(([rx]) => rx.test(clean));

  if (!hasExplicitPetTrigger) return null;

  let species = "Cão";
  for (const [rx, label] of PET_SPECIES_PATTERNS) {
    if (rx.test(clean)) {
      species = label;
      break;
    }
  }

  const weightMatch = trimmed.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?|quilos?)\b/i);
  const weightKg = weightMatch ? parseFloat(weightMatch[1].replace(",", ".")) : undefined;

  const sex = /\b(?:femea|cadela|gata|menina)\b/i.test(clean)
    ? "Fêmea"
    : /\b(?:macho|menino)\b/i.test(clean)
    ? "Macho"
    : undefined;

  const breedMatch = trimmed.match(/\bra[çc]a\s+([A-Za-zÀ-ú][A-Za-zÀ-ú0-9\s-]{1,25}?)(?=,|\.|macho|f[eê]mea|\d+\s*kg|$)/i);
  const breed = breedMatch?.[1]?.trim()
    ? breedMatch[1].trim()
    : /\b(?:srd|vira[-\s]?lata)\b/i.test(clean)
    ? "SRD"
    : undefined;

  let extractedName = "";
  const calledMatch = trimmed.match(
    /(?:chamad[oa]|se\s+chama|de\s+nome)\s+([A-Za-zÀ-ú][A-Za-zÀ-ú0-9\s-]{1,25}?)(?=\s*(?:,|;|de\s+\d|\d+\s*kg|\be\b|\bcom\b|\bmeu\b|\bminha\b|\bmacho\b|\bf[eê]mea\b|\bra[çc]a\b|$))/i
  );
  const cadastrePetMatch = trimmed.match(
    /^(?:cadastre|cadastra|cadastrar|adiciona|adicionar|inclui|incluir|registra|registrar)\s+(?:(?:o|a|um|uma)\s+)?(?:(?:nov[oa])\s+)?(?:(?:pet|animal|bich[oa]|bichinh[oa]|mascote)\s*(?::|-|\s)\s*)?(?:(?:o|a)\s+)?([A-Za-zÀ-ú][A-Za-zÀ-ú0-9\s-]{1,25}?)(?=\s*(?:,|;|\bmeu\b|\bminha\b|\bum\b|\buma\b|c[ãa]o|cachorr[oa]|gat[oa]|saru[eê]|ave|roedor|\bde\s+estima|\d+\s*kg|$))/i
  );

  if (calledMatch?.[1]?.trim()) {
    extractedName = calledMatch[1].trim();
  } else if (cadastrePetMatch?.[1]?.trim()) {
    const candidate = cadastrePetMatch[1].trim();
    const candidateClean = normalizeText(candidate);
    if (!PET_SPECIES_PATTERNS.some(([rx]) => rx.test(candidateClean)) && candidateClean !== "pet" && candidateClean !== "novo pet") {
      extractedName = candidate;
    }
  }

  if (!extractedName) {
    let residual = trimmed;
    if (weightMatch) residual = residual.replace(weightMatch[0], " ");
    if (breedMatch) residual = residual.replace(breedMatch[0], " ");
    residual = residual
      .replace(/\bde\s+estima[çc][ãa]o\b/gi, " ")
      .replace(
        /\b(?:cadastre|cadastra|cadastrar|adiciona|adicionar|inclui|incluir|registra|registrar|tenho|adotei|resgatei|ganhei|um|uma|o|a|novo|nova|meu|minha|se\s+chama|chamad[oa]|de|com|peso|pesa|pesando|pet|animal|bich[oa]|bichinh[oa]|mascote|macho|f[eê]mea|srd|vira-lata)\b/gi,
        " "
      );
    for (const [rx] of PET_SPECIES_PATTERNS) {
      residual = residual.replace(new RegExp(rx.source, "gi"), " ");
    }
    extractedName = residual
      .replace(/[,:;.-]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  extractedName = extractedName.replace(/^[,:.\s-]+|[,:.\s-]+$/g, "").trim();
  if (!extractedName || extractedName.length < 2 || /^\d+$/.test(extractedName)) {
    return null;
  }

  const normalizedExtracted = normalizeText(extractedName);
  const alreadyExists = existingPetNames.some(
    (p) => normalizeText(p) === normalizedExtracted
  );
  if (alreadyExists && !clean.includes("novo pet") && !clean.includes("nova pet")) {
    return null;
  }

  return {
    name: extractedName.charAt(0).toUpperCase() + extractedName.slice(1),
    species,
    breed,
    sex,
    weightKg:
      weightKg && !isNaN(weightKg) && weightKg > 0 && weightKg < 200
        ? weightKg
        : undefined,
    notes: trimmed,
  };
}

function extractPurchasePriceAndSupplier(messageText: string): {
  totalPrice?: number;
  supplier?: string;
} {
  let totalPrice: number | undefined;
  const priceMatch = messageText.match(
    /(?:r\$\s*(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s*reais|(?:por|paguei|custou|valor(?:\s+de)?)\s+(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)(?!\s*(?:kg|kilos?|quilos?|g|gramas|comprimidos?|c[aá]psulas?|gotas?|ml|unidades?|un|dias?|x|vezes)))/i
  );
  const rawPrice = priceMatch?.[1] || priceMatch?.[2] || priceMatch?.[3];
  if (rawPrice) {
    const val = parseFloat(rawPrice.replace(",", "."));
    if (!isNaN(val) && val > 0) totalPrice = val;
  }

  let supplier: string | undefined;
  const supplierMatch = messageText.match(
    /\b(?:na|no|em)\s+(?:loja\s+|pet\s*shop\s+|farm[aá]cia\s+|cl[ií]nica\s+)?([A-Za-zÀ-ú0-9][A-Za-zÀ-ú0-9\s.&'-]{1,28}?)(?=\s*(?:por\b|r\$|\bvalor\b|\bpaguei\b|,|\.|$))/i
  );
  if (supplierMatch?.[1]) {
    const cand = supplierMatch[1].trim();
    const candNorm = normalizeText(cand);
    if (
      cand.length >= 2 &&
      !candNorm.includes("estoque") &&
      !candNorm.includes("lista de compras") &&
      !/^\d/.test(candNorm)
    ) {
      supplier = cand;
    }
  }

  return { totalPrice, supplier };
}

function findMatchingMedicationCandidates(
  medications: any[],
  medicationName?: string
): any[] {
  if (!medications.length) return [];
  if (!medicationName) return medications.filter((m) => m.status === "active");

  const cleanTarget = normalizeText(medicationName);
  const baseTarget = stripDosageAndParens(medicationName);

  const exact = medications.filter((m) => {
    const full = normalizeText(m.name);
    const fullWithDosage = normalizeText(`${m.name} ${m.dosage || ""}`.trim());
    return (
      full === cleanTarget ||
      fullWithDosage === cleanTarget ||
      (baseTarget && full === baseTarget)
    );
  });
  if (exact.length > 0) return exact;

  const partial = medications.filter((m) => {
    const full = normalizeText(m.name);
    return (
      full.includes(cleanTarget) ||
      cleanTarget.includes(full) ||
      (baseTarget && (full.includes(baseTarget) || baseTarget.includes(full)))
    );
  });
  return partial;
}

function parseAppointmentFromText(
  messageText: string,
  petNames: string[] = []
): {
  title: string;
  type: string;
  date: string;
  time: string;
  veterinarian?: string;
  location?: string;
  notes: string;
} | null {
  const clean = normalizeText(messageText);
  const hasScheduleVerb =
    /\b(?:agend(?:a|e|ar)|marc(?:a|e|ar)|registr(?:a|e|ar)\s+(?:um[oa]?\s+)?(?:consulta|atendimento|avaliacao|procedimento|exame|retorno|banho|tosa|cirurgia|compromisso))\b/.test(
      clean
    );
  const hasApptEntity =
    /\b(?:consulta|atendimento|avaliacao|procedimento|sessao|fisioterapia|acupuntura|exame|retorno|banho|tosa|cirurgia|compromisso|checkup|veterinari[oa]|vacina|dr|dra|clinica|hospital|consultorio|gastro|cardio|dermato|ortoped\w*|oftalmo\w*|neuro\w*|onco\w*|endocrino\w*)\b/.test(
      clean
    );

  if (!hasScheduleVerb || !hasApptEntity || clean.includes("?")) return null;

  let type = "consulta";
  if (/\bretorno\b/.test(clean)) type = "retorno";
  else if (/\b(?:exame|hemograma|ultrassom|raio|sangue|checkup)\b/.test(clean)) type = "exame";
  else if (/\b(?:banho|tosa)\b/.test(clean)) type = "banho_tosa";
  else if (/\bcirurgia\b/.test(clean)) type = "cirurgia";
  else if (/\bvacina\b/.test(clean)) type = "vacinacao";

  const nowBrtMs = Date.now() - 3 * 60 * 60 * 1000;
  const todayBrtStr = new Date(nowBrtMs).toISOString().slice(0, 10);
  const todayBrtYear = parseInt(todayBrtStr.slice(0, 4), 10);
  const todayBrtMonth = parseInt(todayBrtStr.slice(5, 7), 10);
  const todayBrtDay = parseInt(todayBrtStr.slice(8, 10), 10);

  let date = todayBrtStr;
  if (/\bdepois\s+de\s+amanha\b/.test(clean)) {
    date = new Date(nowBrtMs + 2 * 86_400_000).toISOString().slice(0, 10);
  } else if (/\bamanha\b/.test(clean)) {
    date = new Date(nowBrtMs + 86_400_000).toISOString().slice(0, 10);
  } else {
    const parsedIso = parseBrOrIsoDateToIso(messageText);
    if (parsedIso) {
      date = parsedIso;
    } else {
      const dmOnly = messageText.match(/\b(?:dia\s+)?(\d{1,2})\/(\d{1,2})\b/);
      if (dmOnly) {
        const ddNum = parseInt(dmOnly[1], 10);
        const mmNum = parseInt(dmOnly[2], 10);
        const todayMidnightUtc = Date.UTC(todayBrtYear, todayBrtMonth - 1, todayBrtDay);
        const candidateUtc = Date.UTC(todayBrtYear, mmNum - 1, ddNum);
        const year = candidateUtc < todayMidnightUtc - 86_400_000 ? todayBrtYear + 1 : todayBrtYear;
        date = `${year}-${String(mmNum).padStart(2, "0")}-${String(ddNum).padStart(2, "0")}`;
      }
    }
  }

  let time = "09:00";
  const withoutDates = messageText.replace(/\b\d{1,4}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, " ");
  const timeMatch = withoutDates.match(/(?:[àa]s?\s*|\b)(\d{1,2})\s*(?:h\s*(\d{2})?|:(\d{2}))\s*h?/i);
  if (timeMatch) {
    const h = Math.min(23, parseInt(timeMatch[1], 10)).toString().padStart(2, "0");
    const m = (timeMatch[2] || timeMatch[3] || "00").padStart(2, "0");
    time = `${h}:${m}`;
  }

  const vetMatch = messageText.match(
    /\b(?:com\s+(?:o\s+|a\s+)?)?((?:dr\.?|dra\.?|vet\.?|veterin[aá]ri[oa])\s+(?!(?:na|no|em|para|pro|pra|dia|[àa]s|hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b)[A-Za-zÀ-ú]{2,20}(?:\s+(?!(?:na|no|em|para|pro|pra|dia|[àa]s|hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b)[A-Za-zÀ-ú]{2,20}){0,2})/i
  );

  const locFacilityMatch = messageText.match(
    /\b(?:na|no|em)\s+((?:cl[ií]nica|hospital|pet\s*shop|consult[oó]rio|centro\s+veterin[aá]rio)(?:\s+(?!(?:com|para|pro|pra|dia|[àa]s|hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b)[A-Za-zÀ-ú0-9.&'-]+){1,4})/i
  );
  const locProperMatch = !locFacilityMatch
    ? messageText.match(
        /\b(?:na|no|em)\s+(?!(?:Dia|Hoje|Amanh[ãa]|Segunda|Ter[çc]a|Quarta|Quinta|Sexta|S[áa]bado|Domingo)\b)([A-ZÀ-Ú][A-Za-zÀ-ú0-9.&'-]{1,25}(?:\s+(?!(?:com|para|pro|pra|dia|[àa]s|hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b)[A-ZÀ-Ú][A-Za-zÀ-ú0-9.&'-]+){0,2})/
      )
    : null;
  const locationMatch = locFacilityMatch || locProperMatch;

  let title = messageText
    .replace(/^(?:agend(?:a|e|ar)|marc(?:a|e|ar)|registr(?:a|e|ar))\s+(?:um[oa]?\s+)?/i, "");

  const nameTokens = Array.from(
    new Set(
      petNames
        .flatMap((n) => {
          const t = String(n || "").trim();
          const first = t.split(/\s+/)[0] || "";
          return [t, first];
        })
        .filter((t) => t.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  if (nameTokens.length > 0) {
    const petPattern = nameTokens.map(escapeRegex).join("|");
    title = title
      .replace(new RegExp(`\\b(?:para\\s+o|para\\s+a|para|pro|pra|do|da|de)\\s+(?:${petPattern})\\b`, "gi"), " ")
      .replace(new RegExp(`^(?:o|a)?\\s*(?:${petPattern})\\b`, "i"), " ");
  }

  if (vetMatch?.[0]) {
    title = title.replace(new RegExp(escapeRegex(vetMatch[0]), "gi"), " ");
  }
  if (locationMatch?.[0]) {
    title = title.replace(new RegExp(escapeRegex(locationMatch[0]), "gi"), " ");
  }

  title = title
    .replace(/\b(?:para\s+(?:o\s+)?)?(?:hoje|amanh[ãa]|depois\s+de\s+amanh[ãa]|(?:no\s+)?dia\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2})\b/gi, " ")
    .replace(/\b(?:(?:na|no|em|para)\s+)?(?:segunda|ter[çc]a|quarta|quinta|sexta)(?:-feira)?\b|\b(?:(?:no|em|para)\s+)?(?:s[áa]bado|domingo)\b/gi, " ")
    .replace(/(?:^|\s)(?:[àa]s?\s+)?\d{1,2}\s*(?:h\s*\d{0,2}|:\d{2})\s*h?(?=\s|$|[,.])/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^(?:[,:.\s-]+|(?:para|na|no|em|com)\s+)+|[,:.\s-]+$/gi, "")
    .trim();

  if (!title || title.length < 3) {
    title =
      type === "exame"
        ? "Exame Veterinário"
        : type === "retorno"
        ? "Retorno Veterinário"
        : type === "banho_tosa"
        ? "Banho e Tosa"
        : "Consulta Veterinária";
  }

  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    type,
    date,
    time,
    veterinarian: vetMatch?.[1]?.trim(),
    location: locationMatch?.[1]?.trim(),
    notes: `Agendado via WhatsApp: "${messageText.trim()}"`,
  };
}

function parseInventoryItemCreationFromText(
  messageText: string,
  petNames: string[] = []
): {
  name: string;
  category: string;
  unit: string;
  initialQuantity: number;
} | null {
  const clean = normalizeText(messageText);
  if (
    clean.includes("?") ||
    clean.includes("vacina") ||
    clean.includes("remedio") ||
    clean.includes("medicamento") ||
    clean.includes("lista de compras")
  ) {
    return null;
  }

  const explicitStockCategory =
    /\b(?:racao|comida|alimento|petisco|biscoito|ossinho|sache|snack|areia|tapete|shampoo|higiene|item|produto|no\s+estoque|em\s+estoque)\b/.test(
      clean
    );
  if (!explicitStockCategory) {
    return null;
  }

  // Se mencionar animal/pet/espécie sem palavra explícita de produto alimentar/higiene, não é item de estoque
  const hasSupplyNoun = /\b(?:racao|petisco|biscoito|ossinho|sache|areia|tapete|shampoo|item)\b/.test(clean);
  if (hasPetProfileOrSpeciesIndicator(clean) && !hasSupplyNoun) {
    return null;
  }

  const createMatch = messageText
    .trim()
    .match(
      /^(?:cadastre|cadastra|cadastrar|adiciona|adicionar|inclui|incluir)\s+(?:a\s+|o\s+|um\s+|uma\s+)?(ra[çc][ãa]o|item|produto|comida|alimento|petisco|biscoito|ossinho|sach[eê]|snack|areia|tapete|shampoo)\s+(.+)$/i
    );
  const stockLocationMatch =
    !createMatch
      ? messageText
          .trim()
          .match(
            /^(?:cadastre|cadastra|cadastrar|adiciona|adicionar|inclui|incluir)\s+(?:a\s+|o\s+|um\s+|uma\s+)?(.+?)\s+(?:no|em)\s+estoque\b(.*)$/i
          )
      : null;

  if (!createMatch?.[2] && !stockLocationMatch?.[1]) return null;

  const prefixVerbNoun = createMatch?.[1] ? normalizeText(createMatch[1]) : "";
  const keepNounPrefix =
    prefixVerbNoun &&
    !["racao", "comida", "alimento", "item", "produto"].includes(prefixVerbNoun);

  const rawBody = createMatch?.[2]
    ? `${keepNounPrefix ? `${createMatch[1]} ` : ""}${createMatch[2]}`.trim()
    : stockLocationMatch![1].trim();

  let itemPart = stripPetReferences(rawBody, petNames)
    .replace(/\s+(?:no\s+estoque|em\s+estoque|no\s+petrec)\b.*$/i, "")
    .trim();

  const qtyMatch = itemPart.match(
    /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|quilos?|g|gramas|unidades?|un)\b/i
  );
  let initialQuantity = 0;
  let unit = "g";

  if (qtyMatch) {
    const rawQty = parseFloat(qtyMatch[1].replace(",", "."));
    const spokenUnit = normalizeUnit(qtyMatch[2]);
    if (spokenUnit === "kg") {
      initialQuantity = Math.round(rawQty * 1000);
      unit = "g";
    } else if (spokenUnit === "g") {
      initialQuantity = rawQty;
      unit = "g";
    } else {
      initialQuantity = rawQty;
      unit = spokenUnit;
    }
    itemPart = itemPart
      .replace(qtyMatch[0], " ")
      .replace(/\b(?:de|com)\s*$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  if (!itemPart || itemPart.length < 2) return null;

  const cleanName = normalizeText(itemPart);
  const category =
    clean.includes("petisco") ||
    cleanName.includes("petisco") ||
    cleanName.includes("biscoito") ||
    cleanName.includes("ossinho") ||
    cleanName.includes("snack")
      ? "petisco"
      : clean.includes("higiene") ||
        cleanName.includes("tapete") ||
        cleanName.includes("areia") ||
        cleanName.includes("shampoo")
      ? "higiene"
      : clean.includes("racao") ||
        clean.includes("comida") ||
        clean.includes("alimento") ||
        cleanName.includes("racao")
      ? "racao"
      : "outro";

  if (category !== "racao" && !qtyMatch) {
    unit = "unidades";
  }

  return {
    name: itemPart.charAt(0).toUpperCase() + itemPart.slice(1),
    category,
    unit,
    initialQuantity,
  };
}

function filterAdministrationsByHints(
  adms: any[],
  medicationName?: string,
  scheduledTimeHint?: string
): any[] {
  let candidates = [...adms];

  if (medicationName) {
    const target = normalizeText(medicationName);
    const byName = candidates.filter((a) => {
      const medName = normalizeText(a.medication?.name || "");
      return medName.includes(target) || target.includes(medName);
    });
    if (byName.length > 0) {
      candidates = byName;
    } else {
      return [];
    }
  }

  if (scheduledTimeHint) {
    const hint = normalizeText(scheduledTimeHint);
    const hourMatch = hint.match(/(\d{1,2})(?:[:h](\d{2}))?/);
    if (hourMatch) {
      const targetHour = parseInt(hourMatch[1], 10);
      const byHour = candidates.filter((a) => {
        const timeStr = extractScheduledTime(a.scheduledAt);
        const h = parseInt(timeStr.split(":")[0], 10);
        return !isNaN(h) && h === targetHour;
      });
      if (byHour.length > 0) {
        candidates = byHour;
      }
    } else if (hint.includes("manha") || hint.includes("cedo")) {
      const morning = candidates.filter((a) => {
        const h = parseInt(extractScheduledTime(a.scheduledAt).split(":")[0], 10);
        return !isNaN(h) && h < 12;
      });
      if (morning.length > 0) candidates = morning;
    } else if (hint.includes("tarde")) {
      const afternoon = candidates.filter((a) => {
        const h = parseInt(extractScheduledTime(a.scheduledAt).split(":")[0], 10);
        return !isNaN(h) && h >= 12 && h < 18;
      });
      if (afternoon.length > 0) candidates = afternoon;
    } else if (hint.includes("noite")) {
      const night = candidates.filter((a) => {
        const h = parseInt(extractScheduledTime(a.scheduledAt).split(":")[0], 10);
        return !isNaN(h) && h >= 18;
      });
      if (night.length > 0) candidates = night;
    }
  }

  return candidates;
}

/**
 * Monta o snapshot completo do pet atual com previsão de estoque e rotina do dia.
 */
export async function buildPetContextSnapshot(
  convex: ConvexHttpClient,
  currentPet: any,
  allPets: any[]
): Promise<PetContextSnapshot> {
  const [rawInventory, administrationsToday, medications, health, shoppingList] =
    await Promise.all([
      convex.query(api.inventory.listByPet, { petId: currentPet._id }),
      convex.query(api.medications.getAdministrationsToday, { petId: currentPet._id }),
      convex.query(api.medications.listByPet, { petId: currentPet._id }),
      convex.query(api.health.getPetHealth, { petId: currentPet._id }),
      convex.query(api.inventory.listShoppingList, { petId: currentPet._id }),
    ]);

  const inventory: InventoryWithForecast[] = (rawInventory || []).map((item: any) => ({
    ...item,
    forecast: calculateStockForecast({
      currentQuantity: item.currentQuantity,
      dailyConsumption: item.dailyConsumption,
      unit: item.unit,
      purchaseLeadTimeDays: item.purchaseLeadTimeDays,
    }),
  }));

  return {
    pet: currentPet,
    allPets,
    inventory,
    administrationsToday: administrationsToday || [],
    medications: medications || [],
    health: {
      weights: health?.weights || [],
      vaccines: health?.vaccines || [],
      appointments: health?.appointments || [],
      clinicalNotes: health?.clinicalNotes || [],
    },
    shoppingList: shoppingList || [],
  };
}

/**
 * Declaração das ferramentas expostas ao modelo Gemini via Interactions API.
 * Fonte única de verdade em src/lib/petrecTools.ts (pronta para MCP na Fase 2).
 */
const ASSISTANT_TOOLS = toGeminiFunctionTools();

function formatCurrentBrazilDateTime(): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date());
  } catch {
    return format(new Date(), "yyyy-MM-dd HH:mm");
  }
}

function buildSystemInstruction(snapshot: PetContextSnapshot): string {
  const { pet, allPets, inventory, administrationsToday, medications, health, shoppingList } = snapshot;

  const petsListSummary =
    allPets.length === 0
      ? "Nenhum pet."
      : allPets
          .map(
            (p: any) =>
              `- ${p.name} (${p.species}, código: ${p.shareCode || `PET-${String(p._id).slice(-6).toUpperCase()}`})${
                String(p._id) === String(pet._id) ? " [EM FOCO]" : ""
              }`
          )
          .join("\n");

  const inventorySummary =
    inventory.length === 0
      ? "Nenhum item cadastrado no estoque."
      : inventory
          .map((item) => {
            const endStr = item.forecast.estimatedEndDate
              ? format(item.forecast.estimatedEndDate, "dd/MM/yyyy", { locale: ptBR })
              : "Sem previsão";
            const days =
              item.forecast.daysRemaining === Infinity
                ? "sob demanda"
                : `${Math.round(item.forecast.daysRemaining)} dias`;
            return `- ${item.name} (cat: ${item.category}): ${item.currentQuantity} ${item.unit}, consumo: ${item.dailyConsumption} ${item.unit}/dia, dura: ${days}, fim: ${endStr}, status: ${item.forecast.status}`;
          })
          .join("\n");

  const allMedsSummary =
    medications.length === 0
      ? "Nenhum medicamento cadastrado."
      : medications
          .map((m: any) => {
            const times = Array.isArray(m.schedules?.[0]?.times)
              ? m.schedules[0].times.join(", ")
              : "";
            return `- ${m.name}${m.dosage ? ` (${m.dosage})` : ""} | horários: ${times || "não informado"} | status: ${m.status}`;
          })
          .join("\n");

  const medsSummary =
    administrationsToday.length === 0
      ? "Nenhuma dose agendada para hoje."
      : administrationsToday
          .map((a) => {
            const time = extractScheduledTime(a.scheduledAt);
            const who = a.administeredBy?.name ? ` por ${a.administeredBy.name}` : "";
            return `- ${a.medication?.name || "Medicamento"} | Horário: ${time} | Dose: ${a.quantity} ${a.medication?.unit || "un"} | Status: ${a.status}${who}`;
          })
          .join("\n");

  const vaccinesSummary =
    health.vaccines.length === 0
      ? "Nenhuma vacina registrada."
      : health.vaccines
          .map((v) => `- ${v.name} (aplicada: ${v.applicationDate || "?"}, reforço: ${v.nextDueDate || "não informado"})`)
          .join("\n");

  const apptsSummary =
    health.appointments.length === 0
      ? "Nenhum compromisso agendado."
      : health.appointments
          .map(
            (a) =>
              `- ${a.title} (${a.type}) em ${a.date} às ${a.time}${
                a.veterinarian ? ` com ${a.veterinarian}` : ""
              }`
          )
          .join("\n");

  const pendingShop = shoppingList
    .filter((s) => !s.isPurchased)
    .map((s) => `- ${s.customName || s.inventoryItem?.name || "Item"} (${s.quantity || 1} ${s.unit || "un"})`)
    .join("\n");

  return (
    `Você é o assistente conversacional inteligente do PetRec no WhatsApp, ajudando tutores a cuidar do pet *${pet.name}* (${pet.species}${pet.breed ? `, ${pet.breed}` : ""}).\n` +
    `Agora (horário de Brasília): ${formatCurrentBrazilDateTime()} (ISO: ${format(new Date(), "yyyy-MM-dd")}).\n` +
    `Modo de rotina atual: ${
      pet.routineMode === "manual"
        ? "MANUAL (confirmação pontual)"
        : "POR EXCEÇÃO (rações e remédios são debitados automaticamente; o tutor avisa quando NÃO deu ou quando há exceções)"
    }.\n` +
    `Peso atual: ${pet.weight ? `${pet.weight} kg` : "Não informado"}.\n\n` +
    `=== CONTEXTO ATUAL DO PET ===\n` +
    `PETS DO TUTOR:\n${petsListSummary}\n\n` +
    `MEDICAMENTOS CADASTRADOS:\n${allMedsSummary}\n\n` +
    `ESTOQUE ATUAL:\n${inventorySummary}\n\n` +
    `DOSES DE HOJE:\n${medsSummary}\n\n` +
    `VACINAS:\n${vaccinesSummary}\n\n` +
    `COMPROMISSOS / CONSULTAS:\n${apptsSummary}\n\n` +
    `LISTA DE COMPRAS PENDENTE:\n${pendingShop || "Vazia"}\n\n` +
    `=== COMO VOCÊ DEVE AGIR E CONVERSAR ===\n` +
    `1. SEJA CONVERSACIONAL, RÁPIDO E ÚTIL: Nunca responda "não entendi" ou "não encontrei ação exata" quando puder inferir uma resposta útil ou fazer uma pergunta curta de esclarecimento.\n` +
    `2. RESPOSTA DIRETA EM 1 TURNO PARA LEITURAS SIMPLES: Os dados acima (pets, peso, medicamentos, doses de hoje, estoque, vacinas, compromissos e lista de compras) já estão atualizados! Para perguntas informativas (ex: "Qual o peso?", "O que tem para hoje?", "Quais são os meus pets?", "Como está o estoque de X?"), RESPONDA DIRETAMENTE EM TEXTO no primeiro turno sem chamar ferramentas extras — só chame 'get_health_summary' se precisarem de notas clínicas completas, 'list_purchases' para gastos em R$, ou após chamar 'switch_active_pet'.\n` +
    `3. DIÁLOGO COM MEMÓRIA: Use o histórico recente da conversa! Se você acabou de perguntar algo (ex: qual dosagem ou qual item), interprete respostas curtas como "o de 200", "sim", "o segundo", "pode marcar" no contexto do turno anterior.\n` +
    `4. AMBIGUIDADE E SEGURANÇA EM ESCRITAS:\n` +
    `   - Se o tutor mencionar um remédio que tem duas dosagens cadastradas sem especificar qual (ex: Syntroid 50mcg vs Levotiroxina Sódica 200mcg), PERGUNTE antes de alterar, a menos que o tutor já tenha especificado a dosagem.\n` +
    `   - Para exclusões definitivas (ex: delete_pet), confirme antes se houver qualquer dúvida.\n` +
    `   - NUNCA invente dados, datas ou saldos que não vieram do contexto ou das ferramentas.\n` +
    `   - NUNCA diga que registrou, atualizou ou excluiu algo sem antes chamar a ferramenta correspondente e receber ok: true.\n` +
    `5. REGRAS DE NEGÓCIO IMPORTANTES:\n` +
    `   - Compras com embalagens (ex: "3 caixas de syntroid 200mcg com 30 comprimidos cada"): calcule o total (3 × 30 = 90 comprimidos), inclua a dosagem em itemName ('Syntroid 200mcg') e passe o texto original em notes.\n` +
    `   - Sinônimos comuns: Syntroid/Puran/Euthyrox = Levotiroxina Sódica; Ursacol = Ácido Ursodesoxicólico; Retemic = Oxibutinina.\n` +
    `   - Novo pet/animal (ex: "Cadastre o Serelepe, meu saruê") -> SEMPRE 'create_pet', nunca remédio ou estoque.\n` +
    `   - Se o tutor perguntar ou pedir ação para OUTRO pet da lista acima, chame 'switch_active_pet' primeiro e depois responda ou execute a ação para esse pet.\n` +
    `   - Sintomas/observações de saúde (ex: "está com incontinência", "vomitou hoje") -> chame 'record_clinical_note'.\n` +
    `6. ESTILO PARA WHATSAPP: Português brasileiro natural, simpático e conciso. Use *negrito* com moderação, listas curtas quando houver vários itens e finalize com uma pergunta ou sugestão útil quando fizer sentido.`
  );
}

function resolveInventoryItemOrDisambiguate(params: {
  inventory: InventoryWithForecast[];
  itemName?: string;
  preferredCategory?: string;
  medications?: any[];
  toolName: string;
  args: Record<string, any>;
  petName: string;
}):
  | { item: InventoryWithForecast }
  | {
      disambiguation: {
        replyText: string;
        nextState: string;
        pendingActionPayload: string;
      };
    }
  | { notFound: true } {
  const candidates = findMatchingInventoryCandidates(
    params.inventory,
    params.itemName,
    params.preferredCategory,
    params.medications
  );
  if (candidates.length === 0) return { notFound: true };
  if (candidates.length === 1) return { item: candidates[0] };

  const listPayload: PendingItemCandidate[] = candidates.map((i) => ({
    id: String(i._id),
    name: i.name,
    unit: i.unit,
    currentQuantity: i.currentQuantity,
  }));

  const optionsText = listPayload
    .map((c, idx) => `${idx + 1}️⃣ *${c.name}* (saldo: ${c.currentQuantity} ${c.unit})`)
    .join("\n");

  return {
    disambiguation: {
      replyText:
        `📦 *${params.petName}* tem ${listPayload.length} itens compatíveis no estoque. Qual deles você quer atualizar?\n\n` +
        `${optionsText}\n\n` +
        `👉 Responda com o *número* (ex: 1) ou *nome do item*, ou envie *cancelar*.`,
      nextState: "WAITING_ITEM_CHOICE",
      pendingActionPayload: JSON.stringify({
        toolName: params.toolName,
        args: params.args,
        candidates: listPayload,
      }),
    },
  };
}

/**
 * Executa uma ferramenta específica contra o backend Convex.
 */
export async function executeAssistantToolCall(params: {
  convex: ConvexHttpClient;
  toolName: string;
  args: Record<string, any>;
  snapshot: PetContextSnapshot;
  userId: any;
}): Promise<{
  replyText: string;
  actionTaken?: string;
  nextState?: string;
  pendingActionPayload?: string;
  newActivePetId?: string;
}> {
  const { convex, toolName, args, snapshot, userId } = params;
  const { pet, allPets, inventory, administrationsToday, medications, health, shoppingList } =
    snapshot;

  switch (toolName) {
    case "record_feeding_exception": {
      const resolved = resolveInventoryItemOrDisambiguate({
        inventory,
        itemName: args.itemName,
        preferredCategory: "racao",
        toolName,
        args,
        petName: pet.name,
      });
      if ("disambiguation" in resolved) return resolved.disambiguation;
      if ("notFound" in resolved) {
        return {
          replyText: `🥣 Não encontrei nenhuma ração cadastrada no estoque de *${pet.name}* para registrar a exceção.`,
        };
      }
      const racao = resolved.item;

      let quantityNotConsumed = 0;
      if (typeof args.quantityNotConsumedGrams === "number" && args.quantityNotConsumedGrams > 0) {
        quantityNotConsumed = convertQuantityForTargetUnit(
          args.quantityNotConsumedGrams,
          "g",
          racao.unit
        );
      } else {
        const fraction =
          typeof args.fractionOfMealNotConsumed === "number" && args.fractionOfMealNotConsumed > 0
            ? args.fractionOfMealNotConsumed
            : 1;
        const singleMeal = racao.dailyConsumption > 0 ? racao.dailyConsumption / 2 : 150;
        quantityNotConsumed = Math.max(1, Math.round(singleMeal * fraction));
      }

      const reason = args.reason || "Exceção de alimentação informada via WhatsApp";

      await convex.mutation(api.inventory.recordFeedingException, {
        inventoryItemId: racao._id,
        quantityNotConsumed,
        reason,
        userId,
      });

      const updatedQty = racao.currentQuantity + quantityNotConsumed;
      return {
        replyText:
          `🥣 *Exceção de Refeição Registrada!*\n\n` +
          `Registrado que *${pet.name}* não consumiu *${quantityNotConsumed} ${racao.unit}* de *${racao.name}* (${reason}).\n` +
          `🛡️ Quantidade preservada no estoque (saldo atual: *${updatedQty} ${racao.unit}*).`,
        actionTaken: "feeding_exception_recorded",
      };
    }

    case "record_feeding_consumption": {
      const racao = findMatchingInventoryItem(inventory, args.itemName, "racao");
      if (!racao) {
        return {
          replyText: `🥣 Não encontrei nenhuma ração cadastrada no estoque de *${pet.name}*.`,
        };
      }

      const qty = convertQuantityForTargetUnit(Number(args.quantityGrams) || 0, "g", racao.unit);
      if (qty <= 0) {
        return { replyText: "⚠️ Informe uma quantidade válida de ração para registrar." };
      }

      await convex.mutation(api.inventory.recordConsumption, {
        inventoryItemId: racao._id,
        quantity: qty,
        userId,
        notes: args.notes || "Refeição registrada via WhatsApp",
      });

      const updatedQty = Math.max(0, racao.currentQuantity - qty);
      return {
        replyText:
          `🥣 *Refeição registrada!*\n\n` +
          `Registrado consumo de *${qty} ${racao.unit}* de *${racao.name}* para *${pet.name}*.\n` +
          `📦 Saldo atualizado: *${updatedQty} ${racao.unit}*.`,
        actionTaken: "consumption_recorded",
      };
    }

    case "update_medication_dose": {
      const targetStatus: "administered" | "skipped" =
        args.status === "administered" ? "administered" : "skipped";

      if (administrationsToday.length === 0) {
        return {
          replyText: `💊 Não há doses de medicamentos agendadas para *${pet.name}* hoje.`,
        };
      }

      let candidates = filterAdministrationsByHints(
        administrationsToday,
        args.medicationName,
        args.scheduledTimeHint
      );

      if (candidates.length === 0 && args.medicationName) {
        return {
          replyText:
            `💊 Não encontrei *${args.medicationName}* na agenda de hoje de *${pet.name}*.\n` +
            `Doses de hoje:\n` +
            administrationsToday
              .map((a) => `• ${a.medication?.name || "Medicamento"} (${extractScheduledTime(a.scheduledAt)})`)
              .join("\n"),
        };
      }

      // Filtrar por doses cujo status ainda permite a transição desejada
      const actionable =
        targetStatus === "skipped"
          ? candidates.filter((a) => a.status !== "skipped" && a.status !== "missed")
          : candidates.filter((a) => a.status !== "administered");

      if (actionable.length > 0) {
        candidates = actionable;
      }

      const distinctMedIds = new Set(candidates.map((c) => String(c.medicationId)));

      // Desambiguação interativa se houver mais de 1 dose/medicamento possível sem dica específica
      if (
        candidates.length > 1 &&
        (distinctMedIds.size > 1 || (!args.scheduledTimeHint && !args.medicationName))
      ) {
        const listPayload: PendingMedCandidate[] = candidates.map((c) => ({
          id: String(c._id),
          name: c.medication?.name || "Medicamento",
          time: extractScheduledTime(c.scheduledAt),
          status: c.status,
          quantity: c.quantity,
        }));

        const verbPrompt =
          targetStatus === "skipped" ? "você NÃO conseguiu dar" : "você administrou";

        const optionsText = listPayload
          .map((c, idx) => `${idx + 1}️⃣ *${c.name}* (${c.time}) — status: ${c.status}`)
          .join("\n");

        return {
          replyText:
            `💊 Encontrei ${listPayload.length} doses hoje para *${pet.name}*. Qual delas ${verbPrompt}?\n\n` +
            `${optionsText}\n\n` +
            `👉 Responda com o *número* (ex: 1) ou o *nome do remédio*, ou envie *cancelar*.`,
          nextState: "WAITING_MED_CHOICE",
          pendingActionPayload: JSON.stringify({
            targetStatus,
            reason: args.reason,
            candidates: listPayload,
          }),
        };
      }

      // Se restou apenas 1 candidato (ou múltiplos horários do mesmo medicamento já especificado),
      // prioriza a dose já vencida/mais próxima
      const chosen = candidates[candidates.length - 1] || candidates[0];
      const timeLabel = extractScheduledTime(chosen.scheduledAt);

      await convex.mutation(api.medications.administer, {
        administrationId: chosen._id,
        userId,
        status: targetStatus,
        notes: args.reason,
      });

      if (targetStatus === "skipped") {
        return {
          replyText:
            `💊 *Exceção de Medicamento Registrada!*\n\n` +
            `A dose das *${timeLabel}* de *${chosen.medication?.name || "Medicamento"}* para *${pet.name}* foi marcada como *NÃO administrada / pulada*${args.reason ? ` (${args.reason})` : ""}.\n` +
            `🛡️ Estoque do medicamento preservado/estornado no PetRec!`,
          actionTaken: "medication_skipped",
        };
      }

      return {
        replyText:
          `💊 *Medicamento Administrado!*\n\n` +
          `Dose das *${timeLabel}* de *${chosen.medication?.name || "Medicamento"}* para *${pet.name}* registrada com sucesso!`,
        actionTaken: "medication_administered",
      };
    }

    case "record_purchase": {
      const itemNameInput = (args.itemName || "Item").trim();
      const lowerItem = normalizeText(itemNameInput);
      const lowerNotes = normalizeText(args.notes || "");
      const hasMedIndicators =
        lowerItem.includes("comprimido") ||
        lowerItem.includes("remedio") ||
        lowerItem.includes("medicamento") ||
        lowerItem.includes("capsula") ||
        lowerNotes.includes("comprimido") ||
        lowerNotes.includes("capsula") ||
        extractNormalizedDosages(itemNameInput).length > 0 ||
        extractNormalizedDosages(args.notes || "").length > 0 ||
        getMedicationSynonyms(lowerItem).length > 0;

      const inferredCategory =
        lowerItem.includes("racao") || lowerItem.includes("comida")
          ? "racao"
          : hasMedIndicators
          ? "medicamento"
          : undefined;

      let rawQty = Number(args.quantity);
      let effectiveUnit: string | undefined = args.unit;

      if (args.notes) {
        const extractedFromNotes = extractStockQuantityAndUnit(args.notes);
        if (
          extractedFromNotes?.packageCount &&
          extractedFromNotes?.perPackageQuantity &&
          (rawQty === extractedFromNotes.packageCount ||
            /^(?:caixas?|cx|cartelas?|blisters?|frascos?|pacotes?|potes?|sacos?)$/i.test(
              normalizeText(args.unit || "")
            ))
        ) {
          rawQty = extractedFromNotes.quantity;
          effectiveUnit = extractedFromNotes.unit || effectiveUnit;
        }
      }

      if (!rawQty || rawQty <= 0) {
        return { replyText: "⚠️ Informe uma quantidade válida para registrar a compra." };
      }

      const resolved = resolveInventoryItemOrDisambiguate({
        inventory,
        itemName: itemNameInput,
        preferredCategory: inferredCategory,
        medications,
        toolName,
        args,
        petName: pet.name,
      });
      if ("disambiguation" in resolved) return resolved.disambiguation;
      const existing = "item" in resolved ? resolved.item : undefined;

      const hasFinance =
        (typeof args.totalPrice === "number" && args.totalPrice > 0) ||
        (typeof args.unitPrice === "number" && args.unitPrice > 0) ||
        Boolean(args.supplier);

      if (existing) {
        const convertedQty = convertQuantityForTargetUnit(rawQty, effectiveUnit, existing.unit);
        const computedTotal =
          typeof args.totalPrice === "number" && args.totalPrice > 0
            ? args.totalPrice
            : (Number(args.unitPrice) || 0) * convertedQty;
        const computedUnitPrice =
          typeof args.unitPrice === "number" && args.unitPrice > 0
            ? args.unitPrice
            : convertedQty > 0
            ? computedTotal / convertedQty
            : 0;

        if (hasFinance) {
          const forecast = calculateStockForecast({
            currentQuantity: existing.currentQuantity + convertedQty,
            dailyConsumption: existing.dailyConsumption,
            unit: existing.unit,
            purchaseLeadTimeDays: existing.purchaseLeadTimeDays,
          });
          await convex.mutation(api.inventory.recordPurchaseFull, {
            petId: pet._id,
            userId,
            supplier: args.supplier || "Loja Pet",
            total: computedTotal,
            notes: args.notes || "Compra registrada via WhatsApp",
            items: [
              {
                inventoryItemId: existing._id,
                quantity: convertedQty,
                unitPrice: computedUnitPrice,
                status: forecast.status,
                estimatedEndDate: forecast.estimatedEndDate
                  ? forecast.estimatedEndDate.toISOString()
                  : undefined,
              },
            ],
          });
        } else {
          await convex.mutation(api.inventory.recordPurchase, {
            petId: pet._id,
            userId,
            inventoryItemId: existing._id,
            quantity: convertedQty,
            notes: args.notes || "Compra registrada via WhatsApp",
          });

          // Se estava na lista de compras pendente, marca automaticamente como comprado
          for (const s of shoppingList) {
            if (!s.isPurchased && s.inventoryItemId === existing._id) {
              await convex.mutation(api.inventory.toggleShoppingItem, {
                id: s._id,
                isPurchased: true,
                userId,
              });
            }
          }
        }

        const newTotal = existing.currentQuantity + convertedQty;
        const unitLabel =
          effectiveUnit && convertedQty !== rawQty
            ? ` (${rawQty} ${effectiveUnit})`
            : "";
        const financeLine = hasFinance
          ? `\n💰 Valor: *R$ ${computedTotal.toFixed(2).replace(".", ",")}*${
              args.supplier ? ` (${args.supplier})` : ""
            }`
          : "";

        return {
          replyText:
            `🛒 *Compra Registrada no Estoque!*\n\n` +
            `Adicionados *+${convertedQty} ${existing.unit}*${unitLabel} em *${existing.name}* para *${pet.name}*.\n` +
            `📦 Novo saldo: *${newTotal} ${existing.unit}*.` +
            financeLine,
          actionTaken: "purchase_recorded",
        };
      }

      // Se não existir no estoque ainda, cadastra o novo item já com entrada
      const targetUnit =
        normalizeUnit(effectiveUnit) === "kg"
          ? "g"
          : effectiveUnit
          ? normalizeUnit(effectiveUnit)
          : inferredCategory === "racao"
          ? "g"
          : inferredCategory === "medicamento"
          ? "comprimidos"
          : "unidades";
      const finalQty = convertQuantityForTargetUnit(rawQty, effectiveUnit, targetUnit);
      const formattedName = itemNameInput.charAt(0).toUpperCase() + itemNameInput.slice(1);

      if (hasFinance) {
        const computedTotal =
          typeof args.totalPrice === "number" && args.totalPrice > 0
            ? args.totalPrice
            : (Number(args.unitPrice) || 0) * finalQty;
        const computedUnitPrice =
          typeof args.unitPrice === "number" && args.unitPrice > 0
            ? args.unitPrice
            : finalQty > 0
            ? computedTotal / finalQty
            : 0;

        const newItemId = await convex.mutation(api.inventory.createItem, {
          petId: pet._id,
          name: formattedName,
          category: inferredCategory || "outro",
          unit: targetUnit,
          currentQuantity: 0,
          dailyConsumption: inferredCategory === "medicamento" ? 1 : 0,
          purchaseLeadTimeDays: inferredCategory === "medicamento" ? 5 : 7,
          notes: args.notes || "Cadastrado via compra no WhatsApp",
          userId,
        });

        await convex.mutation(api.inventory.recordPurchaseFull, {
          petId: pet._id,
          userId,
          supplier: args.supplier || "Loja Pet",
          total: computedTotal,
          notes: args.notes || "Compra registrada via WhatsApp",
          items: [
            {
              inventoryItemId: newItemId,
              quantity: finalQty,
              unitPrice: computedUnitPrice,
              status: "OK",
            },
          ],
        });

        return {
          replyText:
            `🛒 *Novo Item & Compra Registrados!*\n\n` +
            `*${formattedName}* cadastrado para *${pet.name}* com *${finalQty} ${targetUnit}* disponíveis.\n` +
            `💰 Valor: *R$ ${computedTotal.toFixed(2).replace(".", ",")}*${
              args.supplier ? ` (${args.supplier})` : ""
            }`,
          actionTaken: "purchase_recorded",
        };
      }

      await convex.mutation(api.inventory.createItem, {
        petId: pet._id,
        name: formattedName,
        category: inferredCategory || "outro",
        unit: targetUnit,
        currentQuantity: finalQty,
        dailyConsumption: inferredCategory === "medicamento" ? 1 : 0,
        purchaseLeadTimeDays: inferredCategory === "medicamento" ? 5 : 7,
        notes: args.notes || "Cadastrado via compra no WhatsApp",
        userId,
      });

      return {
        replyText:
          `🛒 *Novo Item Adicionado ao Estoque!*\n\n` +
          `*${formattedName}* cadastrado para *${pet.name}* com *${finalQty} ${targetUnit}* disponíveis.`,
        actionTaken: "purchase_recorded",
      };
    }

    case "adjust_stock": {
      const resolved = resolveInventoryItemOrDisambiguate({
        inventory,
        itemName: args.itemName,
        preferredCategory: "racao",
        medications,
        toolName,
        args,
        petName: pet.name,
      });
      if ("disambiguation" in resolved) return resolved.disambiguation;
      if ("notFound" in resolved) {
        return {
          replyText: `📦 Não encontrei o item no estoque de *${pet.name}* para fazer o ajuste físico.`,
        };
      }
      const target = resolved.item;

      const rawQty = Number(args.newQuantity);
      if (isNaN(rawQty) || rawQty < 0) {
        return { replyText: "⚠️ Informe um valor válido para ajustar o estoque." };
      }

      const convertedQty = convertQuantityForTargetUnit(rawQty, args.unit, target.unit);
      const forecast = calculateStockForecast({
        currentQuantity: convertedQty,
        dailyConsumption: target.dailyConsumption,
        unit: target.unit,
        purchaseLeadTimeDays: target.purchaseLeadTimeDays,
      });

      await convex.mutation(api.inventory.recordTransaction, {
        inventoryItemId: target._id,
        type: "adjustment",
        quantity: convertedQty,
        userId,
        notes: args.notes || "Ajuste físico via WhatsApp",
        status: forecast.status,
        estimatedEndDate: forecast.estimatedEndDate
          ? forecast.estimatedEndDate.toISOString()
          : undefined,
      });

      const daysText =
        forecast.daysRemaining === Infinity
          ? "sob demanda"
          : `${Math.round(forecast.daysRemaining)} dia(s)`;

      return {
        replyText:
          `⚖️ *Estoque Ajustado!*\n\n` +
          `*${target.name}* de *${pet.name}* atualizado para *${convertedQty} ${target.unit}*.\n` +
          `📅 Previsão atual: dura aprox. *${daysText}* (status: *${forecast.status}*).`,
        actionTaken: "stock_adjusted",
      };
    }

    case "record_weight": {
      const weightVal = Number(args.weightKg);
      if (isNaN(weightVal) || weightVal <= 0 || weightVal >= 200) {
        return { replyText: "⚠️ Informe um peso válido em kg (ex: 18.5)." };
      }

      await convex.mutation(api.health.recordWeight, {
        petId: pet._id,
        userId,
        weight: weightVal,
        notes: args.notes || "Registrado via WhatsApp",
      });

      return {
        replyText: `⚖️ *Pesagem registrada!*\n\n*${pet.name}* atualizado para *${weightVal} kg* no prontuário! ✨`,
        actionTaken: "weight_recorded",
      };
    }

    case "record_clinical_note": {
      const content = (args.content || "").trim();
      if (!content) {
        return { replyText: "⚠️ Descreva a observação que deseja anotar no prontuário." };
      }

      await convex.mutation(api.health.recordClinicalNote, {
        petId: pet._id,
        authorId: userId,
        content,
        visibility: "ALL_TUTORS",
      });

      return {
        replyText:
          `📋 *Anotação salva no Prontuário!*\n\n` +
          `Registro salvo para *${pet.name}*:\n_"${content}"_\n\n` +
          `💡 Você pode consultar todo o histórico na aba Saúde ou na próxima consulta veterinária.`,
        actionTaken: "clinical_note_recorded",
      };
    }

    case "record_vaccine": {
      const vaccineName = (args.vaccineName || "Vacina").trim();
      const applicationDate = args.applicationDate || format(new Date(), "yyyy-MM-dd");

      await convex.mutation(api.health.recordVaccine, {
        petId: pet._id,
        userId,
        name: vaccineName,
        applicationDate,
        nextDueDate: args.nextDueDate || undefined,
        veterinarian: args.veterinarian || undefined,
        crmv: args.crmv || undefined,
        batch: args.batch || undefined,
        notes: args.notes || undefined,
      });

      const details: string[] = [`• Aplicação: *${applicationDate}*`];
      if (args.batch) details.push(`• Lote: *${args.batch}*`);
      if (args.nextDueDate) details.push(`• Próximo reforço: *${args.nextDueDate}*`);
      if (args.veterinarian) details.push(`• Veterinário: *${args.veterinarian}*`);

      return {
        replyText:
          `💉 *Vacina / Imunização Registrada!*\n\n` +
          `*${vaccineName}* cadastrada para *${pet.name}*:\n` +
          `${details.join("\n")}\n\n` +
          `✨ Já está disponível na carteirinha de Saúde no PetRec!`,
        actionTaken: "vaccine_recorded",
      };
    }

    case "create_medication": {
      const medName = (args.name || "Medicamento").trim();
      const normalizedTimes = normalizeMedicationTimes(
        Array.isArray(args.times) ? args.times : undefined,
        args.instructions
      );
      const qtyPerAdmin = Number(args.quantityPerAdministration) || 1;
      const initialStock = Number(args.initialStockQuantity) || 10;
      const unit = args.unit || "comprimidos";

      const existingMed = snapshot.medications.find(
        (m: any) =>
          m.status !== "rejected" &&
          normalizeText(m.name) === normalizeText(medName)
      );

      if (existingMed) {
        if (args.dosage && existingMed.dosage !== args.dosage && existingMed._id) {
          const existingTimes =
            Array.isArray(existingMed.schedules) && existingMed.schedules[0]?.times?.length
              ? existingMed.schedules[0].times
              : normalizedTimes;
          const existingQtyPerAdmin =
            existingMed.schedules?.[0]?.quantityPerAdministration || qtyPerAdmin;
          const existingCurrentQty =
            existingMed.inventoryItem?.currentQuantity ?? initialStock;
          const existingLeadDays =
            existingMed.inventoryItem?.purchaseLeadTimeDays ?? 5;

          await convex.mutation(api.medications.update, {
            medicationId: existingMed._id,
            userId,
            name: existingMed.name,
            dosage: args.dosage,
            unit: existingMed.unit || unit,
            instructions: args.instructions || existingMed.instructions,
            veterinarian: args.veterinarian || existingMed.veterinarian,
            times: existingTimes,
            quantityPerAdministration: existingQtyPerAdmin,
            currentQuantity: existingCurrentQty,
            purchaseLeadTimeDays: existingLeadDays,
          });
          existingMed.dosage = args.dosage;

          return {
            replyText:
              `💊 *Medicamento Atualizado!*\n\n` +
              `• Tratamento: *${existingMed.name}* (${args.dosage})\n` +
              `• Pet: *${pet.name}*\n` +
              `• Horários: *${existingTimes.join(", ")}*`,
            actionTaken: "medication_updated",
          };
        }

        return {
          replyText:
            `ℹ️ *${existingMed.name}*${existingMed.dosage ? ` (${existingMed.dosage})` : ""} já está cadastrado na rotina de *${pet.name}*.`,
          actionTaken: "medication_already_exists",
        };
      }

      const medId = await convex.mutation(api.medications.create, {
        petId: pet._id,
        userId,
        name: medName,
        dosage: args.dosage || undefined,
        unit,
        instructions: args.instructions || undefined,
        veterinarian: args.veterinarian || undefined,
        times: normalizedTimes,
        quantityPerAdministration: qtyPerAdmin,
        initialStockQuantity: initialStock,
        purchaseLeadTimeDays: 5,
        status: "active",
      });

      snapshot.medications.push({
        _id: medId,
        name: medName,
        dosage: args.dosage,
        unit,
        status: "active",
      });

      return {
        replyText:
          `💊 *Medicamento & Receita Cadastrados!*\n\n` +
          `• Tratamento: *${medName}*${args.dosage ? ` (${args.dosage})` : ""}\n` +
          `• Pet: *${pet.name}*\n` +
          `• Horários diários: *${normalizedTimes.join(", ")}* (${qtyPerAdmin} ${unit}/dose)\n` +
          `• Estoque inicial: *${initialStock} ${unit}*\n\n` +
          `⏰ A rotina já foi ativada no PetRec!`,
        actionTaken: "medication_created",
      };
    }

    case "create_inventory_item": {
      const itemName = (args.name || "Ração").trim();
      const category = args.category || "racao";
      const unit = args.unit || (category === "racao" ? "g" : "unidades");
      const initialQty =
        typeof args.initialQuantity === "number" && !isNaN(args.initialQuantity)
          ? Math.max(0, args.initialQuantity)
          : 0;

      const existing = snapshot.inventory.find(
        (i) => normalizeText(i.name) === normalizeText(itemName)
      );
      if (existing) {
        return {
          replyText:
            `ℹ️ *${existing.name}* já está cadastrado no estoque de *${pet.name}* (saldo atual: *${existing.currentQuantity} ${existing.unit}*).`,
          actionTaken: "inventory_item_already_exists",
        };
      }

      const itemId = await convex.mutation(api.inventory.createItem, {
        petId: pet._id,
        name: itemName,
        category,
        unit,
        currentQuantity: initialQty,
        dailyConsumption: 0,
        purchaseLeadTimeDays: 7,
        notes: args.notes || "Cadastrado via WhatsApp",
        userId,
      });

      snapshot.inventory.push({
        _id: itemId,
        name: itemName,
        category,
        unit,
        currentQuantity: initialQty,
        dailyConsumption: 0,
        purchaseLeadTimeDays: 7,
        status: initialQty > 0 ? "OK" : "SEM ESTOQUE",
        forecast: calculateStockForecast({
          currentQuantity: initialQty,
          dailyConsumption: 0,
          unit,
          purchaseLeadTimeDays: 7,
        }),
      });

      return {
        replyText:
          `📦 *Item Cadastrado no Estoque!*\n\n` +
          `• Item: *${itemName}*\n` +
          `• Pet: *${pet.name}*\n` +
          `• Categoria: *${category}* | Saldo inicial: *${initialQty} ${unit}*\n\n` +
          `💡 _Você pode informar compras ou consumo diário (ex: "Comprei 15kg de ${itemName}" ou "O consumo diário é 240g")._`,
        actionTaken: "inventory_item_created",
      };
    }

    case "update_daily_consumption": {
      const resolved = resolveInventoryItemOrDisambiguate({
        inventory,
        itemName: args.itemName,
        preferredCategory: "racao",
        toolName,
        args,
        petName: pet.name,
      });
      if ("disambiguation" in resolved) return resolved.disambiguation;
      if ("notFound" in resolved) {
        return {
          replyText: `🥣 Não encontrei nenhuma ração cadastrada no estoque de *${pet.name}* para configurar o consumo diário.`,
        };
      }
      const racao = resolved.item;
      const rawDaily = Number(args.dailyQuantityGrams);
      if (!rawDaily || rawDaily <= 0) {
        return { replyText: "⚠️ Informe um consumo diário válido (ex: 240g ou 2 comprimidos)." };
      }

      const sourceUnit = args.unit || (racao.category === "racao" ? "g" : racao.unit);
      const convertedDaily = convertQuantityForTargetUnit(rawDaily, sourceUnit, racao.unit);
      const forecast = calculateStockForecast({
        currentQuantity: racao.currentQuantity,
        dailyConsumption: convertedDaily,
        unit: racao.unit,
        purchaseLeadTimeDays: racao.purchaseLeadTimeDays,
      });

      await convex.mutation(api.inventory.updateParams, {
        id: racao._id,
        dailyConsumption: convertedDaily,
        status: forecast.status,
        estimatedEndDate: forecast.estimatedEndDate
          ? forecast.estimatedEndDate.toISOString()
          : undefined,
        userId,
      });

      const daysStr =
        forecast.daysRemaining === Infinity
          ? "indeterminado"
          : `${Math.round(forecast.daysRemaining)} dia(s)`;
      const endStr = forecast.estimatedEndDate
        ? format(forecast.estimatedEndDate, "dd/MM/yyyy", { locale: ptBR })
        : "não calculada";

      return {
        replyText:
          `🥣 *Consumo Diário Configurado!*\n\n` +
          `• Pet: *${pet.name}* | Item: *${racao.name}*\n` +
          `• Consumo definido: *${convertedDaily} ${racao.unit}/dia*\n` +
          `• Saldo atual (*${racao.currentQuantity} ${racao.unit}*): dura aprox. *${daysStr}* (até *${endStr}*, status: *${forecast.status}*).`,
        actionTaken: "daily_consumption_updated",
      };
    }

    case "create_pet": {
      const petName = (args.name || "").trim();
      const species = (args.species || "Cão").trim();
      if (!petName || petName.length < 2) {
        return { replyText: "⚠️ Informe um nome válido para cadastrar o pet." };
      }

      const duplicate = allPets.find(
        (p: any) => normalizeText(p.name) === normalizeText(petName)
      );
      if (duplicate) {
        return {
          replyText: `ℹ️ Já existe um pet chamado *${duplicate.name}* (${duplicate.species}) na sua conta.`,
          actionTaken: "pet_already_exists",
        };
      }

      const weightVal =
        typeof args.weightKg === "number" && args.weightKg > 0 && args.weightKg < 200
          ? args.weightKg
          : undefined;

      const created = await convex.mutation(api.pets.create, {
        userId,
        name: petName.charAt(0).toUpperCase() + petName.slice(1),
        species,
        breed: args.breed?.trim() || undefined,
        sex: args.sex?.trim() || undefined,
        birthDate: args.birthDate?.trim() || undefined,
        weight: weightVal,
        photo: getDefaultPetPhoto(species),
        notes: args.notes?.trim() || undefined,
        routineMode: "automatic_by_exception",
      });

      if (created?._id) {
        snapshot.allPets.push(created);
        await convex.mutation(api.whatsapp.updateSession, {
          userId,
          currentPetId: created._id,
          state: "IDLE",
        });
      }

      const shareCode =
        created?.shareCode ||
        (created?._id ? `PET-${String(created._id).slice(-6).toUpperCase()}` : "");

      return {
        replyText:
          `🎉 *Novo Pet Cadastrado!*\n\n` +
          `🐾 *${created?.name || petName}* (${species}` +
          `${args.breed ? ` • ${args.breed}` : ""}` +
          `${args.sex ? ` • ${args.sex}` : ""}` +
          `${weightVal ? ` • ${weightVal} kg` : ""})\n` +
          `${shareCode ? `🔑 Código de compartilhamento: \`${shareCode}\`\n` : ""}` +
          `\n🔄 Foco da conversa alternado automaticamente para *${created?.name || petName}*!`,
        actionTaken: "pet_created",
        newActivePetId: created?._id ? String(created._id) : undefined,
      };
    }

    case "update_pet": {
      const targetPet =
        (args.petName
          ? allPets.find((p: any) => normalizeText(p.name) === normalizeText(args.petName))
          : null) || pet;

      if (args.routineMode === "manual" || args.routineMode === "automatic_by_exception") {
        await convex.mutation(api.pets.setRoutineMode, {
          petId: targetPet._id,
          routineMode: args.routineMode,
          userId,
        });
        targetPet.routineMode = args.routineMode;

        const hasProfileChanges = Boolean(
          args.newName ||
            args.species ||
            args.breed ||
            args.sex ||
            args.birthDate ||
            args.microchip ||
            args.color ||
            args.notes
        );

        if (!hasProfileChanges) {
          return {
            replyText:
              args.routineMode === "automatic_by_exception"
                ? `🔄 *Modo por Exceção Ativado para ${targetPet.name}!*\n\nRações e remédios passam a ser baixados automaticamente conforme a rotina configurada.`
                : `✍️ *Modo Manual Ativado para ${targetPet.name}!*\n\nRações e doses serão baixadas apenas quando você confirmar.`,
            actionTaken: "routine_mode_updated",
          };
        }
      }

      const nextName = args.newName?.trim() || targetPet.name;
      const nextSpecies = args.species?.trim() || targetPet.species;
      const updated = await convex.mutation(api.pets.update, {
        petId: targetPet._id,
        name: nextName,
        species: nextSpecies,
        breed: args.breed !== undefined ? args.breed?.trim() || undefined : targetPet.breed,
        sex: args.sex !== undefined ? args.sex?.trim() || undefined : targetPet.sex,
        birthDate: args.birthDate !== undefined ? args.birthDate?.trim() || undefined : targetPet.birthDate,
        weight: targetPet.weight,
        photo: targetPet.photo,
        color: args.color !== undefined ? args.color?.trim() || undefined : targetPet.color,
        microchip: args.microchip !== undefined ? args.microchip?.trim() || undefined : targetPet.microchip,
        notes: args.notes !== undefined ? args.notes?.trim() || undefined : targetPet.notes,
        routineMode: args.routineMode || targetPet.routineMode,
      });

      const details: string[] = [];
      if (updated?.name) details.push(`• Nome: *${updated.name}*`);
      if (updated?.species) details.push(`• Espécie: *${updated.species}*`);
      if (updated?.breed) details.push(`• Raça: *${updated.breed}*`);
      if (updated?.sex) details.push(`• Sexo: *${updated.sex}*`);
      if (updated?.birthDate) details.push(`• Nascimento: *${updated.birthDate}*`);
      if (updated?.color) details.push(`• Pelagem: *${updated.color}*`);
      if (updated?.microchip) details.push(`• Microchip: *${updated.microchip}*`);

      return {
        replyText: `🐾 *Perfil de ${nextName} Atualizado!*\n\n${details.join("\n")}`,
        actionTaken: "pet_updated",
      };
    }

    case "delete_pet": {
      const targetName = (args.petName || "").trim();
      const targetPet = targetName
        ? allPets.find((p: any) => {
            const pNorm = normalizeText(p.name);
            const tNorm = normalizeText(targetName);
            return pNorm === tNorm || pNorm.includes(tNorm) || tNorm.includes(pNorm);
          })
        : undefined;

      if (!targetPet) {
        return {
          replyText: `⚠️ Não encontrei o pet *${targetName || "informado"}* na sua conta.`,
        };
      }

      await convex.mutation(api.pets.remove, {
        petId: targetPet._id,
        userId,
      });

      const remaining = allPets.filter((p: any) => String(p._id) !== String(targetPet._id));
      const fallbackPet = remaining[0];

      await convex.mutation(api.whatsapp.updateSession, {
        userId,
        currentPetId: fallbackPet ? fallbackPet._id : undefined,
        state: remaining.length === 0 ? "WAITING_FIRST_PET" : "IDLE",
      });

      return {
        replyText:
          `🗑️ *Pet Removido:* *${targetPet.name}* foi excluído da sua conta.\n` +
          (fallbackPet
            ? `🐾 Foco alternado para *${fallbackPet.name}*.`
            : `Envie *"Nome, espécie, peso"* quando quiser cadastrar um novo pet.`),
        actionTaken: "pet_deleted",
        nextState: remaining.length === 0 ? "WAITING_FIRST_PET" : "IDLE",
        newActivePetId: fallbackPet ? String(fallbackPet._id) : undefined,
      };
    }

    case "list_pets": {
      if (!allPets.length) {
        return { replyText: "🐾 Você ainda não possui pets vinculados." };
      }

      const lines = allPets.map((p: any) => {
        const code = p.shareCode || `PET-${String(p._id).slice(-6).toUpperCase()}`;
        const activeMark = String(p._id) === String(pet._id) ? " ✅ *[Em foco]*" : "";
        const modeLabel = p.routineMode === "manual" ? "Manual" : "Por Exceção";
        return (
          `• *${p.name}* (${p.species}${p.breed ? `, ${p.breed}` : ""})${activeMark}\n` +
          `  Peso: ${p.weight ? `${p.weight} kg` : "?"} • Rotina: ${modeLabel} • Código: \`${code}\``
        );
      });

      return {
        replyText:
          `🐾 *Seus Pets no PetRec (${allPets.length}):*\n\n${lines.join("\n\n")}\n\n` +
          `💡 _Envie "trocar para [nome]" para alternar, ou "Cadastre o pet [Nome], [espécie], [peso]kg" para adicionar outro._`,
        actionTaken: "question_answered",
      };
    }

    case "list_medications": {
      if (!medications.length) {
        return {
          replyText: `💊 *${pet.name}* não possui medicamentos cadastrados no momento.`,
          actionTaken: "question_answered",
        };
      }

      const lines = medications.map((m: any) => {
        const sched = m.schedules?.[0];
        const times = Array.isArray(sched?.times) && sched.times.length > 0 ? sched.times.join(", ") : "--:--";
        const doseLabel = `${sched?.quantityPerAdministration || 1} ${m.unit || "un"}`;
        const stockLabel = m.inventoryItem
          ? ` | Estoque: ${m.inventoryItem.currentQuantity} ${m.inventoryItem.unit} (${m.inventoryItem.status})`
          : "";
        const statusTag = m.status === "pending_tutor_approval" ? " ⏳ [Aguardando aprovação]" : "";
        return (
          `• *${m.name}*${m.dosage ? ` (${m.dosage})` : ""}${statusTag}\n` +
          `  Horários: *${times}* • Dose: ${doseLabel}${stockLabel}` +
          `${m.instructions ? `\n  _${m.instructions}_` : ""}`
        );
      });

      return {
        replyText:
          `💊 *Medicamentos Cadastrados — ${pet.name}:*\n\n${lines.join("\n\n")}\n\n` +
          `💡 _Você pode enviar "Muda o horário do [Remédio] para 20h" ou "Parou de tomar [Remédio]"._`,
        actionTaken: "question_answered",
      };
    }

    case "update_medication": {
      const candidates = findMatchingMedicationCandidates(medications, args.medicationName);
      if (candidates.length === 0) {
        return {
          replyText: `💊 Não encontrei o medicamento *${args.medicationName || ""}* na ficha de *${pet.name}*.`,
        };
      }
      const target = candidates[0];
      const sched = target.schedules?.[0];
      const currentTimes = Array.isArray(sched?.times) && sched.times.length > 0 ? sched.times : ["08:00"];
      const nextTimes =
        Array.isArray(args.times) && args.times.length > 0
          ? normalizeMedicationTimes(args.times)
          : currentTimes;
      const nextQtyPerAdmin =
        typeof args.quantityPerAdministration === "number" && args.quantityPerAdministration > 0
          ? args.quantityPerAdministration
          : sched?.quantityPerAdministration || 1;
      const nextCurrentStock =
        typeof args.currentQuantity === "number" && args.currentQuantity >= 0
          ? args.currentQuantity
          : target.inventoryItem?.currentQuantity ?? 0;

      await convex.mutation(api.medications.update, {
        medicationId: target._id,
        userId,
        name: args.newName?.trim() || target.name,
        activeIngredient: target.activeIngredient,
        presentation: target.presentation,
        dosage: args.dosage !== undefined ? args.dosage : target.dosage,
        unit: args.unit || target.unit,
        instructions: args.instructions !== undefined ? args.instructions : target.instructions,
        veterinarian: args.veterinarian !== undefined ? args.veterinarian : target.veterinarian,
        times: nextTimes,
        quantityPerAdministration: nextQtyPerAdmin,
        currentQuantity: nextCurrentStock,
        purchaseLeadTimeDays: target.inventoryItem?.purchaseLeadTimeDays ?? 5,
        notes: target.notes,
      });

      return {
        replyText:
          `💊 *Medicamento Atualizado!*\n\n` +
          `• Nome: *${args.newName?.trim() || target.name}*${
            args.dosage || target.dosage ? ` (${args.dosage || target.dosage})` : ""
          }\n` +
          `• Horários diários: *${nextTimes.join(", ")}* (${nextQtyPerAdmin} ${args.unit || target.unit || "un"}/dose)\n` +
          `• Estoque: *${nextCurrentStock} ${args.unit || target.unit || "un"}*`,
        actionTaken: "medication_updated",
      };
    }

    case "delete_medication": {
      const candidates = findMatchingMedicationCandidates(medications, args.medicationName);
      if (candidates.length === 0) {
        return {
          replyText: `💊 Não encontrei o medicamento *${args.medicationName || ""}* na ficha de *${pet.name}*.`,
        };
      }
      const target = candidates[0];
      await convex.mutation(api.medications.remove, {
        medicationId: target._id,
        userId,
      });

      return {
        replyText: `🗑️ *Medicamento Excluído:* *${target.name}* e seu cronograma/estoque foram removidos de *${pet.name}*.`,
        actionTaken: "medication_deleted",
      };
    }

    case "delete_inventory_item": {
      const resolved = resolveInventoryItemOrDisambiguate({
        inventory,
        itemName: args.itemName,
        toolName,
        args,
        petName: pet.name,
      });
      if ("disambiguation" in resolved) return resolved.disambiguation;
      if ("notFound" in resolved) {
        return {
          replyText: `📦 Não encontrei *${args.itemName}* no estoque de *${pet.name}*.`,
        };
      }
      const target = resolved.item;
      await convex.mutation(api.inventory.deleteItem, {
        id: target._id,
        userId,
      });

      return {
        replyText: `🗑️ *Item Removido do Estoque:* *${target.name}* foi excluído de *${pet.name}*.`,
        actionTaken: "inventory_item_deleted",
      };
    }

    case "update_inventory_lead_time": {
      const days = Math.max(1, Math.min(60, Math.round(Number(args.purchaseLeadTimeDays) || 5)));
      const resolved = resolveInventoryItemOrDisambiguate({
        inventory,
        itemName: args.itemName,
        toolName,
        args,
        petName: pet.name,
      });
      if ("disambiguation" in resolved) return resolved.disambiguation;
      if ("notFound" in resolved) {
        return {
          replyText: `📦 Não encontrei *${args.itemName}* no estoque de *${pet.name}*.`,
        };
      }
      const target = resolved.item;
      await convex.mutation(api.inventory.updateItem, {
        id: target._id,
        purchaseLeadTimeDays: days,
        userId,
      });

      return {
        replyText:
          `⏰ *Antecedência de Alerta Atualizada!*\n\n` +
          `O alerta de compra de *${target.name}* (*${pet.name}*) agora avisará com *${days} dia(s)* de antecedência.`,
        actionTaken: "inventory_lead_time_updated",
      };
    }

    case "add_shopping_list_item": {
      const itemName = (args.itemName || "").trim();
      if (!itemName) {
        return { replyText: "⚠️ Informe o nome do item para adicionar à lista de compras." };
      }

      const matchedInv = findMatchingInventoryItem(inventory, itemName);
      const qty = typeof args.quantity === "number" && args.quantity > 0 ? args.quantity : 1;
      const unit = args.unit?.trim() || matchedInv?.unit || "un";

      await convex.mutation(api.inventory.addShoppingItem, {
        petId: pet._id,
        inventoryItemId: matchedInv?._id,
        customName: matchedInv ? matchedInv.name : itemName.charAt(0).toUpperCase() + itemName.slice(1),
        quantity: qty,
        unit,
        userId,
      });

      return {
        replyText:
          `🛒 *Item Adicionado à Lista de Compras!*\n\n` +
          `• *${matchedInv ? matchedInv.name : itemName}* (${qty} ${unit}) incluído para *${pet.name}*.`,
        actionTaken: "shopping_item_added",
      };
    }

    case "toggle_shopping_list_item": {
      const targetName = normalizeText(args.itemName || "");
      const desiredPurchased = args.isPurchased !== false;
      const candidates = shoppingList.filter((s: any) =>
        desiredPurchased ? !s.isPurchased : Boolean(s.isPurchased)
      );
      const found = candidates.find((s: any) => {
        const label = normalizeText(s.customName || s.inventoryItem?.name || "");
        return label && (label.includes(targetName) || targetName.includes(label));
      });

      if (!found) {
        return {
          replyText: `🛒 Não encontrei *${args.itemName}* ${desiredPurchased ? "pendente" : "comprado"} na lista de compras de *${pet.name}*.`,
        };
      }

      await convex.mutation(api.inventory.toggleShoppingItem, {
        id: found._id,
        isPurchased: desiredPurchased,
        userId,
      });

      const label = found.customName || found.inventoryItem?.name || args.itemName;
      return {
        replyText: desiredPurchased
          ? `✅ *${label}* marcado como comprado na lista de *${pet.name}*!`
          : `🔄 *${label}* recolocado como pendente na lista de *${pet.name}*.`,
        actionTaken: "shopping_item_toggled",
      };
    }

    case "list_purchases": {
      const purchases = await convex.query(api.inventory.listPurchases, {
        petId: pet._id,
      });
      if (!purchases || purchases.length === 0) {
        return {
          replyText: `🧾 Nenhuma compra com valor registrada até o momento para *${pet.name}*.\n\n💡 _Experimente: "Comprei 15kg de ração por R$ 240 na Cobasi"._`,
          actionTaken: "question_answered",
        };
      }

      const totalSpent = purchases.reduce((acc: number, p: any) => acc + (Number(p.total) || 0), 0);
      const lines = purchases.slice(0, 6).map((p: any) => {
        const dStr = p.date ? format(new Date(p.date), "dd/MM/yyyy", { locale: ptBR }) : "--/--";
        const itemSummary = Array.isArray(p.items) && p.items.length > 0
          ? p.items.map((it: any) => it.inventoryItem?.name || "Item").join(", ")
          : p.notes || "Compra";
        return `• ${dStr} — *R$ ${(Number(p.total) || 0).toFixed(2).replace(".", ",")}* (${p.supplier || "Loja"})\n  _${itemSummary}_`;
      });

      return {
        replyText:
          `🧾 *Histórico de Compras — ${pet.name}:*\n\n${lines.join("\n\n")}\n\n` +
          `💰 *Total acumulado:* R$ ${totalSpent.toFixed(2).replace(".", ",")}`,
        actionTaken: "question_answered",
      };
    }

    case "record_appointment": {
      const title = (args.title || "Consulta Veterinária").trim();
      const type = args.type || "consulta";
      const date = args.date || format(new Date(), "yyyy-MM-dd");
      const time = args.time || "09:00";

      await convex.mutation(api.health.recordAppointment, {
        petId: pet._id,
        userId,
        title,
        type,
        date,
        time,
        veterinarian: args.veterinarian || undefined,
        location: args.location || undefined,
        notes: args.notes || undefined,
      });

      return {
        replyText:
          `📅 *Compromisso Agendado!*\n\n` +
          `• *${title}* (${type}) para *${pet.name}*\n` +
          `• Data: *${date}* às *${time}*` +
          `${args.veterinarian ? `\n• Veterinário: *${args.veterinarian}*` : ""}` +
          `${args.location ? `\n• Local: *${args.location}*` : ""}`,
        actionTaken: "appointment_recorded",
      };
    }

    case "list_appointments": {
      const appts = [...(health.appointments || [])].sort((a: any, b: any) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );

      if (appts.length === 0) {
        return {
          replyText: `📅 *${pet.name}* não possui consultas ou compromissos agendados.\n\n💡 _Envie por exemplo: "Agendar consulta dia 25/11/2026 às 14:30 com Dra. Camila"._`,
          actionTaken: "question_answered",
        };
      }

      const lines = appts.map(
        (a: any) =>
          `• *${a.title}* (${a.type})\n  📆 ${a.date} às ${a.time}${
            a.veterinarian ? ` • ${a.veterinarian}` : ""
          }${a.location ? ` • ${a.location}` : ""}`
      );

      return {
        replyText: `📅 *Agenda de Saúde — ${pet.name}:*\n\n${lines.join("\n\n")}`,
        actionTaken: "question_answered",
      };
    }

    case "review_prescription": {
      const pendingMeds = medications.filter((m: any) => m.status === "pending_tutor_approval");
      if (pendingMeds.length === 0) {
        return {
          replyText: `ℹ️ *${pet.name}* não possui nenhuma prescrição veterinária aguardando aprovação no momento.`,
        };
      }

      const target = args.medicationName
        ? findMatchingMedicationCandidates(pendingMeds, args.medicationName)[0]
        : pendingMeds[0];

      if (!target) {
        return {
          replyText: `⚠️ Não encontrei prescrição pendente para *${args.medicationName}*.`,
        };
      }

      if (args.action === "reject") {
        await convex.mutation(api.medications.rejectPrescription, {
          medicationId: target._id,
          userId,
          notes: args.notes || undefined,
        });
        return {
          replyText: `❌ Prescrição de *${target.name}* para *${pet.name}* foi recusada.`,
          actionTaken: "prescription_rejected",
        };
      }

      const initialQty =
        typeof args.initialStockQuantity === "number" && args.initialStockQuantity >= 0
          ? args.initialStockQuantity
          : 10;

      await convex.mutation(api.medications.approvePrescription, {
        medicationId: target._id,
        userId,
        initialStockQuantity: initialQty,
      });

      return {
        replyText:
          `✅ *Prescrição Aprovada!*\n\n` +
          `O tratamento com *${target.name}* foi ativado para *${pet.name}* com estoque inicial de *${initialQty} ${target.unit || "un"}*.`,
        actionTaken: "prescription_approved",
      };
    }

    case "manage_health_record": {
      const hint = normalizeText(args.targetHint || "");

      if (args.recordType === "clinical_note") {
        const notes = [...(health.clinicalNotes || [])].sort(
          (a: any, b: any) => (b._creationTime || 0) - (a._creationTime || 0)
        );
        const target = hint
          ? notes.find((n: any) => normalizeText(n.content || "").includes(hint))
          : notes[0];
        if (!target) {
          return { replyText: `📋 Não encontrei nenhuma nota clínica compatível no prontuário de *${pet.name}*.` };
        }
        if (args.action === "delete") {
          await convex.mutation(api.health.deleteClinicalNote, {
            noteId: target._id,
            userId,
          });
          return {
            replyText: `🗑️ *Nota Clínica Excluída:* _"${target.content}"_ foi removida do prontuário de *${pet.name}*.`,
            actionTaken: "health_record_deleted",
          };
        }
        const nextContent = (args.newContent || "").trim();
        if (!nextContent) {
          return { replyText: "⚠️ Informe o novo texto para atualizar a nota clínica." };
        }
        await convex.mutation(api.health.updateClinicalNote, {
          noteId: target._id,
          userId,
          content: nextContent,
        });
        return {
          replyText: `✏️ *Nota Clínica Atualizada:*\n_"${nextContent}"_`,
          actionTaken: "health_record_updated",
        };
      }

      if (args.recordType === "weight") {
        const weights = [...(health.weights || [])].sort(
          (a: any, b: any) =>
            new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime() ||
            (b._creationTime || 0) - (a._creationTime || 0)
        );
        const target = weights[0];
        if (!target) {
          return { replyText: `⚖️ Não há pesagens registradas para *${pet.name}*.` };
        }
        if (args.action === "delete") {
          await convex.mutation(api.health.deleteWeight, {
            weightId: target._id,
            userId,
          });
          return {
            replyText: `🗑️ *Pesagem Excluída:* Registro de *${target.weight} kg* removido do histórico de *${pet.name}*.`,
            actionTaken: "health_record_deleted",
          };
        }
        const newW = Number(args.newWeightKg);
        if (!newW || newW <= 0 || newW >= 200) {
          return { replyText: "⚠️ Informe um novo peso válido em kg." };
        }
        await convex.mutation(api.health.updateWeight, {
          weightId: target._id,
          userId,
          weight: newW,
          date: args.newDate || target.date,
          notes: target.notes,
        });
        return {
          replyText: `✏️ *Pesagem Atualizada:* Último peso de *${pet.name}* ajustado para *${newW} kg*.`,
          actionTaken: "health_record_updated",
        };
      }

      if (args.recordType === "vaccine") {
        const vaccines = [...(health.vaccines || [])].sort(
          (a: any, b: any) => (b._creationTime || 0) - (a._creationTime || 0)
        );
        const target = hint
          ? vaccines.find((v: any) => normalizeText(v.name || "").includes(hint))
          : vaccines[0];
        if (!target) {
          return { replyText: `💉 Não encontrei essa vacina no prontuário de *${pet.name}*.` };
        }
        if (args.action === "delete") {
          await convex.mutation(api.health.deleteVaccine, {
            vaccineId: target._id,
            userId,
          });
          return {
            replyText: `🗑️ *Vacina Excluída:* *${target.name}* foi removida da carteirinha de *${pet.name}*.`,
            actionTaken: "health_record_deleted",
          };
        }
        await convex.mutation(api.health.updateVaccine, {
          vaccineId: target._id,
          userId,
          name: args.newTitle?.trim() || target.name,
          applicationDate: args.newDate || target.applicationDate,
          nextDueDate: args.newNextDueDate !== undefined ? args.newNextDueDate : target.nextDueDate,
          veterinarian: target.veterinarian,
          crmv: target.crmv,
          batch: target.batch,
          notes: target.notes,
        });
        return {
          replyText: `✏️ *Vacina Atualizada:* *${args.newTitle?.trim() || target.name}* de *${pet.name}* salva com sucesso.`,
          actionTaken: "health_record_updated",
        };
      }

      if (args.recordType === "appointment") {
        const appts = [...(health.appointments || [])].sort(
          (a: any, b: any) => (b._creationTime || 0) - (a._creationTime || 0)
        );
        const target = hint
          ? appts.find((a: any) => normalizeText(a.title || "").includes(hint))
          : appts[0];
        if (!target) {
          return { replyText: `📅 Não encontrei nenhum compromisso compatível para *${pet.name}*.` };
        }
        if (args.action === "delete") {
          await convex.mutation(api.health.deleteAppointment, {
            appointmentId: target._id,
            userId,
          });
          return {
            replyText: `🗑️ *Compromisso Cancelado/Excluído:* *${target.title}* (${target.date} às ${target.time}) removido da agenda de *${pet.name}*.`,
            actionTaken: "health_record_deleted",
          };
        }
        await convex.mutation(api.health.updateAppointment, {
          appointmentId: target._id,
          userId,
          title: args.newTitle?.trim() || target.title,
          type: target.type,
          date: args.newDate || target.date,
          time: args.newTime || target.time,
          location: target.location,
          veterinarian: target.veterinarian,
          notes: target.notes,
        });
        return {
          replyText: `✏️ *Compromisso Atualizado:* *${args.newTitle?.trim() || target.title}* (${args.newDate || target.date} às ${args.newTime || target.time}).`,
          actionTaken: "health_record_updated",
        };
      }

      return { replyText: "⚠️ Tipo de registro de saúde inválido." };
    }

    case "get_pet_share_code_or_invite": {
      const petDetails = await convex.query(api.pets.getById, { petId: pet._id });
      const shareCode = petDetails?.shareCode || `PET-${String(pet._id).slice(-6).toUpperCase()}`;
      const appUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_HOST_URL ||
        "https://petrec-woad.vercel.app"
      ).replace(/\/+$/, "");

      if (args.createInvite || args.invitedName || args.invitedEmail || args.invitedPhone) {
        const res = await convex.mutation(api.users.inviteOrAddMember, {
          petId: pet._id,
          invitedName: args.invitedName?.trim() || undefined,
          invitedEmail: args.invitedEmail?.trim() || undefined,
          invitedPhone: args.invitedPhone?.trim() || undefined,
          invitedById: userId,
          role: args.role || "caregiver",
          accessDays: typeof args.accessDays === "number" ? args.accessDays : undefined,
        });
        const token = res?.invitation?.token || shareCode;
        return {
          replyText:
            `🤝 *Convite Gerado para ${pet.name}!*\n\n` +
            `• Código do convite: \`${token}\`\n` +
            `• Link direto: ${appUrl}/convite/${token}\n\n` +
            `💡 _A pessoa convidada pode abrir o link ou enviar \`${token}\` aqui no WhatsApp do PetRec para se vincular na hora._`,
          actionTaken: "invite_created",
        };
      }

      return {
        replyText:
          `🔑 *Compartilhamento de ${pet.name}:*\n\n` +
          `• Código permanente do pet: \`${shareCode}\`\n` +
          `• Link de acesso: ${appUrl}/convite/${shareCode}\n\n` +
          `💡 _Para convidar outro tutor ou veterinário, compartilhe o código \`${shareCode}\` ou peça: "Gerar convite para [Nome] como veterinário"._`,
        actionTaken: "question_answered",
      };
    }

    case "list_pet_members": {
      const petDetails = await convex.query(api.pets.getById, { petId: pet._id });
      const members = petDetails?.members || [];
      if (members.length === 0) {
        return {
          replyText: `👥 *${pet.name}* não possui membros carregados.`,
          actionTaken: "question_answered",
        };
      }

      const lines = members.map((m: any) => {
        const roleLabel =
          m.role === "owner"
            ? "Tutor(a) Principal"
            : m.role === "co_owner"
            ? "Coproprietário(a)"
            : m.role === "vet_limited"
            ? "Médico Veterinário"
            : m.role === "clinic_admin"
            ? "Clínica / Recepção"
            : m.role === "caregiver_pro"
            ? "Cuidador Pro"
            : m.role === "viewer"
            ? "Visualizador"
            : "Tutor Familiar";
        const prefs = resolveNotificationPreferences(m.role, m.notificationPreferences);
        const activeCats = ALL_NOTIFICATION_CATEGORY_KEYS.filter((k) => prefs[k]).map((k) => {
          const meta = getCategoryMeta(k);
          return `${meta.emoji} ${meta.shortLabel}`;
        });
        const notifStatus =
          m.notifyWhatsApp === false
            ? "🔕 Geral silenciado"
            : activeCats.length > 0
            ? `🔔 ${activeCats.join(", ")}`
            : "🔕 Todas categorias silenciadas";
        return `• *${m.user?.name || "Tutor"}* — ${roleLabel}\n  ${notifStatus}`;
      });

      return {
        replyText: `👥 *Equipe de Cuidados — ${pet.name}:*\n\n${lines.join("\n")}`,
        actionTaken: "question_answered",
      };
    }

    case "toggle_whatsapp_notifications": {
      const petDetails = await convex.query(api.pets.getById, { petId: pet._id });
      const members = petDetails?.members || [];
      const selfMembership = members.find(
        (m: any) => String(m.userId) === String(userId)
      );

      let targetMembership = selfMembership;
      if (args.targetMemberName && String(args.targetMemberName).trim()) {
        const targetHint = normalizeText(String(args.targetMemberName));
        const matched = members.find((m: any) => {
          const memberNameNorm = normalizeText(m.user?.name || "");
          if (
            memberNameNorm &&
            (memberNameNorm === targetHint ||
              memberNameNorm.includes(targetHint) ||
              targetHint.includes(memberNameNorm))
          ) {
            return true;
          }
          if (
            (targetHint === "vet" || targetHint.includes("veterinari")) &&
            m.role === "vet_limited"
          ) {
            return true;
          }
          if (
            (targetHint.includes("clinica") || targetHint.includes("recepcao")) &&
            m.role === "clinic_admin"
          ) {
            return true;
          }
          if (
            (targetHint.includes("cuidador") || targetHint.includes("sitter")) &&
            (m.role === "caregiver" || m.role === "caregiver_pro")
          ) {
            return true;
          }
          if (targetHint.includes("coproprietari") && m.role === "co_owner") {
            return true;
          }
          if (targetHint.includes("visualiz") && m.role === "viewer") {
            return true;
          }
          return false;
        });

        if (!matched) {
          return {
            replyText: `⚠️ Não encontrei o membro *${args.targetMemberName}* vinculado a *${pet.name}*. Envie *"Quem são os tutores?"* para conferir os nomes.`,
          };
        }
        targetMembership = matched;
      }

      if (!targetMembership) {
        return { replyText: `⚠️ Não encontrei seu vínculo com *${pet.name}*.` };
      }

      const isSelf = String(targetMembership.userId) === String(userId);
      const actorCanManage =
        selfMembership?.isPrimary === true ||
        selfMembership?.role === "owner" ||
        selfMembership?.role === "co_owner";

      const validCategories: NotificationCategory[] = Array.isArray(args.categories)
        ? args.categories.filter((c: any): c is NotificationCategory =>
            ALL_NOTIFICATION_CATEGORY_KEYS.includes(c)
          )
        : [];

      if ((args.showCurrent || (validCategories.length === 0 && typeof args.enabled !== "boolean")) && targetMembership) {
        const currentPrefs = resolveNotificationPreferences(
          targetMembership.role,
          targetMembership.notificationPreferences
        );
        const ownerLabel = isSelf ? "Suas notificações" : `Notificações de *${targetMembership.user?.name || "Membro"}*`;
        const masterLabel =
          targetMembership.notifyWhatsApp === false
            ? "🔕 *Status geral:* Silenciado"
            : "🔔 *Status geral:* Ativo";
        return {
          replyText:
            `⚙️ *${ownerLabel} — ${pet.name}*\n` +
            `${masterLabel}\n` +
            `${formatNotificationPreferencesSummary(currentPrefs)}\n\n` +
            `💡 _Exemplos: "Não receber avisos de compra de remédio", "Ativar apenas notas clínicas para o veterinário" ou "Silenciar notificações"._`,
          actionTaken: "question_answered",
        };
      }

      if (!isSelf && !actorCanManage) {
        return {
          replyText: `🔒 Apenas o proprietário ou coproprietário de *${pet.name}* pode alterar as notificações de outro membro.`,
        };
      }

      const targetLabel = isSelf ? "para você" : `para *${targetMembership.user?.name || "o membro"}*`;

      if (args.onlyCategories && validCategories.length > 0) {
        const nextPrefs = ALL_NOTIFICATION_CATEGORY_KEYS.reduce((acc, key) => {
          acc[key] = validCategories.includes(key);
          return acc;
        }, {} as NotificationPreferences);

        await convex.mutation(api.users.toggleMemberWhatsAppNotifications, {
          memberId: targetMembership._id,
          notifyWhatsApp: true,
          notificationPreferences: nextPrefs,
          actorUserId: userId,
        });

        return {
          replyText:
            `🔔 *Preferências Exclusivas Atualizadas (${targetLabel}) — ${pet.name}:*\n\n` +
            `${formatNotificationPreferencesSummary(nextPrefs)}`,
          actionTaken: "notifications_toggled",
        };
      }

      if (validCategories.length > 0) {
        const enableFlag = typeof args.enabled === "boolean" ? args.enabled : true;
        const categoryUpdates: Partial<NotificationPreferences> = {};
        for (const cat of validCategories) {
          categoryUpdates[cat] = enableFlag;
        }

        const res = await convex.mutation(api.users.toggleMemberWhatsAppNotifications, {
          memberId: targetMembership._id,
          categoryUpdates,
          actorUserId: userId,
        });

        const updatedPrefs = resolveNotificationPreferences(
          targetMembership.role,
          res?.notificationPreferences
        );
        const catNames = validCategories.map((c) => {
          const meta = getCategoryMeta(c);
          return `${meta.emoji} ${meta.label}`;
        });

        return {
          replyText:
            `${enableFlag ? "🔔" : "🔕"} *Categorias ${
              enableFlag ? "Ativadas" : "Silenciadas"
            } (${targetLabel}) — ${pet.name}:*\n` +
            `Alterado: ${catNames.join(", ")}\n\n` +
            `${formatNotificationPreferencesSummary(updatedPrefs)}`,
          actionTaken: "notifications_toggled",
        };
      }

      const enabled = Boolean(args.enabled);
      await convex.mutation(api.users.toggleMemberWhatsAppNotifications, {
        memberId: targetMembership._id,
        notifyWhatsApp: enabled,
        actorUserId: userId,
      });

      return {
        replyText: isSelf
          ? enabled
            ? `🔔 *Notificações Ativadas!*\nVocê voltará a receber avisos de atividades de outros tutores de *${pet.name}* no WhatsApp.`
            : `🔕 *Notificações Silenciadas!*\nVocê não receberá avisos de rotina de outros tutores de *${pet.name}* no WhatsApp (pode reativar quando quiser enviando *"Ativar notificações"*).`
          : enabled
          ? `🔔 *Notificações Ativadas ${targetLabel}!*\n*${targetMembership.user?.name}* voltará a receber alertas de *${pet.name}* no WhatsApp.`
          : `🔕 *Notificações Silenciadas ${targetLabel}!*\n*${targetMembership.user?.name}* não receberá mais alertas de *${pet.name}* no WhatsApp.`,
        actionTaken: "notifications_toggled",
      };
    }

    case "answer_question": {
      return {
        replyText: args.answerText || `🐾 Tudo certo com *${pet.name}*!`,
        actionTaken: "question_answered",
      };
    }

    default:
      return {
        replyText: `🐾 Entendi! Você pode conferir tudo atualizado no painel de *${pet.name}*.`,
      };
  }
}

/**
 * Resolve frações ou termos coloquiais de quantidade de ração em português.
 */
function parseFeedingExceptionFromText(clean: string): {
  quantityNotConsumedGrams?: number;
  fraction?: number;
  reason: string;
} | null {
  const isFeedingContext =
    clean.includes("racao") ||
    clean.includes("comida") ||
    clean.includes("pote") ||
    clean.includes("comedouro") ||
    clean.includes("comer") ||
    clean.includes("comeu") ||
    clean.includes("almo") ||
    clean.includes("jantar") ||
    clean.includes("cafe") ||
    clean.includes("manha") ||
    clean.includes("tarde") ||
    clean.includes("noite") ||
    clean.includes("jejum") ||
    clean.includes("refeicao");

  const hasNegationOrLeftover =
    clean.includes("deixou") ||
    clean.includes("sobrou") ||
    clean.includes("nao comeu") ||
    clean.includes("nao quis") ||
    clean.includes("recusou") ||
    clean.includes("jejum") ||
    clean.includes("nao dei") ||
    clean.includes("comeu so") ||
    clean.includes("comeu apenas") ||
    clean.includes("comeu metade") ||
    clean.includes("pulou a refeicao");

  const gramsMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gramas)\b/);
  const hasExplicitFoodGrams =
    Boolean(gramsMatch) && !clean.includes("kg") && !clean.includes("kilo") && !clean.includes("quilo");

  if (!hasNegationOrLeftover) return null;
  // Evita roubar frases explícitas de remédio sem menção a comida
  if (
    (clean.includes("remedio") ||
      clean.includes("comprimido") ||
      clean.includes("dose") ||
      clean.includes("cartela")) &&
    !clean.includes("racao") &&
    !clean.includes("comida") &&
    !clean.includes("pote")
  ) {
    return null;
  }
  if (!isFeedingContext && !clean.includes("jejum") && !hasExplicitFoodGrams) return null;

  if (gramsMatch) {
    const g = parseFloat(gramsMatch[1].replace(",", "."));
    return {
      quantityNotConsumedGrams: g,
      reason: "Sobras / consumo parcial informado",
    };
  }

  if (clean.includes("metade") || clean.includes("meio pote") || clean.includes("1/2")) {
    return { fraction: 0.5, reason: "Deixou metade do pote" };
  }
  if (clean.includes("um terco") || clean.includes("1/3")) {
    return { fraction: 0.33, reason: "Deixou cerca de 1/3 da refeição" };
  }
  if (clean.includes("dois tercos") || clean.includes("2/3")) {
    return { fraction: 0.67, reason: "Deixou cerca de 2/3 da refeição" };
  }
  if (clean.includes("um quarto") || clean.includes("1/4")) {
    return { fraction: 0.25, reason: "Deixou cerca de 1/4 da refeição" };
  }
  if (
    clean.includes("jejum") &&
    (clean.includes("dia todo") || clean.includes("o dia") || clean.includes("inteiro"))
  ) {
    return { fraction: 2, reason: "Jejum durante o dia" };
  }
  if (clean.includes("jejum") || clean.includes("nao comeu nada") || clean.includes("nao quis")) {
    return { fraction: 1, reason: "Não comeu a refeição" };
  }

  return { fraction: 1, reason: "Exceção de refeição informada" };
}

/**
 * Fallback semântico contextual em português quando a GEMINI_API_KEY não está configurada
 * ou quando a chamada externa falha.
 */
async function interpretWithContextualNlu(
  messageText: string,
  snapshot: PetContextSnapshot,
  convex: ConvexHttpClient,
  userId: any
): Promise<AiAssistantResult> {
  const clean = normalizeText(messageText);

  // Suporte básico para frases compostas separadas por " e " quando envolvem ações distintas
  // Ex: "Hoje o Gengibre não comeu nada de manhã e comprei 10kg de ração"
  const clauses = messageText.split(
    /\s+e\s+(?=(?:comprei|chegou|pesei|contei|anota|nao|pulei|dei|tomou|vacin|receit|prescrev))/i
  );
  if (clauses.length > 1) {
    const replies: string[] = [];
    const actions: string[] = [];
    let finalState = "IDLE";
    let finalPayload: string | undefined;
    let finalNewPetId: string | undefined;

    for (const clause of clauses) {
      const subRes = await interpretSingleClauseNlu(clause.trim(), snapshot, convex, userId);
      if (subRes.handled) {
        replies.push(subRes.replyText);
        if (subRes.actionTaken) actions.push(subRes.actionTaken);
        if (subRes.nextState !== "IDLE") {
          finalState = subRes.nextState;
          finalPayload = subRes.pendingActionPayload;
        }
        if (subRes.newActivePetId) {
          finalNewPetId = subRes.newActivePetId;
        }
      }
    }

    if (replies.length > 0) {
      return {
        handled: true,
        replyText: replies.join("\n\n---\n\n"),
        actionTaken: actions.join(","),
        nextState: finalState,
        pendingActionPayload: finalPayload,
        newActivePetId: finalNewPetId,
        usedGemini: false,
      };
    }
  }

  return interpretSingleClauseNlu(messageText, snapshot, convex, userId);
}

async function callNluTool(
  convex: ConvexHttpClient,
  toolName: string,
  args: Record<string, any>,
  snapshot: PetContextSnapshot,
  userId: any
): Promise<AiAssistantResult> {
  const exec = await executeAssistantToolCall({
    convex,
    toolName,
    args,
    snapshot,
    userId,
  });
  return {
    handled: true,
    replyText: exec.replyText,
    actionTaken: exec.actionTaken,
    nextState: exec.nextState || "IDLE",
    pendingActionPayload: exec.pendingActionPayload,
    newActivePetId: exec.newActivePetId,
    usedGemini: false,
  };
}

function parseExplicitClinicalNote(
  messageText: string,
  petNames: string[] = []
): string | null {
  const trimmed = messageText.trim();
  if (!trimmed) return null;

  const prefixRegex =
    /^(?:anot[aei](?:r)?(?:\s+a[ií])?(?:\s+no\s+prontu[aá]rio)?(?:\s+que)?|nota(?:\s+cl[ií]nica)?|observa[çc][ãa]o|obs|prontu[aá]rio|registr[ae](?:r)?\s+no\s+prontu[aá]rio|adicione?\s+(?:uma\s+)?nota(?:\s+cl[ií]nica)?|nova\s+nota(?:\s+cl[ií]nica)?)\s*(?:[:,-]\s*|\s+que\s+|\s+)([\s\S]+)$/i;

  const directMatch = trimmed.match(prefixRegex);
  if (directMatch?.[1]?.trim()) {
    return directMatch[1].trim();
  }

  for (const pet of petNames) {
    if (!pet?.trim()) continue;
    const escaped = escapeRegex(pet.trim());
    const afterPetMatch = trimmed.match(
      new RegExp(`^(?:o|a|para\\s+o|para\\s+a|pro|pra)?\\s*${escaped}\\s*[,:-]?\\s+([\\s\\S]+)$`, "i")
    );
    if (afterPetMatch?.[1]) {
      const innerMatch = afterPetMatch[1].trim().match(prefixRegex);
      if (innerMatch?.[1]?.trim()) {
        return innerMatch[1].trim();
      }
    }
  }

  return null;
}

async function interpretSingleClauseNlu(
  messageText: string,
  snapshot: PetContextSnapshot,
  convex: ConvexHttpClient,
  userId: any
): Promise<AiAssistantResult> {
  const clean = normalizeText(messageText);
  const petNamesList = snapshot.allPets.map((p: any) => p.name);

  // 0. Nota clínica explícita ("Anote: ...", "Observação: ...", "Prontuário: ...")
  const explicitNoteContent = parseExplicitClinicalNote(messageText, petNamesList);
  const isExplicitVaccineNote =
    !clean.startsWith("anote") &&
    !clean.startsWith("nota") &&
    !clean.startsWith("obs") &&
    !clean.startsWith("prontuario") &&
    Boolean(parseVaccineFromText(messageText));

  if (explicitNoteContent && !isExplicitVaccineNote) {
    return callNluTool(convex, "record_clinical_note", { content: explicitNoteContent }, snapshot, userId);
  }

  // 0a. Cadastro explícito de novo pet ("Cadastre o Serelepe, meu saruê de estimação", "Adotei uma gata chamada Luna")
  const petCreation = parsePetCreationFromText(messageText, petNamesList);
  if (petCreation) {
    return callNluTool(convex, "create_pet", petCreation, snapshot, userId);
  }

  // 0b. Silenciar, reativar, consultar ou personalizar notificações do WhatsApp (por usuário ou membro)
  const extractNotificationTargetMember = (): string | undefined => {
    const roleHintMatch = clean.match(
      /\b(veterinari[oa]|vet|clinic[oa]|recepcao|cuidador(?:a)?|pet\s*sitter|sitter|coproprietari[oa]|visualizador(?:a)?)\b/
    );
    if (roleHintMatch?.[1]) {
      return roleHintMatch[1];
    }

    const nameMatch = messageText.match(
      /(?:\bpara\s+(?:o\s+|a\s+)?|\bque\s+(?:o\s+|a\s+)?|\bd[oa]\s+)(Dr\.?\s+[A-ZÀ-Úa-zà-ú]+|Dra\.?\s+[A-ZÀ-Úa-zà-ú]+|[A-ZÀ-Ú][a-zà-ú]{2,24})(?=\s+(?:nao\s+|tambem\s+)?receb|\s+(?:em|sobre|de|dos|das|os|as|apenas|somente|$))/
    );
    if (nameMatch?.[1]) {
      const candidate = nameMatch[1].trim();
      const candNorm = normalizeText(candidate);
      const isPetName = petNamesList.some((p) => normalizeText(p) === candNorm);
      if (!isPetName) return candidate;
    }
    return undefined;
  };

  const notifCategories = parseNotificationCategoriesFromText(messageText);
  const onlyCategoriesFlag = /\b(?:apenas|somente|so)\b/.test(clean) && notifCategories.length > 0;
  const hasDisableNotifVerb =
    /\b(?:silenci(?:a|e|ar)|desativ(?:a|e|ar)|paus(?:a|e|ar)|mut(?:a|e|ar)|evit(?:a|e|ar)|imped(?:e|ir)|tir(?:a|e|ar)|bloque(?:a|ie|ar))\b/.test(
      clean
    ) ||
    /\b(?:par(?:a|e|ar)\s+de\s+(?:enviar|receber|mandar)|nao\s+(?:quero\s+|quer\s+|vai\s+)?(?:enviar|receb(?:a|e|er)|mandar))\b/.test(
      clean
    );
  const hasEnableNotifVerb =
    !hasDisableNotifVerb &&
    /\b(?:ativ(?:a|e|ar)|reativ(?:a|e|ar)|lig(?:a|ue|ar)|habilit(?:a|e|ar)|quero\s+receber|receb(?:a|er))\b/.test(
      clean
    );
  const mentionsNotifTopic =
    /\b(?:notificac(?:ao|oes)|avisos?|alertas?)\b/.test(clean) ||
    (onlyCategoriesFlag && /\b(?:receb(?:a|er)|notific|avis|alert)\b/.test(clean));

  if (
    (/\b(?:minhas|suas|quais|ver|mostrar|como\s+estao|configuracoes)\b.*\bnotificac(?:ao|oes)\b/.test(
      clean
    ) ||
      /^notificac(?:ao|oes)\??$/.test(clean)) &&
    !hasDisableNotifVerb &&
    !hasEnableNotifVerb
  ) {
    return callNluTool(
      convex,
      "toggle_whatsapp_notifications",
      { showCurrent: true, targetMemberName: extractNotificationTargetMember() },
      snapshot,
      userId
    );
  }

  if (mentionsNotifTopic && (hasDisableNotifVerb || hasEnableNotifVerb)) {
    const enabled = hasDisableNotifVerb ? false : true;
    return callNluTool(
      convex,
      "toggle_whatsapp_notifications",
      {
        enabled,
        categories: notifCategories.length > 0 ? notifCategories : undefined,
        onlyCategories: onlyCategoriesFlag || undefined,
        targetMemberName: extractNotificationTargetMember(),
      },
      snapshot,
      userId
    );
  }

  // 0c. Alternar modo de rotina ("Mudar para modo manual", "Ativar modo por exceção")
  const hasRoutineSwitchVerb =
    /\b(?:mud(?:a|e|ar)|alter(?:a|e|ar)|ativ(?:a|e|ar)|defin(?:a|e|ir)|troc(?:a|e|ar)|coloc(?:a|ue|ar))\b/.test(
      clean
    );
  if (clean.includes("modo manual") && hasRoutineSwitchVerb) {
    return callNluTool(convex, "update_pet", { routineMode: "manual" }, snapshot, userId);
  }
  if (
    (clean.includes("modo por excecao") || clean.includes("modo automatico")) &&
    hasRoutineSwitchVerb
  ) {
    return callNluTool(convex, "update_pet", { routineMode: "automatic_by_exception" }, snapshot, userId);
  }

  // 0d. Listar pets / Listar membros / Código de compartilhamento / Gerar convite
  if (
    /^(?:meus\s+pets|quais\s+(?:sao\s+)?(?:os\s+)?(?:meus\s+)?pets|listar\s+pets)\??$/.test(clean)
  ) {
    return callNluTool(convex, "list_pets", {}, snapshot, userId);
  }
  if (
    /\b(?:tutores|membros|equipe)\b/.test(clean) &&
    /\b(?:quais|quem|listar|ver|mostrar)\b/.test(clean)
  ) {
    return callNluTool(convex, "list_pet_members", {}, snapshot, userId);
  }
  if (
    /\b(?:gerar|criar|fazer|enviar)\s+(?:um\s+)?convite\b/.test(clean) ||
    /\bconvidar\s+([A-Za-zÀ-ú0-9\s]{2,30})/.test(clean)
  ) {
    const nameMatch = messageText.match(
      /(?:convite\s+para\s+|convidar\s+)(?:o\s+|a\s+)?([A-Za-zÀ-ú][A-Za-zÀ-ú.\s]{1,25}?)(?=\s*(?:como\b|por\b|,|$))/i
    );
    const emailMatch = messageText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const phoneMatch = messageText.match(/\+?\d[\d\s()-]{8,16}\d/);
    const role = clean.includes("vet")
      ? "vet_limited"
      : clean.includes("cuidador") || clean.includes("sitter")
      ? "caregiver_pro"
      : clean.includes("visualiz")
      ? "viewer"
      : "caregiver";
    return callNluTool(
      convex,
      "get_pet_share_code_or_invite",
      {
        createInvite: true,
        invitedName: nameMatch?.[1]?.trim(),
        invitedEmail: emailMatch?.[0],
        invitedPhone: phoneMatch?.[0],
        role,
        accessDays: role === "vet_limited" || role === "caregiver_pro" ? 30 : undefined,
      },
      snapshot,
      userId
    );
  }
  if (
    clean.includes("codigo de compartilhamento") ||
    clean.includes("codigo para compartilhar") ||
    /\bcodigo\s+do\s+pet\b/.test(clean) ||
    (/\b(?:qual|ver|mostrar)\b.*\bcodigo\b/.test(clean) && !clean.includes("medicamento"))
  ) {
    return callNluTool(convex, "get_pet_share_code_or_invite", {}, snapshot, userId);
  }

  // 0e. Excluir pet / Editar perfil do pet
  const deletePetMatch = messageText.match(
    /^(?:exclu(?:i|a|ir)|delet(?:a|e|ar)|apag(?:a|ue|ar)|remov(?:a|e|er))\s+(?:o\s+|a\s+)?pet\s+(.+)$/i
  );
  if (deletePetMatch?.[1]?.trim()) {
    return callNluTool(
      convex,
      "delete_pet",
      { petName: deletePetMatch[1].trim() },
      snapshot,
      userId
    );
  }

  const updatePetFieldMatch = messageText.match(
    /^(?:mud(?:a|e|ar)|alter(?:a|e|ar)|atualiz(?:a|e|ar)|defin(?:a|e|ir)|edit(?:a|e|ar))\s+(?:o\s+|a\s+)?(nome|raca|raça|especie|espécie|sexo|microchip|cor|pelagem|nascimento)\s+(?:do\s+pet\s+|da\s+pet\s+|de\s+[A-Za-zÀ-ú0-9]+\s+)?para\s+(.+)$/i
  );
  if (updatePetFieldMatch?.[1] && updatePetFieldMatch?.[2]) {
    const field = normalizeText(updatePetFieldMatch[1]);
    const val = updatePetFieldMatch[2].trim();
    const argsMap: Record<string, any> = {};
    if (field === "nome") argsMap.newName = val;
    else if (field === "raca") argsMap.breed = val;
    else if (field === "especie") argsMap.species = val;
    else if (field === "sexo") argsMap.sex = normalizeText(val).includes("femea") ? "Fêmea" : "Macho";
    else if (field === "microchip") argsMap.microchip = val;
    else if (field === "cor" || field === "pelagem") argsMap.color = val;
    else if (field === "nascimento") argsMap.birthDate = parseBrOrIsoDateToIso(val) || val;
    return callNluTool(convex, "update_pet", argsMap, snapshot, userId);
  }

  // 0f. Gestão do Prontuário / Saúde: Compromissos (Agendar / Listar) & Prescrições & Edição/Exclusão
  const snapshotPetNames = [
    snapshot.pet?.name,
    ...(snapshot.allPets || []).map((p: any) => p?.name),
  ].filter((n): n is string => Boolean(n && typeof n === "string"));
  const newAppt = parseAppointmentFromText(messageText, snapshotPetNames);
  if (newAppt) {
    return callNluTool(convex, "record_appointment", newAppt, snapshot, userId);
  }

  if (
    (/\b(?:consultas?|atendimentos?|compromissos?|exames?|agenda)\b/.test(clean) &&
      /\b(?:proxim[ao]s?|agenda|quais|ver|listar|tem|marcadas?)\b/.test(clean) &&
      !clean.includes("remedio")) ||
    clean === "agenda" ||
    clean === "consultas"
  ) {
    return callNluTool(convex, "list_appointments", {}, snapshot, userId);
  }

  const rxReviewMatch = clean.match(
    /^(aprov(?:a|e|ar)|aceit(?:a|e|ar)|recus(?:a|e|ar)|rejeit(?:a|e|ar))\s+(?:a\s+)?(?:prescricao|receita)(?:\s+(?:d[eoa]\s+)?(.+))?$/i
  );
  if (rxReviewMatch) {
    const isReject = rxReviewMatch[1].startsWith("recus") || rxReviewMatch[1].startsWith("rejeit");
    const stockMatch = extractStockQuantityAndUnit(clean);
    const tail = rxReviewMatch[2]
      ? rxReviewMatch[2].replace(/\bcom\s+\d+.*$/i, "").trim()
      : undefined;
    return callNluTool(
      convex,
      "review_prescription",
      {
        action: isReject ? "reject" : "approve",
        medicationName: tail,
        initialStockQuantity: stockMatch?.quantity,
      },
      snapshot,
      userId
    );
  }

  // Editar ou excluir registros de saúde (nota clínica, pesagem, vacina, compromisso)
  const isHealthCrud =
    /\b(?:exclu(?:i|a|ir)|apag(?:a|ue|ar)|delet(?:a|e|ar)|remov(?:a|e|er)|cancel(?:a|e|ar)|edit(?:a|e|ar)|alter(?:a|e|ar)|corrig(?:e|ir)|mud(?:a|e|ar))\b/.test(
      clean
    ) &&
    /\b(?:nota|anotacao|prontuario|pesagem|peso|vacina|consulta|atendimento|exame|compromisso|retorno|banho)\b/.test(
      clean
    );

  if (isHealthCrud) {
    const isEdit = /\b(?:edit|alter|corrig|mud)/.test(clean);
    const action = isEdit ? "edit" : "delete";
    let recordType: "clinical_note" | "weight" | "vaccine" | "appointment" = "clinical_note";
    if (/\b(?:peso|pesagem)\b/.test(clean)) recordType = "weight";
    else if (/\bvacina\b/.test(clean)) recordType = "vaccine";
    else if (/\b(?:consulta|atendimento|exame|compromisso|retorno|banho)\b/.test(clean)) recordType = "appointment";

    const paraSplit = messageText.match(/\b(?:para|por)\s*[:,-]?\s+([\s\S]+)$/i);
    const newVal = paraSplit?.[1]?.trim();

    if (recordType === "clinical_note") {
      return callNluTool(
        convex,
        "manage_health_record",
        {
          recordType,
          action,
          newContent: isEdit ? newVal : undefined,
        },
        snapshot,
        userId
      );
    }

    if (recordType === "weight") {
      const wMatch = newVal?.match(/(\d+(?:[.,]\d+)?)/);
      return callNluTool(
        convex,
        "manage_health_record",
        {
          recordType,
          action,
          newWeightKg: wMatch ? parseFloat(wMatch[1].replace(",", ".")) : undefined,
        },
        snapshot,
        userId
      );
    }

    if (recordType === "vaccine") {
      const hintMatch = messageText.match(/\bvacina\s+(?:de\s+)?(.+?)(?=\s+(?:para|em)\b|$)/i);
      const hintClean = hintMatch?.[1]?.trim();
      const targetHint =
        hintClean && !/^(?:ultima|ultimo|recente)$/i.test(normalizeText(hintClean))
          ? hintClean
          : undefined;
      return callNluTool(
        convex,
        "manage_health_record",
        {
          recordType,
          action,
          targetHint,
          newDate: isEdit && newVal ? parseBrOrIsoDateToIso(newVal) : undefined,
          newTitle: isEdit && newVal && !parseBrOrIsoDateToIso(newVal) ? newVal : undefined,
        },
        snapshot,
        userId
      );
    }

    if (recordType === "appointment") {
      const hintMatch = messageText.match(
        /\b(?:consulta|exame|compromisso|retorno|banho)\s+(.+?)(?=\s+(?:para|dia)\b|$)/i
      );
      const hintClean = hintMatch?.[1]?.trim();
      const targetHint =
        hintClean && !/^(?:ultimo|ultima|recente|do|da)$/i.test(normalizeText(hintClean))
          ? hintClean
          : undefined;
      const newDate = isEdit && newVal ? parseBrOrIsoDateToIso(newVal) : undefined;
      const newTimeMatch = isEdit && newVal ? newVal.match(/(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i) : null;
      const newTime = newTimeMatch
        ? `${newTimeMatch[1].padStart(2, "0")}:${newTimeMatch[2] || "00"}`
        : undefined;
      return callNluTool(
        convex,
        "manage_health_record",
        {
          recordType,
          action,
          targetHint,
          newDate,
          newTime,
          newTitle: isEdit && newVal && !newDate && !newTime ? newVal : undefined,
        },
        snapshot,
        userId
      );
    }
  }

  // 0g. Medicamentos: Ficha completa, Editar horário/dose/instrução, Excluir/Parar medicamento
  if (
    (/\b(?:quais\s+(?:remedios|medicamentos)|ficha\s+de\s+(?:remedios|medicamentos)|listar\s+(?:remedios|medicamentos)|(?:remedios|medicamentos)\s+cadastrados)\b/.test(
      clean
    ) ||
      (clean.includes("toma") && clean.includes("?") && (clean.includes("remedio") || clean.includes("medicamento")))) &&
    !clean.includes("estoque")
  ) {
    return callNluTool(convex, "list_medications", {}, snapshot, userId);
  }

  const matchedMedInMsg = findMatchingMedicationCandidates(snapshot.medications, messageText).filter((m) =>
    hasWordInNormalizedText(clean, normalizeText(m.name))
  );

  if (
    /\b(?:exclu(?:i|a|ir)|delet(?:a|e|ar)|apag(?:a|ue|ar)|remov(?:a|e|er)|parou\s+de\s+tomar|suspend(?:a|e|er))\b/.test(
      clean
    ) &&
    (clean.includes("medicamento") || clean.includes("remedio") || matchedMedInMsg.length > 0) &&
    !clean.includes("estoque")
  ) {
    const explicitMedMatch = messageText.match(
      /(?:medicamento|rem[eé]dio|tomar)\s+([A-Za-zÀ-ú0-9\s-]{2,30})$/i
    );
    const medTarget = matchedMedInMsg[0]?.name || explicitMedMatch?.[1]?.trim();
    if (medTarget) {
      return callNluTool(convex, "delete_medication", { medicationName: medTarget }, snapshot, userId);
    }
  }

  if (
    /\b(?:mud(?:a|e|ar)|alter(?:a|e|ar)|atualiz(?:a|e|ar)|ajust(?:a|e|ar))\b/.test(clean) &&
    (clean.includes("horario") ||
      clean.includes("posologia") ||
      clean.includes("dosagem") ||
      clean.includes("dose") ||
      clean.includes("instruc") ||
      (matchedMedInMsg.length > 0 && /\b\d{1,2}\s*(?:h|:)\b/.test(clean))) &&
    !clean.includes("estoque") &&
    !clean.includes("saldo")
  ) {
    const targetMed =
      matchedMedInMsg[0] ||
      snapshot.medications.find((m) => clean.includes(normalizeText(m.name)));
    if (targetMed) {
      const timesInfo = extractTimesAndFrequency(messageText);
      const dosageMatch = messageText.match(/(\d+(?:[.,]\d+)?\s*(?:mg\/ml|mcg\/ml|mg|ml|mcg|ui))/i);
      const qtyDoseMatch = clean.includes("dose")
        ? clean.match(/(\d+(?:[.,]\d+)?)\s*(?:comprimidos?|capsulas?|doses?|gotas?|unidades?)/)
        : null;
      const instrMatch = clean.includes("instruc")
        ? messageText.match(/\b(?:para|como)\s+([\s\S]+)$/i)
        : null;
      return callNluTool(
        convex,
        "update_medication",
        {
          medicationName: targetMed.name,
          times: timesInfo.hasExplicitHint ? timesInfo.times : undefined,
          dosage: dosageMatch ? dosageMatch[1].replace(/\s+/g, "") : undefined,
          quantityPerAdministration: qtyDoseMatch
            ? parseFloat(qtyDoseMatch[1].replace(",", "."))
            : undefined,
          instructions: instrMatch?.[1]?.trim() || undefined,
        },
        snapshot,
        userId
      );
    }
  }

  // 0h. Estoque Avançado (Excluir do estoque / Alterar antecedência de alerta)
  if (
    /\b(?:exclu(?:i|a|ir)|delet(?:a|e|ar)|apag(?:a|ue|ar)|remov(?:a|e|er))\b/.test(clean) &&
    (clean.includes("estoque") || clean.includes("item"))
  ) {
    const matchedInv = findInventoryMatchesInMessage(messageText, snapshot);
    const nameMatch = messageText.match(
      /(?:exclu(?:i|a|ir)|delet(?:a|e|ar)|apag(?:a|ue|ar)|remov(?:a|e|er))\s+(?:o\s+|a\s+)?(?:item\s+)?(.+?)(?:\s+do\s+estoque|\s+de\s+estoque|$)/i
    );
    const targetName = matchedInv[0]?.name || nameMatch?.[1]?.trim();
    if (targetName) {
      return callNluTool(convex, "delete_inventory_item", { itemName: targetName }, snapshot, userId);
    }
  }

  if (
    (clean.includes("antecedencia") || clean.includes("dias antes") || /\bavisar\b.*\bdias\b/.test(clean)) &&
    /\b\d+\s*dias?\b/.test(clean)
  ) {
    const daysMatch = clean.match(/(\d+)\s*dias?/);
    const matchedInv = findInventoryMatchesInMessage(messageText, snapshot);
    if (daysMatch && matchedInv[0]) {
      return callNluTool(
        convex,
        "update_inventory_lead_time",
        {
          itemName: matchedInv[0].name,
          purchaseLeadTimeDays: parseInt(daysMatch[1], 10),
        },
        snapshot,
        userId
      );
    }
  }

  // 0i. Lista de Compras (Adicionar / Marcar como comprado / Desmarcar) e Histórico de Compras (Gastos)
  if (
    /\b(?:historico\s+de\s+compras|ultimas\s+compras|quanto\s+gastei|gastos?\s+(?:com\s+)?(?:pet|compras)|resumo\s+de\s+compras)\b/.test(
      clean
    )
  ) {
    return callNluTool(convex, "list_purchases", {}, snapshot, userId);
  }

  const addShopMatch = messageText.match(
    /^(?:adicion(?:a|e|ar)|coloc(?:a|ue|ar)|inclu(?:i|a|ir)|bota(?:r)?|anot(?:a|e|ar))\s+(?:o\s+|a\s+|um\s+|uma\s+)?(.+?)\s+(?:na|à|a|no)\s+lista\s+de\s+compras\b/i
  );
  if (addShopMatch?.[1]?.trim()) {
    const bodyShop = addShopMatch[1].trim();
    const qtyUnit = extractStockQuantityAndUnit(bodyShop);
    const itemName = qtyUnit
      ? bodyShop.replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|g|unidades?|un|comprimidos?|c[aá]psulas?|ml)?\s*(?:de\s+)?/i, "").trim() || bodyShop
      : bodyShop;
    return callNluTool(
      convex,
      "add_shopping_list_item",
      {
        itemName,
        quantity: qtyUnit?.quantity || 1,
        unit: qtyUnit?.unit || "un",
      },
      snapshot,
      userId
    );
  }

  const toggleShopMatch = messageText.match(
    /^(?:marcar|marque|riscar|risque|desmarcar|desmarque)\s+(?:o\s+|a\s+)?(.+?)\s+(?:como\s+(?:comprad[oa]|pendente)|da\s+lista(?:\s+de\s+compras)?)$/i
  );
  if (toggleShopMatch?.[1]?.trim()) {
    const isUnmark = clean.includes("desmarc") || clean.includes("pendente");
    return callNluTool(
      convex,
      "toggle_shopping_list_item",
      {
        itemName: toggleShopMatch[1].trim(),
        isPurchased: !isUnmark,
      },
      snapshot,
      userId
    );
  }

  // 1. Perguntas de consulta rápida (Q&A) e consultas de estoque
  const hasStockMutationVerb =
    /\b(?:comprei|compramos|chegou|chegaram|adicionei|adiciona|adicionou|repus|repor|atualiza|atualizar|atualize|muda|mudar|mude|define|definir|defina|coloca|colocar|ajusta|ajustar|ajuste|altera|alterar|altere|pesei|contei)\b/.test(
      clean
    );
  const looksLikeStockAssignment =
    /\b(?:e|sao|esta com|tem|foi para|agora tem)\s+\d+(?:[.,]\d+)?/.test(clean) ||
    /[:=]\s*\d/.test(clean);
  const isQuestionLike =
    clean.includes("?") ||
    (!looksLikeStockAssignment &&
      /^(?:qual|quais|quanto|quantos|quando|como esta|alguem|ja deram|tem )\b/.test(clean));
  const isDirectStockQuery =
    !hasStockMutationVerb &&
    !looksLikeStockAssignment &&
    (/^(?:estoque|saldo|previsao)\b/.test(clean) ||
      clean.includes("o que esta acabando") ||
      clean.includes("quais remedios estao acabando") ||
      clean.includes("o que precisa comprar") ||
      clean.includes("itens em falta"));

  if (isQuestionLike || isDirectStockQuery || /\b(?:o\s+que\s+tem\s+(?:para|pra)\s+hoje|rotina\s+de\s+hoje|agenda\s+de\s+hoje|resumo\s+de\s+hoje|o\s+que\s+falta\s+(?:fazer\s+)?hoje|o\s+que\s+preciso\s+fazer\s+hoje|como\s+(?:esta|ta)\s+o\s+dia|pendencias\s+de\s+hoje)\b/.test(clean)) {
    // 1-zero. Visão geral do dia ("O que tem para hoje?", "O que falta hoje?", "Resumo de hoje")
    const isTodayOverviewQuery =
      /\b(?:o\s+que\s+tem\s+(?:para|pra)\s+hoje|o\s+que\s+falta\s+(?:fazer\s+)?hoje|o\s+que\s+preciso\s+fazer\s+hoje|rotina\s+de\s+hoje|agenda\s+de\s+hoje|resumo\s+de\s+hoje|como\s+(?:esta|ta)\s+o\s+dia|pendencias\s+de\s+hoje|tem\s+algo\s+(?:para|pra)\s+hoje|tem\s+alguma\s+coisa\s+(?:para|pra)\s+hoje)\b/.test(
        clean
      ) ||
      (clean.includes("hoje") &&
        (clean.includes("o que tem") ||
          clean.includes("o que ha") ||
          clean.includes("tem algo") ||
          clean.includes("resumo") ||
          clean.includes("pendencia") ||
          clean.includes("agenda")) &&
        !clean.includes("peso") &&
        !clean.includes("racao") &&
        !clean.includes("estoque"));

    if (isTodayOverviewQuery) {
      const overview = buildTodayOverview(snapshot);
      return {
        handled: true,
        replyText: overview.humanSummary,
        actionTaken: overview.actionTaken,
        nextState: "IDLE",
        usedGemini: false,
        telemetry: {
          aiEngine: "nlu_fallback",
          toolsCalled: ["get_today_overview"],
        },
      };
    }

    const matchedInventory = findInventoryMatchesInMessage(messageText, snapshot);
    const isAskingAboutTodayDose =
      clean.includes("ja deram") ||
      clean.includes("tomei") ||
      clean.includes("tomou") ||
      clean.includes("horario") ||
      clean.includes("doses de hoje") ||
      clean.includes("tomou o remedio");

    // 1a. Consulta específica de item no estoque ("Qual é o estoque atual de bezafibrato?")
    if (
      matchedInventory.length > 0 &&
      !isAskingAboutTodayDose &&
      (clean.includes("estoque") ||
        clean.includes("saldo") ||
        clean.includes("quanto") ||
        clean.includes("quantos") ||
        clean.includes("restam") ||
        clean.includes("sobrou") ||
        clean.includes("acabar") ||
        clean.includes("acaba") ||
        clean.includes("dura") ||
        isQuestionLike ||
        isDirectStockQuery)
    ) {
      return {
        handled: true,
        replyText: matchedInventory
          .map((item) => formatInventoryItemDetail(item, snapshot.pet.name))
          .join("\n\n---\n\n"),
        actionTaken: "question_answered",
        nextState: "IDLE",
        usedGemini: false,
      };
    }

    // 1a-ii. O que está acabando / precisa comprar
    if (
      clean.includes("acabando") ||
      clean.includes("precisa comprar") ||
      clean.includes("em falta") ||
      clean.includes("estoque baixo")
    ) {
      const lowItems = snapshot.inventory.filter((i) => i.forecast.status !== "OK");
      if (lowItems.length === 0) {
        return {
          handled: true,
          replyText: `✅ Todo o estoque de *${snapshot.pet.name}* está em dia no momento! Nenhum item em estado de atenção ou falta.`,
          actionTaken: "question_answered",
          nextState: "IDLE",
          usedGemini: false,
        };
      }
      const lines = lowItems.map((i) => {
        const dStr =
          i.forecast.daysRemaining === Infinity
            ? "sob demanda"
            : `~${Math.round(i.forecast.daysRemaining)} dia(s)`;
        return `⚠️ *${i.name}*: *${i.currentQuantity} ${i.unit}* (${dStr}) — *${i.forecast.status}*`;
      });
      return {
        handled: true,
        replyText:
          `⚠️ *Itens em Alerta de Estoque — ${snapshot.pet.name}:*\n\n${lines.join("\n")}\n\n` +
          `💡 _Para repor, envie: "Comprei X de [nome]"._`,
        actionTaken: "question_answered",
        nextState: "IDLE",
        usedGemini: false,
      };
    }

    // 1a-iii. Estoque geral dos medicamentos/remédios
    if (
      (clean.includes("estoque") ||
        clean.includes("saldo") ||
        clean.includes("duram") ||
        clean.includes("previsao")) &&
      (clean.includes("remedio") || clean.includes("medicamento"))
    ) {
      const medsInv = snapshot.inventory.filter((i) => i.category === "medicamento");
      if (medsInv.length === 0) {
        return {
          handled: true,
          replyText: `💊 *${snapshot.pet.name}* ainda não possui medicamentos cadastrados no estoque.`,
          actionTaken: "question_answered",
          nextState: "IDLE",
          usedGemini: false,
        };
      }
      const lines = medsInv.map((m) => {
        const dStr =
          m.forecast.daysRemaining === Infinity
            ? "sob demanda"
            : `~${Math.round(m.forecast.daysRemaining)} dia(s)`;
        return `• *${m.name}*: *${m.currentQuantity} ${m.unit}* (${m.dailyConsumption}/dia • ${dStr}) — *${m.forecast.status}*`;
      });
      return {
        handled: true,
        replyText: `💊 *Estoque de Medicamentos — ${snapshot.pet.name}:*\n\n${lines.join("\n")}`,
        actionTaken: "question_answered",
        nextState: "IDLE",
        usedGemini: false,
      };
    }

    // 1a-iv. Previsão de ração ou estoque geral
    if (
      clean.includes("racao") ||
      clean.includes("comida") ||
      clean.includes("acabar") ||
      clean.includes("dura") ||
      clean.includes("estoque") ||
      clean.includes("saldo")
    ) {
      if (!clean.includes("racao") && !clean.includes("comida") && snapshot.inventory.length > 0) {
        const lines = snapshot.inventory.map((i) => {
          const dStr =
            i.forecast.daysRemaining === Infinity
              ? "sob demanda"
              : `~${Math.round(i.forecast.daysRemaining)} dia(s)`;
          return `• *${i.name}*: *${i.currentQuantity} ${i.unit}* (${dStr}) — *${i.forecast.status}*`;
        });
        return {
          handled: true,
          replyText: `📦 *Resumo do Estoque — ${snapshot.pet.name}:*\n\n${lines.join("\n")}`,
          actionTaken: "question_answered",
          nextState: "IDLE",
          usedGemini: false,
        };
      }

      const racao = snapshot.inventory.find((i) => i.category === "racao") || snapshot.inventory[0];
      if (!racao) {
        return {
          handled: true,
          replyText: `📦 *${snapshot.pet.name}* ainda não tem nenhuma ração cadastrada no estoque.`,
          nextState: "IDLE",
          usedGemini: false,
        };
      }
      return {
        handled: true,
        replyText: formatInventoryItemDetail(racao, snapshot.pet.name),
        actionTaken: "question_answered",
        nextState: "IDLE",
        usedGemini: false,
      };
    }

    // 1b. Status de medicamentos hoje
    if (clean.includes("remedio") || clean.includes("medicamento") || clean.includes("dose")) {
      if (snapshot.administrationsToday.length === 0) {
        return {
          handled: true,
          replyText: `💊 Não há medicamentos agendados para *${snapshot.pet.name}* hoje.`,
          actionTaken: "question_answered",
          nextState: "IDLE",
          usedGemini: false,
        };
      }
      const lines = snapshot.administrationsToday.map((a) => {
        const time = extractScheduledTime(a.scheduledAt);
        const icon =
          a.status === "administered" ? "✅" : a.status === "skipped" ? "❌" : "⏰";
        const who = a.administeredBy?.name ? ` (${a.administeredBy.name})` : "";
        const label =
          a.status === "administered"
            ? "Administrado"
            : a.status === "skipped"
            ? "Pulado"
            : "Agendado";
        return `${icon} *${a.medication?.name || "Medicamento"}* às ${time} — *${label}*${who}`;
      });
      return {
        handled: true,
        replyText: `💊 *Status dos Remédios Hoje — ${snapshot.pet.name}:*\n\n${lines.join("\n")}`,
        actionTaken: "question_answered",
        nextState: "IDLE",
        usedGemini: false,
      };
    }

    // 1c. Vacinas
    if (clean.includes("vacina")) {
      const vacs = snapshot.health.vaccines || [];
      if (vacs.length === 0) {
        return {
          handled: true,
          replyText: `💉 *${snapshot.pet.name}* não possui vacinas registradas ainda.`,
          actionTaken: "question_answered",
          nextState: "IDLE",
          usedGemini: false,
        };
      }
      const lines = vacs.map(
        (v) =>
          `• *${v.name}* (aplicada em ${v.applicationDate || "?"}${v.nextDueDate ? ` | próximo reforço: *${v.nextDueDate}*` : ""})`
      );
      return {
        handled: true,
        replyText: `💉 *Vacinas de ${snapshot.pet.name}:*\n\n${lines.join("\n")}`,
        actionTaken: "question_answered",
        nextState: "IDLE",
        usedGemini: false,
      };
    }

    // 1d. Peso
    if (clean.includes("peso") || clean.includes("pesando")) {
      const weights = [...snapshot.health.weights].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
      const historyLines = weights
        .slice(0, 3)
        .map((w) => `• ${format(new Date(w.date), "dd/MM/yyyy")}: *${w.weight} kg*`);
      return {
        handled: true,
        replyText:
          `⚖️ *Peso de ${snapshot.pet.name}:*\n` +
          `Atual: *${snapshot.pet.weight ? `${snapshot.pet.weight} kg` : "Não informado"}*\n` +
          (historyLines.length ? `\nÚltimos registros:\n${historyLines.join("\n")}` : ""),
        actionTaken: "question_answered",
        nextState: "IDLE",
        usedGemini: false,
      };
    }
  }

  // 1e. Receita / Uso contínuo / Novos Medicamentos (suporta 1 ou múltiplos medicamentos na mesma frase)
  const medCreations = parseMedicationsFromText(messageText, petNamesList);
  if (medCreations.length > 0) {
    const replies: string[] = [];
    const actions: string[] = [];
    let finalState = "IDLE";
    let finalPayload: string | undefined;

    for (const med of medCreations) {
      const exec = await executeAssistantToolCall({
        convex,
        toolName: "create_medication",
        args: med,
        snapshot,
        userId,
      });
      replies.push(exec.replyText);
      if (exec.actionTaken && !actions.includes(exec.actionTaken)) {
        actions.push(exec.actionTaken);
      }
      if (exec.nextState && exec.nextState !== "IDLE") {
        finalState = exec.nextState;
        finalPayload = exec.pendingActionPayload;
      }
    }

    return {
      handled: true,
      replyText: replies.join("\n\n---\n\n"),
      actionTaken: actions.join(",") || "medication_created",
      nextState: finalState,
      pendingActionPayload: finalPayload,
      usedGemini: false,
    };
  }

  // 1f. Vacina / Imunização aplicada
  const vaccineData = parseVaccineFromText(messageText);
  if (vaccineData) {
    const exec = await executeAssistantToolCall({
      convex,
      toolName: "record_vaccine",
      args: vaccineData,
      snapshot,
      userId,
    });

    return {
      handled: true,
      replyText: exec.replyText,
      actionTaken: exec.actionTaken,
      nextState: exec.nextState || "IDLE",
      pendingActionPayload: exec.pendingActionPayload,
      usedGemini: false,
    };
  }

  // 1g. Cadastro direto de item/ração no estoque ("Cadastre Fresh Meat para o Tonico")
  const inventoryCreation = parseInventoryItemCreationFromText(messageText, petNamesList);
  if (inventoryCreation) {
    const exec = await executeAssistantToolCall({
      convex,
      toolName: "create_inventory_item",
      args: {
        name: inventoryCreation.name,
        category: inventoryCreation.category,
        unit: inventoryCreation.unit,
        initialQuantity: inventoryCreation.initialQuantity,
        notes: messageText.trim(),
      },
      snapshot,
      userId,
    });

    return {
      handled: true,
      replyText: exec.replyText,
      actionTaken: exec.actionTaken,
      nextState: exec.nextState || "IDLE",
      pendingActionPayload: exec.pendingActionPayload,
      usedGemini: false,
    };
  }

  const extractDoseTimeHint = (): string | undefined => {
    const timeMatch = clean.match(/(\d{1,2})\s*(?:h|hs|horas|:(\d{2}))/);
    if (timeMatch) {
      return `${timeMatch[1].padStart(2, "0")}:${timeMatch[2] || "00"}`;
    }
    if (clean.includes("manha") || clean.includes("cedo")) return "manha";
    if (clean.includes("tarde")) return "tarde";
    if (clean.includes("noite")) return "noite";
    return undefined;
  };

  // 2. Exceção de Medicamento (cuspiu, não consegui dar, vomitou remédio, pulei, etc.)
  const isMedException =
    clean.includes("cuspiu") ||
    ((clean.includes("nao") || clean.includes("pulei") || clean.includes("esqueci") || clean.includes("vomitou")) &&
      (clean.includes("remedio") ||
        clean.includes("comprimido") ||
        clean.includes("dose") ||
        clean.includes("capsula") ||
        clean.includes("gota") ||
        snapshot.medications.some((m) => clean.includes(normalizeText(m.name)))));

  if (isMedException) {
    const matchedMed = snapshot.medications.find((m) =>
      clean.includes(normalizeText(m.name))
    );

    const exec = await executeAssistantToolCall({
      convex,
      toolName: "update_medication_dose",
      args: {
        medicationName: matchedMed?.name,
        scheduledTimeHint: extractDoseTimeHint(),
        status: "skipped",
        reason: messageText.trim(),
      },
      snapshot,
      userId,
    });

    return {
      handled: true,
      replyText: exec.replyText,
      actionTaken: exec.actionTaken,
      nextState: exec.nextState || "IDLE",
      pendingActionPayload: exec.pendingActionPayload,
      usedGemini: false,
    };
  }

  // 2a. Administração positiva de medicamento ("Dei Bezafibrato agora", "Tomou o remédio das 12h")
  const matchedAdminMed = snapshot.medications.find((m) =>
    clean.includes(normalizeText(m.name))
  );
  const hasAdminVerb = /\b(?:dei|demos|administrei|administrado|apliquei|tomou)\b/.test(
    clean
  );
  if (
    hasAdminVerb &&
    (Boolean(matchedAdminMed) ||
      /\b(?:remedio|medicamento|dose)\b/.test(clean)) &&
    !clean.includes("nao ") &&
    !clean.includes("racao") &&
    !clean.includes("comida") &&
    !clean.includes("kg") &&
    !clean.includes("?")
  ) {
    const exec = await executeAssistantToolCall({
      convex,
      toolName: "update_medication_dose",
      args: {
        medicationName: matchedAdminMed?.name,
        scheduledTimeHint: extractDoseTimeHint(),
        status: "administered",
        reason: messageText.trim(),
      },
      snapshot,
      userId,
    });

    return {
      handled: true,
      replyText: exec.replyText,
      actionTaken: exec.actionTaken,
      nextState: exec.nextState || "IDLE",
      pendingActionPayload: exec.pendingActionPayload,
      usedGemini: false,
    };
  }

  // 3. Compra / Reposição de estoque
  if (
    clean.includes("comprei") ||
    clean.includes("compramos") ||
    clean.includes("chegou") ||
    clean.includes("chegaram") ||
    clean.includes("repor") ||
    clean.includes("repus") ||
    clean.includes("reposicao") ||
    ((clean.includes("adicionei") || clean.includes("coloquei")) && clean.includes("estoque"))
  ) {
    const qtyUnit = extractStockQuantityAndUnit(clean);
    const matchedItems = findInventoryMatchesInMessage(messageText, snapshot);

    // Tentar descobrir qual item do estoque foi comprado ou extrair nome da frase
    let itemName = matchedItems[0]?.name;

    if (!itemName) {
      if (clean.includes("racao") || clean.includes("comida")) {
        itemName = "Ração";
      } else {
        const cleanedPurchaseBody = messageText
          .replace(/\s+/g, " ")
          .trim()
          .replace(
            /^(?:comprei|compramos|chegou|chegaram|repor|repus|reposi[çc][ãa]o(?:\s+de)?|adicionei|coloquei)\s+(?:mais\s+)?/i,
            ""
          )
          .replace(
            /^(?:\d+(?:[.,]\d+)?|um|uma|dois|duas|tr[eê]s|quatro|cinco)\s*(?:caixas?|cx|cartelas?|blisters?|frascos?|pacotes?|potes?|sacos?|kg|kilos?|quilos?|g|gramas?|comprimidos?|cp|cps|c[aá]psulas?|gotas?|ml|unidades?|unid|un)\s+(?:de\s+)?/i,
            ""
          )
          .replace(
            /\s+(?:\d+(?:[.,]\d+)?\s*(?:caixas?|cx|cartelas?|blisters?|frascos?|pacotes?|potes?|sacos?)\b[\s\S]*|(?:com|contendo)\s+\d+(?:[.,]\d+)?\s*(?:comprimidos?|cp|cps|c[aá]psulas?|gotas?|ml|unidades?|unid|un|kg|g)\b[\s\S]*|(?:por|pelo\s+valor\s+de)\s+r?\$?\s*\d+[\s\S]*|(?:na|no)\s+[A-Za-zÀ-ú0-9][\s\S]*)$/i,
            ""
          )
          .replace(/^[,:.\s-]+|[,:.\s-]+$/g, "")
          .trim();
        itemName =
          cleanedPurchaseBody.length >= 2 ? cleanedPurchaseBody : "Item de Pet";
      }
    }

    if (!qtyUnit) {
      return {
        handled: true,
        replyText:
          `🛒 Qual foi a quantidade comprada de *${itemName}*?\n` +
          `_(Ex: *15kg*, *3kg*, *20 unidades*)_ ou responda *cancelar*.`,
        nextState: "WAITING_MISSING_QUANTITY",
        pendingActionPayload: JSON.stringify({ itemName }),
        usedGemini: false,
      };
    }

    const qty = qtyUnit.quantity;
    const unit = qtyUnit.unit || matchedItems[0]?.unit || "unidades";
    const { totalPrice, supplier } = extractPurchasePriceAndSupplier(messageText);

    const exec = await executeAssistantToolCall({
      convex,
      toolName: "record_purchase",
      args: {
        itemName,
        quantity: qty,
        unit,
        totalPrice,
        supplier,
        notes: messageText.trim(),
      },
      snapshot,
      userId,
    });

    return {
      handled: true,
      replyText: exec.replyText,
      actionTaken: exec.actionTaken,
      nextState: exec.nextState || "IDLE",
      pendingActionPayload: exec.pendingActionPayload,
      usedGemini: false,
    };
  }

  // 4. Ajuste físico ou definição direta de estoque ("Atualiza o estoque de bezafibrato para 4", "pesei o balde e tem 4,2kg")
  const matchedForAdjust = findInventoryMatchesInMessage(messageText, snapshot);
  const isDirectStockCommand =
    /\b(?:atualiz(?:a|e|ar)|mud(?:a|e|ar)|defin(?:a|e|ir)|ajust(?:a|e|ar)|alter(?:a|e|ar))\b/.test(
      clean
    ) &&
    (clean.includes("estoque") ||
      clean.includes("saldo") ||
      matchedForAdjust.length > 0);
  const isDirectStockDeclaration =
    (clean.includes("estoque") || clean.includes("saldo")) &&
    /\b(?:e|sao|esta com|tem|foi para|agora tem)\s+\d+(?:[.,]\d+)?/.test(clean) &&
    !/\b(?:qual|quanto|quantos|como)\b/.test(clean);
  const isPhysicalStockCheck =
    (clean.includes("balde") ||
      clean.includes("pote") ||
      clean.includes("saco") ||
      clean.includes("cartela") ||
      clean.includes("caixa") ||
      clean.includes("estoque") ||
      clean.includes("contei") ||
      matchedForAdjust.length > 0) &&
    (clean.includes("tem ") ||
      clean.includes("restam") ||
      clean.includes("sobrou") ||
      clean.includes("sobraram") ||
      clean.includes("so tem") ||
      clean.includes("so estao"));

  if (
    (isDirectStockCommand || isDirectStockDeclaration || isPhysicalStockCheck) &&
    !clean.includes("?")
  ) {
    const qtyUnit = extractStockQuantityAndUnit(clean);
    if (qtyUnit) {
      const qty = qtyUnit.quantity;
      const matchedItem = matchedForAdjust[0];
      const unit = qtyUnit.unit || matchedItem?.unit;
      const itemName =
        matchedItem?.name ||
        (clean.includes("comprimido") || clean.includes("cartela")
          ? snapshot.inventory.find((i) => i.category === "medicamento")?.name
          : "racao");

      const exec = await executeAssistantToolCall({
        convex,
        toolName: "adjust_stock",
        args: { itemName, newQuantity: qty, unit, notes: messageText.trim() },
        snapshot,
        userId,
      });

      return {
        handled: true,
        replyText: exec.replyText,
        actionTaken: exec.actionTaken,
        nextState: exec.nextState || "IDLE",
        pendingActionPayload: exec.pendingActionPayload,
        usedGemini: false,
      };
    }
  }

  // 5. Exceção de Alimentação (frações, jejum, sobras)
  const feedingException = parseFeedingExceptionFromText(clean);
  if (feedingException) {
    const exec = await executeAssistantToolCall({
      convex,
      toolName: "record_feeding_exception",
      args: {
        quantityNotConsumedGrams: feedingException.quantityNotConsumedGrams,
        fractionOfMealNotConsumed: feedingException.fraction,
        reason: feedingException.reason,
      },
      snapshot,
      userId,
    });
    return {
      handled: true,
      replyText: exec.replyText,
      actionTaken: exec.actionTaken,
      nextState: exec.nextState || "IDLE",
      pendingActionPayload: exec.pendingActionPayload,
      usedGemini: false,
    };
  }

  // 5a-config. Configuração de consumo diário ("O consumo diário de ração é 240g", "Consumo diário de bezafibrato é 2 comprimidos")
  const isDailyConfig =
    (clean.includes("consumo diario") ||
      clean.includes("por dia") ||
      clean.includes("diariamente") ||
      clean.includes("porcao diaria") ||
      /\bcome\s+\d+/.test(clean)) &&
    !clean.includes("nao ") &&
    !clean.includes("comeu");

  if (isDailyConfig) {
    const matchedDaily = findInventoryMatchesInMessage(messageText, snapshot)[0];
    const mentionsFood =
      clean.includes("racao") || clean.includes("comida") || /\bcome\b/.test(clean);
    const dailyQtyMatch = extractStockQuantityAndUnit(clean);
    if ((matchedDaily || mentionsFood) && dailyQtyMatch && dailyQtyMatch.quantity > 0) {
      const exec = await executeAssistantToolCall({
        convex,
        toolName: "update_daily_consumption",
        args: {
          itemName: matchedDaily?.name,
          dailyQuantityGrams: dailyQtyMatch.quantity,
          unit: dailyQtyMatch.unit,
        },
        snapshot,
        userId,
      });
      return {
        handled: true,
        replyText: exec.replyText,
        actionTaken: exec.actionTaken,
        nextState: exec.nextState || "IDLE",
        pendingActionPayload: exec.pendingActionPayload,
        usedGemini: false,
      };
    }
  }

  // 5b. Consumo explícito de ração ("O Rex comeu 200g", "dei 300g de ração")
  const explicitFeedingMatch = clean.match(
    /(?:comeu|alimentei|dei|coloquei)\s+(?:cerca\s+de\s+)?(\d+(?:[.,]\d+)?)\s*(kg|kilos?|quilos?|g|gramas)?\b/
  );
  if (
    explicitFeedingMatch &&
    !clean.includes("nao ") &&
    !clean.includes("remedio") &&
    !clean.includes("comprimido")
  ) {
    const rawQty = parseFloat(explicitFeedingMatch[1].replace(",", "."));
    const unit = normalizeUnit(explicitFeedingMatch[2] || "g");
    const grams = unit === "kg" ? Math.round(rawQty * 1000) : rawQty;
    if (grams > 0) {
      const exec = await executeAssistantToolCall({
        convex,
        toolName: "record_feeding_consumption",
        args: { quantityGrams: grams, notes: messageText.trim() },
        snapshot,
        userId,
      });
      return {
        handled: true,
        replyText: exec.replyText,
        actionTaken: exec.actionTaken,
        nextState: exec.nextState || "IDLE",
        pendingActionPayload: exec.pendingActionPayload,
        usedGemini: false,
      };
    }
  }

  // 5c. Peso explícito em frases livres ("O Tonico pesa 12,7kg", "O Rex pesou 32,5kg", "está com 18kg")
  const explicitWeightInSentence = clean.match(
    /(?:pesou|pesei|pesa|peso(?:\s+de|\s+atual)?|pesando|esta\s+com|ta\s+com)\s+(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?|quilos?)?\b/
  );
  if (explicitWeightInSentence) {
    const val = parseFloat(explicitWeightInSentence[1].replace(",", "."));
    if (!isNaN(val) && val > 0 && val < 200) {
      const exec = await executeAssistantToolCall({
        convex,
        toolName: "record_weight",
        args: { weightKg: val, notes: messageText.trim() },
        snapshot,
        userId,
      });
      return {
        handled: true,
        replyText: exec.replyText,
        actionTaken: exec.actionTaken,
        nextState: "IDLE",
        usedGemini: false,
      };
    }
  }

  // 6. Nota clínica / diário de sintomas e observações livres
  const clinicalKeywordPatterns = [
    /\bincontinencia\b/,
    /\burinari[ao]s?\b/,
    /\burina(?:r|ndo|da)?\b/,
    /\bxixi\b/,
    /\bfezes\b/,
    /\bsangue\b/,
    /\bferid[ao]s?\b/,
    /\bmachucad[ao]s?\b/,
    /\bles(?:ao|oes)\b/,
    /\bcaroc[ao]s?\b/,
    /\bnodul[ao]s?\b/,
    /\balergi(?:a|as|c[ao]s?)\b/,
    /\bdermatite\b/,
    /\botite\b/,
    /\binfecc(?:ao|oes)\b/,
    /\binflamac(?:ao|oes)\b/,
    /\bdor(?:es)?\b/,
    /\bfebre\b/,
    /\bconvuls(?:ao|oes)\b/,
    /\btrem(?:or|ores|endo)\b/,
    /\bcansac[oa]\b/,
    /\bcansad[ao]\b/,
    /falta\s+de\s+ar/,
    /\bengasg/,
    /\bsecrec(?:ao|oes)\b/,
    /\bremela\b/,
    /\bolhos?\b/,
    /\bpele\b/,
    /queda\s+de\s+pelo/,
    /\bdentes?\b/,
    /\bgengiva\b/,
    /\bestomago\b/,
    /\bintestino\b/,
    /\bconstipa/,
    /\bdiarreia\b/,
    /\bcocando\b/,
    /\bcoceira\b/,
    /\borelha\b/,
    /\bmancando\b/,
    /\bvomit(?:ou|o|ando|os)?\b/,
    /\bapati(?:a|c[ao])\b/,
    /\btoss(?:e|indo)\b/,
    /\bespirr/,
    /\bmelhor(?:a|ou|ando)?\b/,
    /\bpior(?:a|ou|ando)?\b/,
    /\breac(?:ao|oes)\b/,
    /efeito\s+colateral/,
    /\bsintomas?\b/,
    /\bobservac(?:ao|oes)\b/,
    /\binchad[ao]s?\b/,
    /\binchaco\b/,
    /\bvermelhid/,
    /\blambendo\b/,
    /\bchorando\b/,
    /\bgemendo\b/,
    /\bintoxic/,
  ];

  const hasClinicalDescriptor =
    /\b(?:esta\s+com|ta\s+com|teve|apresentou|apareceu\s+com|diagnosticad[oa]\s+com|suspeita\s+de|em\s+observacao|testando\s+.+\b(?:medicamento|remedio|tratamento|melhora))\b/.test(
      clean
    );

  const isClinicalNote =
    Boolean(explicitNoteContent) ||
    clinicalKeywordPatterns.some((rx) => rx.test(clean)) ||
    hasClinicalDescriptor;

  if (isClinicalNote && !clean.includes("?")) {
    const cleanedContent =
      explicitNoteContent ||
      messageText
        .replace(/^(?:anot[ae]\s+(?:a[ií]\s+)?(?:que\s+)?|nota\s*:\s*)/i, "")
        .trim();

    const exec = await executeAssistantToolCall({
      convex,
      toolName: "record_clinical_note",
      args: { content: cleanedContent || messageText.trim() },
      snapshot,
      userId,
    });

    return {
      handled: true,
      replyText: exec.replyText,
      actionTaken: exec.actionTaken,
      nextState: "IDLE",
      usedGemini: false,
    };
  }

  return {
    handled: false,
    replyText: "",
    nextState: "IDLE",
    usedGemini: false,
  };
}

/**
 * Executor unificado de ferramentas do PetRec (Leitura + Escrita),
 * retornando payload estruturado para o Agent Loop e pronto para MCP.
 */
export async function executePetRecTool(params: {
  convex: ConvexHttpClient;
  toolName: string;
  args: Record<string, any>;
  snapshot: PetContextSnapshot;
  userId: any;
}): Promise<PetRecToolExecutionResult> {
  const { convex, toolName, args, snapshot, userId } = params;
  const kind = PETREC_TOOL_KIND_MAP[toolName] || "write";

  if (toolName === "get_today_overview") {
    const days =
      typeof args.includeUpcomingDays === "number" && args.includeUpcomingDays > 0
        ? args.includeUpcomingDays
        : 7;
    return buildTodayOverview(snapshot, days);
  }

  if (toolName === "get_inventory_status") {
    const itemName = args.itemName ? String(args.itemName).trim() : undefined;
    const onlyAlerts = Boolean(args.onlyAlerts);
    const matched = itemName
      ? findMatchingInventoryCandidates(
          snapshot.inventory,
          itemName,
          undefined,
          snapshot.medications
        )
      : snapshot.inventory;
    return buildInventoryStatusResult(snapshot, matched, { itemName, onlyAlerts });
  }

  if (toolName === "get_health_summary") {
    const section = (
      ["all", "notes", "weights", "vaccines", "appointments"].includes(args.section)
        ? args.section
        : "all"
    ) as "all" | "notes" | "weights" | "vaccines" | "appointments";
    return buildHealthSummaryResult(snapshot, section);
  }

  if (toolName === "switch_active_pet") {
    const targetQuery = normalizeText(String(args.petName || ""));
    const foundPet = snapshot.allPets.find((p: any) => {
      const pn = normalizeText(p.name || "");
      return pn === targetQuery || pn.includes(targetQuery) || targetQuery.includes(pn);
    });

    if (!foundPet) {
      return {
        ok: false,
        toolName,
        kind: "write",
        humanSummary: `Não encontrei um pet chamado "${args.petName}". Pets disponíveis: ${snapshot.allPets
          .map((p: any) => p.name)
          .join(", ")}.`,
        data: {
          error: "pet_not_found",
          availablePets: snapshot.allPets.map((p: any) => ({
            name: p.name,
            species: p.species,
          })),
        },
      };
    }

    await convex.mutation(api.whatsapp.updateSession, {
      userId,
      currentPetId: foundPet._id,
      state: "IDLE",
    });

    return {
      ok: true,
      toolName,
      kind: "write",
      actionTaken: "pet_switched",
      newActivePetId: String(foundPet._id),
      humanSummary: `🐾 Pet em foco alternado para *${foundPet.name}* (${foundPet.species}).`,
      data: {
        switchedToPet: {
          id: String(foundPet._id),
          name: foundPet.name,
          species: foundPet.species,
          weight: foundPet.weight || null,
        },
      },
    };
  }

  const exec = await executeAssistantToolCall({
    convex,
    toolName,
    args,
    snapshot,
    userId,
  });

  const needsDisambiguation = Boolean(exec.nextState && exec.nextState !== "IDLE");
  return {
    ok: true,
    toolName,
    kind,
    humanSummary: exec.replyText,
    actionTaken: exec.actionTaken,
    nextState: exec.nextState || "IDLE",
    pendingActionPayload: exec.pendingActionPayload,
    newActivePetId: exec.newActivePetId,
    data: {
      actionTaken: exec.actionTaken || null,
      needsDisambiguation,
      nextState: exec.nextState || "IDLE",
      summary: exec.replyText,
    },
  };
}

/**
 * Gera uma resposta de fallback conversacional e contextualizada (nunca robótica)
 * caso o LLM não esteja disponível e nenhuma regra determinística tenha casado.
 */
export function buildContextualFallbackReply(
  snapshot: PetContextSnapshot,
  originalMessage?: string
): string {
  const petName = snapshot.pet.name;
  const pendingDoses = (snapshot.administrationsToday || []).filter(
    (a) => a.status !== "administered" && a.status !== "skipped"
  );
  const lowStock = (snapshot.inventory || []).filter(
    (i) => i.forecast.status !== "OK"
  );

  const hints: string[] = [];
  if (pendingDoses.length > 0) {
    hints.push(`💊 *${pendingDoses.length} dose(s)* pendente(s) hoje`);
  }
  if (lowStock.length > 0) {
    hints.push(
      `📦 *${lowStock.length} item(ns)* em alerta de estoque (${lowStock
        .slice(0, 2)
        .map((i) => i.name)
        .join(", ")})`
    );
  }

  const statusLine =
    hints.length > 0
      ? `\n\n📌 *Resumo rápido de ${petName} agora:* ${hints.join(" • ")}.`
      : "";

  const isQuestion = Boolean(originalMessage && originalMessage.includes("?"));
  const opening = isQuestion
    ? `🤔 Ainda não tenho certeza do que você gostaria de consultar sobre *${petName}*, mas posso te ajudar com isso!`
    : `🐾 Não tenho certeza se você quis consultar ou registrar algo para *${petName}* — me diz como prefere seguir?`;

  return (
    `${opening}${statusLine}\n\n` +
    `Você pode perguntar ou pedir naturalmente, por exemplo:\n` +
    `• *"O que tem para hoje?"*\n` +
    `• *"Qual o estoque de [remédio/ração]?"*\n` +
    `• *"Comprei 2 caixas de [remédio] com 30 comprimidos"*\n` +
    `• *"Anota que o ${petName} [sintoma/observação]"*\n` +
    `• Ou enviar *0* para ver o menu rápido.`
  );
}

function extractTextFromInteraction(interaction: any): string {
  if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (typeof interaction?.outputText === "string" && interaction.outputText.trim()) {
    return interaction.outputText.trim();
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const textParts: string[] = [];
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const part of step.content) {
        if (part?.type === "text" && typeof part.text === "string" && part.text.trim()) {
          textParts.push(part.text.trim());
        }
      }
    }
  }
  return textParts.join("\n").trim();
}

const MAX_AGENT_LOOP_STEPS = 4;
const GEMINI_TEXT_STEP_TIMEOUT_MS = 15000;
const GEMINI_MULTIMODAL_STEP_TIMEOUT_MS = 25000;

/**
 * Executa o Agent Loop conversacional multi-step via Gemini Interactions API:
 * - Texto rápido: gemini-3.5-flash-lite com thinking_level: "minimal" (~0.5s–2s)
 * - Áudio / Foto: modelo multimodal (padrão gemini-3.5-flash-lite, ou GEMINI_MULTIMODAL_MODEL)
 * - Envia histórico recente (memória curta) + entrada atual
 * - Se o modelo pedir ferramentas (function_call), executa contra o Convex via executePetRecTool
 * - Evita 2o round-trip desnecessário em desambiguação interativa ou troca simples de pet
 */
async function runGeminiAgentLoop(params: {
  client: InteractionsClientLike;
  convex: ConvexHttpClient;
  modelName: string;
  thinkingLevel: "minimal" | "low";
  stepTimeoutMs: number;
  messageText: string;
  initialSnapshot: PetContextSnapshot;
  userId: any;
  conversationHistory?: ConversationHistoryTurn[];
  mediaType?: "audio" | "image";
  mediaBase64?: string;
  mediaMimeType?: string;
  hasMeaningfulCaption: boolean;
}): Promise<{
  handled: boolean;
  replyText: string;
  actionTaken?: string;
  nextState: string;
  pendingActionPayload?: string;
  newActivePetId?: string;
  toolsCalled: string[];
  latencyMs: number;
  error?: string;
}> {
  const startedAt = Date.now();
  const {
    client,
    convex,
    modelName,
    thinkingLevel,
    stepTimeoutMs,
    messageText,
    userId,
    conversationHistory = [],
    mediaType,
    mediaBase64,
    mediaMimeType,
    hasMeaningfulCaption,
  } = params;

  let activeSnapshot = params.initialSnapshot;
  const toolsCalled: string[] = [];
  const actions: string[] = [];
  const toolFallbackSummaries: string[] = [];
  let nextState = "IDLE";
  let pendingActionPayload: string | undefined;
  let newActivePetId: string | undefined;

  // Montar conteúdo do turno atual (texto + mídia opcional)
  const currentUserParts: any[] = [];
  if (mediaType === "audio" && mediaBase64) {
    currentUserParts.push({
      type: "audio" as const,
      data: mediaBase64,
      mime_type: mediaMimeType || "audio/ogg",
    });
    currentUserParts.push({
      type: "text" as const,
      text: hasMeaningfulCaption
        ? messageText
        : "Este é um áudio de voz enviado pelo tutor no WhatsApp. Entenda o que o tutor perguntou ou pediu, use as ferramentas necessárias e responda de forma natural em português.",
    });
  } else if (mediaType === "image" && mediaBase64) {
    currentUserParts.push({
      type: "image" as const,
      data: mediaBase64,
      mime_type: mediaMimeType || "image/jpeg",
    });
    currentUserParts.push({
      type: "text" as const,
      text: hasMeaningfulCaption
        ? messageText
        : "Analise esta imagem enviada pelo tutor no WhatsApp (pode ser receita veterinária, carteira de vacinação, rótulo/caixa de remédio ou anotação). Extraia os dados, acione a ferramenta correspondente ou pergunte se faltar algum detalhe importante.",
    });
  } else {
    currentUserParts.push({
      type: "text" as const,
      text: messageText,
    });
  }

  // Montar histórico conversacional recente (últimos 8 turnos para manter baixa latência)
  const initialSteps: any[] = [];
  for (const turn of conversationHistory.slice(-8)) {
    const cleanContent = (turn.content || "").trim();
    if (!cleanContent) continue;
    initialSteps.push({
      type: turn.role === "assistant" ? ("model_output" as const) : ("user_input" as const),
      content: [{ type: "text" as const, text: cleanContent }],
    });
  }
  initialSteps.push({
    type: "user_input" as const,
    content: currentUserParts,
  });

  let currentInput: any = initialSteps;
  let previousInteractionId: string | undefined;
  let localStepsAccumulator: any[] = [...initialSteps];

  try {
    for (let stepIdx = 0; stepIdx < MAX_AGENT_LOOP_STEPS; stepIdx++) {
      const requestPayload: Record<string, any> = {
        model: modelName,
        system_instruction: buildSystemInstruction(activeSnapshot),
        input: currentInput,
        tools: ASSISTANT_TOOLS,
        generation_config: {
          thinking_level: thinkingLevel,
          max_output_tokens: 700,
        },
        store: true,
      };
      if (previousInteractionId) {
        requestPayload.previous_interaction_id = previousInteractionId;
      }

      const interactionPromise = client.interactions.create(requestPayload);
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`Gemini interactions timeout (${stepTimeoutMs}ms)`)),
          stepTimeoutMs
        )
      );
      const interaction = await Promise.race([interactionPromise, timeoutPromise]);
      const steps: any[] = Array.isArray(interaction?.steps) ? interaction.steps : [];

      const functionCalls = steps.filter((s: any) => s?.type === "function_call");

      if (functionCalls.length === 0) {
        const finalText = extractTextFromInteraction(interaction);
        const replyText = finalText || toolFallbackSummaries.join("\n\n");
        return {
          handled: Boolean(replyText),
          replyText,
          actionTaken:
            actions.length > 0 ? actions.join(",") : replyText ? "ai_reply" : undefined,
          nextState,
          pendingActionPayload,
          newActivePetId,
          toolsCalled,
          latencyMs: Date.now() - startedAt,
        };
      }

      // Executar todas as chamadas de ferramenta solicitadas neste passo
      const functionResultSteps: any[] = [];
      let needsSnapshotRefresh = false;
      let switchedToPetObj: any = null;
      let triggeredDisambiguation = false;

      for (let callIdx = 0; callIdx < functionCalls.length; callIdx++) {
        const call = functionCalls[callIdx];
        const callId = call.id || `call_${stepIdx}_${callIdx}`;
        const toolName = String(call.name || "");
        const toolArgs =
          call.arguments && typeof call.arguments === "object" ? call.arguments : {};

        toolsCalled.push(toolName);

        let execResult: PetRecToolExecutionResult;
        try {
          execResult = await executePetRecTool({
            convex,
            toolName,
            args: toolArgs,
            snapshot: activeSnapshot,
            userId,
          });
        } catch (toolErr: any) {
          console.error(`[WhatsApp AI Agent] Erro ao executar tool ${toolName}:`, toolErr);
          execResult = {
            ok: false,
            toolName,
            kind: PETREC_TOOL_KIND_MAP[toolName] || "write",
            humanSummary: `Não consegui concluir ${toolName}: ${toolErr?.message || "erro interno"}`,
            data: { error: toolErr?.message || "Erro interno ao executar ferramenta" },
          };
        }

        if (execResult.humanSummary) {
          toolFallbackSummaries.push(execResult.humanSummary);
        }
        if (execResult.actionTaken && !actions.includes(execResult.actionTaken)) {
          actions.push(execResult.actionTaken);
        }
        if (execResult.nextState && execResult.nextState !== "IDLE") {
          nextState = execResult.nextState;
          pendingActionPayload = execResult.pendingActionPayload;
          triggeredDisambiguation = true;
        }
        if (execResult.newActivePetId) {
          newActivePetId = execResult.newActivePetId;
          const foundNewPet = activeSnapshot.allPets.find(
            (p: any) => String(p._id) === String(execResult.newActivePetId)
          );
          if (foundNewPet) {
            switchedToPetObj = foundNewPet;
            // Atualiza o snapshot imediatamente antes de executar outras ferramentas no mesmo lote
            try {
              activeSnapshot = await buildPetContextSnapshot(
                convex,
                foundNewPet,
                activeSnapshot.allPets
              );
              needsSnapshotRefresh = false;
            } catch (refreshErr) {
              console.warn(
                "[WhatsApp AI Agent] Aviso ao atualizar snapshot após troca de pet:",
                refreshErr
              );
              needsSnapshotRefresh = true;
            }
          } else {
            needsSnapshotRefresh = true;
          }
        } else if (execResult.kind === "write" && execResult.ok) {
          needsSnapshotRefresh = true;
        }

        functionResultSteps.push({
          type: "function_result" as const,
          call_id: callId,
          name: toolName,
          is_error: !execResult.ok,
          result: [
            {
              type: "text" as const,
              text: JSON.stringify({
                ok: execResult.ok,
                actionTaken: execResult.actionTaken || null,
                needsDisambiguation: Boolean(
                  execResult.nextState && execResult.nextState !== "IDLE"
                ),
                data: execResult.data || null,
                summary: execResult.humanSummary,
              }),
            },
          ],
        });
      }

      // Fast-return imediato para evitar 2o round-trip desnecessário em:
      // 1) Desambiguação interativa (ex: 1️⃣ / 2️⃣ já formatada)
      // 2) Pedido puro de troca de pet ("Trocar para Tonico" / "Mude de pet para Tonico")
      const cleanUserText = normalizeText(messageText);
      const isPureSwitchPetRequest =
        functionCalls.length === 1 &&
        functionCalls[0]?.name === "switch_active_pet" &&
        !cleanUserText.includes("?") &&
        cleanUserText.split(" ").length <= 7;

      if (triggeredDisambiguation || isPureSwitchPetRequest) {
        return {
          handled: true,
          replyText: toolFallbackSummaries.join("\n\n"),
          actionTaken: actions.length > 0 ? actions.join(",") : undefined,
          nextState,
          pendingActionPayload,
          newActivePetId,
          toolsCalled,
          latencyMs: Date.now() - startedAt,
        };
      }

      if (needsSnapshotRefresh) {
        try {
          const targetPet = switchedToPetObj || activeSnapshot.pet;
          activeSnapshot = await buildPetContextSnapshot(
            convex,
            targetPet,
            activeSnapshot.allPets
          );
        } catch (refreshErr) {
          console.warn("[WhatsApp AI Agent] Aviso ao atualizar snapshot no loop:", refreshErr);
        }
      }

      // Preparar o próximo passo do Agent Loop com os function_result
      if (interaction?.id) {
        previousInteractionId = String(interaction.id);
        currentInput = functionResultSteps;
      } else {
        localStepsAccumulator = [
          ...localStepsAccumulator,
          ...steps,
          ...functionResultSteps,
        ];
        currentInput = localStepsAccumulator;
      }
    }

    // Se atingiu o limite de passos do loop, retornar síntese acumulada das ferramentas
    const fallbackFromTools = toolFallbackSummaries.join("\n\n").trim();
    return {
      handled: Boolean(fallbackFromTools),
      replyText: fallbackFromTools,
      actionTaken: actions.length > 0 ? actions.join(",") : undefined,
      nextState,
      pendingActionPayload,
      newActivePetId,
      toolsCalled,
      latencyMs: Date.now() - startedAt,
    };
  } catch (aiErr: any) {
    const errMsg = aiErr?.message || String(aiErr);
    console.error("[WhatsApp AI Agent] Erro no Gemini Agent Loop:", errMsg);
    if (toolFallbackSummaries.length > 0) {
      return {
        handled: true,
        replyText: toolFallbackSummaries.join("\n\n"),
        actionTaken: actions.length > 0 ? actions.join(",") : undefined,
        nextState,
        pendingActionPayload,
        newActivePetId,
        toolsCalled,
        latencyMs: Date.now() - startedAt,
        error: errMsg,
      };
    }
    return {
      handled: false,
      replyText: "",
      nextState: "IDLE",
      toolsCalled,
      latencyMs: Date.now() - startedAt,
      error: errMsg,
    };
  }
}

/**
 * Processa mensagens em linguagem natural (texto, áudio ou imagem) com arquitetura LLM-First otimizada:
 * 1. Texto -> gemini-3.5-flash-lite (thinking_level: "minimal") para respostas em ~1-2s.
 * 2. Áudio/Imagem -> modelo multimodal configurado (padrão gemini-3.5-flash-lite para baixa latência no webhook).
 * 3. Fallback determinístico transparente se GEMINI_API_KEY estiver ausente ou houver erro transitório.
 */
export async function processNaturalLanguageWithAI(params: {
  convex: ConvexHttpClient;
  messageText: string;
  currentPet: any;
  allPets: any[];
  userId: any;
  conversationHistory?: ConversationHistoryTurn[];
  preloadedSnapshot?: PetContextSnapshot;
  mediaType?: "audio" | "image";
  mediaBase64?: string;
  mediaMimeType?: string;
  interactionsClient?: InteractionsClientLike;
}): Promise<AiAssistantResult> {
  const {
    convex,
    messageText,
    currentPet,
    allPets,
    userId,
    conversationHistory,
    preloadedSnapshot,
    mediaType,
    mediaBase64,
    mediaMimeType,
    interactionsClient,
  } = params;
  const snapshot =
    preloadedSnapshot || (await buildPetContextSnapshot(convex, currentPet, allPets));

  const normalizedPlaceholder = normalizeText(messageText);
  const hasMeaningfulCaption =
    Boolean(messageText.trim()) &&
    normalizedPlaceholder !== "[audio recebido]" &&
    normalizedPlaceholder !== "[imagem recebida]";

  const mediaPrefix =
    mediaType === "audio"
      ? "🎙️ *Áudio processado:*\n\n"
      : mediaType === "image"
      ? "📸 *Imagem analisada:*\n\n"
      : "";

  const isMultimodal = Boolean(mediaType && mediaBase64);
  const selectedModel = isMultimodal ? AI_MULTIMODAL_MODEL_NAME : AI_TEXT_MODEL_NAME;
  const thinkingLevel: "minimal" | "low" =
    selectedModel === AI_TEXT_MODEL_NAME ? "minimal" : "low";
  const stepTimeoutMs = isMultimodal
    ? GEMINI_MULTIMODAL_STEP_TIMEOUT_MS
    : GEMINI_TEXT_STEP_TIMEOUT_MS;

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const client: InteractionsClientLike | null =
    interactionsClient || (apiKey ? new GoogleGenAI({ apiKey }) : null);

  let aiError: string | undefined;

  // 1. Caminho principal (LLM-First): Agente Conversacional Multi-Step
  if (client) {
    let agentRes = await runGeminiAgentLoop({
      client,
      convex,
      modelName: selectedModel,
      thinkingLevel,
      stepTimeoutMs,
      messageText,
      initialSnapshot: snapshot,
      userId,
      conversationHistory,
      mediaType,
      mediaBase64,
      mediaMimeType,
      hasMeaningfulCaption,
    });

    if (agentRes.handled && agentRes.replyText) {
      return {
        handled: true,
        replyText: `${mediaPrefix}${agentRes.replyText}`,
        actionTaken: agentRes.actionTaken,
        nextState: agentRes.nextState,
        pendingActionPayload: agentRes.pendingActionPayload,
        newActivePetId: agentRes.newActivePetId,
        usedGemini: true,
        telemetry: {
          aiEngine: "gemini",
          aiModel: selectedModel,
          toolsCalled: agentRes.toolsCalled,
          aiLatencyMs: agentRes.latencyMs,
          aiError: agentRes.error,
        },
      };
    }

    aiError = agentRes.error || "Gemini retornou resposta vazia";

    if (selectedModel !== AI_TEXT_MODEL_NAME) {
      console.warn(
        `[WhatsApp AI] Fallback de modelo (${selectedModel} -> ${AI_TEXT_MODEL_NAME}): ${aiError}`
      );
      agentRes = await runGeminiAgentLoop({
        client,
        convex,
        modelName: AI_TEXT_MODEL_NAME,
        thinkingLevel: "minimal",
        stepTimeoutMs,
        messageText,
        initialSnapshot: snapshot,
        userId,
        conversationHistory,
        mediaType,
        mediaBase64,
        mediaMimeType,
        hasMeaningfulCaption,
      });

      if (agentRes.handled && agentRes.replyText) {
        return {
          handled: true,
          replyText: `${mediaPrefix}${agentRes.replyText}`,
          actionTaken: agentRes.actionTaken,
          nextState: agentRes.nextState,
          pendingActionPayload: agentRes.pendingActionPayload,
          newActivePetId: agentRes.newActivePetId,
          usedGemini: true,
          telemetry: {
            aiEngine: "gemini",
            aiModel: AI_TEXT_MODEL_NAME,
            toolsCalled: agentRes.toolsCalled,
            aiLatencyMs: agentRes.latencyMs,
            aiError,
          },
        };
      }

      if (agentRes.error) {
        aiError = `${aiError} | fallback ${AI_TEXT_MODEL_NAME}: ${agentRes.error}`;
      }
    }
  } else {
    aiError = "GEMINI_API_KEY não configurada no ambiente";
  }

  // 2. Fallback resiliente determinístico (quando sem chave ou em erro transitório da API)
  if (!mediaType || hasMeaningfulCaption) {
    const nluStart = Date.now();
    const nluRes = await interpretWithContextualNlu(messageText, snapshot, convex, userId);
    if (nluRes.handled) {
      return {
        ...nluRes,
        replyText: mediaType
          ? `${mediaType === "audio" ? "🎙️ *Áudio interpretado:*\n\n" : "📸 *Imagem interpretada:*\n\n"}${nluRes.replyText}`
          : nluRes.replyText,
        telemetry: {
          aiEngine: "nlu_fallback",
          aiModel: client ? selectedModel : undefined,
          toolsCalled: nluRes.telemetry?.toolsCalled,
          aiLatencyMs: Date.now() - nluStart,
          aiError,
        },
      };
    }
  }

  if (mediaType && !hasMeaningfulCaption) {
    const mediaLabel = mediaType === "audio" ? "áudio" : "foto/receita";
    if (!client) {
      return {
        handled: true,
        replyText:
          `📎 Recebi seu *${mediaLabel}* para *${currentPet.name}*!\n\n` +
          `Para interpretar áudios e fotos automaticamente sem legenda, configure a variável \`GEMINI_API_KEY\` na Vercel.\n` +
          `💡 _Dica: você também pode reenviar com uma legenda curta (ex: "Tomou vacina V10" ou "Receitou Apoquel 5,4mg 12/12h")._`,
        actionTaken: "media_needs_key_or_caption",
        nextState: "IDLE",
        usedGemini: false,
        telemetry: {
          aiEngine: "fallback",
          aiError,
        },
      };
    }

    return {
      handled: true,
      replyText:
        `📎 Recebi seu *${mediaLabel}* para *${currentPet.name}*, mas a análise demorou mais que o esperado.\n\n` +
        `💡 _Por favor, tente reenviar em alguns segundos ou envie com uma legenda curta (ex: "Tomou vacina V10" ou "Receitou Apoquel 5,4mg 12/12h")._`,
      actionTaken: "media_ai_error",
      nextState: "IDLE",
      usedGemini: false,
      telemetry: {
        aiEngine: "fallback",
        aiModel: selectedModel,
        aiError,
      },
    };
  }

  return {
    handled: false,
    replyText: buildContextualFallbackReply(snapshot, messageText),
    nextState: "IDLE",
    usedGemini: false,
    telemetry: {
      aiEngine: "fallback",
      aiModel: client ? selectedModel : undefined,
      aiError,
    },
  };
}
