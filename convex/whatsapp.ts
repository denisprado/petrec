import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import {
  NotificationCategoryKey,
  resolveNotificationPreferences,
} from "./notificationPrefs";

export const getSession = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("whatsappSessions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
  },
});

export const getContextByPhone = query({
  args: { phone: v.string() },
  handler: async (ctx, args) => {
    const rawDigits = args.phone.replace(/[^\d]/g, "");
    const candidates = Array.from(
      new Set(
        [
          args.phone,
          rawDigits ? `+${rawDigits}` : "",
          rawDigits,
          rawDigits.startsWith("55") && rawDigits.length >= 12
            ? rawDigits.slice(2)
            : "",
          !rawDigits.startsWith("55") && rawDigits.length >= 10 && rawDigits.length <= 11
            ? `55${rawDigits}`
            : "",
          !rawDigits.startsWith("55") && rawDigits.length >= 10 && rawDigits.length <= 11
            ? `+55${rawDigits}`
            : "",
        ].filter(Boolean)
      )
    );

    let user = null;
    for (const candidate of candidates) {
      user = await ctx.db
        .query("users")
        .withIndex("by_whatsapp", (q) => q.eq("whatsappPhoneNumber", candidate))
        .first();
      if (user) break;
    }

    // Fallback para variação com/sem 9o dígito no Brasil
    if (!user && rawDigits.startsWith("55") && rawDigits.length === 13) {
      const without9 = `+${rawDigits.slice(0, 4)}${rawDigits.slice(5)}`;
      const localWithout9 = `${rawDigits.slice(2, 4)}${rawDigits.slice(5)}`;
      for (const variant of [without9, localWithout9]) {
        user = await ctx.db
          .query("users")
          .withIndex("by_whatsapp", (q) => q.eq("whatsappPhoneNumber", variant))
          .first();
        if (user) break;
      }
    }

    if (!user) return null;

    const memberships = await ctx.db
      .query("petMembers")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    const pets = await Promise.all(
      memberships.map(async (m) => await ctx.db.get(m.petId))
    );

    const session = await ctx.db
      .query("whatsappSessions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .first();

    return {
      user,
      pets: pets.filter((p) => p !== null),
      session,
    };
  },
});

export const pairByToken = mutation({
  args: {
    phone: v.string(),
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const pairing = await ctx.db
      .query("whatsappPairingTokens")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .first();

    if (!pairing || pairing.expiresAt < now) {
      return { success: false, error: "Código inválido ou expirado" };
    }

    const user = await ctx.db.get(pairing.userId);
    if (!user) return { success: false, error: "Usuário não encontrado" };

    // Atualizar telefone do usuário
    await ctx.db.patch(user._id, {
      whatsappPhoneNumber: args.phone,
      whatsappVerifiedAt: now,
    });

    // Buscar primeiro pet do usuário
    const membership = await ctx.db
      .query("petMembers")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .first();

    const firstPetId = membership?.petId;

    // Criar ou atualizar sessão
    const existingSession = await ctx.db
      .query("whatsappSessions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .first();

    if (existingSession) {
      await ctx.db.patch(existingSession._id, {
        currentPetId: firstPetId,
        state: "IDLE",
        pendingActionPayload: undefined,
      });
    } else {
      await ctx.db.insert("whatsappSessions", {
        userId: user._id,
        currentPetId: firstPetId,
        state: "IDLE",
      });
    }

    // Excluir token usado
    await ctx.db.delete(pairing._id);

    return {
      success: true,
      user,
      petId: firstPetId,
    };
  },
});

export const directConnect = mutation({
  args: {
    userId: v.id("users"),
    phone: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const user = await ctx.db.get(args.userId);
    if (!user) return { success: false, error: "Usuário não encontrado" };

    // Atualizar telefone do usuário
    await ctx.db.patch(user._id, {
      whatsappPhoneNumber: args.phone,
      whatsappVerifiedAt: now,
    });

    // Buscar primeiro pet do usuário
    const membership = await ctx.db
      .query("petMembers")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .first();

    const firstPetId = membership?.petId;

    // Criar ou atualizar sessão
    const existingSession = await ctx.db
      .query("whatsappSessions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .first();

    if (existingSession) {
      await ctx.db.patch(existingSession._id, {
        currentPetId: firstPetId,
        state: "IDLE",
        pendingActionPayload: undefined,
      });
    } else {
      await ctx.db.insert("whatsappSessions", {
        userId: user._id,
        currentPetId: firstPetId,
        state: "IDLE",
      });
    }

    return {
      success: true,
      user: await ctx.db.get(user._id),
      petId: firstPetId,
    };
  },
});

export const updateSession = mutation({
  args: {
    userId: v.id("users"),
    currentPetId: v.optional(v.id("pets")),
    state: v.string(),
    pendingActionPayload: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("whatsappSessions")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        currentPetId: args.currentPetId,
        state: args.state,
        pendingActionPayload: args.pendingActionPayload,
      });
    } else {
      await ctx.db.insert("whatsappSessions", {
        userId: args.userId,
        currentPetId: args.currentPetId,
        state: args.state,
        pendingActionPayload: args.pendingActionPayload,
      });
    }
  },
});

