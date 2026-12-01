import { format, isValid } from "date-fns";

/**
 * Faz parse seguro de datas evitando o deslocamento de -1 dia no Brasil (UTC-3)
 * quando strings no formato somente-data ("YYYY-MM-DD") são passadas para `new Date(...)`.
 *
 * Em JavaScript, `new Date("2026-12-07")` interpreta como 2026-12-07T00:00:00Z (UTC),
 * que em America/Sao_Paulo vira 2026-12-06 às 21:00.
 */
export function parseSafeDate(
  dateVal: string | number | Date | null | undefined
): Date | null {
  if (dateVal === null || dateVal === undefined || dateVal === "") return null;
  if (dateVal instanceof Date) {
    return isValid(dateVal) ? dateVal : null;
  }
  if (typeof dateVal === "number") {
    const d = new Date(dateVal);
    return isValid(d) ? d : null;
  }

  const str = String(dateVal).trim();
  const dateOnlyMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = parseInt(dateOnlyMatch[1], 10);
    const month = parseInt(dateOnlyMatch[2], 10) - 1;
    const day = parseInt(dateOnlyMatch[3], 10);
    const d = new Date(year, month, day, 12, 0, 0);
    return isValid(d) ? d : null;
  }

  // Trata strings ISO com meia-noite exata em UTC ("YYYY-MM-DDT00:00:00.000Z") usadas em datas de calendário
  const utcMidnightMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.000)?Z$/);
  if (utcMidnightMatch) {
    const year = parseInt(utcMidnightMatch[1], 10);
    const month = parseInt(utcMidnightMatch[2], 10) - 1;
    const day = parseInt(utcMidnightMatch[3], 10);
    const d = new Date(year, month, day, 12, 0, 0);
    return isValid(d) ? d : null;
  }

  const d = new Date(str);
  return isValid(d) ? d : null;
}

export function formatSafeDate(
  dateVal: string | number | Date | null | undefined,
  pattern = "dd/MM/yyyy",
  options?: Parameters<typeof format>[2]
): string {
  const d = parseSafeDate(dateVal);
  if (!d) return "";
  try {
    return format(d, pattern, options);
  } catch {
    return "";
  }
}
