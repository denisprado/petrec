import { query, mutation, internalMutation, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getSaoPauloDateAndTime } from "./timeUtils";

export function computeInventoryStatus(
  currentQuantity: number,
  dailyConsumption: number,
  purchaseLeadTimeDays = 5
): {
  status: string;
  daysRemaining: number | null;
  estimatedEndDate?: string;
} {
  if (currentQuantity <= 0) {
    return {
      status: "SEM ESTOQUE",
      daysRemaining: 0,
      estimatedEndDate: new Date().toISOString(),
    };
  }

  if (!dailyConsumption || dailyConsumption <= 0) {
    return {
      status: "OK",
      daysRemaining: null,
      estimatedEndDate: undefined,
    };
  }

  const daysRemaining = Math.max(0, currentQuantity / dailyConsumption);
  const leadTime = purchaseLeadTimeDays || 5;
  const estimatedEndDate = new Date(
    Date.now() + Math.floor(daysRemaining) * 86400000
  ).toISOString();
  const daysUntilIdealPurchase = Math.floor(daysRemaining) - leadTime;

  let status = "OK";
  if (daysRemaining < leadTime) {
    status = "ESTOQUE INSUFICIENTE";
  } else if (daysUntilIdealPurchase <= 0) {
    status = "COMPRAR AGORA";
  } else if (daysUntilIdealPurchase <= 5) {
    status = "ATENÇÃO";
  }

  return {
    status,
    daysRemaining,
    estimatedEndDate,
  };
}

export const listByPet = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    const items = await ctx.db
      .query("inventoryItems")
      .withIndex("by_pet", (q) => q.eq("petId", args.petId))
      .collect();

    return await Promise.all(
      items.map(async (item) => {
        const txs = await ctx.db
          .query("inventoryTransactions")
          .withIndex("by_item", (q) => q.eq("inventoryItemId", item._id))
          .order("desc")
          .take(5);

        const txsWithUsers = await Promise.all(
          txs.map(async (tx) => {
            const user = tx.userId ? await ctx.db.get(tx.userId) : null;
            return {
              ...tx,
              user,
            };
          })
        );

        return {
          ...item,
          transactions: txsWithUsers,
        };
      })
    );
  },
});

function normalizeInventoryKey(s: string | undefined): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function extractMedBaseAndDosage(rawName: string): {
  baseName: string;
  dosage?: string;
} {
  const trimmed = rawName.trim();
  const dosageMatch = trimmed.match(
    /\b(\d+(?:[.,]\d+)?\s*(?:mg\/ml|mcg\/ml|mg|mcg|ui))\b/i
  );
  const dosage = dosageMatch ? dosageMatch[1].replace(/\s+/g, "") : undefined;
  const stripped = dosageMatch
    ? trimmed
        .replace(dosageMatch[0], " ")
        .replace(/\s{2,}/g, " ")
        .replace(/^[,:.\s-]+|[,:.\s-]+$/g, "")
        .trim()
    : trimmed;
  return {
    baseName: stripped.length >= 2 ? stripped : trimmed,
    dosage,
  };
}

