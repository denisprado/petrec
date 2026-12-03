"use client";

import React, { useId } from "react";
import {
  Bell,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  QrCode,
  Send,
  Stethoscope,
  UserPlus,
} from "lucide-react";
import { AccessibleModal } from "@/components/ui/AccessibleModal";
import {
  getDefaultNotificationPreferences,
  NOTIFICATION_CATEGORIES,
  NotificationPreferences,
} from "@/lib/notificationPreferences";
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  InviteType,
  NOTIFICATION_CATEGORY_ICONS,
  TutorInvitation,
} from "@/components/tutores/tutoresConfig";

interface InviteMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  inviteType: InviteType;
  onChangeInviteType: (nextType: InviteType) => void;
  inviteName: string;
  onChangeInviteName: (value: string) => void;
  inviteEmail: string;
  onChangeInviteEmail: (value: string) => void;
  invitePhone: string;
  onChangeInvitePhone: (value: string) => void;
  inviteRole: string;
  onChangeInviteRole: (value: string) => void;
  inviteAccessDays: string;
  onChangeInviteAccessDays: (value: string) => void;
  inviteNotifPrefs: NotificationPreferences;
  onChangeInviteNotifPrefs: React.Dispatch<
    React.SetStateAction<NotificationPreferences>
  >;
  submitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
  createdInvite: TutorInvitation | null;
  lastInvitePhone: string;
  petName: string;
  appOrigin: string;
  onFinishCreated: () => void;
  onCopySuccess: (message: string) => void;
  onCopyError: (message: string) => void;
}

