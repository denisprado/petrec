import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

type SyncSummaryResult = {
  petsProcessed: number;
  totalDeductions: number;
  totalAlerted: number;
};

type DailyProactiveAlertsResult = {
  syncSummary: SyncSummaryResult;
  dispatched: boolean;
  statusCode: number | null;
};

/**
 * Executa a rotina diária às 09:00 BRT:
 * 1. Sincroniza consumo diário de rotina e lista de compras no Convex (sem queimar deduplicação).
 * 2. Aciona o endpoint Next.js para enviar alertas de estoque e lembretes de compromissos/vacinas via Meta API.
 */
export const runDailyProactiveAlerts = internalAction({
  args: {},
  handler: async (ctx): Promise<DailyProactiveAlertsResult> => {
    const syncSummary: SyncSummaryResult = await ctx.runMutation(
      internal.inventory.runProactiveInventorySync,
      {}
    );

    const baseUrl = (
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "https://petrec-woad.vercel.app"
    ).replace(/\/+$/, "");

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (cronSecret) {
      headers.Authorization = `Bearer ${cronSecret}`;
    }

    let dispatched = false;
    let statusCode: number | null = null;
    try {
      const res = await fetch(`${baseUrl}/api/cron/proactive-alerts`, {
        method: "POST",
        headers,
      });
      statusCode = res.status;
      dispatched = res.ok;
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        console.warn(
          `[ConvexCron] Falha ao acionar /api/cron/proactive-alerts (${res.status}): ${text}`
        );
      }
    } catch (err) {
      console.warn(
        "[ConvexCron] Erro de rede ao acionar /api/cron/proactive-alerts:",
        err
      );
    }

    return {
      syncSummary,
      dispatched,
      statusCode,
    };
  },
});