export const createItem = mutation({
  args: {
    petId: v.id("pets"),
    name: v.string(),
    category: v.string(), // "racao", "medicamento", "petisco", "higiene", "outro"
    unit: v.string(), // "g", "kg", "unidades", "comprimidos", "ml"
    currentQuantity: v.number(),
    dailyConsumption: v.number(),
    purchaseLeadTimeDays: v.number(),
    notes: v.optional(v.string()),
    purchaseUrl: v.optional(v.string()),
    requiresPrescription: v.optional(v.boolean()),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    let linkedMedicationId: any = undefined;

    if (args.category === "medicamento" || args.category === "suplemento") {
      const { baseName, dosage } = extractMedBaseAndDosage(args.name);
      const existingMeds = await ctx.db
        .query("medications")
        .withIndex("by_pet", (q) => q.eq("petId", args.petId))
        .collect();

      const matchedMed = existingMeds.find((m) => {
        if (m.status === "rejected") return false;
        const mBase = normalizeInventoryKey(m.name);
        const targetBase = normalizeInventoryKey(baseName);
        if (mBase !== targetBase) return false;
        const mDosage = normalizeInventoryKey(m.dosage);
        const targetDosage = normalizeInventoryKey(dosage);
        return !mDosage || !targetDosage || mDosage === targetDosage;
      });

      if (matchedMed) {
        linkedMedicationId = matchedMed._id;
      } else {
        const dailyDose = args.dailyConsumption > 0 ? args.dailyConsumption : 1;
        linkedMedicationId = await ctx.db.insert("medications", {
          petId: args.petId,
          name: baseName,
          dosage,
          unit: args.unit,
          startDate: now,
          status: "active",
          prescribedById: args.userId,
          approvedById: args.userId,
          approvedAt: Date.now(),
          notes: args.notes,
        });

        await ctx.db.insert("medicationSchedules", {
          medicationId: linkedMedicationId,
          quantityPerAdministration: dailyDose,
          administrationsPerDay: 1,
          frequency: "daily",
          times: ["08:00"],
          startDate: now,
          active: true,
        });
      }
    }

    const computed = computeInventoryStatus(
      args.currentQuantity,
      args.dailyConsumption,
      args.purchaseLeadTimeDays
    );

    const itemId = await ctx.db.insert("inventoryItems", {
      petId: args.petId,
      medicationId: linkedMedicationId,
      name: args.name.trim(),
      category: args.category,
      unit: args.unit,
      currentQuantity: args.currentQuantity,
      dailyConsumption: args.dailyConsumption,
      purchaseLeadTimeDays: args.purchaseLeadTimeDays,
      referenceDate: now,
      status: computed.status,
      estimatedEndDate: computed.estimatedEndDate,
      notes: args.notes,
      purchaseUrl: args.purchaseUrl,
      requiresPrescription: args.requiresPrescription,
    });

    if (args.currentQuantity > 0) {
      await ctx.db.insert("inventoryTransactions", {
        inventoryItemId: itemId,
        type: "adjustment",
        quantity: args.currentQuantity,
        date: now,
        userId: args.userId,
        notes: "Estoque inicial cadastrado",
      });
    }

    if (args.userId) {
      await ctx.db.insert("activityLogs", {
        petId: args.petId,
        userId: args.userId,
        action: `adicionou o item ${args.name} ao estoque`,
        entityType: "inventory",
        entityId: itemId,
      });
    }

    return itemId;
  },
});

export const updateItem = mutation({
  args: {
    id: v.id("inventoryItems"),
    name: v.optional(v.string()),
    category: v.optional(v.string()),
    unit: v.optional(v.string()),
    currentQuantity: v.optional(v.number()),
    dailyConsumption: v.optional(v.number()),
    purchaseLeadTimeDays: v.optional(v.number()),
    notes: v.optional(v.string()),
    purchaseUrl: v.optional(v.union(v.string(), v.null())),
    requiresPrescription: v.optional(v.boolean()),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Item de estoque não encontrado");

    const patch: any = {};
    if (args.name !== undefined) patch.name = args.name.trim();
    if (args.category !== undefined) patch.category = args.category;
    if (args.unit !== undefined) patch.unit = args.unit;
    if (args.currentQuantity !== undefined) patch.currentQuantity = args.currentQuantity;
    if (args.dailyConsumption !== undefined) patch.dailyConsumption = args.dailyConsumption;
    if (args.purchaseLeadTimeDays !== undefined) patch.purchaseLeadTimeDays = args.purchaseLeadTimeDays;
    if (args.notes !== undefined) patch.notes = args.notes;
    if (args.purchaseUrl !== undefined) {
      patch.purchaseUrl = args.purchaseUrl === null || args.purchaseUrl === "" ? undefined : args.purchaseUrl;
    }
    if (args.requiresPrescription !== undefined) {
      patch.requiresPrescription = args.requiresPrescription;
    }

    const nextQty =
      args.currentQuantity !== undefined ? args.currentQuantity : existing.currentQuantity;
    const nextDaily =
      args.dailyConsumption !== undefined ? args.dailyConsumption : existing.dailyConsumption;
    const nextLeadTime =
      args.purchaseLeadTimeDays !== undefined
        ? args.purchaseLeadTimeDays
        : existing.purchaseLeadTimeDays;

    const computed = computeInventoryStatus(nextQty, nextDaily, nextLeadTime);
    patch.status = computed.status;
    patch.estimatedEndDate = computed.estimatedEndDate;
    if (computed.status === "OK") {
      patch.lastLowStockAlertDate = undefined;
      patch.lastLowStockAlertStatus = undefined;
    }

    await ctx.db.patch(args.id, patch);

    if (existing.medicationId) {
      const med = await ctx.db.get(existing.medicationId);
      if (med) {
        const medPatch: Record<string, any> = {};
        if (args.unit !== undefined) {
          medPatch.unit = args.unit;
        }
        if (args.name !== undefined) {
          const { baseName, dosage } = extractMedBaseAndDosage(args.name);
          medPatch.name = baseName;
          if (dosage !== undefined) {
            medPatch.dosage = dosage;
          }
        }
        if (Object.keys(medPatch).length > 0) {
          await ctx.db.patch(med._id, medPatch);
        }

        if (args.dailyConsumption !== undefined && args.dailyConsumption > 0) {
          const sched = await ctx.db
            .query("medicationSchedules")
            .withIndex("by_medication", (q) => q.eq("medicationId", med._id))
            .first();
          if (sched) {
            const timesCount =
              Array.isArray(sched.times) && sched.times.length > 0
                ? sched.times.length
                : 1;
            const nextQtyPerAdmin = Number(
              (args.dailyConsumption / timesCount).toFixed(4)
            );
            if (nextQtyPerAdmin > 0 && sched.quantityPerAdministration !== nextQtyPerAdmin) {
              await ctx.db.patch(sched._id, {
                quantityPerAdministration: nextQtyPerAdmin,
              });
            }
          }
        }
      }
    }

    if (args.userId) {
      await ctx.db.insert("activityLogs", {
        petId: existing.petId,
        userId: args.userId,
        action: `editou dados de ${patch.name || existing.name}`,
        entityType: "inventory",
        entityId: args.id,
      });
    }

    return await ctx.db.get(args.id);
  },
});

