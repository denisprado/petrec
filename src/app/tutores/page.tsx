"use client";

import React, { useId, useState, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Share2,
  Shield,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { format } from "date-fns";
import {
  getDefaultNotificationPreferences,
  NotificationCategory,
  NotificationPreferences,
} from "@/lib/notificationPreferences";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FeedbackToast, useFeedbackToast } from "@/components/ui/FeedbackToast";
import { InviteMemberModal } from "@/components/tutores/InviteMemberModal";
import {
  FamilyMemberCard,
  ProfessionalMemberCard,
} from "@/components/tutores/MemberCards";
import { SelfNotificationPreferencesSection } from "@/components/tutores/NotificationPreferencesSection";
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  getPetShareCode,
  InviteType,
  isProfessionalRole,
  NotificationPreset,
  ROLE_BADGE,
  TutorInvitation,
  TutorMember,
  TutorPetInfo,
} from "@/components/tutores/tutoresConfig";

export default function TutoresPage() {
  const {
    activePetId,
    setActivePetId,
    pets,
    currentUser,
    refreshTrigger,
    triggerRefresh,
    permissions,
  } = useApp();

  const { toast, showSuccess, showError, clearToast } = useFeedbackToast();

  const [members, setMembers] = useState<TutorMember[]>([]);
  const [invitations, setInvitations] = useState<TutorInvitation[]>([]);
  const [petInfo, setPetInfo] = useState<TutorPetInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modal Convite
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteType, setInviteType] = useState<InviteType>("family");
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteRole, setInviteRole] = useState("caregiver");
  const [inviteAccessDays, setInviteAccessDays] = useState<string>("30");
  const [inviteNotifPrefs, setInviteNotifPrefs] =
    useState<NotificationPreferences>(() =>
      getDefaultNotificationPreferences("caregiver")
    );
  const [submittingInvite, setSubmittingInvite] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<TutorInvitation | null>(
    null
  );
  const [lastInvitePhone, setLastInvitePhone] = useState("");

  // Ações assíncronas e proteções contra duplo clique
  const [savingNotifMemberId, setSavingNotifMemberId] = useState<string | null>(
    null
  );
  const [memberToRevoke, setMemberToRevoke] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [revokingMember, setRevokingMember] = useState(false);
  const [cancelingInviteId, setCancelingInviteId] = useState<string | null>(
    null
  );

  // Vincular a outro pet por código/ID e convite geral de conta
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [accountInvitePhone, setAccountInvitePhone] = useState("");

  const formIdPrefix = useId();
  const joinCodeInputId = `${formIdPrefix}-join-code`;
  const accountInvitePhoneId = `${formIdPrefix}-account-phone`;

  const getAppOrigin = () =>
    typeof window !== "undefined" ? window.location.origin : "https://petrec.app";

  useEffect(() => {
    let isCancelled = false;

    async function loadMembers() {
      const petIdToFetch = activePetId || pets[0]?.id;
      if (!petIdToFetch) {
        setLoading(false);
        setLoadError(null);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(`/api/tutores?petId=${petIdToFetch}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!isCancelled) {
            setLoadError(
              data?.error ||
                "Não foi possível carregar os tutores e profissionais."
            );
          }
          return;
        }

        if (!isCancelled) {
          setMembers(data.members || []);
          setInvitations(data.invitations || []);
          setPetInfo(data.pet || null);
          if (!activePetId && petIdToFetch) {
            setActivePetId(petIdToFetch);
          }
        }
      } catch (err) {
        console.error("Erro ao carregar tutores:", err);
        if (!isCancelled) {
          setLoadError(
            "Falha de conexão ao carregar tutores e equipe médica. Tente novamente."
          );
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadMembers();

    return () => {
      isCancelled = true;
    };
  }, [activePetId, pets, refreshTrigger, setActivePetId]);

  const handleCopy = async (text: string, successMessage: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      showSuccess(successMessage);
    } else {
      showError("Não foi possível copiar para a área de transferência.");
    }
  };

  const openInviteModalFor = (type: InviteType) => {
    const defaultRole = type === "professional" ? "vet_limited" : "caregiver";
    setCreatedInvite(null);
    setLastInvitePhone("");
    setInviteType(type);
    setInviteRole(defaultRole);
    setInviteNotifPrefs(getDefaultNotificationPreferences(defaultRole));
    setShowInviteModal(true);
  };

  const handleChangeInviteType = (nextType: InviteType) => {
    const nextRole = nextType === "professional" ? "vet_limited" : "caregiver";
    setInviteType(nextType);
    setInviteRole(nextRole);
    setInviteNotifPrefs(getDefaultNotificationPreferences(nextRole));
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joiningByCode || !joinCodeInput.trim() || !currentUser?.id) return;

    setJoiningByCode(true);
    setJoinError(null);
    try {
      const res = await fetch("/api/tutores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join_by_code",
          userId: currentUser.id,
          code: joinCodeInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setJoinError(json.error || "Código ou ID do pet não encontrado.");
        return;
      }
      if (json.pet?.id) {
        setActivePetId(json.pet.id);
      }
      showSuccess(`Você foi vinculado(a) ao pet ${json.pet?.name || ""}!`);
      setJoinCodeInput("");
      triggerRefresh();
    } catch {
      setJoinError("Falha de conexão ao vincular ao pet.");
    } finally {
      setJoiningByCode(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingInvite) return;

    const targetPetId = activePetId || pets[0]?.id;
    if (!targetPetId) {
      showError("Selecione ou cadastre um pet primeiro.");
      return;
    }

    const finalRole =
      inviteType === "family"
        ? inviteRole
        : inviteRole.startsWith("vet") ||
          inviteRole.startsWith("clinic") ||
          inviteRole.startsWith("caregiver_pro")
        ? inviteRole
        : "vet_limited";

    const finalAccessDays =
      inviteType === "professional" && inviteAccessDays !== "unlimited"
        ? parseInt(inviteAccessDays, 10)
        : null;

    setSubmittingInvite(true);
    try {
      const res = await fetch("/api/tutores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          petId: targetPetId,
          invitedEmail: inviteEmail.trim() || undefined,
          invitedPhone: invitePhone.trim() || undefined,
          invitedName: inviteName.trim() || undefined,
          invitedById: currentUser.id,
          role: finalRole,
          accessDays: finalAccessDays,
          canPrescribe: finalRole === "vet_limited",
          notificationPreferences: inviteNotifPrefs,
        }),
      });

      const json = await res.json();
      if (res.ok) {
        const targetLabel =
          inviteName.trim() ||
          inviteEmail.trim() ||
          invitePhone.trim() ||
          json.invitation?.token;
        showSuccess(`Convite criado (${targetLabel})!`);
        setLastInvitePhone(invitePhone.trim());
        setCreatedInvite(json.invitation);
        setInviteName("");
        setInviteEmail("");
        setInvitePhone("");
        triggerRefresh();
      } else {
        showError(json.error || "Erro ao convidar tutor ou profissional.");
      }
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao enviar convite.");
    } finally {
      setSubmittingInvite(false);
    }
  };

  const confirmRevokeMember = async () => {
    if (!memberToRevoke || revokingMember) return;

    const targetPetId = activePetId || pets[0]?.id || "";
    setRevokingMember(true);
    try {
      const res = await fetch(
        `/api/tutores?petId=${targetPetId}&memberId=${memberToRevoke.id}&userId=${currentUser.id}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (res.ok) {
        showSuccess(`Acesso de ${memberToRevoke.name} revogado com sucesso.`);
        setMemberToRevoke(null);
        triggerRefresh();
      } else {
        showError(json.error || "Erro ao revogar acesso.");
      }
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao revogar acesso.");
    } finally {
      setRevokingMember(false);
    }
  };

  const handleToggleNotifications = async (
    memberId: string,
    currentlyEnabled: boolean
  ) => {
    if (savingNotifMemberId) return;
    setSavingNotifMemberId(memberId);
    try {
      const nextValue = !currentlyEnabled;
      const res = await fetch("/api/tutores", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId,
          notifyWhatsApp: nextValue,
          actorUserId: currentUser?.id,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setMembers((prev) =>
          prev.map((m) =>
            m.id === memberId
              ? {
                  ...m,
                  notifyWhatsApp: nextValue,
                  ...(json.notificationPreferences
                    ? { notificationPreferences: json.notificationPreferences }
                    : {}),
                }
              : m
          )
        );
        showSuccess(
          nextValue
            ? "Alertas no WhatsApp ativados para este membro!"
            : "Alertas no WhatsApp silenciados para este membro."
        );
        triggerRefresh();
      } else {
        showError(json.error || "Erro ao alterar preferência de notificação.");
      }
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao alterar preferência de notificação.");
    } finally {
      setSavingNotifMemberId(null);
    }
  };

  const handleUpdateNotificationCategory = async (
    member: TutorMember,
    category: NotificationCategory,
    nextValue: boolean
  ) => {
    if (savingNotifMemberId) return;
    setSavingNotifMemberId(member.id);
    try {
      const res = await fetch("/api/tutores", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: member.id,
          categoryUpdates: { [category]: nextValue },
          actorUserId: currentUser?.id,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setMembers((prev) =>
          prev.map((m) =>
            m.id === member.id
              ? {
                  ...m,
                  notifyWhatsApp: json.notifyWhatsApp,
                  notificationPreferences: json.notificationPreferences,
                }
              : m
          )
        );
        showSuccess("Preferências de notificação atualizadas!");
        triggerRefresh();
      } else {
        showError(json.error || "Erro ao atualizar categoria de notificação.");
      }
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao atualizar categoria de notificação.");
    } finally {
      setSavingNotifMemberId(null);
    }
  };

  const handleApplyNotificationPreset = async (
    member: TutorMember,
    preset: NotificationPreset
  ) => {
    if (savingNotifMemberId) return;
    setSavingNotifMemberId(member.id);
    try {
      const nextPrefs: NotificationPreferences =
        preset === "all"
          ? {
              stock: true,
              medications: true,
              feeding: true,
              vaccinations: true,
              notes: true,
              appointments: true,
            }
          : preset === "none"
          ? {
              stock: false,
              medications: false,
              feeding: false,
              vaccinations: false,
              notes: false,
              appointments: false,
            }
          : member.role === "clinic_admin" || member.role === "caregiver_pro"
          ? getDefaultNotificationPreferences(member.role)
          : getDefaultNotificationPreferences("vet_limited");

      const res = await fetch("/api/tutores", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: member.id,
          notifyWhatsApp: preset !== "none",
          notificationPreferences: nextPrefs,
          actorUserId: currentUser?.id,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setMembers((prev) =>
          prev.map((m) =>
            m.id === member.id
              ? {
                  ...m,
                  notifyWhatsApp: json.notifyWhatsApp,
                  notificationPreferences: json.notificationPreferences,
                }
              : m
          )
        );
        showSuccess("Perfil de notificações aplicado!");
        triggerRefresh();
      } else {
        showError(json.error || "Erro ao aplicar perfil de notificações.");
      }
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao aplicar perfil de notificações.");
    } finally {
      setSavingNotifMemberId(null);
    }
  };

  const handleCancelInvitation = async (invitationId: string) => {
    if (cancelingInviteId) return;
    const targetPetId = activePetId || pets[0]?.id || "";
    setCancelingInviteId(invitationId);
    try {
      const res = await fetch(
        `/api/tutores?petId=${targetPetId}&invitationId=${invitationId}`,
        { method: "DELETE" }
      );
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        showSuccess("Convite cancelado.");
        triggerRefresh();
      } else {
        showError(json?.error || "Não foi possível cancelar o convite.");
      }
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao cancelar convite.");
    } finally {
      setCancelingInviteId(null);
    }
  };

  const familyMembers = members.filter((m) => !isProfessionalRole(m.role));
  const proMembers = members.filter((m) => isProfessionalRole(m.role));
  const selfMember = members.find((m) => m.user?.id === currentUser?.id);
  const currentPetId = activePetId || pets[0]?.id || "";
  const petDisplayName = petInfo?.name || "seu pet";
  const petShareCode = currentPetId
    ? getPetShareCode(petInfo, currentPetId)
    : "";

  return (
    <div className="max-w-6xl mx-auto px-4 py-4 sm:py-6 space-y-6">
      <FeedbackToast toast={toast} onDismiss={clearToast} />

      <ConfirmDialog
        isOpen={Boolean(memberToRevoke)}
        title="Revogar acesso ao pet"
        description={
          memberToRevoke
            ? `Deseja revogar o acesso de ${memberToRevoke.name}? Essa pessoa deixará de visualizar os dados e receber alertas deste pet.`
            : ""
        }
        confirmLabel="Revogar acesso"
        cancelLabel="Cancelar"
        variant="danger"
        loading={revokingMember}
        onConfirm={confirmRevokeMember}
        onCancel={() => {
          if (!revokingMember) setMemberToRevoke(null);
        }}
      />

      {/* Header */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-stone-900 tracking-tight flex items-center gap-2.5">
            <Users
              aria-hidden="true"
              className="w-7 h-7 text-brand-700 shrink-0"
            />
            <span>Compartilhamento, Tutores &amp; Equipe Médica</span>
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Gerencie os tutores da família, profissionais de saúde e quem recebe cada tipo de notificação no WhatsApp.
          </p>
        </div>

        {permissions.canManageMembers && Boolean(currentPetId) && (
          <button
            type="button"
            onClick={() => openInviteModalFor("family")}
            className="min-h-[44px] px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-sm flex items-center gap-2 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1"
          >
            <UserPlus aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span>Convidar para Este Pet</span>
          </button>
        )}
      </header>

      {/* Banner de erro de carregamento inicial */}
      {loadError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              aria-hidden="true"
              className="w-5 h-5 text-rose-700 shrink-0 mt-0.5"
            />
            <div>
              <p className="text-sm font-bold">
                Não foi possível carregar os dados da equipe
              </p>
              <p className="text-xs text-rose-800 mt-0.5">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={triggerRefresh}
            className="min-h-[44px] px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-1"
          >
            <RefreshCw aria-hidden="true" className="w-4 h-4" />
            <span>Tentar novamente</span>
          </button>
        </div>
      )}

      {/* Três Fluxos Rápidos */}
      <section
        aria-label="Ações rápidas de compartilhamento e vínculo"
        className="grid grid-cols-1 lg:grid-cols-3 gap-4"
      >
        {/* 1. Código e ID do Pet Atual */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-100 text-brand-800 flex items-center justify-center shrink-0">
                <QrCode aria-hidden="true" className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-stone-900">
                  Código &amp; ID deste Pet
                </h2>
                <p className="text-xs text-stone-600">
                  Quem já tem conta pode entrar usando o código ou ID de{" "}
                  <strong>{petDisplayName}</strong>.
                </p>
              </div>
            </div>

            {currentPetId ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2 bg-surface-warm px-3 py-2 rounded-xl border border-stone-200">
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase text-stone-600">
                      Código Curto do Pet
                    </div>
                    <div className="text-sm font-black font-mono text-brand-800 tabular-nums">
                      {petShareCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        petShareCode,
                        `Código ${petShareCode} copiado!`
                      )
                    }
                    aria-label={`Copiar código curto ${petShareCode}`}
                    className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-stone-100 border border-stone-300 rounded-xl text-xs font-bold text-stone-800 flex items-center gap-1.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 bg-surface-warm px-3 py-2 rounded-xl border border-stone-200">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold uppercase text-stone-600">
                      ID Completo do Pet
                    </div>
                    <div className="text-xs font-mono text-stone-700 truncate tabular-nums">
                      {currentPetId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(currentPetId, "ID do pet copiado!")
                    }
                    aria-label="Copiar ID completo do pet"
                    className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-stone-100 border border-stone-300 rounded-xl text-xs font-bold text-stone-800 flex items-center gap-1.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>ID</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-stone-600 pt-1">
                Cadastre ou vincule um pet para gerar o código compartilhável.
              </p>
            )}
          </div>

          {currentPetId && (
            <button
              type="button"
              onClick={() => {
                const link = `${getAppOrigin()}/convite/${encodeURIComponent(
                  petShareCode
                )}`;
                const msg = `Oi! Você pode acompanhar ${petDisplayName} comigo no PetRec! Acesse ${link} ou use o código *${petShareCode}* (ID: ${currentPetId}).`;
                window.open(
                  `https://wa.me/?text=${encodeURIComponent(msg)}`,
                  "_blank",
                  "noopener,noreferrer"
                );
              }}
              className="w-full min-h-[44px] py-2.5 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1"
            >
              <MessageCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>Enviar Código pelo WhatsApp</span>
            </button>
          )}
        </div>

        {/* 2. Vincular-se a outro Pet por Código ou ID */}
        <div className="bg-white rounded-2xl border border-indigo-200 p-4 sm:p-5 shadow-sm space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center shrink-0">
                <KeyRound aria-hidden="true" className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-stone-900">
                  Vincular-me a Outro Pet
                </h2>
                <p className="text-xs text-stone-600">
                  Cole um código de convite (<strong>CONV-...</strong>), código do pet (<strong>PET-...</strong>) ou ID.
                </p>
              </div>
            </div>

            <form onSubmit={handleJoinByCode} className="space-y-2.5 pt-1">
              <label htmlFor={joinCodeInputId} className="sr-only">
                Código de convite, código do pet ou ID
              </label>
              <input
                id={joinCodeInputId}
                type="text"
                required
                disabled={joiningByCode}
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="Ex: CONV-7K9M2P, PET-8A2C4F ou ID"
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-mono text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:bg-stone-100 tabular-nums"
              />
              {joinError && (
                <p role="alert" className="text-xs font-semibold text-rose-700">
                  {joinError}
                </p>
              )}
              <button
                type="submit"
                disabled={joiningByCode}
                className="w-full min-h-[44px] py-2.5 px-4 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1"
              >
                {joiningByCode ? (
                  <>
                    <Loader2
                      aria-hidden="true"
                      className="w-4 h-4 animate-spin motion-reduce:animate-none"
                    />
                    <span>Vinculando...</span>
                  </>
                ) : (
                  <span>Vincular ao Pet Agora</span>
                )}
              </button>
            </form>
          </div>

          <p className="text-xs text-stone-600">
            Você também pode enviar o código direto no WhatsApp do PetRec!
          </p>
        </div>

        {/* 3. Convidar Alguém para Criar Conta no PetRec */}
        <div className="bg-gradient-to-br from-brand-50 to-surface-warm rounded-2xl border border-brand-200 p-4 sm:p-5 shadow-sm space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-700 text-white flex items-center justify-center shrink-0">
                <Share2 aria-hidden="true" className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-stone-900">
                  Convidar para Criar Conta
                </h2>
                <p className="text-xs text-stone-700">
                  Indique o PetRec para outro tutor criar uma conta gratuita.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor={accountInvitePhoneId} className="sr-only">
                WhatsApp do amigo com DDD (opcional)
              </label>
              <input
                id={accountInvitePhoneId}
                type="tel"
                value={accountInvitePhone}
                onChange={(e) => setAccountInvitePhone(e.target.value)}
                placeholder="WhatsApp do amigo com DDD (opcional)"
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-brand-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => {
                const link = `${getAppOrigin()}/convite/conta?de=${encodeURIComponent(
                  currentUser?.name || "Tutor"
                )}`;
                handleCopy(link, "Link de convite para cadastro copiado!");
              }}
              className="flex-1 min-h-[44px] py-2 px-3 bg-white hover:bg-brand-100/70 text-brand-900 border border-brand-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <Copy
                aria-hidden="true"
                className="w-3.5 h-3.5 text-brand-700 shrink-0"
              />
              <span>Copiar Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const link = `${getAppOrigin()}/convite/conta?de=${encodeURIComponent(
                  currentUser?.name || "Tutor"
                )}`;
                const msg = `Oi! Estou usando o PetRec para controlar a ração, remédios e saúde dos pets até pelo WhatsApp. Crie sua conta grátis aqui: ${link}`;
                window.open(
                  buildWhatsAppUrl(accountInvitePhone, msg),
                  "_blank",
                  "noopener,noreferrer"
                );
              }}
              className="flex-1 min-h-[44px] py-2 px-3 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1"
            >
              <MessageCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>
      </section>

      {/* Estado de Carregamento Inicial */}
      {loading && members.length === 0 && (
        <div
          role="status"
          aria-live="polite"
          className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm flex items-center justify-center gap-3 text-sm font-semibold text-stone-700"
        >
          <Loader2
            aria-hidden="true"
            className="w-5 h-5 text-brand-700 animate-spin motion-reduce:animate-none"
          />
          <span>Carregando tutores, equipe médica e preferências...</span>
        </div>
      )}

      {/* Minhas Preferências de Notificação neste Pet */}
      {selfMember && Boolean(currentPetId) && (
        <SelfNotificationPreferencesSection
          selfMember={selfMember}
          petName={petInfo?.name || "este Pet"}
          isBusy={savingNotifMemberId === selfMember.id}
          onToggleMaster={handleToggleNotifications}
          onToggleCategory={handleUpdateNotificationCategory}
        />
      )}

      {/* Seção 1: Equipe Médica & Profissionais Credenciados */}
      <section
        aria-labelledby="pro-members-heading"
        className="bg-white rounded-2xl border border-indigo-200/80 p-4 sm:p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2.5">
            <Stethoscope
              aria-hidden="true"
              className="w-5 h-5 text-indigo-700 shrink-0"
            />
            <div>
              <h2
                id="pro-members-heading"
                className="text-base font-bold text-stone-900 tabular-nums"
              >
                Equipe Médica &amp; Profissionais Credenciados ({proMembers.length})
              </h2>
              <p className="text-xs text-stone-600 mt-0.5">
                Veterinários, clínicas e cuidadores com permissão clínica contextual e privacidade financeira garantida.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-indigo-900 bg-indigo-50 px-3 py-2 rounded-xl border border-indigo-200">
            <Lock
              aria-hidden="true"
              className="w-4 h-4 text-indigo-700 shrink-0"
            />
            <span>
              Privacidade: dados financeiros e compras da família são blindados
            </span>
          </div>
        </div>

        {proMembers.length === 0 ? (
          <div className="p-6 text-center bg-surface-warm rounded-xl border border-dashed border-stone-300 space-y-3">
            <Stethoscope
              aria-hidden="true"
              className="w-8 h-8 text-stone-600 mx-auto"
            />
            <p className="text-xs text-stone-600">
              Nenhum médico veterinário ou profissional credenciado para este pet ainda.
            </p>
            {permissions.canManageMembers && Boolean(currentPetId) && (
              <button
                type="button"
                onClick={() => openInviteModalFor("professional")}
                className="min-h-[44px] px-4 py-2 text-xs text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <Plus aria-hidden="true" className="w-4 h-4" />
                <span>Conectar Médico Veterinário agora</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {proMembers.map((member) => (
              <ProfessionalMemberCard
                key={member.id}
                member={member}
                currentUserId={currentUser?.id}
                canManageMembers={permissions.canManageMembers}
                isBusy={savingNotifMemberId === member.id}
                onToggleMasterNotif={handleToggleNotifications}
                onToggleCategory={handleUpdateNotificationCategory}
                onApplyPreset={handleApplyNotificationPreset}
                onRequestRevoke={(id, name) => setMemberToRevoke({ id, name })}
              />
            ))}
          </div>
        )}
      </section>

      {/* Seção 2: Tutores Familiares Ativos */}
      <section
        aria-labelledby="family-members-heading"
        className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4"
      >
        <h2
          id="family-members-heading"
          className="text-base font-bold text-stone-900 tabular-nums"
        >
          Tutores &amp; Cuidadores Familiares ({familyMembers.length})
        </h2>

        {familyMembers.length === 0 ? (
          <p className="text-xs text-stone-600 py-2">
            Nenhum tutor familiar vinculado a este pet ainda.
          </p>
        ) : (
          <div className="divide-y divide-stone-200">
            {familyMembers.map((member) => (
              <FamilyMemberCard
                key={member.id}
                member={member}
                currentUserId={currentUser?.id}
                canManageMembers={permissions.canManageMembers}
                isBusy={savingNotifMemberId === member.id}
                onToggleMasterNotif={handleToggleNotifications}
                onToggleCategory={handleUpdateNotificationCategory}
                onApplyPreset={handleApplyNotificationPreset}
                onRequestRevoke={(id, name) => setMemberToRevoke({ id, name })}
              />
            ))}
          </div>
        )}
      </section>

      {/* Convites Pendentes */}
      {invitations.length > 0 && (
        <section
          aria-labelledby="invitations-heading"
          className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-3"
        >
          <h2
            id="invitations-heading"
            className="text-base font-bold text-stone-900 flex items-center gap-2"
          >
            <Mail
              aria-hidden="true"
              className="w-5 h-5 text-indigo-700 shrink-0"
            />
            <span>Convites Enviados</span>
          </h2>
          <div className="divide-y divide-stone-200">
            {invitations.map((inv) => {
              const isCanceling = cancelingInviteId === inv.id;
              return (
                <div
                  key={inv.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-stone-900 text-sm">
                        {inv.invitedEmail ||
                          inv.invitedPhone ||
                          inv.invitedName ||
                          "Convite por Link / Código"}
                      </span>
                      <span className="font-mono text-xs font-bold bg-indigo-50 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded-md tabular-nums">
                        {inv.token}
                      </span>
                    </div>
                    <div className="text-stone-600 text-xs tabular-nums">
                      Papel proposto:{" "}
                      <strong className="text-stone-800">
                        {ROLE_BADGE[inv.role]?.label || inv.role}
                      </strong>
                      {inv.accessDays ? (
                        <span> • Validade de {inv.accessDays} dias</span>
                      ) : null}{" "}
                      • Enviado em {format(new Date(inv.createdAt), "dd/MM/yyyy")}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!inv.acceptedAt && (
                      <button
                        type="button"
                        onClick={() => {
                          const link = `${getAppOrigin()}/convite/${encodeURIComponent(
                            inv.token
                          )}`;
                          handleCopy(
                            link,
                            `Link do convite ${inv.token} copiado!`
                          );
                        }}
                        aria-label={`Copiar link do convite ${inv.token}`}
                        title="Copiar link do convite"
                        className="min-h-[40px] px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                      >
                        <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                        <span>Link</span>
                      </button>
                    )}

                    <span
                      className={`text-xs px-3 py-1 rounded-full font-bold inline-flex items-center gap-1 ${
                        inv.acceptedAt
                          ? "bg-brand-100 text-brand-900 border border-brand-200"
                          : "bg-amber-100 text-amber-950 border border-amber-200"
                      }`}
                    >
                      {inv.acceptedAt ? (
                        <>
                          <CheckCircle2
                            aria-hidden="true"
                            className="w-3.5 h-3.5"
                          />
                          <span>Aceito</span>
                        </>
                      ) : (
                        <span>Pendente</span>
                      )}
                    </span>

                    {!inv.acceptedAt && permissions.canManageMembers && (
                      <button
                        type="button"
                        disabled={isCanceling}
                        onClick={() => handleCancelInvitation(inv.id)}
                        aria-label={`Cancelar convite ${inv.token}`}
                        title="Cancelar Convite"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                      >
                        {isCanceling ? (
                          <Loader2
                            aria-hidden="true"
                            className="w-4 h-4 animate-spin motion-reduce:animate-none"
                          />
                        ) : (
                          <Trash2 aria-hidden="true" className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Matriz de Papéis e Permissões (RBAC) */}
      <section
        aria-labelledby="rbac-heading"
        className="bg-stone-900 text-stone-100 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
      >
        <h2
          id="rbac-heading"
          className="font-bold text-sm text-white flex items-center gap-2"
        >
          <Shield
            aria-hidden="true"
            className="w-4 h-4 text-brand-500 shrink-0"
          />
          <span>
            Matriz de Papéis e Permissões Expandida (RBAC + Saúde)
          </span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-3 bg-white/5 rounded-xl border border-white/10">
            <span className="font-bold text-purple-200 block mb-1">Owner</span>
            <p className="text-stone-200 text-xs leading-relaxed">
              Proprietário principal. Controle total do pet, tutores e regras de estoque.
            </p>
          </div>
          <div className="p-3 bg-white/5 rounded-xl border border-white/10">
            <span className="font-bold text-sky-200 block mb-1">Co-owner</span>
            <p className="text-stone-200 text-xs leading-relaxed">
              Coproprietário. Aprova prescrições, cadastra medicamentos e compras.
            </p>
          </div>
          <div className="p-3 bg-white/5 rounded-xl border border-white/10">
            <span className="font-bold text-amber-200 block mb-1">
              Caregiver
            </span>
            <p className="text-stone-200 text-xs leading-relaxed">
              Cuidador familiar. Administra doses, registra alimentação e rotinas diárias.
            </p>
          </div>
          <div className="p-3 bg-white/5 rounded-xl border border-white/10">
            <span className="font-bold text-indigo-200 block mb-1">
              Vet Limited
            </span>
            <p className="text-stone-200 text-xs leading-relaxed">
              Médico Veterinário. Prescreve receitas, emite notas clínicas. Finanças blindadas.
            </p>
          </div>
          <div className="p-3 bg-white/5 rounded-xl border border-white/10">
            <span className="font-bold text-teal-200 block mb-1">
              Clínica Admin
            </span>
            <p className="text-stone-200 text-xs leading-relaxed">
              Recepção médica. Gerencia agendamentos, contatos e retornos.
            </p>
          </div>
          <div className="p-3 bg-white/5 rounded-xl border border-white/10">
            <span className="font-bold text-brand-100 block mb-1">
              Caregiver Pro
            </span>
            <p className="text-stone-200 text-xs leading-relaxed">
              Pet Sitter / Adestrador. Registra passeios, incidentes e relatórios de hospedagem.
            </p>
          </div>
        </div>
      </section>

      <InviteMemberModal
        isOpen={showInviteModal}
        onClose={() => {
          if (!submittingInvite) {
            setShowInviteModal(false);
            setCreatedInvite(null);
            setLastInvitePhone("");
          }
        }}
        inviteType={inviteType}
        onChangeInviteType={handleChangeInviteType}
        inviteName={inviteName}
        onChangeInviteName={setInviteName}
        inviteEmail={inviteEmail}
        onChangeInviteEmail={setInviteEmail}
        invitePhone={invitePhone}
        onChangeInvitePhone={setInvitePhone}
        inviteRole={inviteRole}
        onChangeInviteRole={setInviteRole}
        inviteAccessDays={inviteAccessDays}
        onChangeInviteAccessDays={setInviteAccessDays}
        inviteNotifPrefs={inviteNotifPrefs}
        onChangeInviteNotifPrefs={setInviteNotifPrefs}
        submitting={submittingInvite}
        onSubmit={handleSendInvite}
        createdInvite={createdInvite}
        lastInvitePhone={lastInvitePhone}
        petName={petInfo?.name || "meu pet"}
        appOrigin={getAppOrigin()}
        onFinishCreated={() => {
          setShowInviteModal(false);
          setCreatedInvite(null);
          setLastInvitePhone("");
        }}
        onCopySuccess={showSuccess}
        onCopyError={showError}
      />
    </div>
  );
}
