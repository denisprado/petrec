import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { getRolePermissions, PermissionCheck } from "./permissions";
import { getSessionFromRequest } from "./session";

export type BooleanPermissionKey = {
  [K in keyof PermissionCheck]: PermissionCheck[K] extends boolean ? K : never;
}[keyof PermissionCheck];

/**
 * Resolve o userId do ator priorizando a sessão assinada (cookie HttpOnly).
 * Quando a requisição não possui cookie (ex.: chamadas internas sem navegador),
 * aceita fallback explícito apenas se informado.
 */
export function resolveActorUserId(
  request: Request,
  fallbackUserId?: string | null
): { userId: string | null; fromSession: boolean } {
  const session = getSessionFromRequest(request);
  if (session?.userId) {
    return { userId: session.userId, fromSession: true };
  }
  const cleanFallback = fallbackUserId ? String(fallbackUserId).trim() : "";
  return {
    userId: cleanFallback || null,
    fromSession: false,
  };
}

/**
 * Verifica se o usuário é membro do pet e possui a permissão solicitada.
 */
export async function checkPetPermission(
  convex: ConvexHttpClient,
  petId: string,
  userId: string,
  permissionKey?: BooleanPermissionKey
): Promise<{
  pet: any | null;
  membership: any | null;
  permissions: PermissionCheck | null;
  allowed: boolean;
}> {
  const pet = await convex.query(api.pets.getById, { petId: petId as any });
  if (!pet) {
    return { pet: null, membership: null, permissions: null, allowed: false };
  }

  const members: any[] = (pet as any).members || [];
  const membership =
    members.find(
      (m: any) =>
        String(m.userId) === String(userId) ||
        String(m.user?.id) === String(userId)
    ) || null;

  if (!membership) {
    return { pet, membership: null, permissions: null, allowed: false };
  }

  const permissions = getRolePermissions(membership.role || "viewer");
  const allowed = permissionKey ? Boolean(permissions[permissionKey]) : true;

  return { pet, membership, permissions, allowed };
}