export const deleteItem = mutation({
  args: {
    id: v.id("inventoryItems"),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Item de estoque não encontrado");

    // Se o item de estoque estiver vinculado a um medicamento, remove também o medicamento e seu cronograma/administrações
    if (existing.medicationId) {
      const med = await ctx.db.get(existing.medicationId);
      if (med) {
        const adms = await ctx.db
          .query("medicationAdministrations")
          .withIndex("by_medication", (q) => q.eq("medicationId", med._id))
          .collect();
        for (const a of adms) await ctx.db.delete(a._id);

        const schedules = await ctx.db
          .query("medicationSchedules")
          .withIndex("by_medication", (q) => q.eq("medicationId", med._id))
          .collect();
        for (const s of schedules) await ctx.db.delete(s._id);

        await ctx.db.delete(med._id);
      }
    }

    // Deletar transações associadas
    const txs = await ctx.db
      .query("inventoryTransactions")
      .withIndex("by_item", (q) => q.eq("inventoryItemId", args.id))
      .collect();
    for (const t of txs) await ctx.db.delete(t._id);

    // Deletar da lista de compras se houver
    const shopItems = await ctx.db
      .query("shoppingListItems")
      .withIndex("by_pet", (q) => q.eq("petId", existing.petId))
      .collect();
    for (const s of shopItems) {
      if (s.inventoryItemId === args.id) await ctx.db.delete(s._id);
    }

    await ctx.db.delete(args.id);

    if (args.userId) {
      await ctx.db.insert("activityLogs", {
        petId: existing.petId,
        userId: args.userId,
        action: `removeu ${existing.name} do estoque`,
        entityType: "inventory",
        entityId: args.id,
      });
    }

    return { success: true };
  },
});

export const updateParams = mutation({
  args: {
    id: v.id("inventoryItems"),
    dailyConsumption: v.optional(v.number()),
    purchaseLeadTimeDays: v.optional(v.number()),
    currentQuantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    status: v.optional(v.string()),
    estimatedEndDate: v.optional(v.string()),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Item de estoque não encontrado");

    const nextQty =
      args.currentQuantity !== undefined ? args.currentQuantity : existing.currentQuantity;
    const nextDaily =
      args.dailyConsumption !== undefined ? args.dailyConsumption : existing.dailyConsumption;
    const nextLeadTime =
      args.purchaseLeadTimeDays !== undefined
        ? args.purchaseLeadTimeDays
        : existing.purchaseLeadTimeDays;
    const computed = computeInventoryStatus(nextQty, nextDaily, nextLeadTime);

    const patch: any = {
      status: args.status !== undefined ? args.status : computed.status,
      estimatedEndDate:
        args.estimatedEndDate !== undefined
          ? args.estimatedEndDate
          : computed.estimatedEndDate,
    };
    if (args.dailyConsumption !== undefined) patch.dailyConsumption = args.dailyConsumption;
    if (args.purchaseLeadTimeDays !== undefined) patch.purchaseLeadTimeDays = args.purchaseLeadTimeDays;
    if (args.currentQuantity !== undefined) patch.currentQuantity = args.currentQuantity;
    if (args.unit !== undefined) patch.unit = args.unit;
    if (patch.status === "OK") {
      patch.lastLowStockAlertDate = undefined;
      patch.lastLowStockAlertStatus = undefined;
    }

    await ctx.db.patch(args.id, patch);

    if (existing.medicationId) {
      const med = await ctx.db.get(existing.medicationId);
      if (med) {
        if (args.unit !== undefined) {
          await ctx.db.patch(med._id, { unit: args.unit });
        }
        if (args.dailyConsumption !== undefined && args.dailyConsumption > 0) {
          const sched = await ctx.db
            .query("medicationSchedules")
            .withIndex("by_medication", (q) => q.eq("medicationId", med._id))
            .first();
          if (sched) {
            const timesCount =
              Array.isArray(sched.times) && sched.times.length > 0
                ? sched.times.length
                : 1;
            const nextQtyPerAdmin = Number(
              (args.dailyConsumption / timesCount).toFixed(4)
            );
            if (nextQtyPerAdmin > 0 && sched.quantityPerAdministration !== nextQtyPerAdmin) {
              await ctx.db.patch(sched._id, {
                quantityPerAdministration: nextQtyPerAdmin,
              });
            }
          }
        }
      }
    }

    if (args.userId) {
      await ctx.db.insert("activityLogs", {
        petId: existing.petId,
        userId: args.userId,
        action: `alterou parâmetros de estoque de ${existing.name}`,
        entityType: "inventory",
        entityId: args.id,
      });
    }

    return await ctx.db.get(args.id);
  },
});

