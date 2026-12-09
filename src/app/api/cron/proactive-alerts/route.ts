import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";
import {
  checkAndSendHealthReminders,
  checkAndSendLowStockAlerts,
} from "@/lib/whatsappNotifier";
import { getSessionFromRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ||
    "https://robust-bullfrog-290.convex.cloud"
);

async function isAuthorizedRequest(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return true;

  const authHeader = request.headers.get("authorization") || "";
  if (authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("secret")?.trim() === cronSecret) {
    return true;
  }

  const session = getSessionFromRequest(request);
  const userId = session?.userId;
  if (!userId) return false;

  try {
    const user = await convex.query(api.users.getById, {
      userId: userId as Id<"users">,
    });
    if (!user?.email) return false;
    const allowedEmails = (process.env.PILOT_ADMIN_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    return (
      allowedEmails.length > 0 &&
      allowedEmails.includes(user.email.trim().toLowerCase())
    );
  } catch {
    return false;
  }
}

async function handleProactiveAlerts(request: Request) {
  if (!(await isAuthorizedRequest(request))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const pets = await convex.query(api.pets.listAllForCron, {});
    let stockAlertsSent = 0;
    let appointmentRemindersSent = 0;
    let vaccinationRemindersSent = 0;

    for (const pet of pets || []) {
      if (pet.routineMode === "automatic_by_exception") {
        await convex
          .mutation(api.inventory.syncRoutineConsumption, { petId: pet._id })
          .catch((err) =>
            console.warn(
              `[Cron ProactiveAlerts] Erro ao sincronizar rotina do pet ${pet._id}:`,
              err
            )
          );
      }

      const [stockRes, healthRes] = await Promise.all([
        checkAndSendLowStockAlerts({
          convex,
          petId: String(pet._id),
        }),
        checkAndSendHealthReminders({
          convex,
          petId: String(pet._id),
        }),
      ]);

      stockAlertsSent += stockRes.alertedCount;
      appointmentRemindersSent += healthRes.appointmentsSent;
      vaccinationRemindersSent += healthRes.vaccinationsSent;
    }

    return NextResponse.json({
      ok: true,
      petsProcessed: (pets || []).length,
      stockAlertsSent,
      appointmentRemindersSent,
      vaccinationRemindersSent,
    });
  } catch (error: any) {
    console.error("[Cron ProactiveAlerts Error]:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Erro interno ao rodar alertas." },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleProactiveAlerts(request);
}

export async function POST(request: Request) {
  return handleProactiveAlerts(request);
}
