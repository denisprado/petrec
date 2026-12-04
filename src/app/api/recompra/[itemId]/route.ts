import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";
import { RecompraSource, resolveRecompraTarget } from "@/lib/affiliateLinks";
import { getSessionFromRequest } from "@/lib/session";

const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ||
    "https://robust-bullfrog-290.convex.cloud"
);

export async function GET(
  request: Request,
  context: { params: { itemId: string } }
) {
  const itemId = context.params?.itemId?.trim();
  if (!itemId) {
    return NextResponse.json(
      { error: "Identificador de item ausente." },
      { status: 400 }
    );
  }

  let item: {
    _id: Id<"inventoryItems">;
    petId: Id<"pets">;
    name: string;
    purchaseUrl?: string;
    requiresPrescription: boolean;
  } | null = null;

  try {
    item = await convex.query(api.inventory.getItemForRecompra, {
      itemId: itemId as Id<"inventoryItems">,
    });
  } catch {
    item = null;
  }

  if (!item || (!item.purchaseUrl && !item.name?.trim())) {
    return NextResponse.json(
      { error: "Link de recompra não encontrado para este item." },
      { status: 404 }
    );
  }

  let tagged: {
    url: string;
    targetHost: string;
    affiliateTagApplied: boolean;
    source: RecompraSource;
  };
  try {
    tagged = resolveRecompraTarget({
      name: item.name,
      purchaseUrl: item.purchaseUrl,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "URL de destino inválida." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(request.url);
  const channel = searchParams.get("channel") === "whatsapp" ? "whatsapp" : "web";
  const queryUid = searchParams.get("uid")?.trim() || undefined;
  const sessionUid = getSessionFromRequest(request)?.userId || undefined;
  const clickUserId = (sessionUid || queryUid) as Id<"users"> | undefined;

  // Gravação não bloqueante com timeout de 350ms para garantir redirecionamento rápido (<500ms)
  try {
    await Promise.race([
      convex.mutation(api.inventory.recordAffiliateClick, {
        inventoryItemId: item._id,
        petId: item.petId,
        userId: clickUserId,
        channel,
        source: tagged.source,
        targetHost: tagged.targetHost,
        affiliateTagApplied: tagged.affiliateTagApplied,
      }),
      new Promise((resolve) => setTimeout(resolve, 350)),
    ]);
  } catch (err) {
    console.error("[Recompra Click Log Error]:", err);
  }

  return NextResponse.redirect(tagged.url, { status: 302 });
}