export const recordTransaction = mutation({
  args: {
    inventoryItemId: v.id("inventoryItems"),
    type: v.string(), // "consumption", "purchase", "adjustment", "loss", "expiration"
    quantity: v.number(),
    unitPrice: v.optional(v.number()),
    totalPrice: v.optional(v.number()),
    notes: v.optional(v.string()),
    userId: v.optional(v.id("users")),
    status: v.optional(v.string()),
    estimatedEndDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.inventoryItemId);
    if (!item) throw new Error("Item de estoque não encontrado");

    let delta = Number(args.quantity);
    let newQuantity = item.currentQuantity;

    if (args.type === "purchase") {
      newQuantity += Math.abs(delta);
    } else if (args.type === "consumption" || args.type === "loss" || args.type === "expiration") {
      newQuantity = Math.max(0, newQuantity - Math.abs(delta));
      delta = -Math.abs(delta);
    } else if (args.type === "adjustment") {
      newQuantity = Math.max(0, delta);
      delta = newQuantity - item.currentQuantity;
    }

    const txId = await ctx.db.insert("inventoryTransactions", {
      inventoryItemId: args.inventoryItemId,
      type: args.type,
      quantity: delta,
      unitPrice: args.unitPrice,
      totalPrice: args.totalPrice,
      date: new Date().toISOString(),
      userId: args.userId,
      notes: args.notes,
    });

    const computed = computeInventoryStatus(
      newQuantity,
      item.dailyConsumption,
      item.purchaseLeadTimeDays
    );

    const patch: any = {
      currentQuantity: newQuantity,
      status: args.status || computed.status,
      estimatedEndDate: args.estimatedEndDate || computed.estimatedEndDate,
    };
    if (patch.status === "OK") {
      patch.lastLowStockAlertDate = undefined;
      patch.lastLowStockAlertStatus = undefined;
    }

    await ctx.db.patch(args.inventoryItemId, patch);

    if (args.userId) {
      let actionText = `atualizou estoque de ${item.name} para ${newQuantity} ${item.unit}`;
      if (args.type === "consumption") {
        actionText = `registrou consumo de ${Math.abs(delta)} ${item.unit} de ${item.name}`;
      } else if (args.type === "purchase") {
        actionText = `registrou entrada de ${Math.abs(delta)} ${item.unit} de ${item.name}`;
      }

      await ctx.db.insert("activityLogs", {
        petId: item.petId,
        userId: args.userId,
        action: actionText,
        entityType: "inventory",
        entityId: item._id,
        metadata: JSON.stringify({
          oldQuantity: item.currentQuantity,
          newQuantity,
          type: args.type,
        }),
      });
    }

    return {
      transactionId: txId,
      item: await ctx.db.get(args.inventoryItemId),
    };
  },
});

