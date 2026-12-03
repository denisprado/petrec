import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import {
  clearSessionCookie,
  getSessionFromRequest,
  setSessionCookie,
} from "@/lib/session";

const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ||
    "https://robust-bullfrog-290.convex.cloud"
);

function extractCleanError(error: unknown, fallback = "Erro ao processar autenticação."): string {
  const raw = error instanceof Error ? error.message : String(error || "");
  if (!raw) return fallback;
  const uncaughtMatch = raw.match(/Uncaught Error:\s*([^\n\r]+)/i);
  if (uncaughtMatch?.[1]) {
    return uncaughtMatch[1].replace(/\s+at\s+handler.*$/i, "").trim();
  }
  return raw.split("\n")[0].trim() || fallback;
}

export async function GET(request: Request) {
  try {
    const session = getSessionFromRequest(request);
    if (!session?.userId) {
      return NextResponse.json({
        users: [],
        currentUser: null,
      });
    }

    const currentUser = await convex
      .query(api.users.getById, { userId: session.userId as any })
      .catch(() => null);

    if (!currentUser) {
      const res = NextResponse.json({
        users: [],
        currentUser: null,
      });
      return clearSessionCookie(res);
    }

    return NextResponse.json({
      users: [currentUser],
      currentUser,
    });
  } catch (error) {
    console.error("GET /api/auth error:", error);
    return NextResponse.json(
      { error: extractCleanError(error, "Erro ao buscar sessão autenticada.") },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action } = body || {};

    if (action === "logout") {
      const res = NextResponse.json({ success: true });
      return clearSessionCookie(res);
    }

    if (action === "login") {
      const { email, password, inviteCode } = body;
      if (!email || !password) {
        return NextResponse.json(
          { error: "Informe e-mail e senha para entrar." },
          { status: 400 }
        );
      }

      const user = await convex.mutation(api.users.login, {
        email: String(email),
        password: String(password),
        inviteCode: inviteCode ? String(inviteCode) : undefined,
      });

      const res = NextResponse.json({
        success: true,
        user,
        users: user ? [user] : [],
      });
      if (user?.id || (user as any)?._id) {
        setSessionCookie(res, {
          id: String(user.id || (user as any)._id),
          email: String(user.email || email),
        });
      }
      return res;
    }

    if (action === "register") {
      const {
        name,
        email,
        password,
        whatsappPhoneNumber,
        avatar,
        roleDescription,
        inviteCode,
      } = body;

      if (!name || !email || !password) {
        return NextResponse.json(
          { error: "Nome, e-mail e senha são obrigatórios." },
          { status: 400 }
        );
      }

      const user = await convex.mutation(api.users.register, {
        name: String(name),
        email: String(email),
        password: String(password),
        whatsappPhoneNumber: whatsappPhoneNumber ? String(whatsappPhoneNumber) : undefined,
        avatar: avatar ? String(avatar) : undefined,
        roleDescription: roleDescription ? String(roleDescription) : undefined,
        inviteCode: inviteCode ? String(inviteCode) : undefined,
      });

      const res = NextResponse.json({
        success: true,
        user,
        users: user ? [user] : [],
      });
      if (user?.id || (user as any)?._id) {
        setSessionCookie(res, {
          id: String(user.id || (user as any)._id),
          email: String(user.email || email),
        });
      }
      return res;
    }

    if (action === "update_profile") {
      const {
        userId,
        name,
        email,
        avatar,
        whatsappPhoneNumber,
        roleDescription,
        newPassword,
      } = body;

      const session = getSessionFromRequest(request);
      if (!session?.userId) {
        return NextResponse.json(
          { error: "Sessão expirada ou não autenticada. Faça login novamente." },
          { status: 401 }
        );
      }

      const targetUserId = userId ? String(userId) : session.userId;
      if (session.userId !== targetUserId) {
        return NextResponse.json(
          { error: "Sem permissão para alterar o perfil de outro usuário." },
          { status: 401 }
        );
      }

      if (!name) {
        return NextResponse.json(
          { error: "Nome é obrigatório." },
          { status: 400 }
        );
      }

      const user = await convex.mutation(api.users.updateProfile, {
        userId: targetUserId as any,
        name: String(name),
        email: email !== undefined ? String(email) : undefined,
        avatar: avatar !== undefined ? String(avatar) : undefined,
        whatsappPhoneNumber:
          whatsappPhoneNumber !== undefined ? String(whatsappPhoneNumber) : undefined,
        roleDescription:
          roleDescription !== undefined ? String(roleDescription) : undefined,
        newPassword: newPassword ? String(newPassword) : undefined,
      });

      const res = NextResponse.json({
        success: true,
        user,
        users: user ? [user] : [],
      });
      if (user?.id || (user as any)?._id) {
        setSessionCookie(res, {
          id: String(user.id || (user as any)._id),
          email: String(user.email || session.email),
        });
      }
      return res;
    }

    return NextResponse.json(
      { error: "Ação de autenticação inválida." },
      { status: 400 }
    );
  } catch (error) {
    const cleanMessage = extractCleanError(error);
    const isAuthFailure =
      cleanMessage.includes("Senha incorreta") ||
      cleanMessage.includes("Conta não encontrada");
    return NextResponse.json(
      { error: cleanMessage },
      { status: isAuthFailure ? 401 : 400 }
    );
  }
}
