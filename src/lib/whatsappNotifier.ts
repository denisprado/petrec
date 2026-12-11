import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import {
  NotificationCategory,
  resolveNotificationCategories,
} from "./notificationPreferences";
import { buildAbsoluteRecompraUrl } from "./affiliateLinks";

function getDefaultConvexClient(): ConvexHttpClient {
  return new ConvexHttpClient(
    process.env.NEXT_PUBLIC_CONVEX_URL ||
      "https://robust-bullfrog-290.convex.cloud"
  );
}

export function formatWhatsAppRecipient(phone: string): string {
  const clean = phone.replace(/\D/g, "");
  // Se for celular do Brasil (DDI 55) com DDD e apenas 8 dígitos (total 12 dígitos), insere o 9º dígito:
  if (clean.startsWith("55") && clean.length === 12) {
    const ddd = clean.slice(2, 4);
    const rest = clean.slice(4);
    return `55${ddd}9${rest}`;
  }
  return clean;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 4500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function sendMetaWhatsAppMessage(params: {
  to: string;
  text: string;
  apiToken: string;
  phoneId: string;
}): Promise<{ success: boolean; error?: any }> {
  const url = `https://graph.facebook.com/v21.0/${params.phoneId}/messages`;
  const targetTo = formatWhatsAppRecipient(params.to);

  async function postMessage(recipient: string, targetUrl = url) {
    return await fetchWithTimeout(targetUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipient,
        type: "text",
        text: {
          preview_url: false,
          body: params.text,
        },
      }),
    });
  }

  try {
    const res = await postMessage(targetTo);
    let resData = await res.json().catch(() => ({}));

    // Fallback: Se a Meta rejeitar por erro 131030 (não permitido), tenta versão alternativa (com ou sem 9)
    if (!res.ok && resData?.error?.code === 131030) {
      const alternateTo =
        targetTo.length === 13 && targetTo.startsWith("55")
          ? `55${targetTo.slice(2, 4)}${targetTo.slice(5)}`
          : formatWhatsAppRecipient(targetTo);

      if (alternateTo !== targetTo) {
        const retryRes = await postMessage(alternateTo);
        const retryData = await retryRes.json().catch(() => ({}));
        if (retryRes.ok) {
          console.log(`[Meta API Send Success] Enviado no formato alternativo para ${alternateTo}`);
          return { success: true };
        }
        resData = retryData;
      }
    }

    // Fallback: Se a Meta rejeitar por erro 131037 (display name pendente no número), tenta fallback pré-aprovado
    if (!res.ok && resData?.error?.code === 131037) {
      const fallbackPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      if (fallbackPhoneId && fallbackPhoneId !== params.phoneId) {
        const fallbackUrl = `https://graph.facebook.com/v21.0/${fallbackPhoneId}/messages`;
        const retryRes = await postMessage(targetTo, fallbackUrl);
        const retryData = await retryRes.json().catch(() => ({}));
        if (retryRes.ok) {
          console.log(
            `[Meta API Send Success] Enviado via fallback (${fallbackPhoneId}) para ${targetTo}`
          );
          return { success: true };
        }
        resData = retryData;
      }
    }

    if (!res.ok) {
      console.error("[Meta API Send Error]:", JSON.stringify(resData, null, 2));
      return { success: false, error: resData };
    }

    console.log(`[Meta API Send Success] Mensagem enviada para ${targetTo}`);
    return { success: true };
  } catch (err: any) {
    console.error("[Meta API Network Error]:", err);
    return { success: false, error: err?.message || "Erro de rede" };
  }
}