export const recordPurchaseFull = mutation({
  args: {
    petId: v.id("pets"),
    userId: v.id("users"),
    supplier: v.optional(v.string()),
    total: v.number(),
    notes: v.optional(v.string()),
    items: v.array(
      v.object({
        inventoryItemId: v.id("inventoryItems"),
        quantity: v.number(),
        unitPrice: v.number(),
        status: v.optional(v.string()),
        estimatedEndDate: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();

    // 1. Criar compra
    const purchaseId = await ctx.db.insert("purchases", {
      petId: args.petId,
      userId: args.userId,
      supplier: args.supplier || "Loja Pet",
      total: args.total,
      notes: args.notes,
      date: now,
    });

    // 2. Registrar cada item
    for (const it of args.items) {
      const invItem = await ctx.db.get(it.inventoryItemId);
      if (!invItem) continue;

      const itemTotal = it.quantity * it.unitPrice;

      await ctx.db.insert("purchaseItems", {
        purchaseId,
        inventoryItemId: it.inventoryItemId,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        total: itemTotal,
      });

      await ctx.db.insert("inventoryTransactions", {
        inventoryItemId: it.inventoryItemId,
        type: "purchase",
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        totalPrice: itemTotal,
        date: now,
        userId: args.userId,
        notes: `Compra realizada via fornecedor: ${args.supplier || "Loja"}`,
      });

      const newQty = invItem.currentQuantity + it.quantity;
      const patch: any = { currentQuantity: newQty };
      if (it.status) patch.status = it.status;
      if (it.estimatedEndDate) patch.estimatedEndDate = it.estimatedEndDate;

      await ctx.db.patch(it.inventoryItemId, patch);

      // Marca como comprado na lista de compras caso estivesse pendente
      const shoppingListItems = await ctx.db
        .query("shoppingListItems")
        .withIndex("by_pet", (q) => q.eq("petId", args.petId))
        .collect();

      for (const s of shoppingListItems) {
        if (s.inventoryItemId === it.inventoryItemId && !s.isPurchased) {
          await ctx.db.patch(s._id, {
            isPurchased: true,
            purchasedAt: now,
            purchasedByUserId: args.userId,
          });
        }
      }
    }

    // 3. Log de auditoria
    await ctx.db.insert("activityLogs", {
      petId: args.petId,
      userId: args.userId,
      action: `registrou compra de R$ ${args.total.toFixed(2).replace(".", ",")} (${args.supplier || "Loja"})`,
      entityType: "purchase",
      entityId: purchaseId,
    });

    return purchaseId;
  },
});

export const listPurchases = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    const purchases = await ctx.db
      .query("purchases")
      .withIndex("by_pet", (q) => q.eq("petId", args.petId))
      .order("desc")
      .collect();

    return await Promise.all(
      purchases.map(async (pur) => {
        const user = pur.userId ? await ctx.db.get(pur.userId) : null;
        const items = await ctx.db
          .query("purchaseItems")
          .withIndex("by_purchase", (q) => q.eq("purchaseId", pur._id))
          .collect();

        const itemsWithDetails = await Promise.all(
          items.map(async (it) => {
            const inventoryItem = await ctx.db.get(it.inventoryItemId);
            return {
              ...it,
              inventoryItem,
            };
          })
        );

        return {
          ...pur,
          id: pur._id,
          user,
          items: itemsWithDetails,
        };
      })
    );
  },
});

export const listShoppingList = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    const items = await ctx.db
      .query("shoppingListItems")
      .withIndex("by_pet", (q) => q.eq("petId", args.petId))
      .order("desc")
      .collect();

    return await Promise.all(
      items.map(async (item) => {
        const inventoryItem = item.inventoryItemId ? await ctx.db.get(item.inventoryItemId) : null;
        const purchasedBy = item.purchasedByUserId ? await ctx.db.get(item.purchasedByUserId) : null;
        return {
          ...item,
          id: item._id,
          inventoryItem,
          purchasedBy,
        };
      })
    );
  },
});

export const addShoppingItem = mutation({
  args: {
    petId: v.id("pets"),
    inventoryItemId: v.optional(v.id("inventoryItems")),
    customName: v.optional(v.string()),
    quantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const itemId = await ctx.db.insert("shoppingListItems", {
      petId: args.petId,
      inventoryItemId: args.inventoryItemId,
      customName: args.customName,
      quantity: args.quantity,
      unit: args.unit,
      isPurchased: false,
    });

    if (args.userId) {
      let itemName = args.customName || "Item";
      if (args.inventoryItemId) {
        const inv = await ctx.db.get(args.inventoryItemId);
        if (inv) itemName = inv.name;
      }
      await ctx.db.insert("activityLogs", {
        petId: args.petId,
        userId: args.userId,
        action: `adicionou "${itemName}" à lista de compras`,
        entityType: "shopping_list",
        entityId: itemId,
      });
    }

    return itemId;
  },
});

export const toggleShoppingItem = mutation({
  args: {
    id: v.id("shoppingListItems"),
    isPurchased: v.boolean(),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id);
    if (!item) throw new Error("Item da lista de compras não encontrado");

    const now = new Date().toISOString();
    await ctx.db.patch(args.id, {
      isPurchased: args.isPurchased,
      purchasedAt: args.isPurchased ? now : undefined,
      purchasedByUserId: args.isPurchased ? args.userId : undefined,
    });

    if (args.userId) {
      let itemName = item.customName || "Item";
      if (item.inventoryItemId) {
        const inv = await ctx.db.get(item.inventoryItemId);
        if (inv) itemName = inv.name;
      }

      await ctx.db.insert("activityLogs", {
        petId: item.petId,
        userId: args.userId,
        action: args.isPurchased
          ? `marcou "${itemName}" como comprado`
          : `desmarcou "${itemName}" da lista de compras`,
        entityType: "shopping_list",
        entityId: item._id,
      });
    }

    return await ctx.db.get(args.id);
  },
});

