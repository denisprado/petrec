import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getSaoPauloDateAndTime } from "./timeUtils";

export const PILOT_MONTHLY_TEXT_LIMIT = 60;
export const PILOT_MONTHLY_MEDIA_LIMIT = 15;

function getCurrentBrtMonthKey(): string {
  const { dateStr } = getSaoPauloDateAndTime();
  return dateStr.slice(0, 7); // YYYY-MM
}

export const consumeWhatsAppQuota = mutation({
  args: {
    userId: v.id("users"),
    kind: v.union(v.literal("text"), v.literal("media")),
  },
  handler: async (ctx, args) => {
    const monthKey = getCurrentBrtMonthKey();
    const now = Date.now();

    const existing = await ctx.db
      .query("whatsappMonthlyUsage")
      .withIndex("by_user_month", (q) =>
        q.eq("userId", args.userId).eq("monthKey", monthKey)
      )
      .first();

    const currentText = existing?.textCount ?? 0;
    const currentMedia = existing?.mediaCount ?? 0;
    const currentBlocked = existing?.blockedCount ?? 0;

    const exceeded =
      args.kind === "text"
        ? currentText >= PILOT_MONTHLY_TEXT_LIMIT
        : currentMedia >= PILOT_MONTHLY_MEDIA_LIMIT;

    if (exceeded) {
      if (existing) {
        await ctx.db.patch(existing._id, {
          blockedCount: currentBlocked + 1,
          updatedAt: now,
        });
      } else {
        await ctx.db.insert("whatsappMonthlyUsage", {
          userId: args.userId,
          monthKey,
          textCount: 0,
          mediaCount: 0,
          blockedCount: 1,
          updatedAt: now,
        });
      }

      return {
        allowed: false,
        monthKey,
        textCount: currentText,
        mediaCount: currentMedia,
        textLimit: PILOT_MONTHLY_TEXT_LIMIT,
        mediaLimit: PILOT_MONTHLY_MEDIA_LIMIT,
      };
    }

    const nextText = args.kind === "text" ? currentText + 1 : currentText;
    const nextMedia = args.kind === "media" ? currentMedia + 1 : currentMedia;

    if (existing) {
      await ctx.db.patch(existing._id, {
        textCount: nextText,
        mediaCount: nextMedia,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("whatsappMonthlyUsage", {
        userId: args.userId,
        monthKey,
        textCount: nextText,
        mediaCount: nextMedia,
        blockedCount: 0,
        updatedAt: now,
      });
    }

    return {
      allowed: true,
      monthKey,
      textCount: nextText,
      mediaCount: nextMedia,
      textLimit: PILOT_MONTHLY_TEXT_LIMIT,
      mediaLimit: PILOT_MONTHLY_MEDIA_LIMIT,
    };
  },
});

export const getPilotMetrics = query({
  args: {
    monthKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const monthKey = args.monthKey || getCurrentBrtMonthKey();
    const usageRows = await ctx.db
      .query("whatsappMonthlyUsage")
      .withIndex("by_month", (q) => q.eq("monthKey", monthKey))
      .collect();

    const allClicks = await ctx.db.query("affiliateClicks").collect();
    const monthClicks = allClicks.filter((c) =>
      c.clickedDateBrt.startsWith(monthKey)
    );

    const clicksByChannel = {
      web: monthClicks.filter((c) => c.channel === "web").length,
      whatsapp: monthClicks.filter((c) => c.channel === "whatsapp").length,
    };
    const clicksBySource = {
      manual: monthClicks.filter((c) => c.source !== "generated").length,
      generated: monthClicks.filter((c) => c.source === "generated").length,
    };
    const taggedClicks = monthClicks.filter((c) => c.affiliateTagApplied).length;

    const totalTextMessages = usageRows.reduce((acc, r) => acc + r.textCount, 0);
    const totalMediaMessages = usageRows.reduce((acc, r) => acc + r.mediaCount, 0);
    const totalBlocked = usageRows.reduce((acc, r) => acc + r.blockedCount, 0);

    const activeUserIds = new Set<string>();
    for (const r of usageRows) {
      if (r.textCount > 0 || r.mediaCount > 0) activeUserIds.add(String(r.userId));
    }
    for (const c of monthClicks) {
      if (c.userId) activeUserIds.add(String(c.userId));
    }

    const totalUsers = (await ctx.db.query("users").collect()).length;

    return {
      monthKey,
      limits: {
        text: PILOT_MONTHLY_TEXT_LIMIT,
        media: PILOT_MONTHLY_MEDIA_LIMIT,
      },
      users: {
        totalRegistered: totalUsers,
        activeInMonth: activeUserIds.size,
      },
      clicks: {
        totalInMonth: monthClicks.length,
        totalAllTime: allClicks.length,
        byChannel: clicksByChannel,
        bySource: clicksBySource,
        affiliateTagAppliedCount: taggedClicks,
      },
      whatsappUsage: {
        accountsTracked: usageRows.length,
        totalTextMessages,
        totalMediaMessages,
        totalBlocked,
      },
    };
  },
});