export const claimWebhookMessage = mutation({
  args: {
    messageId: v.string(),
    from: v.string(),
    messageText: v.string(),
  },
  handler: async (ctx, args) => {
    const existingById = await ctx.db
      .query("whatsappWebhookLogs")
      .withIndex("by_message_id", (q) => q.eq("messageId", args.messageId))
      .first();

    if (existingById) {
      return { alreadyProcessed: true, logId: existingById._id };
    }

    const now = Date.now();
    const recentLogs = await ctx.db
      .query("whatsappWebhookLogs")
      .withIndex("by_timestamp")
      .order("desc")
      .take(5);

    const recentDuplicate = recentLogs.find(
      (l) =>
        l.from === args.from &&
        l.messageText === args.messageText &&
        now - l.timestamp < 20000
    );

    if (recentDuplicate) {
      return { alreadyProcessed: true, logId: recentDuplicate._id };
    }

    const logId = await ctx.db.insert("whatsappWebhookLogs", {
      messageId: args.messageId,
      from: args.from,
      messageText: args.messageText,
      replyText: "[Processando...]",
      status: "PROCESSING",
      timestamp: now,
    });

    return { alreadyProcessed: false, logId };
  },
});

export const logWebhookEvent = mutation({
  args: {
    logId: v.optional(v.id("whatsappWebhookLogs")),
    messageId: v.optional(v.string()),
    from: v.string(),
    messageText: v.string(),
    replyText: v.string(),
    status: v.string(),
    metaError: v.optional(v.string()),
    aiEngine: v.optional(v.string()),
    aiModel: v.optional(v.string()),
    toolsCalled: v.optional(v.array(v.string())),
    aiLatencyMs: v.optional(v.number()),
    aiError: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.logId) {
      await ctx.db.patch(args.logId, {
        replyText: args.replyText,
        status: args.status,
        metaError: args.metaError,
        aiEngine: args.aiEngine,
        aiModel: args.aiModel,
        toolsCalled: args.toolsCalled,
        aiLatencyMs: args.aiLatencyMs,
        aiError: args.aiError,
      });
      return args.logId;
    }

    return await ctx.db.insert("whatsappWebhookLogs", {
      messageId: args.messageId,
      from: args.from,
      messageText: args.messageText,
      replyText: args.replyText,
      status: args.status,
      metaError: args.metaError,
      aiEngine: args.aiEngine,
      aiModel: args.aiModel,
      toolsCalled: args.toolsCalled,
      aiLatencyMs: args.aiLatencyMs,
      aiError: args.aiError,
      timestamp: Date.now(),
    });
  },
});

export const getRecentConversation = query({
  args: {
    userId: v.id("users"),
    limit: v.optional(v.number()),
    maxAgeMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = Math.min(Math.max(args.limit ?? 12, 1), 30);
    const maxAgeMs = args.maxAgeMs ?? 6 * 60 * 60 * 1000; // 6 horas por padrão
    const minTimestamp = Date.now() - maxAgeMs;

    const recentDesc = await ctx.db
      .query("whatsappConversationMessages")
      .withIndex("by_user_timestamp", (q) =>
        q.eq("userId", args.userId).gte("timestamp", minTimestamp)
      )
      .order("desc")
      .take(limit);

    return recentDesc.reverse();
  },
});