export const listActivityLogs = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    const logs = await ctx.db
      .query("activityLogs")
      .withIndex("by_pet", (q) => q.eq("petId", args.petId))
      .order("desc")
      .take(15);
    return await Promise.all(
      logs.map(async (l) => {
        const user = l.userId ? await ctx.db.get(l.userId) : null;
        return {
          ...l,
          user,
        };
      })
    );
  },
});

export const recordConsumption = mutation({
  args: {
    inventoryItemId: v.id("inventoryItems"),
    quantity: v.number(),
    userId: v.id("users"),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.inventoryItemId);
    if (!item) throw new Error("Item de estoque não encontrado");

    const newQty = Math.max(0, item.currentQuantity - args.quantity);
    const computed = computeInventoryStatus(
      newQty,
      item.dailyConsumption,
      item.purchaseLeadTimeDays
    );
    await ctx.db.patch(args.inventoryItemId, {
      currentQuantity: newQty,
      status: computed.status,
      estimatedEndDate: computed.estimatedEndDate,
    });

    await ctx.db.insert("inventoryTransactions", {
      inventoryItemId: args.inventoryItemId,
      type: "consumption",
      quantity: -args.quantity,
      date: new Date().toISOString(),
      userId: args.userId,
      notes: args.notes || "Consumo registrado",
    });

    await ctx.db.insert("activityLogs", {
      petId: item.petId,
      userId: args.userId,
      action: `registrou consumo de ${args.quantity} ${item.unit} de ${item.name}`,
      entityType: "inventory",
      entityId: args.inventoryItemId,
    });
  },
});

export const recordPurchase = mutation({
  args: {
    petId: v.id("pets"),
    userId: v.id("users"),
    inventoryItemId: v.id("inventoryItems"),
    quantity: v.number(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.inventoryItemId);
    if (!item) throw new Error("Item de estoque não encontrado");

    const newQty = item.currentQuantity + args.quantity;
    const computed = computeInventoryStatus(
      newQty,
      item.dailyConsumption,
      item.purchaseLeadTimeDays
    );
    await ctx.db.patch(args.inventoryItemId, {
      currentQuantity: newQty,
      status: computed.status,
      estimatedEndDate: computed.estimatedEndDate,
      ...(computed.status === "OK"
        ? { lastLowStockAlertDate: undefined, lastLowStockAlertStatus: undefined }
        : {}),
    });

    await ctx.db.insert("inventoryTransactions", {
      inventoryItemId: args.inventoryItemId,
      type: "purchase",
      quantity: args.quantity,
      date: new Date().toISOString(),
      userId: args.userId,
      notes: args.notes || "Compra registrada",
    });

    await ctx.db.insert("activityLogs", {
      petId: args.petId,
      userId: args.userId,
      action: `registrou compra de ${args.quantity} ${item.unit} de ${item.name}`,
      entityType: "inventory",
      entityId: args.inventoryItemId,
    });
  },
});

export const recordFeedingException = mutation({
  args: {
    inventoryItemId: v.id("inventoryItems"),
    quantityNotConsumed: v.number(),
    reason: v.string(), // "Jejum para exames", "Comeu menos", "Sobrou no pote", etc.
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.inventoryItemId);
    if (!item) throw new Error("Item de estoque não encontrado");

    const newQty = item.currentQuantity + args.quantityNotConsumed;
    const computed = computeInventoryStatus(
      newQty,
      item.dailyConsumption,
      item.purchaseLeadTimeDays
    );
    await ctx.db.patch(args.inventoryItemId, {
      currentQuantity: newQty,
      status: computed.status,
      estimatedEndDate: computed.estimatedEndDate,
      ...(computed.status === "OK"
        ? { lastLowStockAlertDate: undefined, lastLowStockAlertStatus: undefined }
        : {}),
    });

    const now = new Date().toISOString();
    await ctx.db.insert("inventoryTransactions", {
      inventoryItemId: args.inventoryItemId,
      type: "routine_exception",
      quantity: args.quantityNotConsumed,
      date: now,
      userId: args.userId,
      notes: `Exceção de alimentação: ${args.reason} (+${args.quantityNotConsumed} ${item.unit} preservados no estoque)`,
    });

    if (args.userId) {
      await ctx.db.insert("activityLogs", {
        petId: item.petId,
        userId: args.userId,
        action: `registrou exceção em ${item.name}: ${args.reason} (+${args.quantityNotConsumed} ${item.unit})`,
        entityType: "inventory",
        entityId: args.inventoryItemId,
      });
    }

    return await ctx.db.get(args.inventoryItemId);
  },
});

