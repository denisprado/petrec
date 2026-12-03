"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit2,
  Plus,
  RefreshCw,
  Settings,
  ShoppingCart,
  Sparkles,
  Square,
  Utensils,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { StockForecastBadge } from "@/components/StockForecastBadge";
import { PetModal } from "@/components/PetModal";
import { LandingPage } from "@/components/LandingPage";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import { DashboardOnboarding } from "@/components/dashboard/DashboardOnboarding";
import {
  FeedingExceptionModal,
  SkipMedicationModal,
} from "@/components/dashboard/ExceptionModals";
import { formatSafeDate } from "@/lib/dateUtils";

interface FeedbackToast {
  type: "success" | "error";
  text: string;
}

function safeFormat(dateVal: any, formatPattern: string, options?: any): string {
  return formatSafeDate(dateVal, formatPattern, options);
}

function formatScheduledTime(dateVal: any): string {
  if (!dateVal) return "--:--";
  const match = String(dateVal).match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  return safeFormat(dateVal, "HH:mm") || "--:--";
}

export default function DashboardPage() {
  const {
    currentUser,
    activePetId,
    setActivePetId,
    pets,
    refreshTrigger,
    triggerRefresh,
    permissions,
    isAuthenticated,
    isAuthLoading,
    showLandingPage,
    openAuthModal,
  } = useApp();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [feedbackToast, setFeedbackToast] = useState<FeedbackToast | null>(null);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);

  const [showNewPetModal, setShowNewPetModal] = useState(false);
  const [showEditPetModal, setShowEditPetModal] = useState(false);

  const [feedingExceptionModalOpen, setFeedingExceptionModalOpen] = useState(false);
  const [selectedRacaoForException, setSelectedRacaoForException] = useState<any>(null);

  const [skipMedModalOpen, setSkipMedModalOpen] = useState(false);
  const [selectedAdmToSkip, setSelectedAdmToSkip] = useState<any>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = useCallback((type: "success" | "error", text: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setFeedbackToast({ type, text });
    toastTimerRef.current = setTimeout(() => {
      setFeedbackToast(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const firstName = currentUser?.name?.trim().split(/\s+/)[0] || "Tutor";

  // Carregar dados agregados do dashboard apenas quando autenticado
  useEffect(() => {
    let isCancelled = false;

    async function loadDashboard() {
      if (!isAuthenticated || !currentUser?.id) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const queryParams = new URLSearchParams();
        queryParams.set("userId", currentUser.id);
        if (activePetId) queryParams.set("petId", activePetId);

        const res = await fetch(`/api/dashboard?${queryParams.toString()}`);
        if (!res.ok) {
          const json = await res.json().catch(() => null);
          if (!isCancelled) {
            setLoadError(
              json?.error || "Não foi possível carregar os dados do painel agora."
            );
          }
          return;
        }

        const json = await res.json();
        if (!isCancelled) {
          setData(json);
          if (!activePetId && json.activePet?.id) {
            setActivePetId(json.activePet.id);
          }
        }
      } catch {
        if (!isCancelled) {
          setLoadError("Falha de conexão ao carregar o painel. Tente novamente.");
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      isCancelled = true;
    };
  }, [activePetId, currentUser?.id, isAuthenticated, refreshTrigger, setActivePetId]);

  // Ação de administrar ou pular medicamento hoje
  const handleAdminister = async (
    administrationId: string,
    status: "administered" | "skipped",
    notes?: string
  ): Promise<string | null> => {
    if (!currentUser?.id) return "Sessão expirada. Entre novamente para continuar.";
    setBusyActionKey(administrationId);
    try {
      const res = await fetch("/api/medications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          administrationId,
          status,
          notes,
          userId: currentUser.id,
        }),
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        const errText =
          json?.error || "Não foi possível atualizar a dose do medicamento.";
        showFeedback("error", errText);
        return errText;
      }

      showFeedback(
        "success",
        status === "administered"
          ? `Medicamento registrado por ${firstName}.`
          : "Dose marcada como pulada. Estoque de comprimidos preservado."
      );
      triggerRefresh();
      return null;
    } catch {
      const errText = "Falha de conexão ao atualizar a dose do medicamento.";
      showFeedback("error", errText);
      return errText;
    } finally {
      setBusyActionKey(null);
    }
  };

  // Alternar Modo de Rotina (Manual vs Por Exceção)
  const handleToggleRoutineMode = async (
    newMode: "manual" | "automatic_by_exception"
  ) => {
    if (!currentUser?.id || !activePetId || busyActionKey === "routine_mode") return;
    setBusyActionKey("routine_mode");
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_routine_mode",
          petId: activePetId,
          routineMode: newMode,
          userId: currentUser.id,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showFeedback(
          "error",
          json?.error || "Não foi possível alterar o modo de rotina."
        );
        return;
      }

      showFeedback(
        "success",
        newMode === "automatic_by_exception"
          ? "Modo por Exceção ativado: rações e remédios seguem a rotina automaticamente."
          : "Modo Manual ativado: o estoque será reduzido apenas quando você registrar."
      );
      triggerRefresh();
    } catch {
      showFeedback("error", "Falha de conexão ao alterar o modo de rotina.");
    } finally {
      setBusyActionKey(null);
    }
  };

  // Registrar Exceção de Alimentação (não comeu / jejum)
  const handleFeedingExceptionSubmit = async (
    grams: number,
    reason: string
  ): Promise<string | null> => {
    if (!selectedRacaoForException || !currentUser?.id) {
      return "Selecione uma ração válida para registrar a exceção.";
    }
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "feeding_exception",
          inventoryItemId:
            selectedRacaoForException.id || selectedRacaoForException._id,
          quantityNotConsumed: grams,
          reason,
          userId: currentUser.id,
          petId: activePetId,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        return json?.error || "Não foi possível registrar a exceção de alimentação.";
      }

      showFeedback(
        "success",
        `Exceção registrada: +${grams}g de ${selectedRacaoForException.name} mantidos no estoque (${reason}).`
      );
      setFeedingExceptionModalOpen(false);
      setSelectedRacaoForException(null);
      triggerRefresh();
      return null;
    } catch {
      return "Falha de conexão ao registrar a exceção de alimentação.";
    }
  };

  // Confirmar Pulo de Dose com Motivo
  const handleConfirmSkipMed = async (reason: string): Promise<string | null> => {
    if (!selectedAdmToSkip) {
      return "Dose selecionada não encontrada.";
    }
    const err = await handleAdminister(selectedAdmToSkip.id, "skipped", reason);
    if (!err) {
      setSkipMedModalOpen(false);
      setSelectedAdmToSkip(null);
    }
    return err;
  };

  // Registrar consumo rápido de ração
  const handleQuickMeal = async (itemId: string, grams: number) => {
    if (!currentUser?.id) return;
    const actionKey = `meal_${itemId}_${grams}`;
    setBusyActionKey(actionKey);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inventoryItemId: itemId,
          type: "consumption",
          quantity: grams,
          userId: currentUser.id,
          petId: activePetId,
          notes: "Refeição diária registrada via dashboard",
        }),
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        showFeedback(
          "error",
          json?.error || "Não foi possível registrar a refeição no estoque."
        );
        return;
      }

      showFeedback("success", `Refeição (${grams}g) registrada por ${firstName}.`);
      triggerRefresh();
    } catch {
      showFeedback("error", "Falha de conexão ao registrar a refeição.");
    } finally {
      setBusyActionKey(null);
    }
  };

  if (isAuthLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="max-w-6xl mx-auto px-4 py-16 text-center"
      >
        <div
          aria-hidden="true"
          className="inline-block animate-spin motion-reduce:animate-none rounded-full h-8 w-8 border-2 border-stone-200 border-b-brand-700 mb-3"
        />
        <p className="text-stone-700 font-medium text-sm">Verificando sessão...</p>
      </div>
    );
  }

  if (!isAuthenticated || showLandingPage) {
    return <LandingPage />;
  }

  if (loading && !data) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="max-w-6xl mx-auto px-4 py-12 text-center"
      >
        <div
          aria-hidden="true"
          className="inline-block animate-spin motion-reduce:animate-none rounded-full h-8 w-8 border-2 border-stone-200 border-b-brand-700 mb-3"
        />
        <p className="text-stone-700 font-medium text-sm">
          Carregando painel de cuidados...
        </p>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div
          role="alert"
          className="bg-white rounded-3xl border border-rose-200 p-6 text-center space-y-4 shadow-sm"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
            <AlertTriangle aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-stone-900">
              Não foi possível carregar o painel
            </h1>
            <p className="text-sm text-stone-700">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={() => triggerRefresh()}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-brand-700 hover:bg-brand-800 text-white text-sm font-bold rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <RefreshCw aria-hidden="true" className="w-4 h-4" />
            <span>Tentar novamente</span>
          </button>
        </div>
      </div>
    );
  }

  const activePet = data?.activePet;

  const toastBanner = feedbackToast ? (
    <div
      role={feedbackToast.type === "error" ? "alert" : "status"}
      aria-live={feedbackToast.type === "error" ? "assertive" : "polite"}
      className={`fixed top-16 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-md z-50 px-4 py-3 rounded-2xl shadow-lg text-sm font-semibold flex items-start justify-between gap-3 ${
        feedbackToast.type === "error"
          ? "bg-rose-800 text-white"
          : "bg-brand-800 text-white"
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {feedbackToast.type === "error" ? (
          <AlertTriangle aria-hidden="true" className="w-5 h-5 shrink-0 mt-0.5" />
        ) : (
          <CheckCircle2 aria-hidden="true" className="w-5 h-5 shrink-0 mt-0.5" />
        )}
        <span className="leading-snug">{feedbackToast.text}</span>
      </div>
      <button
        type="button"
        onClick={() => setFeedbackToast(null)}
        aria-label="Fechar aviso"
        className="min-h-[32px] min-w-[32px] -mr-1 -mt-0.5 flex items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <X aria-hidden="true" className="w-4 h-4" />
      </button>
    </div>
  ) : null;

  // Estado amigável de boas-vindas e onboarding quando nenhum pet está cadastrado ainda
  if (!loading && (!activePet || (data?.pets && data.pets.length === 0))) {
    return (
      <>
        {toastBanner}
        <DashboardOnboarding
          currentUser={currentUser}
          onPetLinkedOrCreated={(petId) => {
            if (petId) {
              setActivePetId(petId);
            }
            triggerRefresh();
          }}
          onNotifySuccess={(msg) => showFeedback("success", msg)}
          onOpenProfile={() => openAuthModal("profile")}
        />
      </>
    );
  }

  const criticalStock = data?.attention?.criticalStock || [];
  const administrations = data?.today?.administrations || [];
  const upcomingVaccines = data?.attention?.upcomingVaccines || [];
  const pendingPrescriptions = data?.attention?.pendingPrescriptions || [];
  const shoppingPending = data?.purchases?.pendingList || [];
  const recentActivities = data?.recentActivities || [];

  return (
    <div className="max-w-6xl mx-auto px-4 py-5 sm:py-7 space-y-6">
      {toastBanner}

      {loadError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-rose-900"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle aria-hidden="true" className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => triggerRefresh()}
            className="min-h-[36px] px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Multi-Pet Quick Status Header Bar */}
      <section className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/90 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-600">
            Meus pets — visão geral
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowNewPetModal(true)}
              className="min-h-[40px] px-2.5 py-1.5 text-xs text-brand-800 hover:text-brand-900 hover:bg-brand-50 rounded-xl font-bold inline-flex items-center gap-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <Plus aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Novo pet</span>
            </button>
            <span className="text-xs text-stone-600 hidden sm:inline">
              Logado como:{" "}
              <strong className="font-semibold text-stone-900">
                {currentUser?.name || firstName}
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {pets.map((p) => {
            const isSelected = p.id === activePet?.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setActivePetId(p.id);
                  triggerRefresh();
                }}
                className={`min-h-[60px] flex items-center gap-3 p-3 rounded-xl border text-left transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 ${
                  isSelected
                    ? "border-brand-700 bg-brand-50/70 shadow-sm ring-2 ring-brand-700/15"
                    : "border-stone-200 bg-surface-warm/70 hover:bg-stone-100/80"
                }`}
              >
                <div className="relative shrink-0">
                  <UserAvatar
                    src={p.photo}
                    name={p.name}
                    size="md"
                    ringClassName="ring-2 ring-white"
                  />
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${
                      p.statusColor === "red"
                        ? "bg-rose-600"
                        : p.statusColor === "yellow"
                        ? "bg-pet-amber"
                        : "bg-pet-emerald"
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-stone-900 truncate">
                    {p.name}
                  </div>
                  <div className="text-xs font-medium text-stone-600 truncate">
                    {p.statusText}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Pet Hero Card */}
      {activePet && (
        <section className="bg-gradient-to-r from-brand-900 to-brand-800 rounded-2xl p-4 sm:p-6 text-white shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {activePet.photo ? (
                <img
                  src={activePet.photo}
                  alt={activePet.name}
                  width={80}
                  height={80}
                  decoding="async"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover ring-4 ring-white/20 shadow-md shrink-0"
                />
              ) : (
                <UserAvatar
                  name={activePet.name}
                  size="lg"
                  ringClassName="ring-4 ring-white/20"
                />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight truncate">
                    {activePet.name}
                  </h1>
                  <span className="text-xs bg-white/15 px-2.5 py-1 rounded-full font-semibold backdrop-blur-sm">
                    {activePet.species} · {activePet.breed || "Sem raça definida"}
                  </span>
                </div>
                <p className="text-brand-100 text-xs sm:text-sm mt-1 tabular-nums">
                  Peso atual:{" "}
                  <strong className="font-semibold text-white">
                    {activePet.weight ? `${activePet.weight} kg` : "Não informado"}
                  </strong>{" "}
                  · Tutores ativos:{" "}
                  <strong className="font-semibold text-white">
                    {activePet.members ? activePet.members.length : 1}
                  </strong>
                </p>
              </div>
            </div>

            {/* Tutores associados & Ações de Configuração */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busyActionKey === "routine_mode"}
                onClick={() =>
                  handleToggleRoutineMode(
                    activePet.routineMode === "automatic_by_exception"
                      ? "manual"
                      : "automatic_by_exception"
                  )
                }
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition motion-reduce:transition-none border backdrop-blur-sm flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-900 ${
                  activePet.routineMode === "automatic_by_exception"
                    ? "bg-brand-700/80 hover:bg-brand-700 border-brand-500/50 text-white"
                    : "bg-white/15 hover:bg-white/25 border-white/25 text-white"
                }`}
                title="Alternar entre Modo por Exceção (Automático) e Modo Manual"
              >
                <Sparkles aria-hidden="true" className="w-3.5 h-3.5 text-brand-100" />
                <span>
                  {activePet.routineMode === "automatic_by_exception"
                    ? "Rotina: Por Exceção"
                    : "Rotina: Manual"}
                </span>
              </button>

              <div className="min-h-[44px] flex items-center gap-2 bg-black/20 backdrop-blur-sm px-3 py-1.5 rounded-xl border border-white/15">
                <span className="text-xs text-brand-100 font-medium">Equipe:</span>
                <div className="flex -space-x-1.5">
                  {activePet.members
                    ?.filter((m: any) => m && m.user)
                    .map((m: any) => (
                      <UserAvatar
                        key={m.id || m._id}
                        src={m.user?.avatar}
                        name={m.user?.name || "Tutor"}
                        title={`${m.user?.name || "Tutor"} (${m.role || "Tutor"})`}
                        size="sm"
                        ringClassName="ring-2 ring-brand-900"
                      />
                    ))}
                </div>
              </div>

              {permissions.canEditPet && (
                <button
                  type="button"
                  onClick={() => setShowEditPetModal(true)}
                  className="min-h-[44px] px-3.5 py-2 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold transition motion-reduce:transition-none backdrop-blur-sm border border-white/25 flex items-center gap-1.5 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-900"
                  title="Editar informações cadastrais do pet"
                >
                  <Settings aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Editar pet</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Banner Informativo do Modo por Exceção */}
      {activePet?.routineMode === "automatic_by_exception" && (
        <div className="bg-brand-50 border border-brand-700/20 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-brand-950 shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-brand-700 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Sparkles aria-hidden="true" className="w-4 h-4" />
            </div>
            <p className="leading-relaxed">
              <strong className="font-bold text-brand-900">
                Modo por Exceção ativo:
              </strong>{" "}
              <span className="text-brand-900">
                rações e medicamentos são considerados consumidos regularmente
                conforme o cronograma. Você só precisa registrar quando{" "}
                <strong>NÃO</strong> tiver dado algo (jejum ou dose pulada).
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={busyActionKey === "routine_mode"}
            onClick={() => handleToggleRoutineMode("manual")}
            className="min-h-[40px] px-2.5 py-1.5 text-xs font-bold text-brand-800 hover:text-brand-950 underline shrink-0 self-start sm:self-center transition cursor-pointer disabled:opacity-60 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            Mudar para manual
          </button>
        </div>
      )}

      {/* SEÇÃO PRINCIPAL DE ATENÇÃO IMEDIATA (O que exige ação) */}
      {(criticalStock.length > 0 ||
        upcomingVaccines.length > 0 ||
        pendingPrescriptions.length > 0) && (
        <section className="bg-rose-50/80 border border-rose-300 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-950 font-bold text-base sm:text-lg">
              <AlertTriangle
                aria-hidden="true"
                className="w-5 h-5 text-rose-700 shrink-0"
              />
              <h2>Atenção imediata — ação necessária hoje</h2>
            </div>
            <span className="text-xs font-bold bg-rose-200 text-rose-950 px-3 py-1 rounded-full tabular-nums">
              {criticalStock.length +
                upcomingVaccines.length +
                pendingPrescriptions.length}{" "}
              pendência(s)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Itens de Estoque Crítico */}
            {criticalStock.map((item: any) => (
              <div
                key={item.id}
                className="bg-white rounded-xl p-4 border border-rose-200 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-bold text-stone-900 text-sm">
                      {item.name}
                    </span>
                    <StockForecastBadge
                      status={item.forecast.status}
                      overdueDays={item.forecast.overdueDays}
                    />
                  </div>
                  <p className="text-xs text-stone-700 tabular-nums">
                    Estoque disponível:{" "}
                    <strong className="text-rose-800">
                      {item.currentQuantity} {item.unit}
                    </strong>{" "}
                    (Consumo: {item.dailyConsumption} {item.unit}/dia)
                  </p>
                  <p className="text-xs text-rose-800 font-medium">
                    {item.forecast.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-200/80 text-xs">
                  <span className="text-stone-600 font-medium tabular-nums">
                    Comprar até:{" "}
                    <strong className="text-rose-800">
                      {item.forecast.comprarAteLabel}
                    </strong>
                  </span>
                  <Link
                    href="/compras"
                    className="min-h-[40px] inline-flex items-center gap-1.5 bg-rose-700 hover:bg-rose-800 text-white px-3.5 py-2 rounded-xl font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2"
                  >
                    <ShoppingCart aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Comprar</span>
                  </Link>
                </div>
              </div>
            ))}

            {/* Vacinas Próximas */}
            {upcomingVaccines.map((vac: any) => (
              <div
                key={vac.id}
                className="bg-white rounded-xl p-4 border border-amber-200 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-bold text-stone-900 text-sm">
                      Vacina: {vac.name}
                    </span>
                    <span className="bg-amber-100 text-amber-950 border border-amber-300 text-xs px-2.5 py-0.5 rounded-full font-bold tabular-nums">
                      {vac.daysUntil <= 0
                        ? "Vencida!"
                        : `Vence em ${vac.daysUntil} dias`}
                    </span>
                  </div>
                  <p className="text-xs text-stone-700">
                    Veterinário / Clínica: {vac.veterinarian || "A confirmar"}
                  </p>
                  <p className="text-xs text-stone-600 italic">
                    *Protocolo sujeito à confirmação do médico veterinário.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-200/80 text-xs">
                  <span className="text-stone-600 tabular-nums">
                    Reforço previsto:{" "}
                    <strong className="text-stone-900">
                      {safeFormat(vac.nextDueDate, "dd/MM/yyyy") ||
                        "Não informado"}
                    </strong>
                  </span>
                  <Link
                    href="/saude"
                    className="min-h-[40px] inline-flex items-center text-amber-900 hover:underline font-bold px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"
                  >
                    Ver detalhes →
                  </Link>
                </div>
              </div>
            ))}

            {/* Prescrições Médicas Aguardando Validação */}
            {pendingPrescriptions.map((med: any) => (
              <div
                key={med.id}
                className="bg-white rounded-xl p-4 border border-sky-200 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-bold text-stone-900 text-sm">
                      Prescrição: {med.name}
                    </span>
                    <span className="bg-amber-100 text-amber-950 border border-amber-300 text-xs px-2.5 py-0.5 rounded-full font-bold">
                      Aguardando tutor
                    </span>
                  </div>
                  <p className="text-xs text-stone-700">
                    Posologia:{" "}
                    <strong className="text-stone-900">
                      {med.dosage || "Conforme receita"}
                    </strong>{" "}
                    ({med.instructions || "Uso veterinário"})
                  </p>
                  <p className="text-xs text-sky-900 font-semibold">
                    Sugerido por:{" "}
                    {med.prescribedBy?.name ||
                      med.veterinarian ||
                      "Médico Veterinário"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-200/80 text-xs">
                  <span className="text-stone-600 font-medium">
                    Requer aprovação do tutor
                  </span>
                  <Link
                    href="/saude"
                    className="min-h-[40px] inline-flex items-center bg-brand-800 hover:bg-brand-900 text-white px-3.5 py-2 rounded-xl font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-800 focus-visible:ring-offset-2"
                  >
                    Revisar no prontuário →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Grid Principal: HOJE (Medicamentos & Refeições) + ESTOQUE & PREVISÕES */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna Esquerda/Centro (2 cols): HOJE & MEDICAMENTOS */}
        <div className="lg:col-span-2 space-y-6">
          {/* Seção HOJE: Medicamentos do Dia */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/90 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Clock aria-hidden="true" className="w-5 h-5 text-brand-700 shrink-0" />
                <h2 className="text-lg font-bold text-stone-900">
                  Hoje — Medicamentos e Rotina
                </h2>
              </div>
              <span className="text-xs text-stone-600 font-medium">
                {format(new Date(), "EEEE, dd 'de' MMMM", { locale: ptBR })}
              </span>
            </div>

            {administrations.length === 0 ? (
              <p className="text-sm text-stone-600 py-3">
                Nenhum medicamento agendado para hoje.
              </p>
            ) : (
              <div className="space-y-3">
                {administrations.map((adm: any) => {
                  const timeStr = formatScheduledTime(adm.scheduledAt);
                  const isDone = adm.status === "administered";
                  const isSkipped = adm.status === "skipped";
                  const isRoutineAuto =
                    Boolean(adm.notes?.includes("Rotina regular")) ||
                    adm.administeredAt === adm.scheduledAt;
                  const isBusy = busyActionKey === adm.id;

                  return (
                    <div
                      key={adm.id}
                      className={`p-3.5 rounded-xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isDone
                          ? "bg-brand-50/50 border-brand-700/20"
                          : isSkipped
                          ? "bg-stone-100 border-stone-200"
                          : "bg-white border-amber-300 shadow-sm"
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <div
                          className={`min-w-[54px] text-center px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums shrink-0 ${
                            isDone
                              ? "bg-brand-700 text-white"
                              : isSkipped
                              ? "bg-stone-200 text-stone-800"
                              : "bg-amber-100 text-amber-950 border border-amber-300"
                          }`}
                        >
                          {timeStr}
                        </div>

                        <div className="min-w-0">
                          <div className="font-bold text-stone-900 text-sm">
                            {adm.medication?.name || "Medicamento"}
                            {adm.medication?.dosage ? (
                              <span className="ml-1.5 text-xs font-semibold text-stone-600">
                                ({adm.medication.dosage})
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-stone-600">
                            Dose: {adm.quantity} {adm.medication?.unit || "dose"}
                            {adm.notes && ` · ${adm.notes}`}
                          </div>

                          {/* Quem administrou (Auditoria Compartilhada) */}
                          {isDone && (
                            <div className="text-xs font-semibold text-brand-800 flex items-center gap-1.5 mt-1 tabular-nums">
                              <CheckCircle2
                                aria-hidden="true"
                                className="w-3.5 h-3.5 shrink-0"
                              />
                              <span>
                                Administrado por {adm.administeredBy?.name || "Tutor"}{" "}
                                às{" "}
                                {isRoutineAuto
                                  ? formatScheduledTime(adm.scheduledAt)
                                  : safeFormat(
                                      adm.administeredAt || adm.scheduledAt,
                                      "HH:mm"
                                    ) || "--:--"}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Botões de Ação para o Tutor Logado */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isSkipped && (
                          <span className="text-xs text-stone-700 font-semibold px-2.5 py-1 bg-stone-200/70 rounded-lg">
                            Dose pulada (exceção)
                          </span>
                        )}

                        {isDone && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-brand-900 font-bold px-2.5 py-1 bg-brand-100 rounded-lg inline-flex items-center gap-1">
                              <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
                              <span>
                                {adm.notes?.includes("Rotina regular")
                                  ? "Rotina em dia"
                                  : "Administrado"}
                              </span>
                            </span>
                            {activePet?.routineMode === "automatic_by_exception" &&
                              permissions.canAdministerMedications && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setSelectedAdmToSkip(adm);
                                    setSkipMedModalOpen(true);
                                  }}
                                  className="min-h-[40px] px-3 py-1.5 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-800 border border-rose-200 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                                  title="Registrar que não deu esta dose (estorna comprimido ao estoque)"
                                >
                                  <X aria-hidden="true" className="w-3.5 h-3.5" />
                                  <span>Não dei / Pular</span>
                                </button>
                              )}
                          </div>
                        )}

                        {!isDone &&
                          !isSkipped &&
                          permissions.canAdministerMedications && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAdminister(adm.id, "administered")}
                                className="min-h-[40px] px-3.5 py-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition shadow-sm inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                                title="Marcar administrado"
                              >
                                <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
                                <span>{isBusy ? "Salvando..." : "Administrar"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setSelectedAdmToSkip(adm);
                                  setSkipMedModalOpen(true);
                                }}
                                className="min-h-[40px] px-3 py-1.5 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-800 border border-rose-200 rounded-xl text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                                title="Pular dose (registrar exceção)"
                              >
                                Pular
                              </button>
                            </>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Ações Rápidas de Alimentação & Consumo */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/90 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Utensils aria-hidden="true" className="w-5 h-5 text-brand-700 shrink-0" />
                <h2 className="text-base font-bold text-stone-900">
                  {activePet?.routineMode === "automatic_by_exception"
                    ? "Alimentação — rotina regular automática"
                    : "Alimentação rápida — consumo real"}
                </h2>
              </div>
              <Link
                href="/estoque"
                className="min-h-[36px] inline-flex items-center text-xs text-brand-800 hover:underline font-bold rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Ver estoque detalhado →
              </Link>
            </div>

            <p className="text-xs text-stone-600 mb-4 leading-relaxed">
              {activePet?.routineMode === "automatic_by_exception"
                ? "Neste modo, o consumo de ração é deduzido automaticamente a cada dia decorrido. Você não precisa registrar refeições diárias — apenas avise abaixo quando não tiver dado comida (jejum ou sobras no pote)."
                : "Ao registrar uma refeição manualmente, o estoque de ração diminui na hora e a previsão de término é recalculada."}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data?.inventory
                ?.filter((it: any) => it.category === "racao")
                .map((racao: any) => (
                  <div
                    key={racao.id}
                    className="p-3.5 bg-surface-warm rounded-xl border border-stone-200 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-xs text-stone-900 line-clamp-1">
                          {racao.name}
                        </div>
                        <Link
                          href="/estoque"
                          aria-label={`Editar ${racao.name} no estoque`}
                          title="Gerenciar / Editar no Estoque"
                          className="min-h-[36px] min-w-[36px] -mt-1.5 -mr-1.5 inline-flex items-center justify-center text-stone-600 hover:text-brand-800 hover:bg-stone-200/60 rounded-lg transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                        >
                          <Edit2 aria-hidden="true" className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                      <div className="text-xs text-stone-600 mt-1 tabular-nums space-y-0.5">
                        <div>
                          Estoque atual:{" "}
                          <strong className="text-stone-900">
                            {(racao.currentQuantity / 1000).toFixed(1)} kg
                          </strong>
                        </div>
                        {racao.dailyConsumption > 0 && (
                          <div className="text-stone-600">
                            Consumo previsto: {racao.dailyConsumption}g/dia
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      {activePet?.routineMode === "automatic_by_exception" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRacaoForException(racao);
                            setFeedingExceptionModalOpen(true);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"
                        >
                          <AlertTriangle
                            aria-hidden="true"
                            className="w-3.5 h-3.5 text-amber-800 shrink-0"
                          />
                          <span>Registrar exceção (jejum/sobra)</span>
                        </button>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyActionKey === `meal_${racao.id}_200`}
                            onClick={() => handleQuickMeal(racao.id, 200)}
                            className="flex-1 min-h-[44px] py-2 bg-white hover:bg-brand-50 disabled:opacity-60 border border-brand-700/30 text-brand-900 font-bold text-xs rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                          >
                            + 200g
                          </button>
                          <button
                            type="button"
                            disabled={busyActionKey === `meal_${racao.id}_400`}
                            onClick={() => handleQuickMeal(racao.id, 400)}
                            className="flex-1 min-h-[44px] py-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white font-bold text-xs rounded-xl transition shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                          >
                            + 400g (dia)
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </section>

          {/* Histórico Compartilhado de Atividades Recentes */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/90 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Activity aria-hidden="true" className="w-5 h-5 text-brand-700 shrink-0" />
                <h2 className="text-base font-bold text-stone-900">
                  Histórico de atividades — quem fez o quê
                </h2>
              </div>
              <span className="text-xs text-stone-600 font-medium">
                Registro compartilhado
              </span>
            </div>

            {recentActivities.length === 0 ? (
              <p className="text-xs text-stone-600 py-2">
                Nenhuma atividade recente registrada para este pet.
              </p>
            ) : (
              <div className="divide-y divide-stone-100">
                {recentActivities.slice(0, 5).map((log: any) => (
                  <div
                    key={log.id || log._id}
                    className="py-3 flex items-start gap-3 text-xs"
                  >
                    <UserAvatar
                      src={log.user?.avatar}
                      name={log.user?.name || "Tutor"}
                      size="sm"
                      lazy
                    />
                    <div className="flex-1 min-w-0">
                      <span className="font-bold text-stone-900">
                        {log.user?.name || "Tutor"}:{" "}
                      </span>
                      <span className="text-stone-700">{log.action}</span>
                      <div className="text-xs text-stone-600 mt-0.5 tabular-nums">
                        {safeFormat(log.timestamp, "dd/MM/yyyy 'às' HH:mm", {
                          locale: ptBR,
                        }) || "Data não registrada"}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Coluna Direita (1 col): PREVISÃO DE COMPRAS & ESTOQUE */}
        <div className="space-y-6">
          {/* Card Previsão de Estoque do Pet Ativo */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/90 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <ShoppingCart
                  aria-hidden="true"
                  className="w-5 h-5 text-amber-800 shrink-0"
                />
                <h2 className="text-base font-bold text-stone-900">
                  Previsão de compras
                </h2>
              </div>
              <Link
                href="/estoque"
                className="min-h-[36px] inline-flex items-center text-xs text-brand-800 font-bold hover:underline rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Gerenciar
              </Link>
            </div>

            <div className="space-y-3">
              {data?.inventory?.map((item: any) => {
                const fc = item.forecast;
                const safeWindowDays = Math.max(
                  1,
                  (Number(item.purchaseLeadTimeDays) || 5) * 3
                );
                const progressPct = Math.max(
                  0,
                  Math.min(
                    100,
                    Math.round(
                      (Math.max(0, Number(fc?.daysRemaining) || 0) /
                        safeWindowDays) *
                        100
                    )
                  )
                );

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-stone-200/80 bg-surface-warm/70"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <span className="font-bold text-stone-900 text-xs">
                        {item.name}
                      </span>
                      <StockForecastBadge
                        status={fc.status}
                        overdueDays={fc.overdueDays}
                        compact
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-stone-600 mb-1 tabular-nums">
                      <span>Restam:</span>
                      <strong className="text-stone-900">
                        {item.currentQuantity} {item.unit} (
                        {Math.round(Number(fc.daysRemaining) || 0)} dias)
                      </strong>
                    </div>

                    <div className="flex items-center justify-between text-xs text-stone-600 tabular-nums">
                      <span>Comprar até:</span>
                      <strong
                        className={
                          fc.status === "COMPRAR AGORA" ||
                          fc.status === "SEM ESTOQUE"
                            ? "text-rose-800"
                            : "text-stone-900"
                        }
                      >
                        {fc.comprarAteLabel}
                      </strong>
                    </div>

                    {/* Barra de progresso semântica do estoque */}
                    <div
                      role="progressbar"
                      aria-valuenow={progressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Nível estimado de estoque de ${item.name}`}
                      className="w-full bg-stone-200 h-2 rounded-full overflow-hidden mt-2.5"
                    >
                      <div
                        className={`h-full ${
                          fc.status === "COMPRAR AGORA" ||
                          fc.status === "SEM ESTOQUE"
                            ? "bg-rose-600"
                            : fc.status === "ATENÇÃO"
                            ? "bg-pet-amber"
                            : "bg-brand-600"
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Lista de Compras Compartilhada Rápida */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/90 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2
                  aria-hidden="true"
                  className="w-5 h-5 text-brand-700 shrink-0"
                />
                <h2 className="text-base font-bold text-stone-900">
                  Lista compartilhada
                </h2>
              </div>
              <Link
                href="/compras"
                className="min-h-[36px] inline-flex items-center text-xs text-brand-800 font-bold hover:underline rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Abrir lista →
              </Link>
            </div>

            {shoppingPending.length === 0 ? (
              <p className="text-xs text-stone-600 py-2">
                Nenhum item pendente de compra.
              </p>
            ) : (
              <ul className="space-y-2">
                {shoppingPending.map((shop: any) => (
                  <li
                    key={shop.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-warm border border-stone-200/80 text-xs"
                  >
                    <span className="font-semibold text-stone-900 flex items-center gap-2 min-w-0">
                      <Square
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-stone-500 shrink-0"
                      />
                      <span className="truncate">
                        {shop.customName || shop.inventoryItem?.name}
                      </span>
                    </span>
                    <span className="text-xs text-stone-600 tabular-nums shrink-0">
                      {shop.quantity ? `${shop.quantity} ${shop.unit || ""}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Modal: Cadastrar Novo Pet */}
      <PetModal
        isOpen={showNewPetModal}
        onClose={() => setShowNewPetModal(false)}
        mode="create"
      />

      {/* Modal: Editar Pet Ativo */}
      {activePet && (
        <PetModal
          isOpen={showEditPetModal}
          onClose={() => setShowEditPetModal(false)}
          mode="edit"
          initialData={activePet}
        />
      )}

      {/* Modal: Registrar Exceção de Alimentação (Jejum / Não Comeu) */}
      <FeedingExceptionModal
        isOpen={feedingExceptionModalOpen}
        racao={selectedRacaoForException}
        onClose={() => {
          setFeedingExceptionModalOpen(false);
          setSelectedRacaoForException(null);
        }}
        onSubmit={handleFeedingExceptionSubmit}
      />

      {/* Modal: Pular Dose de Medicamento (Exceção) */}
      <SkipMedicationModal
        isOpen={skipMedModalOpen}
        administration={selectedAdmToSkip}
        formattedTime={
          selectedAdmToSkip
            ? safeFormat(selectedAdmToSkip.scheduledAt, "HH:mm") || "--:--"
            : "--:--"
        }
        onClose={() => {
          setSkipMedModalOpen(false);
          setSelectedAdmToSkip(null);
        }}
        onSubmit={handleConfirmSkipMed}
      />
    </div>
  );
}