export function InviteMemberModal({
  isOpen,
  onClose,
  inviteType,
  onChangeInviteType,
  inviteName,
  onChangeInviteName,
  inviteEmail,
  onChangeInviteEmail,
  invitePhone,
  onChangeInvitePhone,
  inviteRole,
  onChangeInviteRole,
  inviteAccessDays,
  onChangeInviteAccessDays,
  inviteNotifPrefs,
  onChangeInviteNotifPrefs,
  submitting,
  onSubmit,
  createdInvite,
  lastInvitePhone,
  petName,
  appOrigin,
  onFinishCreated,
  onCopySuccess,
  onCopyError,
}: InviteMemberModalProps) {
  const idPrefix = useId();
  const nameId = `${idPrefix}-name`;
  const emailId = `${idPrefix}-email`;
  const phoneId = `${idPrefix}-phone`;
  const roleId = `${idPrefix}-role`;
  const accessDaysId = `${idPrefix}-access-days`;

  const handleCopy = async (text: string, successMessage: string) => {
    const copied = await copyTextToClipboard(text);
    if (copied) {
      onCopySuccess(successMessage);
    } else {
      onCopyError("Não foi possível copiar automaticamente. Copie o texto manualmente.");
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title="Conectar Novo Membro ou Profissional"
      subtitle={`Compartilhe o cuidado de ${petName} com segurança e controle de acesso.`}
      icon={<UserPlus aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-brand-50 text-brand-700"
      maxWidthClassName="max-w-lg"
      disableClose={submitting}
    >
      <div
        role="tablist"
        aria-label="Tipo de membro a convidar"
        className="flex bg-stone-100 p-1 rounded-xl gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={inviteType === "family"}
          disabled={submitting}
          onClick={() => onChangeInviteType("family")}
          className={`flex-1 min-h-[44px] py-2 px-3 text-xs font-bold rounded-lg transition cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
            inviteType === "family"
              ? "bg-white text-stone-900 shadow-sm"
              : "text-stone-700 hover:text-stone-900"
          }`}
        >
          Tutor Familiar / Cuidador
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={inviteType === "professional"}
          disabled={submitting}
          onClick={() => onChangeInviteType("professional")}
          className={`flex-1 min-h-[44px] py-2 px-3 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
            inviteType === "professional"
              ? "bg-indigo-700 text-white shadow-sm"
              : "text-stone-700 hover:text-stone-900"
          }`}
        >
          <Stethoscope aria-hidden="true" className="w-4 h-4 shrink-0" />
          <span>Profissional / Pet Sitter</span>
        </button>
      </div>

      {!createdInvite ? (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label
              htmlFor={nameId}
              className="text-xs font-bold text-stone-800 block mb-1.5"
            >
              {inviteType === "professional"
                ? "Nome do Profissional / Clínica"
                : "Nome do Convidado"}
            </label>
            <input
              id={nameId}
              type="text"
              disabled={submitting}
              placeholder={
                inviteType === "professional"
                  ? "ex: Dra. Camila Ramos"
                  : "ex: Ana Silva"
              }
              value={inviteName}
              onChange={(e) => onChangeInviteName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:bg-stone-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={emailId}
                className="text-xs font-bold text-stone-800 block mb-1.5"
              >
                {inviteType === "professional"
                  ? "E-mail do Profissional (opcional)"
                  : "E-mail do Convidado (opcional)"}
              </label>
              <input
                id={emailId}
                type="email"
                disabled={submitting}
                placeholder={
                  inviteType === "professional"
                    ? "ex: dra.camila@vet.com"
                    : "ex: ana@exemplo.com"
                }
                value={inviteEmail}
                onChange={(e) => onChangeInviteEmail(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:bg-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor={phoneId}
                className="text-xs font-bold text-stone-800 block mb-1.5"
              >
                WhatsApp com DDD (opcional)
              </label>
              <input
                id={phoneId}
                type="tel"
                disabled={submitting}
                placeholder="19999999999"
                value={invitePhone}
                onChange={(e) => onChangeInvitePhone(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:bg-stone-100"
              />
            </div>
          </div>

          <p className="text-xs text-stone-600 -mt-1 leading-relaxed">
            Você pode deixar e-mail e WhatsApp em branco se quiser apenas gerar o código e link do convite para enviar por onde preferir.
          </p>

          <div>
            <label
              htmlFor={roleId}
              className="text-xs font-bold text-stone-800 block mb-1.5"
            >
              Papel e Atribuições
            </label>
            {inviteType === "family" ? (
              <select
                id={roleId}
                disabled={submitting}
                value={inviteRole}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  onChangeInviteRole(nextRole);
                  onChangeInviteNotifPrefs(
                    getDefaultNotificationPreferences(nextRole)
                  );
                }}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:bg-stone-100"
              >
                <option value="co_owner">
                  Co-owner (Coproprietário - Aprova prescrições)
                </option>
                <option value="caregiver">
                  Caregiver (Cuidador - Registra rotinas)
                </option>
                <option value="viewer">Viewer (Somente Leitura)</option>
              </select>
            ) : (
              <select
                id={roleId}
                disabled={submitting}
                value={inviteRole}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  onChangeInviteRole(nextRole);
                  onChangeInviteNotifPrefs(
                    getDefaultNotificationPreferences(nextRole)
                  );
                }}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:bg-stone-100"
              >
                <option value="vet_limited">
                  Médico Veterinário (Emite prescrições e notas no prontuário)
                </option>
                <option value="clinic_admin">
                  Recepção / Clínica (Agenda consultas e exames)
                </option>
                <option value="caregiver_pro">
                  Pet Sitter / Adestrador (Relatório de passeios e cuidados)
                </option>
              </select>
            )}
          </div>

          {inviteType === "professional" && (
            <div>
              <label
                htmlFor={accessDaysId}
                className="text-xs font-bold text-stone-800 block mb-1.5"
              >
                Período de Validade do Acesso
              </label>
              <select
                id={accessDaysId}
                disabled={submitting}
                value={inviteAccessDays}
                onChange={(e) => onChangeInviteAccessDays(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:bg-stone-100"
              >
                <option value="7">
                  7 dias (Consulta ou Procedimento Pontual)
                </option>
                <option value="30">
                  30 dias (Tratamento ou Pós-operatório)
                </option>
                <option value="90">90 dias (Acompanhamento Trimestral)</option>
                <option value="unlimited">
                  Ilimitado (Veterinário da Família)
                </option>
              </select>
              <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                Após o período determinado, o profissional perde a visualização do histórico sem necessidade de cancelamento manual.
              </p>
            </div>
          )}

          <div className="bg-surface-warm rounded-xl border border-stone-200 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                <Bell
                  aria-hidden="true"
                  className="w-4 h-4 text-brand-700 shrink-0"
                />
                <span>Notificações no WhatsApp para este membro</span>
              </span>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  onChangeInviteNotifPrefs(
                    getDefaultNotificationPreferences(inviteRole)
                  )
                }
                className="min-h-[40px] px-2.5 py-1 text-xs font-bold text-indigo-700 hover:underline rounded-lg cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Restaurar padrão do papel
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              {inviteRole === "vet_limited"
                ? "Por padrão, veterinários recebem notas clínicas, vacinas, remédios e consultas, mas NÃO recebem avisos de compras ou mudanças de estoque."
                : "Selecione quais categorias de atividade este membro deve receber no WhatsApp."}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {NOTIFICATION_CATEGORIES.map((cat) => {
                const checked = inviteNotifPrefs[cat.key];
                const checkboxId = `${idPrefix}-notif-${cat.key}`;
                const IconComponent = NOTIFICATION_CATEGORY_ICONS[cat.key];

                return (
                  <label
                    key={cat.key}
                    htmlFor={checkboxId}
                    className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition focus-within:ring-2 focus-within:ring-brand-700 ${
                      checked
                        ? "bg-brand-50 border-brand-200 text-brand-900"
                        : "bg-white border-stone-200 text-stone-700 hover:bg-stone-50"
                    }`}
                  >
                    <input
                      id={checkboxId}
                      type="checkbox"
                      disabled={submitting}
                      checked={checked}
                      onChange={(e) =>
                        onChangeInviteNotifPrefs((prev) => ({
                          ...prev,
                          [cat.key]: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 rounded border-stone-300 text-brand-700 focus:ring-brand-700 shrink-0"
                    />
                    <IconComponent
                      aria-hidden="true"
                      className={`w-3.5 h-3.5 shrink-0 ${
                        checked ? "text-brand-700" : "text-stone-600"
                      }`}
                    />
                    <span className="truncate">{cat.shortLabel}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-200">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-xl transition shadow-sm flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1"
            >
              {submitting ? (
                <>
                  <Loader2
                    aria-hidden="true"
                    className="w-4 h-4 animate-spin motion-reduce:animate-none"
                  />
                  <span>Gerando convite...</span>
                </>
              ) : (
                <>
                  <Send aria-hidden="true" className="w-4 h-4" />
                  <span>Gerar Convite / Credenciamento</span>
                </>
              )}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4 py-1 text-center">
          <div className="w-12 h-12 bg-brand-100 text-brand-800 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 aria-hidden="true" className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-stone-900">
              Convite Pronto para Compartilhamento!
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              Apresente o QR Code no balcão da clínica ou envie o link seguro.
            </p>
          </div>

          <div className="bg-surface-warm p-4 rounded-2xl border border-stone-200 inline-block mx-auto">
            <div className="w-36 h-36 bg-white border-2 border-stone-900 rounded-xl p-2 mx-auto flex flex-col items-center justify-center">
              <QrCode aria-hidden="true" className="w-24 h-24 text-stone-900" />
              <span className="text-xs font-mono font-bold text-stone-700 uppercase tracking-wider tabular-nums mt-1">
                {createdInvite.token.substring(0, 10)}
              </span>
            </div>
          </div>

          <div className="bg-indigo-50 p-3 rounded-xl border border-indigo-200 flex items-center justify-between gap-2 text-left">
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase text-indigo-800">
                Código do Convite
              </div>
              <div className="text-base font-black font-mono text-indigo-950 tabular-nums">
                {createdInvite.token}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  createdInvite.token,
                  `Código ${createdInvite.token} copiado!`
                )
              }
              className="min-h-[44px] px-3 py-2 bg-white hover:bg-indigo-100 border border-indigo-300 rounded-xl text-xs font-bold text-indigo-900 flex items-center gap-1.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Copiar Código</span>
            </button>
          </div>

          <div className="bg-stone-100 p-3 rounded-xl text-xs font-mono text-stone-800 break-all select-all flex items-center justify-between gap-2 text-left">
            <span>{`${appOrigin}/convite/${createdInvite.token}`}</span>
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  `${appOrigin}/convite/${createdInvite.token}`,
                  "Link copiado para a área de transferência!"
                )
              }
              aria-label="Copiar link do convite"
              title="Copiar Link"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-stone-200 rounded-xl text-stone-700 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <Copy aria-hidden="true" className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                const inviteUrl = `${appOrigin}/convite/${createdInvite.token}`;
                const msg = `Oi! Convidei você para cuidar de *${petName}* comigo no PetRec! Aceite pelo link ${inviteUrl} ou use o código *${createdInvite.token}*.`;
                window.open(
                  buildWhatsAppUrl(lastInvitePhone, msg),
                  "_blank",
                  "noopener,noreferrer"
                );
              }}
              className="min-h-[44px] px-5 py-2.5 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 text-white rounded-xl inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1"
            >
              <MessageCircle aria-hidden="true" className="w-4 h-4" />
              <span>Enviar Convite pelo WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={onFinishCreated}
              className="min-h-[44px] px-6 py-2.5 text-xs sm:text-sm font-bold bg-stone-900 hover:bg-stone-800 text-white rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1"
            >
              Concluir
            </button>
          </div>
        </div>
      )}
    </AccessibleModal>
  );
}