async function runSyncRoutineConsumptionForPet(
  ctx: MutationCtx,
  petId: Id<"pets">,
  nowIso?: string
) {
  const pet = await ctx.db.get(petId);
  if (!pet || pet.routineMode !== "automatic_by_exception") {
    return { synced: false, reason: "not_in_automatic_mode" };
  }

  const items = await ctx.db
    .query("inventoryItems")
    .withIndex("by_pet", (q) => q.eq("petId", petId))
    .collect();

  const now = nowIso ? new Date(nowIso) : new Date();
  const todayDateStr = getSaoPauloDateAndTime(now).dateStr;
  let totalDeductions = 0;

  for (const item of items) {
    if (item.medicationId) continue;
    if (!item.dailyConsumption || item.dailyConsumption <= 0) continue;

    const baseDateStr = item.lastRoutineSyncDate || item.referenceDate;
    const baseDate = new Date(baseDateStr);
    const baseDayStr = getSaoPauloDateAndTime(baseDate).dateStr;

    if (todayDateStr <= baseDayStr) {
      continue;
    }

    const diffMs = now.getTime() - baseDate.getTime();
    const elapsedDays = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));

    if (elapsedDays >= 1) {
      const consumed = elapsedDays * item.dailyConsumption;
      const newQty = Math.max(0, item.currentQuantity - consumed);
      const computed = computeInventoryStatus(
        newQty,
        item.dailyConsumption,
        item.purchaseLeadTimeDays
      );

      await ctx.db.patch(item._id, {
        currentQuantity: newQty,
        status: computed.status,
        estimatedEndDate: computed.estimatedEndDate,
        lastRoutineSyncDate: now.toISOString(),
      });

      await ctx.db.insert("inventoryTransactions", {
        inventoryItemId: item._id,
        type: "routine_auto",
        quantity: -consumed,
        date: now.toISOString(),
        notes: `Consumo regular diário automático (${elapsedDays} dia(s) a ${item.dailyConsumption} ${item.unit}/dia)`,
      });

      totalDeductions++;
    }
  }

  return { synced: true, deductionsCount: totalDeductions };
}

export const syncRoutineConsumption = mutation({
  args: {
    petId: v.id("pets"),
    nowIso: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await runSyncRoutineConsumptionForPet(ctx, args.petId, args.nowIso);
  },
});

const LOW_STOCK_SEVERITY: Record<string, number> = {
  OK: 0,
  "ATENÇÃO": 1,
  "COMPRAR AGORA": 2,
  "ESTOQUE INSUFICIENTE": 3,
  "SEM ESTOQUE": 4,
};

