import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "petrec_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 dias

export interface SessionPayload {
  userId: string;
  email: string;
  iat: number;
  exp: number;
}

function getSessionSecret(): string {
  return (
    process.env.PETREC_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.NEXT_PUBLIC_CONVEX_URL ||
    "petrec-dev-session-secret"
  );
}

function signData(encodedPayload: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(encodedPayload, "utf8")
    .digest("base64url");
}

/**
 * Cria token de sessão assinado via HMAC-SHA256 (<payload>.<assinatura>).
 */
export function createSessionToken(user: {
  id: string;
  email: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    userId: String(user.id),
    email: String(user.email || "").toLowerCase().trim(),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = signData(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

/**
 * Verifica integridade e expiração de um token de sessão assinado.
 */
export function verifySessionToken(
  token: string | undefined | null
): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = signData(encodedPayload);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!decoded?.userId || typeof decoded.exp !== "number") return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (decoded.exp < nowSec) return null;
    return decoded;
  } catch {
    return null;
  }
}

function parseCookieHeader(
  cookieHeader: string | null,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const name = pair.slice(0, idx).trim();
    if (name === cookieName) {
      const rawVal = pair.slice(idx + 1).trim();
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return null;
}

/**
 * Extrai e valida a sessão assinada a partir do cookie HttpOnly da requisição.
 */
export function getSessionFromRequest(request: Request): SessionPayload | null {
  const rawToken = parseCookieHeader(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME
  );
  return verifySessionToken(rawToken);
}

/**
 * Anexa o cookie HttpOnly assinado à resposta NextResponse.
 */
export function setSessionCookie(
  response: NextResponse,
  user: { id: string; email: string }
): NextResponse {
  const token = createSessionToken(user);
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}

/**
 * Remove o cookie HttpOnly de sessão da resposta NextResponse.
 */
export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
  return response;
}
