import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { getSessionFromRequest } from "@/lib/session";

const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ||
    "https://robust-bullfrog-290.convex.cloud"
);

export async function GET(request: Request) {
  const session = getSessionFromRequest(request);
  const userId = session?.userId;
  if (!userId) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const user = await convex.query(api.users.getById, {
    userId: userId as Id<"users">,
  });
  if (!user) {
    return NextResponse.json({ error: "Usuário não encontrado." }, { status: 401 });
  }

  const allowedEmails = (process.env.PILOT_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (
    allowedEmails.length > 0 &&
    !allowedEmails.includes((user.email || "").trim().toLowerCase())
  ) {
    return NextResponse.json(
      { error: "Acesso restrito ao operador do piloto." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const monthKey = searchParams.get("monthKey") || undefined;

  const metrics = await convex.query(api.pilot.getPilotMetrics, {
    monthKey,
  });

  return NextResponse.json({
    ok: true,
    metrics,
  });
}