async function runCheckLowStockAlertsForPet(
  ctx: MutationCtx,
  petId: Id<"pets">,
  options?: { markAsSent?: boolean }
) {
  const items = await ctx.db
    .query("inventoryItems")
    .withIndex("by_pet", (q) => q.eq("petId", petId))
    .collect();

  const shoppingItems = await ctx.db
    .query("shoppingListItems")
    .withIndex("by_pet", (q) => q.eq("petId", petId))
    .collect();

  const todayDateStr = getSaoPauloDateAndTime().dateStr;
  const alertedItems: Array<{
    id: typeof items[number]["_id"];
    name: string;
    category: string;
    currentQuantity: number;
    unit: string;
    dailyConsumption: number;
    daysRemaining: number | null;
    status: string;
    purchaseUrl?: string;
    requiresPrescription: boolean;
  }> = [];
  const allLowStockItems: typeof alertedItems = [];

  for (const item of items) {
    const computed = computeInventoryStatus(
      item.currentQuantity,
      item.dailyConsumption,
      item.purchaseLeadTimeDays
    );

    const patchData: Record<string, any> = {};
    if (item.status !== computed.status) {
      patchData.status = computed.status;
    }
    if (
      computed.estimatedEndDate &&
      item.estimatedEndDate !== computed.estimatedEndDate
    ) {
      patchData.estimatedEndDate = computed.estimatedEndDate;
    }

    if (computed.status !== "OK") {
      // Garante inclusão automática na lista de compras pendente
      const alreadyPending = shoppingItems.some(
        (s) => !s.isPurchased && s.inventoryItemId === item._id
      );
      if (!alreadyPending) {
        await ctx.db.insert("shoppingListItems", {
          petId,
          inventoryItemId: item._id,
          customName: item.name,
          quantity: Math.max(
            1,
            Math.round((item.dailyConsumption || 1) * 15)
          ),
          unit: item.unit,
          isPurchased: false,
        });
      }

      const itemInfo = {
        id: item._id,
        name: item.name,
        category: item.category,
        currentQuantity: item.currentQuantity,
        unit: item.unit,
        dailyConsumption: item.dailyConsumption,
        daysRemaining: computed.daysRemaining,
        status: computed.status,
        purchaseUrl: item.purchaseUrl,
        requiresPrescription: Boolean(item.requiresPrescription),
      };
      allLowStockItems.push(itemInfo);

      const prevSeverity =
        item.lastLowStockAlertDate === todayDateStr
          ? LOW_STOCK_SEVERITY[item.lastLowStockAlertStatus || "OK"] || 0
          : -1;
      const currSeverity = LOW_STOCK_SEVERITY[computed.status] || 0;

      if (currSeverity > prevSeverity) {
        if (options?.markAsSent === true) {
          patchData.lastLowStockAlertDate = todayDateStr;
          patchData.lastLowStockAlertStatus = computed.status;
        }
        alertedItems.push(itemInfo);
      }
    } else if (item.lastLowStockAlertStatus) {
      patchData.lastLowStockAlertDate = undefined;
      patchData.lastLowStockAlertStatus = undefined;
    }

    if (Object.keys(patchData).length > 0) {
      await ctx.db.patch(item._id, patchData);
    }
  }

  return {
    alertedItems,
    allLowStockItems,
  };
}

export const getPendingLowStockAlerts = mutation({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    return await runCheckLowStockAlertsForPet(ctx, args.petId, {
      markAsSent: false,
    });
  },
});

export const markLowStockAlertsSent = mutation({
  args: {
    items: v.array(
      v.object({
        itemId: v.id("inventoryItems"),
        status: v.string(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const todayDateStr = getSaoPauloDateAndTime().dateStr;
    let marked = 0;
    for (const entry of args.items) {
      const existing = await ctx.db.get(entry.itemId);
      if (!existing) continue;
      await ctx.db.patch(entry.itemId, {
        lastLowStockAlertDate: todayDateStr,
        lastLowStockAlertStatus: entry.status,
      });
      marked += 1;
    }
    return { marked, dateStr: todayDateStr };
  },
});

export const checkAndMarkLowStockAlerts = mutation({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    return await runCheckLowStockAlertsForPet(ctx, args.petId, {
      markAsSent: true,
    });
  },
});

/**
 * Execução proativa diária em lote via Convex Cron (09:00 America/Sao_Paulo).
 */
export const runProactiveInventorySync = internalMutation({
  args: {},
  handler: async (ctx) => {
    const allPets = await ctx.db.query("pets").collect();
    let totalDeductions = 0;
    let totalAlerted = 0;

    for (const pet of allPets) {
      const consRes = await runSyncRoutineConsumptionForPet(ctx, pet._id);
      if (consRes?.deductionsCount) {
        totalDeductions += consRes.deductionsCount;
      }
      const alertRes = await runCheckLowStockAlertsForPet(ctx, pet._id, {
        markAsSent: false,
      });
      totalAlerted += alertRes.alertedItems.length;
    }

    return {
      petsProcessed: allPets.length,
      totalDeductions,
      totalAlerted,
    };
  },
});

export const getItemForRecompra = query({
  args: { itemId: v.id("inventoryItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) return null;
    return {
      _id: item._id,
      petId: item.petId,
      name: item.name,
      purchaseUrl: item.purchaseUrl,
      requiresPrescription: Boolean(item.requiresPrescription),
    };
  },
});

export const recordAffiliateClick = mutation({
  args: {
    inventoryItemId: v.id("inventoryItems"),
    petId: v.id("pets"),
    userId: v.optional(v.id("users")),
    channel: v.string(),
    source: v.optional(v.string()),
    targetHost: v.string(),
    affiliateTagApplied: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { dateStr } = getSaoPauloDateAndTime();
    return await ctx.db.insert("affiliateClicks", {
      inventoryItemId: args.inventoryItemId,
      petId: args.petId,
      userId: args.userId,
      channel: args.channel === "whatsapp" ? "whatsapp" : "web",
      source: args.source === "generated" ? "generated" : "manual",
      targetHost: args.targetHost,
      affiliateTagApplied: args.affiliateTagApplied,
      clickedAt: Date.now(),
      clickedDateBrt: dateStr,
    });
  },
});