export async function notifyPetMembersOnWhatsApp(params: {
  convex?: ConvexHttpClient;
  petId: string;
  actorUserId?: string;
  summary: string;
  category?: NotificationCategory;
  categories?: NotificationCategory[];
  actionTaken?: string;
  phoneIdOverride?: string;
}): Promise<{
  notifiedCount: number;
  recipients: Array<{ name: string; phone: string }>;
}> {
  try {
    if (!params.petId || !params.summary?.trim()) {
      return { notifiedCount: 0, recipients: [] };
    }

    const categoriesToFilter =
      params.categories && params.categories.length > 0
        ? params.categories
        : params.category
        ? [params.category]
        : resolveNotificationCategories(params.actionTaken, params.summary);

    const client = params.convex || getDefaultConvexClient();
    const data = await client.query(api.whatsapp.getPetNotificationRecipients, {
      petId: params.petId as any,
      excludeUserId: params.actorUserId ? (params.actorUserId as any) : undefined,
      categories: categoriesToFilter,
    });

    const recipients = data?.recipients || [];
    if (recipients.length === 0) {
      return { notifiedCount: 0, recipients: [] };
    }

    const notificationText =
      `🔔 *Atividade de ${data.petName} — PetRec*\n` +
      `👤 Registrado por: *${data.actorName}*\n\n` +
      `${params.summary.trim()}`;

    const apiToken =
      process.env.WHATSAPP_API_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneId =
      params.phoneIdOverride || process.env.WHATSAPP_PHONE_NUMBER_ID;

    if (apiToken && phoneId) {
      await Promise.allSettled(
        recipients.map((recipient) =>
          sendMetaWhatsAppMessage({
            to: recipient.phone,
            text: notificationText,
            apiToken,
            phoneId,
          })
        )
      );
    }

    return {
      notifiedCount: recipients.length,
      recipients: recipients.map((r) => ({
        name: r.name,
        phone: r.phone,
      })),
    };
  } catch (err) {
    console.warn("[WhatsAppNotifier] Aviso ao notificar membros do pet:", err);
    return { notifiedCount: 0, recipients: [] };
  }
}

function sanitizeTemplateParam(value: string, maxLen = 400): string {
  const normalized = String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!normalized) return "-";
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export async function sendMetaWhatsAppTemplateMessage(params: {
  to: string;
  templateName: string;
  languageCode?: string;
  bodyParameters: string[];
  apiToken: string;
  phoneId: string;
}): Promise<{ success: boolean; error?: any }> {
  const url = `https://graph.facebook.com/v21.0/${params.phoneId}/messages`;
  const targetTo = formatWhatsAppRecipient(params.to);
  const lang = params.languageCode || "pt_BR";

  async function postTemplate(recipient: string, targetUrl = url) {
    return await fetchWithTimeout(targetUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipient,
        type: "template",
        template: {
          name: params.templateName,
          language: { code: lang },
          components: [
            {
              type: "body",
              parameters: params.bodyParameters.map((text) => ({
                type: "text",
                text: sanitizeTemplateParam(text),
              })),
            },
          ],
        },
      }),
    });
  }

  try {
    const res = await postTemplate(targetTo);
    let resData = await res.json().catch(() => ({}));

    if (!res.ok && resData?.error?.code === 131030) {
      const alternateTo =
        targetTo.length === 13 && targetTo.startsWith("55")
          ? `55${targetTo.slice(2, 4)}${targetTo.slice(5)}`
          : formatWhatsAppRecipient(targetTo);
      if (alternateTo !== targetTo) {
        const retryRes = await postTemplate(alternateTo);
        const retryData = await retryRes.json().catch(() => ({}));
        if (retryRes.ok) return { success: true };
        resData = retryData;
      }
    }

    if (!res.ok && resData?.error?.code === 131037) {
      const fallbackPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      if (fallbackPhoneId && fallbackPhoneId !== params.phoneId) {
        const fallbackUrl = `https://graph.facebook.com/v21.0/${fallbackPhoneId}/messages`;
        const retryRes = await postTemplate(targetTo, fallbackUrl);
        const retryData = await retryRes.json().catch(() => ({}));
        if (retryRes.ok) return { success: true };
        resData = retryData;
      }
    }

    if (!res.ok) {
      console.error("[Meta API Template Send Error]:", JSON.stringify(resData, null, 2));
      return { success: false, error: resData };
    }

    return { success: true };
  } catch (err: any) {
    console.error("[Meta API Template Network Error]:", err);
    return { success: false, error: err?.message || "Erro de rede" };
  }
}

export interface LowStockAlertItem {
  id: string;
  name: string;
  category: string;
  currentQuantity: number;
  unit: string;
  dailyConsumption: number;
  daysRemaining: number | null;
  status: string;
  purchaseUrl?: string;
  requiresPrescription?: boolean;
}

