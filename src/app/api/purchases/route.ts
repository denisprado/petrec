import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import { notifyPetMembersOnWhatsApp } from "@/lib/whatsappNotifier";
import { checkPetPermission, resolveActorUserId } from "@/lib/routeAuth";

const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ||
    "https://robust-bullfrog-290.convex.cloud"
);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const petId = searchParams.get("petId");
  const userIdParam = searchParams.get("userId");

  try {
    if (!petId) {
      return NextResponse.json(
        { error: "petId é obrigatório." },
        { status: 400 }
      );
    }

    const { userId: effectiveUserId } = resolveActorUserId(request, userIdParam);
    if (!effectiveUserId) {
      return NextResponse.json({
        purchases: [],
        financialsBlocked: true,
        message: "Autenticação obrigatória para visualizar dados financeiros.",
      });
    }

    const permCheck = await checkPetPermission(
      convex,
      petId,
      effectiveUserId,
      "canViewFinancials"
    );
    if (!permCheck.allowed) {
      return NextResponse.json({
        purchases: [],
        financialsBlocked: true,
        message:
          "Dados financeiros e valores de compra são restritos aos tutores.",
      });
    }

    const purchases = await convex.query(api.inventory.listPurchases, {
      petId: petId as any,
    });

    return NextResponse.json({ purchases, financialsBlocked: false });
  } catch (error: any) {
    console.error("Purchases GET error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { petId, userId, supplier, items, notes } = body;
    const { userId: effectiveUserId } = resolveActorUserId(request, userId);

    if (!petId || !effectiveUserId || !items || !items.length) {
      return NextResponse.json(
        { error: "Dados incompletos para registrar a compra" },
        { status: 400 }
      );
    }

    // Validação de permissões server-side
    const permCheck = await checkPetPermission(
      convex,
      String(petId),
      effectiveUserId,
      "canRegisterPurchases"
    );
    if (!permCheck.allowed) {
      return NextResponse.json(
        {
          error:
            "Seu papel não possui permissão para registrar compras financeiras.",
        },
        { status: 403 }
      );
    }

    let total = 0;
    const formattedItems = [];

    for (const it of items) {
      const qty = Number(it.quantity);
      const unitPrice = Number(it.unitPrice || 0);
      total += qty * unitPrice;

      formattedItems.push({
        inventoryItemId: it.inventoryItemId as any,
        quantity: qty,
        unitPrice,
      });
    }

    const purchaseId = await convex.mutation(api.inventory.recordPurchaseFull, {
      petId: petId as any,
      userId: effectiveUserId as any,
      supplier: supplier || "Loja Pet",
      total,
      notes: notes || undefined,
      items: formattedItems,
    });

    await notifyPetMembersOnWhatsApp({
      convex,
      petId: String(petId),
      actorUserId: String(effectiveUserId),
      category: "stock",
      summary: `🛒 *Nova Compra no Estoque:* ${
        supplier ? `${supplier} — ` : ""
      }${formattedItems.length} item(ns) no valor total de R$ ${total
        .toFixed(2)
        .replace(".", ",")}`,
    });

    return NextResponse.json({
      success: true,
      purchaseId,
      message: "Compra registrada com sucesso no Convex!",
    });
  } catch (error: any) {
    console.error("Purchases POST error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
