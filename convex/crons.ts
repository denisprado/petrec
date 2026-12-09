import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Sincroniza rotina de doses de medicamentos a cada 15 minutos em America/Sao_Paulo (UTC-3)
crons.interval(
  "sync-proactive-medications",
  { minutes: 15 },
  internal.medications.runProactiveRoutineSync
);

// Sincroniza consumo diário contínuo (ração) e dispara alertas/lembretes às 09:00 America/Sao_Paulo (12:00 UTC)
crons.cron(
  "sync-proactive-inventory-and-reminders-brt",
  "0 12 * * *",
  internal.reminders.runDailyProactiveAlerts,
  {}
);

export default crons;