const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;
let loggedMissingReminderTemplateWarn = false;

function getBrtTodayDateStr(): string {
  return new Date(Date.now() - BRT_OFFSET_MS).toISOString().slice(0, 10);
}

function formatBrDate(yyyyMmDd: string): string {
  const match = String(yyyyMmDd || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return yyyyMmDd;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

const LOW_STOCK_URGENCY_RANK: Record<string, number> = {
  "SEM ESTOQUE": 4,
  "ESTOQUE INSUFICIENTE": 3,
  "COMPRAR AGORA": 2,
  "ATENÇÃO": 1,
};

function getAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_HOST_URL ||
    "https://petrec-woad.vercel.app"
  ).replace(/\/+$/, "");
}

function formatShortItemDuration(item: LowStockAlertItem): string {
  if (item.currentQuantity <= 0) return "esgotado";
  if (item.daysRemaining !== null && item.daysRemaining !== undefined) {
    return `~${Math.round(item.daysRemaining)}d`;
  }
  return "baixo";
}

export async function checkAndSendLowStockAlerts(params: {
  convex?: ConvexHttpClient;
  petId: string;
  phoneIdOverride?: string;
}): Promise<{
  alertedCount: number;
  alertedItems: LowStockAlertItem[];
  alertText: string;
  recipients: Array<{ name: string; phone: string }>;
}> {
  try {
    if (!params.petId) {
      return { alertedCount: 0, alertedItems: [], alertText: "", recipients: [] };
    }

    const client = params.convex || getDefaultConvexClient();
    const res = await client.mutation(api.inventory.getPendingLowStockAlerts, {
      petId: params.petId as any,
    });

    const rawAlertedItems = (res?.alertedItems || []) as LowStockAlertItem[];
    if (rawAlertedItems.length === 0) {
      return { alertedCount: 0, alertedItems: [], alertText: "", recipients: [] };
    }

    const alertedItems = [...rawAlertedItems].sort((a, b) => {
      const rankDiff =
        (LOW_STOCK_URGENCY_RANK[b.status] || 0) -
        (LOW_STOCK_URGENCY_RANK[a.status] || 0);
      if (rankDiff !== 0) return rankDiff;
      const daysA =
        a.daysRemaining !== null && a.daysRemaining !== undefined
          ? a.daysRemaining
          : Number.POSITIVE_INFINITY;
      const daysB =
        b.daysRemaining !== null && b.daysRemaining !== undefined
          ? b.daysRemaining
          : Number.POSITIVE_INFINITY;
      return daysA - daysB;
    });

    const recipientData = await client.query(api.whatsapp.getPetNotificationRecipients, {
      petId: params.petId as any,
      category: "stock",
    });
    const petName = recipientData?.petName || "Pet";
    const recipients = recipientData?.recipients || [];

    const itemLines = alertedItems.slice(0, 6).map((item) => {
      const durationPart =
        item.currentQuantity <= 0
          ? "esgotado"
          : item.daysRemaining !== null && item.daysRemaining !== undefined
          ? `~${Math.round(item.daysRemaining)} dia(s) de duração`
          : "saldo baixo";
      return `• *${item.name}*: restam *${item.currentQuantity} ${item.unit}* (${durationPart}) — *${item.status}*`;
    });
    if (alertedItems.length > 6) {
      itemLines.push(`• _...e mais ${alertedItems.length - 6} item(ns) no painel._`);
    }

    const alertText =
      `⚠️ *Alerta de Estoque Acabando — ${petName}*\n\n` +
      `Resumo dos *${alertedItems.length}* item(ns) que precisam de atenção:\n` +
      `${itemLines.join("\n")}\n\n` +
      `🛒 _Os itens já foram adicionados automaticamente à Lista de Compras do PetRec!_\n` +
      `💡 _Quando repor, avise por aqui: "Comprei X de ${alertedItems[0].name}"._`;

    const apiToken =
      process.env.WHATSAPP_API_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneId =
      params.phoneIdOverride || process.env.WHATSAPP_PHONE_NUMBER_ID;
    const templateName = (process.env.WHATSAPP_STOCK_ALERT_TEMPLATE_NAME || "").trim();
    const templateLang = (process.env.WHATSAPP_STOCK_ALERT_TEMPLATE_LANG || "pt_BR").trim();

    if (apiToken && phoneId && recipients.length > 0) {
      if (!templateName) {
        console.error(
          "[WhatsAppNotifier] WHATSAPP_STOCK_ALERT_TEMPLATE_NAME não configurado; envio proativo via template Utility abortado (RN-07)."
        );
      } else {
        const enrichedItems = await Promise.all(
          alertedItems.map(async (item) => {
            if (
              item.purchaseUrl !== undefined ||
              item.requiresPrescription !== undefined
            ) {
              return item;
            }
            try {
              const itemMeta = await client.query(api.inventory.getItemForRecompra, {
                itemId: item.id as any,
              });
              if (itemMeta) {
                return {
                  ...item,
                  purchaseUrl: itemMeta.purchaseUrl,
                  requiresPrescription: itemMeta.requiresPrescription,
                };
              }
            } catch {
              // Mantém valores originais do item
            }
            return item;
          })
        );

        let bodyParametersForFinancials: [string, string, string, string] | null = null;
        let singleItemForAction: LowStockAlertItem | null = null;

        if (enrichedItems.length === 1) {
          singleItemForAction = enrichedItems[0];
        } else {
          const top3Names = enrichedItems
            .slice(0, 3)
            .map((it) => it.name)
            .join(", ");
          const extraNamesSuffix =
            enrichedItems.length > 3 ? ` +${enrichedItems.length - 3}` : "";
          const itemsLabel = `${enrichedItems.length} itens (${top3Names}${extraNamesSuffix})`;

          const statusSummaryParts = enrichedItems
            .slice(0, 4)
            .map((it) => `${it.name}: ${formatShortItemDuration(it)}`);
          const remainingCount = enrichedItems.length - 4;
          const summaryStatusLabel =
            remainingCount > 0
              ? `${statusSummaryParts.join(" | ")}; +${remainingCount} no painel`
              : statusSummaryParts.join(" | ");

          const hasAnyPrescription = enrichedItems.some((it) =>
            Boolean(it.requiresPrescription)
          );
          const comprasUrl = `${getAppBaseUrl()}/compras`;
          const consolidatedActionParam = hasAnyPrescription
            ? `Há item(ns) com receita (renove com o vet). Confira todos os itens e links de compra em ${comprasUrl}`
            : `Confira todos os itens e links de compra em ${comprasUrl}`;

          bodyParametersForFinancials = [
            petName,
            itemsLabel,
            summaryStatusLabel,
            consolidatedActionParam,
          ];
        }

        const sendResults = await Promise.all(
          recipients.map((recipient: any) => {
            const role = recipient.role || "owner";
            const canViewFinancials = role === "owner" || role === "co_owner";

            let bodyParameters: [string, string, string, string];

            if (singleItemForAction) {
              const durationSummary =
                singleItemForAction.currentQuantity <= 0
                  ? "esgotado"
                  : singleItemForAction.daysRemaining !== null &&
                    singleItemForAction.daysRemaining !== undefined
                  ? `restam ~${Math.round(singleItemForAction.daysRemaining)} dia(s)`
                  : "saldo baixo";

              let actionParam =
                "Acesse o painel PetRec para registrar sua reposição.";

              if (canViewFinancials) {
                const hasRecompraLink = Boolean(
                  singleItemForAction.purchaseUrl ||
                    singleItemForAction.name?.trim()
                );
                const recompraUrl = hasRecompraLink
                  ? buildAbsoluteRecompraUrl(
                      singleItemForAction.id,
                      "whatsapp",
                      recipient.userId ? String(recipient.userId) : undefined
                    )
                  : null;

                if (singleItemForAction.requiresPrescription) {
                  actionParam = recompraUrl
                    ? `Item com receita: solicite renovação ao veterinário. Link para recompra: ${recompraUrl}`
                    : "Item com receita: solicite a renovação da receita ao veterinário com antecedência.";
                } else if (recompraUrl) {
                  actionParam = recompraUrl;
                }
              }

              bodyParameters = [
                petName,
                singleItemForAction.name,
                `${singleItemForAction.status} (${durationSummary})`,
                actionParam,
              ];
            } else {
              const baseParams = bodyParametersForFinancials!;
              bodyParameters = canViewFinancials
                ? baseParams
                : [
                    baseParams[0],
                    baseParams[1],
                    baseParams[2],
                    "Acesse o painel PetRec para acompanhar e registrar as reposições.",
                  ];
            }

            return sendMetaWhatsAppTemplateMessage({
              to: recipient.phone,
              templateName,
              languageCode: templateLang,
              bodyParameters,
              apiToken,
              phoneId,
            });
          })
        );

        if (sendResults.some((r) => r.success)) {
          try {
            await client.mutation(api.inventory.markLowStockAlertsSent, {
              items: enrichedItems.map((it) => ({
                itemId: it.id as any,
                status: it.status,
              })),
            });
          } catch (markErr) {
            console.warn(
              "[WhatsAppNotifier] Falha ao marcar alertas de estoque enviados:",
              markErr
            );
          }
        }
      }
    }

    return {
      alertedCount: alertedItems.length,
      alertedItems,
      alertText,
      recipients: recipients.map((r) => ({ name: r.name, phone: r.phone })),
    };
  } catch (err) {
    console.warn("[WhatsAppNotifier] Aviso ao checar alerta de estoque baixo:", err);
    return { alertedCount: 0, alertedItems: [], alertText: "", recipients: [] };
  }
}

