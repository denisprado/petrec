import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import { calculateStockForecast } from "@/lib/stockCalculation";
import {
  checkAndSendLowStockAlerts,
  notifyPetMembersOnWhatsApp,
} from "@/lib/whatsappNotifier";
import { validatePurchaseUrl } from "@/lib/affiliateLinks";

const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ||
    "https://robust-bullfrog-290.convex.cloud"
);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const petId = searchParams.get("petId");

  try {
    if (!petId) {
      return NextResponse.json(
        { error: "petId é obrigatório." },
        { status: 400 }
      );
    }
    const targetPetId = petId;

    const items = await convex.query(api.inventory.listByPet, {
      petId: targetPetId as any,
    });

    const itemsWithForecast = (items || []).map((item: any) => {
      const forecast = calculateStockForecast({
        currentQuantity: item.currentQuantity,
        dailyConsumption: item.dailyConsumption,
        unit: item.unit,
        purchaseLeadTimeDays: item.purchaseLeadTimeDays,
      });

      return {
        ...item,
        id: item._id,
        forecast,
      };
    });

    return NextResponse.json({ items: itemsWithForecast });
  } catch (error: any) {
    console.error("Inventory GET error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      action,
      inventoryItemId,
      type, // "consumption", "purchase", "adjustment", "loss", "expiration"
      quantity, // valor da transação
      quantityNotConsumed,
      reason,
      routineMode,
      unitPrice,
      totalPrice,
      notes,
      userId,
      petId,
      // Se for criação de novo item de estoque
      isNewItem,
      name,
      category,
      unit,
      currentQuantity,
      dailyConsumption,
      purchaseLeadTimeDays,
      purchaseUrl,
      requiresPrescription,
    } = body;

    // Se for registrar exceção de alimentação (ex: jejum, não comeu, sobrou no pote)
    if (action === "feeding_exception" || action === "exception") {
      const item = await convex.mutation(api.inventory.recordFeedingException, {
        inventoryItemId: inventoryItemId as any,
        quantityNotConsumed: Number(quantityNotConsumed || quantity || 0),
        reason: reason || notes || "Exceção de alimentação",
        userId: userId ? (userId as any) : undefined,
      });

      const targetPetId = item?.petId || petId;
      if (targetPetId) {
        await notifyPetMembersOnWhatsApp({
          convex,
          petId: String(targetPetId),
          actorUserId: userId ? String(userId) : undefined,
          category: "feeding",
          summary: `🥣 *Exceção de Alimentação:* ${item?.name || "Ração"} (${Number(
            quantityNotConsumed || quantity || 0
          )} ${item?.unit || "g"} preservados — ${
            reason || notes || "Exceção de alimentação"
          })`,
        });
      }

      return NextResponse.json({
        success: true,
        item,
        message: "Exceção de alimentação registrada com sucesso!",
      });
    }

    // Se for alteração do modo de rotina do pet (manual vs automatic_by_exception)
    if (action === "set_routine_mode" && petId && routineMode) {
      const pet = await convex.mutation(api.pets.setRoutineMode, {
        petId: petId as any,
        routineMode,
        userId: userId ? (userId as any) : undefined,
      });
      return NextResponse.json({
        success: true,
        pet,
        message: `Modo alterado para ${routineMode === "automatic_by_exception" ? "Modo por Exceção" : "Modo Manual"}`,
      });
    }

    // Se for criação de um novo item de estoque (ração, petisco, medicamento etc)
    if (isNewItem || (!inventoryItemId && name && petId)) {
      if (!name || !unit || dailyConsumption === undefined) {
        return NextResponse.json(
          { error: "Nome, unidade e consumo diário são obrigatórios para novo item." },
          { status: 400 }
        );
      }

      const urlCheck = validatePurchaseUrl(purchaseUrl);
      if (!urlCheck.valid) {
        return NextResponse.json(
          { error: urlCheck.error || "Link de recompra inválido." },
          { status: 400 }
        );
      }

      const newItemId = await convex.mutation(api.inventory.createItem, {
        petId: petId as any,
        name: name.trim(),
        category: category || "racao",
        unit: unit.trim(),
        currentQuantity: Number(currentQuantity || 0),
        dailyConsumption: Number(dailyConsumption || 0),
        purchaseLeadTimeDays: Number(purchaseLeadTimeDays || 7),
        notes: notes || undefined,
        purchaseUrl: urlCheck.normalized,
        requiresPrescription:
          requiresPrescription !== undefined ? Boolean(requiresPrescription) : undefined,
        userId: userId ? (userId as any) : undefined,
      });

      await notifyPetMembersOnWhatsApp({
        convex,
        petId: String(petId),
        actorUserId: userId ? String(userId) : undefined,
        category: category === "racao" ? "feeding" : "stock",
        summary: `📦 *Novo Item no Estoque:* ${name.trim()} (${Number(
          currentQuantity || 0
        )} ${unit.trim()})`,
      });

      await checkAndSendLowStockAlerts({
        convex,
        petId: String(petId),
      }).catch((err) =>
        console.warn("[Inventory POST] Erro ao checar alerta de estoque:", err)
      );

      return NextResponse.json({
        success: true,
        itemId: newItemId,
        message: `Item ${name} cadastrado no estoque com sucesso!`,
      });
    }

    if (!inventoryItemId || !type || quantity === undefined) {
      return NextResponse.json(
        { error: "Dados incompletos para a transação de estoque" },
        { status: 400 }
      );
    }

    const result = await convex.mutation(api.inventory.recordTransaction, {
      inventoryItemId: inventoryItemId as any,
      type,
      quantity: Number(quantity),
      unitPrice: unitPrice ? Number(unitPrice) : undefined,
      totalPrice: totalPrice ? Number(totalPrice) : undefined,
      notes: notes || undefined,
      userId: userId ? (userId as any) : undefined,
    });

    const updatedItem = result.item;
    if (updatedItem?.petId) {
      const actionLabel =
        type === "purchase"
          ? "Compra / Entrada no Estoque"
          : type === "consumption"
          ? "Consumo / Refeição Registrada"
          : "Ajuste de Estoque";
      await notifyPetMembersOnWhatsApp({
        convex,
        petId: String(updatedItem.petId),
        actorUserId: userId ? String(userId) : undefined,
        category: type === "consumption" ? "feeding" : "stock",
        summary: `📦 *${actionLabel}:* ${updatedItem.name} (${Number(quantity)} ${
          updatedItem.unit
        } | Saldo atual: *${updatedItem.currentQuantity} ${updatedItem.unit}*)`,
      });

      await checkAndSendLowStockAlerts({
        convex,
        petId: String(updatedItem.petId),
      }).catch((err) =>
        console.warn("[Inventory POST tx] Erro ao checar alerta de estoque:", err)
      );
    }

    const forecast = updatedItem
      ? calculateStockForecast({
          currentQuantity: updatedItem.currentQuantity,
          dailyConsumption: updatedItem.dailyConsumption,
          unit: updatedItem.unit,
          purchaseLeadTimeDays: updatedItem.purchaseLeadTimeDays,
        })
      : null;

    return NextResponse.json({
      success: true,
      transactionId: result.transactionId,
      item: updatedItem
        ? {
            ...updatedItem,
            id: updatedItem._id,
            forecast,
          }
        : null,
    });
  } catch (error: any) {
    console.error("Inventory POST error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const {
      id,
      name,
      category,
      dailyConsumption,
      purchaseLeadTimeDays,
      currentQuantity,
      unit,
      notes,
      purchaseUrl,
      requiresPrescription,
      userId,
    } = body;

    if (!id) {
      return NextResponse.json(
        { error: "ID do item de estoque é obrigatório." },
        { status: 400 }
      );
    }

    let validatedPurchaseUrl: string | null | undefined = undefined;
    if (purchaseUrl !== undefined) {
      const urlCheck = validatePurchaseUrl(purchaseUrl);
      if (!urlCheck.valid) {
        return NextResponse.json(
          { error: urlCheck.error || "Link de recompra inválido." },
          { status: 400 }
        );
      }
      validatedPurchaseUrl = urlCheck.normalized ?? null;
    }

    let updated;
    try {
      updated = await convex.mutation(api.inventory.updateItem, {
        id: id as any,
        name: name !== undefined ? String(name).trim() : undefined,
        category: category || undefined,
        dailyConsumption:
          dailyConsumption !== undefined ? Number(dailyConsumption) : undefined,
        purchaseLeadTimeDays:
          purchaseLeadTimeDays !== undefined
            ? Number(purchaseLeadTimeDays)
            : undefined,
        currentQuantity:
          currentQuantity !== undefined ? Number(currentQuantity) : undefined,
        unit: unit || undefined,
        notes: notes !== undefined ? String(notes).trim() : undefined,
        purchaseUrl: validatedPurchaseUrl,
        requiresPrescription:
          requiresPrescription !== undefined ? Boolean(requiresPrescription) : undefined,
        userId: userId ? (userId as any) : undefined,
      });
    } catch (mutationErr: any) {
      if (userId) {
        // Fallback without userId if user document not matching
        updated = await convex.mutation(api.inventory.updateItem, {
          id: id as any,
          name: name !== undefined ? String(name).trim() : undefined,
          category: category || undefined,
          dailyConsumption:
            dailyConsumption !== undefined ? Number(dailyConsumption) : undefined,
          purchaseLeadTimeDays:
            purchaseLeadTimeDays !== undefined
              ? Number(purchaseLeadTimeDays)
              : undefined,
          currentQuantity:
            currentQuantity !== undefined ? Number(currentQuantity) : undefined,
          unit: unit || undefined,
          notes: notes !== undefined ? String(notes).trim() : undefined,
          purchaseUrl: validatedPurchaseUrl,
          requiresPrescription:
            requiresPrescription !== undefined ? Boolean(requiresPrescription) : undefined,
          userId: undefined,
        });
      } else {
        throw mutationErr;
      }
    }

    if (updated?.petId) {
      await checkAndSendLowStockAlerts({
        convex,
        petId: String(updated.petId),
      }).catch((err) =>
        console.warn("[Inventory PUT] Erro ao checar alerta de estoque:", err)
      );
    }

    const forecast = updated
      ? calculateStockForecast({
          currentQuantity: updated.currentQuantity,
          dailyConsumption: updated.dailyConsumption,
          unit: updated.unit,
          purchaseLeadTimeDays: updated.purchaseLeadTimeDays,
        })
      : null;

    return NextResponse.json({
      success: true,
      item: updated
        ? {
            ...updated,
            id: updated._id,
            forecast,
          }
        : null,
    });
  } catch (error: any) {
    console.error("Inventory PUT error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const userId = searchParams.get("userId");

    if (!id) {
      return NextResponse.json({ error: "id é obrigatório" }, { status: 400 });
    }

    try {
      await convex.mutation(api.inventory.deleteItem, {
        id: id as any,
        userId: userId ? (userId as any) : undefined,
      });
    } catch (delErr: any) {
      if (userId) {
        await convex.mutation(api.inventory.deleteItem, {
          id: id as any,
          userId: undefined,
        });
      } else {
        throw delErr;
      }
    }

    return NextResponse.json({ success: true, message: "Item excluído do estoque com sucesso." });
  } catch (error: any) {
    console.error("Inventory DELETE error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