export const appendConversationTurn = mutation({
  args: {
    userId: v.id("users"),
    petId: v.optional(v.id("pets")),
    userMessage: v.string(),
    assistantReply: v.string(),
    toolsCalled: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const trimmedUser = args.userMessage.trim();
    const trimmedAssistant = args.assistantReply.trim();

    if (trimmedUser) {
      await ctx.db.insert("whatsappConversationMessages", {
        userId: args.userId,
        petId: args.petId,
        role: "user",
        content: trimmedUser.slice(0, 2000),
        timestamp: now,
      });
    }

    if (trimmedAssistant) {
      await ctx.db.insert("whatsappConversationMessages", {
        userId: args.userId,
        petId: args.petId,
        role: "assistant",
        content: trimmedAssistant.slice(0, 3000),
        toolsCalled:
          args.toolsCalled && args.toolsCalled.length > 0
            ? args.toolsCalled
            : undefined,
        timestamp: now + 1,
      });
    }

    // Manter a tabela enxuta (máximo 40 mensagens recentes por usuário)
    const allForUser = await ctx.db
      .query("whatsappConversationMessages")
      .withIndex("by_user_timestamp", (q) => q.eq("userId", args.userId))
      .order("desc")
      .collect();

    if (allForUser.length > 40) {
      const toDelete = allForUser.slice(40);
      await Promise.all(toDelete.map((doc) => ctx.db.delete(doc._id)));
    }

    return { saved: true };
  },
});

export const clearConversation = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const msgs = await ctx.db
      .query("whatsappConversationMessages")
      .withIndex("by_user_timestamp", (q) => q.eq("userId", args.userId))
      .collect();
    await Promise.all(msgs.map((doc) => ctx.db.delete(doc._id)));
    return { cleared: msgs.length };
  },
});

export const listWebhookLogs = query({
  handler: async (ctx) => {
    return await ctx.db
      .query("whatsappWebhookLogs")
      .withIndex("by_timestamp")
      .order("desc")
      .take(10);
  },
});

export const getPetNotificationRecipients = query({
  args: {
    petId: v.id("pets"),
    excludeUserId: v.optional(v.id("users")),
    category: v.optional(v.string()),
    categories: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const pet = await ctx.db.get(args.petId);
    const actor = args.excludeUserId ? await ctx.db.get(args.excludeUserId) : null;

    const memberships = await ctx.db
      .query("petMembers")
      .withIndex("by_pet", (q) => q.eq("petId", args.petId))
      .collect();

    const filterCategories = Array.from(
      new Set(
        [...(args.categories || []), ...(args.category ? [args.category] : [])]
          .map((c) => c.trim())
          .filter(Boolean)
      )
    ) as NotificationCategoryKey[];

    const now = Date.now();
    const seenPhones = new Set<string>();
    const recipients: Array<{
      userId: typeof memberships[number]["userId"];
      memberId: typeof memberships[number]["_id"];
      name: string;
      phone: string;
      role: string;
      notificationPreferences: ReturnType<typeof resolveNotificationPreferences>;
    }> = [];

    for (const m of memberships) {
      if (args.excludeUserId && m.userId === args.excludeUserId) continue;
      if (m.notifyWhatsApp === false) continue;
      if (m.accessExpiresAt) {
        const expMs = new Date(m.accessExpiresAt).getTime();
        if (!isNaN(expMs) && expMs < now) continue;
      }

      const prefs = resolveNotificationPreferences(
        m.role,
        m.notificationPreferences
      );

      if (filterCategories.length > 0) {
        const wantsAtLeastOne = filterCategories.some((cat) =>
          cat in prefs ? prefs[cat as NotificationCategoryKey] === true : true
        );
        if (!wantsAtLeastOne) continue;
      }

      const user = await ctx.db.get(m.userId);
      const phone = user?.whatsappPhoneNumber?.trim();
      if (!user || !phone) continue;

      const phoneKey = phone.replace(/\D/g, "");
      if (!phoneKey || seenPhones.has(phoneKey)) continue;
      seenPhones.add(phoneKey);

      recipients.push({
        userId: user._id,
        memberId: m._id,
        name: user.name,
        phone,
        role: m.role,
        notificationPreferences: prefs,
      });
    }

    return {
      petName: pet?.name || "Pet",
      actorName: actor?.name || "Um tutor",
      recipients,
    };
  },
});


