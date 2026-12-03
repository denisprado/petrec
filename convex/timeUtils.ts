export const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;

/**
 * Retorna a data (YYYY-MM-DD) e hora (HH:mm) no fuso America/Sao_Paulo (UTC-3).
 * Ponto único de padronização temporal do backend até a futura etapa de i18n multi-fuso.
 */
export function getSaoPauloDateAndTime(now: Date = new Date()): {
  dateStr: string;
  timeStr: string;
} {
  const brtDate = new Date(now.getTime() - BRT_OFFSET_MS);
  const iso = brtDate.toISOString();
  return {
    dateStr: iso.slice(0, 10),
    timeStr: iso.slice(11, 16),
  };
}