export async function checkAndSendHealthReminders(params: {
  convex?: ConvexHttpClient;
  petId: string;
  phoneIdOverride?: string;
}): Promise<{
  appointmentsSent: number;
  vaccinationsSent: number;
}> {
  try {
    if (!params.petId) {
      return { appointmentsSent: 0, vaccinationsSent: 0 };
    }

    const client = params.convex || getDefaultConvexClient();
    const todayDateStr = getBrtTodayDateStr();

    const pending = await client.query(api.health.getPendingHealthReminders, {
      petId: params.petId as any,
      todayDateStr,
    });

    const pendingAppointments = pending?.appointments || [];
    const pendingVaccinations = pending?.vaccinations || [];

    if (pendingAppointments.length === 0 && pendingVaccinations.length === 0) {
      return { appointmentsSent: 0, vaccinationsSent: 0 };
    }

    const apiToken =
      process.env.WHATSAPP_API_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneId =
      params.phoneIdOverride || process.env.WHATSAPP_PHONE_NUMBER_ID;

    if (!apiToken || !phoneId) {
      return { appointmentsSent: 0, vaccinationsSent: 0 };
    }

    const reminderTemplateName = (
      process.env.WHATSAPP_REMINDER_TEMPLATE_NAME || ""
    ).trim();
    const reminderTemplateLang = (
      process.env.WHATSAPP_REMINDER_TEMPLATE_LANG ||
      process.env.WHATSAPP_STOCK_ALERT_TEMPLATE_LANG ||
      "pt_BR"
    ).trim();

    if (!reminderTemplateName && !loggedMissingReminderTemplateWarn) {
      loggedMissingReminderTemplateWarn = true;
      console.warn(
        "[WhatsAppNotifier] WHATSAPP_REMINDER_TEMPLATE_NAME não configurado; tentando envio de lembretes via texto livre (sujeito à janela de 24h da Meta)."
      );
    }

    const sentAppointments: Array<{ id: any; milestone: string }> = [];
    const sentVaccinations: Array<{ id: any; milestone: string }> = [];

    if (pendingAppointments.length > 0) {
      const apptRecipientsData = await client.query(
        api.whatsapp.getPetNotificationRecipients,
        {
          petId: params.petId as any,
          category: "appointments",
        }
      );
      const petName = apptRecipientsData?.petName || "Pet";
      const apptRecipients = apptRecipientsData?.recipients || [];

      if (apptRecipients.length > 0) {
        for (const appt of pendingAppointments) {
          const dateBr = formatBrDate(appt.date);
          const timeStr = appt.time || "10:00";
          const whenLabel =
            appt.milestone === "0d"
              ? `hoje (${dateBr}) às ${timeStr}`
              : `amanhã (${dateBr}) às ${timeStr}`;

          const detailParts = [
            appt.location ? `Local: ${appt.location}` : null,
            appt.veterinarian ? `Profissional: ${appt.veterinarian}` : null,
          ].filter(Boolean);
          const detailLabel =
            detailParts.length > 0
              ? detailParts.join(" · ")
              : "Confira os detalhes no painel PetRec.";

          const fallbackText =
            `📅 *Lembrete de Compromisso — ${petName}*\n\n` +
            `• *${appt.title}*\n` +
            `⏰ Quando: *${whenLabel}*\n` +
            `📍 ${detailLabel}`;

          const results = await Promise.all(
            apptRecipients.map((recipient) =>
              reminderTemplateName
                ? sendMetaWhatsAppTemplateMessage({
                    to: recipient.phone,
                    templateName: reminderTemplateName,
                    languageCode: reminderTemplateLang,
                    bodyParameters: [petName, appt.title, whenLabel, detailLabel],
                    apiToken,
                    phoneId,
                  })
                : sendMetaWhatsAppMessage({
                    to: recipient.phone,
                    text: fallbackText,
                    apiToken,
                    phoneId,
                  })
            )
          );

          if (results.some((r) => r.success)) {
            sentAppointments.push({
              id: appt.id as any,
              milestone: appt.milestone,
            });
          }
        }
      }
    }

    if (pendingVaccinations.length > 0) {
      const vaccRecipientsData = await client.query(
        api.whatsapp.getPetNotificationRecipients,
        {
          petId: params.petId as any,
          category: "vaccinations",
        }
      );
      const petName = vaccRecipientsData?.petName || "Pet";
      const vaccRecipients = vaccRecipientsData?.recipients || [];

      if (vaccRecipients.length > 0) {
        for (const vacc of pendingVaccinations) {
          const dueBr = formatBrDate(vacc.nextDueDate);
          let whenLabel = `hoje (${dueBr})`;
          if (vacc.milestone === "7d") {
            whenLabel = `em 7 dias (${dueBr})`;
          } else if (vacc.milestone === "1d") {
            whenLabel = `amanhã (${dueBr})`;
          } else if (vacc.milestone === "overdue") {
            whenLabel = `em atraso desde ${dueBr}`;
          }

          const detailLabel = vacc.veterinarian
            ? `Veterinário: ${vacc.veterinarian}. Agende o reforço e registre a aplicação no PetRec.`
            : "Agende o reforço e registre a aplicação no PetRec.";

          const fallbackText =
            `💉 *Lembrete de Vacina — ${petName}*\n\n` +
            `• *Reforço da vacina ${vacc.name}*\n` +
            `📅 Vencimento: *${whenLabel}*\n` +
            `🩺 ${detailLabel}`;

          const results = await Promise.all(
            vaccRecipients.map((recipient) =>
              reminderTemplateName
                ? sendMetaWhatsAppTemplateMessage({
                    to: recipient.phone,
                    templateName: reminderTemplateName,
                    languageCode: reminderTemplateLang,
                    bodyParameters: [
                      petName,
                      `Reforço da vacina ${vacc.name}`,
                      whenLabel,
                      detailLabel,
                    ],
                    apiToken,
                    phoneId,
                  })
                : sendMetaWhatsAppMessage({
                    to: recipient.phone,
                    text: fallbackText,
                    apiToken,
                    phoneId,
                  })
            )
          );

          if (results.some((r) => r.success)) {
            sentVaccinations.push({
              id: vacc.id as any,
              milestone: vacc.milestone,
            });
          }
        }
      }
    }

    if (sentAppointments.length > 0 || sentVaccinations.length > 0) {
      try {
        await client.mutation(api.health.markHealthRemindersSent, {
          appointments: sentAppointments,
          vaccinations: sentVaccinations,
        });
      } catch (markErr) {
        console.warn(
          "[WhatsAppNotifier] Falha ao marcar lembretes de saúde enviados:",
          markErr
        );
      }
    }

    return {
      appointmentsSent: sentAppointments.length,
      vaccinationsSent: sentVaccinations.length,
    };
  } catch (err) {
    console.warn("[WhatsAppNotifier] Aviso ao checar lembretes de saúde:", err);
    return { appointmentsSent: 0, vaccinationsSent: 0 };
  }
}
