import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Sincroniza rotina de doses de medicamentos a cada 15 minutos em America/Sao_Paulo (UTC-3)
crons.interval(
  "sync-proactive-medications",
  { minutes: 15 },
  internal.medications.runProactiveRoutineSync
);

// Sincroniza consumo diário contínuo (ração) e marca alertas às 09:00 America/Sao_Paulo (12:00 UTC)
crons.daily(
  "sync-proactive-inventory-brt",
  { hourUTC: 12, minuteUTC: 0 },
  internal.inventory.runProactiveInventorySync
);

export default crons;
