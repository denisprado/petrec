"use client";

import React from "react";
import { Bell, BellOff, SlidersHorizontal } from "lucide-react";
import {
  NOTIFICATION_CATEGORIES,
  NotificationCategory,
  resolveNotificationPreferences,
} from "@/lib/notificationPreferences";
import {
  NOTIFICATION_CATEGORY_ICONS,
  NotificationPreset,
  TutorMember,
} from "@/components/tutores/tutoresConfig";

interface MasterNotificationToggleProps {
  member: TutorMember;
  canEdit: boolean;
  isBusy: boolean;
  onToggle: (memberId: string, currentlyEnabled: boolean) => void;
  variant?: "compact" | "header";
}

export function MasterNotificationToggle({
  member,
  canEdit,
  isBusy,
  onToggle,
  variant = "compact",
}: MasterNotificationToggleProps) {
  const memberName = member.user?.name || "este membro";
  const isMasterOn = member.notifyWhatsApp !== false;

  if (!member.user?.whatsappPhoneNumber && variant === "compact") {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-full bg-stone-100 text-stone-700 border border-stone-200 text-xs font-medium">
        Sem WhatsApp cadastrado
      </span>
    );
  }

  const baseButtonClasses =
    "inline-flex items-center gap-1.5 rounded-xl border text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1 disabled:opacity-60";

  const stateClasses =
    variant === "header"
      ? isMasterOn
        ? "min-h-[44px] px-3.5 py-2 bg-brand-700 text-white border-brand-700 hover:bg-brand-800 cursor-pointer"
        : "min-h-[44px] px-3.5 py-2 bg-stone-100 text-stone-800 border-stone-300 hover:bg-stone-200 cursor-pointer"
      : isMasterOn
      ? `min-h-[40px] px-3 py-1.5 rounded-full bg-brand-50 text-brand-900 border-brand-200 ${
          canEdit ? "hover:bg-brand-100 cursor-pointer" : "opacity-80 cursor-default"
        }`
      : `min-h-[40px] px-3 py-1.5 rounded-full bg-stone-100 text-stone-700 border-stone-300 ${
          canEdit ? "hover:bg-stone-200 cursor-pointer" : "opacity-80 cursor-default"
        }`;

  return (
    <button
      type="button"
      disabled={!canEdit || isBusy}
      aria-pressed={isMasterOn}
      aria-label={`Notificações no WhatsApp para ${memberName}: ${
        isMasterOn ? "Ativas" : "Silenciadas"
      }`}
      onClick={() => onToggle(member.id, isMasterOn)}
      title={
        variant === "header"
          ? "Ativar ou silenciar notificações pelo WhatsApp"
          : "Ativar ou silenciar notificações pelo WhatsApp quando outro tutor registrar algo"
      }
      className={`${baseButtonClasses} ${stateClasses}`}
    >
      {isMasterOn ? (
        <>
          <Bell
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 ${
              variant === "header" ? "text-white" : "text-brand-700"
            }`}
          />
          <span>
            {variant === "header"
              ? "Recebimento Geral: Ativo"
              : "Alertas WhatsApp: Ativos"}
          </span>
        </>
      ) : (
        <>
          <BellOff
            aria-hidden="true"
            className="w-4 h-4 shrink-0 text-stone-700"
          />
          <span>
            {variant === "header"
              ? "Tudo Silenciado"
              : "Alertas WhatsApp: Silenciados"}
          </span>
        </>
      )}
    </button>
  );
}

interface MemberNotificationChipsProps {
  member: TutorMember;
  canEdit: boolean;
  isBusy: boolean;
  onToggleCategory: (
    member: TutorMember,
    category: NotificationCategory,
    nextValue: boolean
  ) => void;
  onApplyPreset: (member: TutorMember, preset: NotificationPreset) => void;
}

export function MemberNotificationChips({
  member,
  canEdit,
  isBusy,
  onToggleCategory,
  onApplyPreset,
}: MemberNotificationChipsProps) {
  const prefs = resolveNotificationPreferences(
    member.role,
    member.notificationPreferences
  );
  const isMasterOff = member.notifyWhatsApp === false;
  const memberName = member.user?.name || "este membro";

  return (
    <div className="mt-3 pt-3 border-t border-stone-200/80 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-stone-700 flex flex-wrap items-center gap-1.5">
          <SlidersHorizontal
            aria-hidden="true"
            className="w-3.5 h-3.5 text-brand-700 shrink-0"
          />
          <span>Tipos de notificação no WhatsApp:</span>
          {isMasterOff && (
            <span className="text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-md">
              Geral silenciado
            </span>
          )}
        </span>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onApplyPreset(member, "all")}
              aria-label={`Ativar todas as notificações para ${memberName}`}
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-brand-100 text-stone-800 hover:text-brand-900 text-xs font-semibold transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Todas
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onApplyPreset(member, "clinical")}
              aria-label={`Aplicar perfil clínico de notificações para ${memberName}`}
              title="Notas clínicas, vacinas, remédios e consultas (sem compras/estoque)"
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-indigo-100 text-stone-800 hover:text-indigo-900 text-xs font-semibold transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Padrão Clínico
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onApplyPreset(member, "none")}
              aria-label={`Desativar todas as notificações para ${memberName}`}
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-rose-100 text-stone-800 hover:text-rose-900 text-xs font-semibold transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Nenhuma
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {NOTIFICATION_CATEGORIES.map((cat) => {
          const active = prefs[cat.key];
          const IconComponent = NOTIFICATION_CATEGORY_ICONS[cat.key];

          return (
            <button
              key={cat.key}
              type="button"
              disabled={!canEdit || isBusy}
              aria-pressed={active}
              aria-label={`${cat.label} para ${memberName}: ${
                active ? "Ativo" : "Desativado"
              }`}
              onClick={() => onToggleCategory(member, cat.key, !active)}
              title={cat.description}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60 ${
                active && !isMasterOff
                  ? "bg-brand-50 text-brand-900 border-brand-200 hover:bg-brand-100"
                  : active && isMasterOff
                  ? "bg-stone-100 text-stone-700 border-stone-200"
                  : "bg-surface-warm text-stone-600 border-stone-200 hover:bg-stone-100"
              } ${canEdit ? "cursor-pointer" : "cursor-default"}`}
            >
              <IconComponent
                aria-hidden="true"
                className={`w-3.5 h-3.5 shrink-0 ${
                  active && !isMasterOff ? "text-brand-700" : "text-stone-600"
                }`}
              />
              <span className={!active ? "line-through" : undefined}>
                {cat.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface SelfNotificationPreferencesSectionProps {
  selfMember: TutorMember;
  petName: string;
  isBusy: boolean;
  onToggleMaster: (memberId: string, currentlyEnabled: boolean) => void;
  onToggleCategory: (
    member: TutorMember,
    category: NotificationCategory,
    nextValue: boolean
  ) => void;
}

export function SelfNotificationPreferencesSection({
  selfMember,
  petName,
  isBusy,
  onToggleMaster,
  onToggleCategory,
}: SelfNotificationPreferencesSectionProps) {
  const selfPrefs = resolveNotificationPreferences(
    selfMember.role,
    selfMember.notificationPreferences
  );
  const selfMasterOn = selfMember.notifyWhatsApp !== false;

  return (
    <section
      aria-labelledby="self-notif-heading"
      className="bg-white rounded-2xl border border-brand-200 p-4 sm:p-5 shadow-sm space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-100 text-brand-800 flex items-center justify-center shrink-0">
            <Bell aria-hidden="true" className="w-5 h-5" />
          </div>
          <div>
            <h2
              id="self-notif-heading"
              className="text-base font-bold text-stone-900"
            >
              Minhas Preferências de Notificação em {petName}
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">
              {selfMember.user?.whatsappPhoneNumber
                ? `Escolha quais avisos de outros tutores você deseja receber no WhatsApp (${selfMember.user.whatsappPhoneNumber}).`
                : "Configure quais categorias deseja receber assim que conectar seu WhatsApp na aba WhatsApp."}
            </p>
          </div>
        </div>

        <MasterNotificationToggle
          member={selfMember}
          canEdit={true}
          isBusy={isBusy}
          onToggle={onToggleMaster}
          variant="header"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {NOTIFICATION_CATEGORIES.map((cat) => {
          const active = selfPrefs[cat.key];
          const IconComponent = NOTIFICATION_CATEGORY_ICONS[cat.key];

          return (
            <button
              key={cat.key}
              type="button"
              disabled={isBusy}
              aria-pressed={active}
              aria-label={`${cat.label}: ${active ? "Ativo" : "Desativado"}`}
              onClick={() => onToggleCategory(selfMember, cat.key, !active)}
              className={`min-h-[44px] p-3.5 rounded-xl border text-left transition flex items-start justify-between gap-2.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                active && selfMasterOn
                  ? "bg-brand-50/70 border-brand-200 hover:bg-brand-100/70"
                  : active
                  ? "bg-surface-warm border-stone-200 hover:bg-stone-100"
                  : "bg-surface-warm/60 border-stone-200 hover:bg-stone-100"
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                  <IconComponent
                    aria-hidden="true"
                    className={`w-4 h-4 shrink-0 ${
                      active && selfMasterOn ? "text-brand-700" : "text-stone-600"
                    }`}
                  />
                  <span>{cat.label}</span>
                </div>
                <p className="text-xs text-stone-600 mt-1 leading-snug">
                  {cat.description}
                </p>
              </div>
              <span
                className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  active
                    ? "bg-brand-100 text-brand-900 border-brand-200"
                    : "bg-stone-200 text-stone-800 border-stone-300"
                }`}
              >
                {active ? "Ativo" : "Off"}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
