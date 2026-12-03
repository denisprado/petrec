"use client";

import React, { useState, useEffect, useMemo, useId } from "react";
import { useApp } from "@/context/AppContext";
import {
  Pill,
  Clock,
  CheckCircle2,
  Plus,
  Edit2,
  Trash2,
  AlertTriangle,
  Package,
  Sparkles,
  Search,
  Filter,
  RotateCcw,
  RefreshCw,
  X,
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { MedicationModal } from "@/components/MedicationModal";
import { StockForecastBadge } from "@/components/StockForecastBadge";
import { AccessibleModal } from "@/components/ui/AccessibleModal";
import { FeedbackToast, useFeedbackToast } from "@/components/ui/FeedbackToast";
import { formatSafeDate } from "@/lib/dateUtils";

type AdmStatusFilter = "all" | "pending" | "administered" | "skipped";
type AdmPeriodFilter = "all" | "morning" | "afternoon" | "night";
type MedStatusFilter = "all" | "active" | "pending_tutor_approval";
type StockFilter = "all" | "low" | "ok";
type SortOption = "name_asc" | "next_time" | "lowest_stock";

function safeFormat(dateVal: any, formatPattern: string, options?: any): string {
  return formatSafeDate(dateVal, formatPattern, options);
}

function formatScheduledTime(dateVal: any): string {
  if (!dateVal) return "--:--";
  const match = String(dateVal).match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  return safeFormat(dateVal, "HH:mm") || "--:--";
}

function parseScheduleTimes(rawTimes: any): string[] {
  if (Array.isArray(rawTimes)) {
    return rawTimes.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof rawTimes === "string") {
    try {
      const parsed = JSON.parse(rawTimes);
      if (Array.isArray(parsed)) {
        return parsed.map((t) => String(t).trim()).filter(Boolean);
      }
    } catch {
      return rawTimes
        .split(/[,\s]+/)
        .map((t) => t.trim())
        .filter((t) => /^\d{1,2}:\d{2}$/.test(t));
    }
  }
  return [];
}

function getTimePeriod(timeStr: string): "morning" | "afternoon" | "night" {
  const hour = parseInt((timeStr || "").split(":")[0] || "0", 10);
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "night";
}

function normalizeSearch(value: any): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matchesMedicationSearch(med: any, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const haystack = normalizeSearch(
    [
      med?.name,
      med?.activeIngredient,
      med?.dosage,
      med?.instructions,
      med?.veterinarian,
      med?.presentation,
      med?.notes,
    ]
      .filter(Boolean)
      .join(" ")
  );
  return haystack.includes(normalizedQuery);
}

interface RoutineModeBannerProps {
  routineMode: string;
  busy: boolean;
  onToggle: (newMode: "manual" | "automatic_by_exception") => void;
}

function RoutineModeBanner({ routineMode, busy, onToggle }: RoutineModeBannerProps) {
  const isAuto = routineMode === "automatic_by_exception";

  return (
    <section
      aria-label="Modo de rotina de medicamentos"
      className={`rounded-2xl p-4 sm:p-5 border shadow-sm transition motion-reduce:transition-none ${
        isAuto
          ? "bg-gradient-to-r from-brand-50 via-surface-warm to-brand-50 border-brand-700/25"
          : "bg-gradient-to-r from-amber-50 via-surface-warm to-amber-50 border-amber-300"
      }`}
    >
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`p-2.5 rounded-xl shrink-0 shadow-sm ${
              isAuto ? "bg-brand-700 text-white" : "bg-amber-800 text-white"
            }`}
          >
            <Sparkles aria-hidden="true" className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-bold text-sm sm:text-base text-stone-900">
                {isAuto
                  ? "Modo por Exceção Ativo (Doses Assumidas Regulares)"
                  : "Modo Manual Ativo (Confirmação Pontual)"}
              </h2>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                  isAuto
                    ? "bg-brand-100 text-brand-900 border-brand-700/20"
                    : "bg-amber-100 text-amber-950 border-amber-300"
                }`}
              >
                {isAuto ? "Baixa Automática no Horário" : "Baixa Manual"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-stone-700 mt-1 max-w-2xl leading-relaxed">
              {isAuto ? (
                <>
                  Os medicamentos são considerados administrados conforme os horários
                  agendados e abatidos do estoque de farmácia. Caso você{" "}
                  <strong>não tenha dado</strong> a dose (ou o pet vomitou), basta
                  clicar em <em>&quot;Não dei / Pular&quot;</em> para registrar a
                  exceção e estornar o medicamento de volta ao estoque.
                </>
              ) : (
                <>
                  As doses agendadas só são consideradas administradas e debitadas do
                  estoque quando você clica em confirmar manualmente.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-end md:self-center shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => onToggle(isAuto ? "manual" : "automatic_by_exception")}
            className={`min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-bold transition motion-reduce:transition-none shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 ${
              isAuto
                ? "bg-white hover:bg-stone-100 text-stone-800 border border-stone-300"
                : "bg-brand-700 hover:bg-brand-800 text-white"
            }`}
          >
            <RefreshCw
              aria-hidden="true"
              className={`w-3.5 h-3.5 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`}
            />
            <span>
              {busy
                ? "Atualizando..."
                : isAuto
                ? "Alternar para Modo Manual"
                : "Ativar Modo por Exceção (Regular)"}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

interface AdministrationRowProps {
  adm: any;
  canAdminister: boolean;
  isBusy: boolean;
  onAdminister: (administrationId: string, status: "administered" | "skipped" | "missed") => void;
}

function AdministrationRow({
  adm,
  canAdminister,
  isBusy,
  onAdminister,
}: AdministrationRowProps) {
  const timeStr = formatScheduledTime(adm.scheduledAt);
  const isDone = adm.status === "administered";
  const isSkipped = adm.status === "skipped";
  const isRoutineAuto =
    Boolean(adm.notes?.includes("Rotina regular")) ||
    adm.administeredAt === adm.scheduledAt;

  const actualTime = isRoutineAuto
    ? formatScheduledTime(adm.scheduledAt)
    : safeFormat(adm.administeredAt || adm.scheduledAt, "HH:mm", { locale: ptBR }) ||
      "--:--";

  return (
    <div
      className={`p-4 rounded-xl border transition motion-reduce:transition-none flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isDone
          ? "bg-brand-50/60 border-brand-700/20"
          : isSkipped
          ? "bg-stone-100 border-stone-200"
          : "bg-white border-amber-300 shadow-sm"
      }`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div
          className={`min-w-[58px] text-center px-2.5 py-2 rounded-xl text-sm font-bold shrink-0 tabular-nums ${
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
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-stone-900 text-base">
              {adm.medication?.name || "Medicamento"}
              {adm.medication?.dosage ? (
                <span className="ml-1.5 text-xs font-semibold text-stone-600 tabular-nums">
                  ({adm.medication.dosage})
                </span>
              ) : null}
            </span>

            {isDone ? (
              <span className="inline-flex items-center gap-1 text-xs bg-brand-100 text-brand-900 border border-brand-700/20 font-bold px-2.5 py-0.5 rounded-full">
                <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>Administrado</span>
              </span>
            ) : isSkipped ? (
              <span className="inline-flex items-center gap-1 text-xs bg-stone-200 text-stone-800 font-semibold px-2.5 py-0.5 rounded-full">
                <span>Pulado</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-950 border border-amber-300 font-bold px-2.5 py-0.5 rounded-full">
                <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>Pendente</span>
              </span>
            )}
          </div>

          <div className="text-xs text-stone-700 mt-1 tabular-nums">
            Dose: {adm.quantity} {adm.medication?.unit || "dose"} ·{" "}
            {adm.medication?.instructions || "Sem instruções adicionais"}
          </div>

          {isDone && (
            <div className="text-xs font-semibold text-brand-800 flex items-center gap-1.5 mt-1.5 tabular-nums">
              <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-brand-700 shrink-0" />
              <span>
                Administrado por <strong>{adm.administeredBy?.name || "Tutor"}</strong> às{" "}
                {actualTime}
                {adm.notes?.includes("Rotina regular") ? " (Rotina regular)" : ""}
              </span>
            </div>
          )}
        </div>
      </div>

      {canAdminister && (
        <div className="flex items-center gap-2 self-end sm:self-center flex-wrap shrink-0">
          {!isDone && !isSkipped && (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAdminister(adm.id, "administered")}
                className="min-h-[40px] px-4 py-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition motion-reduce:transition-none shadow-sm inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
              >
                <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>{isBusy ? "Salvando..." : "Marcar Administrado"}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAdminister(adm.id, "skipped")}
                className="min-h-[40px] px-3.5 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 disabled:cursor-not-allowed text-stone-800 border border-stone-300 text-xs font-bold rounded-xl transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Pular
              </button>
            </>
          )}

          {isDone && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onAdminister(adm.id, "skipped")}
              className="min-h-[40px] px-3.5 py-2 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 disabled:cursor-not-allowed text-rose-800 text-xs font-bold rounded-xl border border-rose-200 transition motion-reduce:transition-none inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
              title="Registrar que não deu esta dose (estorna o estoque)"
            >
              <X aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>{isBusy ? "Atualizando..." : "Não dei / Pular (Estornar)"}</span>
            </button>
          )}

          {isSkipped && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onAdminister(adm.id, "administered")}
              className="min-h-[40px] px-3.5 py-2 bg-brand-50 hover:bg-brand-100 disabled:opacity-60 disabled:cursor-not-allowed text-brand-800 text-xs font-bold rounded-xl border border-brand-700/20 transition motion-reduce:transition-none inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              title="Reverter e marcar como administrado"
            >
              <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>{isBusy ? "Salvando..." : "Reverter para Administrado"}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface MedicationCardProps {
  med: any;
  canManage: boolean;
  onEdit: (med: any) => void;
  onRequestDelete: (med: any) => void;
}

function MedicationCard({
  med,
  canManage,
  onEdit,
  onRequestDelete,
}: MedicationCardProps) {
  const allTimes = useMemo(
    () =>
      Array.from(
        new Set<string>(
          (med.schedules || []).flatMap((sch: any): string[] =>
            parseScheduleTimes(sch.times)
          )
        )
      ).sort(),
    [med.schedules]
  );

  return (
    <article className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-3 hover:border-stone-300 transition motion-reduce:transition-none flex flex-col justify-between">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-stone-900 text-base flex items-center gap-2 flex-wrap">
              <span>{med.name}</span>
              {med.status === "pending_tutor_approval" && (
                <span className="text-xs bg-amber-100 text-amber-950 font-bold px-2.5 py-0.5 rounded-full border border-amber-300">
                  Aguardando Aprovação
                </span>
              )}
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              {med.activeIngredient && `Princípio ativo: ${med.activeIngredient} · `}
              {med.presentation || "Comprimido"}
            </p>
          </div>

          {canManage && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onEdit(med)}
                aria-label={`Editar ${med.name}`}
                title="Editar informações e posologia"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-stone-600 hover:text-brand-800 hover:bg-brand-50 rounded-xl transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <Edit2 aria-hidden="true" className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onRequestDelete(med)}
                aria-label={`Excluir ${med.name}`}
                title="Excluir medicamento"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
              >
                <Trash2 aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="p-3.5 bg-surface-warm/80 border border-stone-200/70 rounded-xl space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-stone-600">Concentração / Dose:</span>
            <span className="font-bold text-stone-900 tabular-nums">
              {med.dosage || "Não informada"} ·{" "}
              {med.schedules?.[0]?.quantityPerAdministration || 1}{" "}
              {med.unit || "un"}/dose
            </span>
          </div>

          <div>
            <strong className="text-stone-800">Instruções: </strong>
            <span className="text-stone-700">
              {med.instructions || "Uso contínuo"}
            </span>
          </div>

          {med.veterinarian && (
            <div>
              <strong className="text-stone-800">Prescrito por: </strong>
              <span className="text-stone-700">{med.veterinarian}</span>
            </div>
          )}

          {med.inventoryItem && (
            <div className="pt-2 border-t border-stone-200 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Package aria-hidden="true" className="w-3.5 h-3.5 text-stone-600 shrink-0" />
                <span className="text-stone-700 font-semibold tabular-nums">
                  Estoque:{" "}
                  <strong className="text-stone-900">
                    {med.inventoryItem.currentQuantity} {med.inventoryItem.unit}
                  </strong>
                </span>
              </div>
              {med.inventoryItem.status && (
                <StockForecastBadge
                  status={med.inventoryItem.status}
                  compact={true}
                />
              )}
            </div>
          )}
        </div>

        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-stone-600 block mb-1.5">
            Horários Programados
          </span>
          <div className="flex flex-wrap gap-1.5">
            {allTimes.length === 0 ? (
              <span className="text-xs text-stone-600 italic">
                Sem horários cadastrados
              </span>
            ) : (
              allTimes.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-brand-50 text-brand-900 border border-brand-700/20 rounded-lg text-xs font-bold tabular-nums"
                >
                  <Clock aria-hidden="true" className="w-3 h-3 text-brand-700 shrink-0" />
                  <span>{t}</span>
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function MedicamentosPage() {
  const {
    activePetId,
    setActivePetId,
    pets,
    currentUser,
    refreshTrigger,
    triggerRefresh,
    permissions,
  } = useApp();

  const [medications, setMedications] = useState<any[]>([]);
  const [administrations, setAdministrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [routineMode, setRoutineMode] = useState<string>("automatic_by_exception");
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);

  const { toast, showSuccess, showError, clearToast } = useFeedbackToast();

  // Filtros e ordenação
  const [searchQuery, setSearchQuery] = useState("");
  const [admStatusFilter, setAdmStatusFilter] = useState<AdmStatusFilter>("all");
  const [admPeriodFilter, setAdmPeriodFilter] = useState<AdmPeriodFilter>("all");
  const [medStatusFilter, setMedStatusFilter] = useState<MedStatusFilter>("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [presentationFilter, setPresentationFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortOption>("name_asc");

  // Modal de criação / edição
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [selectedMedication, setSelectedMedication] = useState<any>(null);

  // Modal de confirmação de exclusão rápida
  const [deleteConfirmMed, setDeleteConfirmMed] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

  // IDs acessíveis para associação label -> controle
  const searchInputId = useId();
  const admPeriodSelectId = useId();
  const medStatusSelectId = useId();
  const stockFilterSelectId = useId();
  const presentationFilterSelectId = useId();
  const sortBySelectId = useId();

  useEffect(() => {
    let isCancelled = false;

    async function loadData() {
      const petIdToFetch = activePetId || pets[0]?.id;
      if (!petIdToFetch) {
        setMedications([]);
        setAdministrations([]);
        setLoadError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const dashUrl = currentUser?.id
          ? `/api/dashboard?petId=${petIdToFetch}&userId=${currentUser.id}`
          : `/api/dashboard?petId=${petIdToFetch}`;

        const [medRes, dashRes] = await Promise.all([
          fetch(`/api/medications?petId=${petIdToFetch}`),
          fetch(dashUrl),
        ]);

        if (!medRes.ok) {
          const errData = await medRes.json().catch(() => null);
          if (!isCancelled) {
            setLoadError(
              errData?.error || "Não foi possível carregar os medicamentos agora."
            );
          }
        } else {
          const data = await medRes.json();
          if (!isCancelled) {
            setMedications(data.medications || []);
            setAdministrations(data.administrationsToday || []);
            if (!activePetId && petIdToFetch) {
              setActivePetId(petIdToFetch);
            }
          }
        }

        if (dashRes.ok) {
          const dashData = await dashRes.json();
          if (!isCancelled && dashData.activePet?.routineMode) {
            setRoutineMode(dashData.activePet.routineMode);
          }
        }
      } catch (err) {
        console.error("Erro ao carregar medicamentos:", err);
        if (!isCancelled) {
          setLoadError("Falha de conexão ao carregar medicamentos. Tente novamente.");
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      isCancelled = true;
    };
  }, [activePetId, pets, currentUser?.id, refreshTrigger, setActivePetId]);

  const handleToggleRoutineMode = async (
    newMode: "manual" | "automatic_by_exception"
  ) => {
    const petId = activePetId || pets[0]?.id;
    if (!petId || busyActionKey === "routine_mode") return;
    if (!currentUser?.id) {
      showError("Faça login para alterar o modo de rotina.");
      return;
    }

    setBusyActionKey("routine_mode");
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_routine_mode",
          petId,
          routineMode: newMode,
          userId: currentUser.id,
        }),
      });
      if (res.ok) {
        setRoutineMode(newMode);
        showSuccess(
          newMode === "automatic_by_exception"
            ? "Modo por exceção ativado! Doses agendadas são administradas automaticamente."
            : "Modo manual ativado! Doses debitadas apenas quando confirmadas."
        );
        triggerRefresh();
      } else {
        const data = await res.json().catch(() => null);
        showError(data?.error || "Não foi possível alterar o modo de rotina.");
      }
    } catch (err) {
      console.error(err);
      showError("Erro de conexão ao atualizar o modo de rotina.");
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleAdminister = async (
    administrationId: string,
    status: "administered" | "skipped" | "missed"
  ) => {
    if (busyActionKey === administrationId) return;
    if (!currentUser?.id) {
      showError("Faça login para registrar a administração.");
      return;
    }

    setBusyActionKey(administrationId);
    try {
      const res = await fetch("/api/medications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          administrationId,
          status,
          userId: currentUser.id,
        }),
      });

      if (res.ok) {
        const firstName = currentUser.name?.trim().split(/\s+/)[0] || "Tutor";
        showSuccess(
          status === "administered"
            ? `Medicamento administrado e registrado por ${firstName}!`
            : status === "skipped"
            ? "Dose marcada como pulada (estoque de medicamento estornado com sucesso)!"
            : "Registro atualizado."
        );
        triggerRefresh();
      } else {
        const data = await res.json().catch(() => null);
        showError(data?.error || "Não foi possível registrar a administração.");
      }
    } catch (err) {
      console.error(err);
      showError("Erro de conexão ao atualizar a dose.");
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleDeleteMedication = async (medId: string) => {
    if (deleting) return;
    if (!currentUser?.id) {
      showError("Faça login para excluir o medicamento.");
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch(
        `/api/medications?medicationId=${medId}&userId=${currentUser.id}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        showSuccess("Medicamento excluído com sucesso.");
        setDeleteConfirmMed(null);
        triggerRefresh();
      } else {
        const data = await res.json().catch(() => null);
        showError(data?.error || "Erro ao excluir medicamento.");
      }
    } catch (err: any) {
      showError(err?.message || "Erro de conexão ao excluir.");
    } finally {
      setDeleting(false);
    }
  };

  const normalizedQuery = normalizeSearch(searchQuery);

  const hasActiveFilters =
    Boolean(normalizedQuery) ||
    admStatusFilter !== "all" ||
    admPeriodFilter !== "all" ||
    medStatusFilter !== "all" ||
    stockFilter !== "all" ||
    presentationFilter !== "all" ||
    sortBy !== "name_asc";

  const clearAllFilters = () => {
    setSearchQuery("");
    setAdmStatusFilter("all");
    setAdmPeriodFilter("all");
    setMedStatusFilter("all");
    setStockFilter("all");
    setPresentationFilter("all");
    setSortBy("name_asc");
  };

  const administrationsBySearchAndPeriod = useMemo(() => {
    return administrations.filter((adm) => {
      if (normalizedQuery) {
        const admHaystack = normalizeSearch(
          [
            adm.medication?.name,
            adm.medication?.activeIngredient,
            adm.medication?.dosage,
            adm.medication?.instructions,
            adm.medication?.veterinarian,
            adm.notes,
          ]
            .filter(Boolean)
            .join(" ")
        );
        if (!admHaystack.includes(normalizedQuery)) return false;
      }

      if (admPeriodFilter !== "all") {
        const timeStr = formatScheduledTime(adm.scheduledAt);
        if (getTimePeriod(timeStr) !== admPeriodFilter) return false;
      }

      return true;
    });
  }, [administrations, normalizedQuery, admPeriodFilter]);

  const admCounts = useMemo(() => {
    let pending = 0;
    let administered = 0;
    let skipped = 0;
    for (const adm of administrationsBySearchAndPeriod) {
      if (adm.status === "administered") administered++;
      else if (adm.status === "skipped") skipped++;
      else pending++;
    }
    return {
      all: administrationsBySearchAndPeriod.length,
      pending,
      administered,
      skipped,
    };
  }, [administrationsBySearchAndPeriod]);

  const filteredAdministrations = useMemo(() => {
    return administrationsBySearchAndPeriod.filter((adm) => {
      if (admStatusFilter === "pending") {
        return adm.status !== "administered" && adm.status !== "skipped";
      }
      if (admStatusFilter === "administered") {
        return adm.status === "administered";
      }
      if (admStatusFilter === "skipped") {
        return adm.status === "skipped";
      }
      return true;
    });
  }, [administrationsBySearchAndPeriod, admStatusFilter]);

  const availablePresentations = useMemo(() => {
    const set = new Set<string>();
    for (const med of medications) {
      set.add((med.presentation || "Comprimido").trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [medications]);

  const filteredMedications = useMemo(() => {
    const filtered = medications.filter((med) => {
      if (!matchesMedicationSearch(med, normalizedQuery)) return false;

      if (medStatusFilter !== "all" && med.status !== medStatusFilter) {
        return false;
      }

      const invStatus = med.inventoryItem?.status;
      if (stockFilter === "low") {
        if (!invStatus || invStatus === "OK") return false;
      } else if (stockFilter === "ok") {
        if (!invStatus || invStatus !== "OK") return false;
      }

      if (presentationFilter !== "all") {
        const pres = (med.presentation || "Comprimido").trim();
        if (pres !== presentationFilter) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "next_time") {
        const tA = parseScheduleTimes(a.schedules?.[0]?.times)[0] || "99:99";
        const tB = parseScheduleTimes(b.schedules?.[0]?.times)[0] || "99:99";
        if (tA !== tB) return tA.localeCompare(tB);
      } else if (sortBy === "lowest_stock") {
        const qA = a.inventoryItem?.currentQuantity ?? Number.MAX_SAFE_INTEGER;
        const qB = b.inventoryItem?.currentQuantity ?? Number.MAX_SAFE_INTEGER;
        if (qA !== qB) return qA - qB;
      }
      return (a.name || "").localeCompare(b.name || "", "pt-BR");
    });
  }, [
    medications,
    normalizedQuery,
    medStatusFilter,
    stockFilter,
    presentationFilter,
    sortBy,
  ]);

  const openCreateModal = () => {
    setSelectedMedication(null);
    setModalMode("create");
    setModalOpen(true);
  };

  const openEditModal = (med: any) => {
    setSelectedMedication(med);
    setModalMode("edit");
    setModalOpen(true);
  };

  const isInitialLoading =
    loading && medications.length === 0 && administrations.length === 0 && !loadError;

  return (
    <div className="max-w-6xl mx-auto px-4 py-5 sm:py-7 space-y-6">
      <FeedbackToast toast={toast} onDismiss={clearToast} />

      {/* Header com Ação de Cadastro */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight flex items-center gap-2.5">
            <Pill aria-hidden="true" className="w-6 h-6 text-brand-700 shrink-0" />
            <span>Medicamentos &amp; Cronograma</span>
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Horários, administração compartilhada entre tutores e controle de posologia.
          </p>
        </div>

        {permissions.canManageMedications && (
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs sm:text-sm font-bold transition motion-reduce:transition-none shadow-sm inline-flex items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <Plus aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span>Novo Medicamento</span>
          </button>
        )}
      </header>

      {/* Banner de Erro de Carregamento */}
      {loadError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-rose-900 shadow-sm"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle aria-hidden="true" className="w-5 h-5 text-rose-700 shrink-0" />
            <span className="font-medium">{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => triggerRefresh()}
            className="min-h-[40px] px-3.5 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-xl transition motion-reduce:transition-none inline-flex items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2"
          >
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>Tentar novamente</span>
          </button>
        </div>
      )}

      {isInitialLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="bg-white rounded-2xl border border-stone-200 p-10 text-center shadow-sm"
        >
          <div
            aria-hidden="true"
            className="inline-block animate-spin motion-reduce:animate-none rounded-full h-8 w-8 border-2 border-stone-200 border-b-brand-700 mb-3"
          />
          <p className="text-sm font-medium text-stone-700">
            Carregando medicamentos e horários...
          </p>
        </div>
      ) : (
        <>
          {/* Banner de Modo de Rotina */}
          <RoutineModeBanner
            routineMode={routineMode}
            busy={busyActionKey === "routine_mode"}
            onToggle={handleToggleRoutineMode}
          />

          {/* Barra Global de Busca e Limpeza de Filtros */}
          <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <label htmlFor={searchInputId} className="sr-only">
                Buscar medicamento
              </label>
              <Search
                aria-hidden="true"
                className="w-4 h-4 text-stone-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id={searchInputId}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar medicamento por nome, dosagem, princípio ativo, veterinário ou instrução..."
                className="min-h-[44px] w-full pl-10 pr-4 py-2 bg-stone-50 border border-stone-200 rounded-xl text-base sm:text-sm text-stone-900 placeholder:text-stone-600 focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 transition motion-reduce:transition-none"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-[44px] px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 rounded-xl text-xs font-bold transition motion-reduce:transition-none inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <RotateCcw aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>Limpar filtros</span>
              </button>
            )}
          </div>

          {/* Seção 1: Programação de Hoje (Administrações) */}
          <section className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Clock aria-hidden="true" className="w-5 h-5 text-brand-700 shrink-0" />
                <h2 className="text-lg font-bold text-stone-900 tabular-nums">
                  Administrações de Hoje —{" "}
                  {format(new Date(), "dd 'de' MMMM", { locale: ptBR })}
                </h2>
              </div>
              <span className="text-xs text-stone-600">
                Logado como:{" "}
                <strong className="text-stone-900">
                  {currentUser?.name || "Tutor"}
                </strong>
              </span>
            </div>

            {administrations.length > 0 && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-2 border-b border-stone-200/80">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { key: "all", label: "Todas", count: admCounts.all },
                      { key: "pending", label: "Pendentes", count: admCounts.pending },
                      {
                        key: "administered",
                        label: "Administradas",
                        count: admCounts.administered,
                      },
                      { key: "skipped", label: "Puladas", count: admCounts.skipped },
                    ] as const
                  ).map((tab) => {
                    const isActive = admStatusFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setAdmStatusFilter(tab.key)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition motion-reduce:transition-none cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                          isActive
                            ? "bg-brand-700 text-white shadow-sm"
                            : "bg-stone-100 hover:bg-stone-200 text-stone-800"
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-xs tabular-nums ${
                            isActive
                              ? "bg-white/20 text-white"
                              : "bg-white text-stone-700"
                          }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <Filter aria-hidden="true" className="w-4 h-4 text-stone-600 shrink-0" />
                  <label htmlFor={admPeriodSelectId} className="sr-only">
                    Filtrar administrações por período
                  </label>
                  <select
                    id={admPeriodSelectId}
                    aria-label="Filtrar administrações por período"
                    value={admPeriodFilter}
                    onChange={(e) => setAdmPeriodFilter(e.target.value as AdmPeriodFilter)}
                    className="min-h-[44px] w-full sm:w-auto px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-base sm:text-sm font-semibold text-stone-800 focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <option value="all">Todos os períodos</option>
                    <option value="morning">Manhã (05h–11h59)</option>
                    <option value="afternoon">Tarde (12h–17h59)</option>
                    <option value="night">Noite (18h–04h59)</option>
                  </select>
                </div>
              </div>
            )}

            {administrations.length === 0 ? (
              <p className="text-sm text-stone-600 py-3">
                {loadError
                  ? "Não foi possível exibir a programação de hoje."
                  : "Nenhuma dose de medicamento programada para hoje."}
              </p>
            ) : filteredAdministrations.length === 0 ? (
              <div className="py-5 text-center space-y-2">
                <p className="text-sm text-stone-600">
                  Nenhuma dose encontrada para os filtros selecionados.
                </p>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-brand-800 hover:underline rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  Limpar filtros
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredAdministrations.map((adm) => (
                  <AdministrationRow
                    key={adm.id}
                    adm={adm}
                    canAdminister={Boolean(permissions.canAdministerMedications)}
                    isBusy={busyActionKey === adm.id}
                    onAdminister={handleAdminister}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Seção 2: Lista Completa de Medicamentos Cadastrados */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-stone-900">
                Medicamentos Cadastrados para este Pet
              </h2>
              <span className="text-xs font-semibold text-stone-600 tabular-nums">
                {filteredMedications.length !== medications.length
                  ? `Exibindo ${filteredMedications.length} de ${medications.length} medicamentos`
                  : `Total: ${medications.length} ${
                      medications.length === 1 ? "medicamento" : "medicamentos"
                    }`}
              </span>
            </div>

            {/* Barra de Filtros da Lista de Medicamentos */}
            {medications.length > 0 && (
              <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor={medStatusSelectId}
                    className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1.5"
                  >
                    Status
                  </label>
                  <select
                    id={medStatusSelectId}
                    aria-label="Filtrar por status do medicamento"
                    value={medStatusFilter}
                    onChange={(e) => setMedStatusFilter(e.target.value as MedStatusFilter)}
                    className="min-h-[44px] w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-base sm:text-sm font-semibold text-stone-800 focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <option value="all">Todos os status</option>
                    <option value="active">Ativos</option>
                    <option value="pending_tutor_approval">Aguardando Aprovação</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={stockFilterSelectId}
                    className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1.5"
                  >
                    Situação do Estoque
                  </label>
                  <select
                    id={stockFilterSelectId}
                    aria-label="Filtrar por situação do estoque"
                    value={stockFilter}
                    onChange={(e) => setStockFilter(e.target.value as StockFilter)}
                    className="min-h-[44px] w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-base sm:text-sm font-semibold text-stone-800 focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <option value="all">Qualquer estoque</option>
                    <option value="low">Estoque em Alerta / Baixo</option>
                    <option value="ok">Estoque OK</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={presentationFilterSelectId}
                    className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1.5"
                  >
                    Apresentação
                  </label>
                  <select
                    id={presentationFilterSelectId}
                    aria-label="Filtrar por apresentação"
                    value={presentationFilter}
                    onChange={(e) => setPresentationFilter(e.target.value)}
                    className="min-h-[44px] w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-base sm:text-sm font-semibold text-stone-800 focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <option value="all">Todas apresentações</option>
                    {availablePresentations.map((pres) => (
                      <option key={pres} value={pres}>
                        {pres}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={sortBySelectId}
                    className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1.5"
                  >
                    Ordenar por
                  </label>
                  <select
                    id={sortBySelectId}
                    aria-label="Ordenar medicamentos"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="min-h-[44px] w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-base sm:text-sm font-semibold text-stone-800 focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <option value="name_asc">Nome (A–Z)</option>
                    <option value="next_time">Próximo horário</option>
                    <option value="lowest_stock">Menor estoque</option>
                  </select>
                </div>
              </div>
            )}

            {medications.length === 0 && !loadError ? (
              <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-3 shadow-sm">
                <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
                  <Pill aria-hidden="true" className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-stone-900 text-base">
                  Nenhum medicamento cadastrado
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 max-w-sm mx-auto leading-relaxed">
                  Cadastre os medicamentos em uso para acompanhar horários diários,
                  histórico e controle automático de reposição.
                </p>
                {permissions.canManageMedications && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs sm:text-sm font-bold transition motion-reduce:transition-none shadow-sm cursor-pointer mt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                  >
                    <Plus aria-hidden="true" className="w-4 h-4 shrink-0" />
                    <span>Cadastrar Primeiro Medicamento</span>
                  </button>
                )}
              </div>
            ) : medications.length === 0 && loadError ? null : filteredMedications.length === 0 ? (
              <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-3 shadow-sm">
                <p className="text-sm font-semibold text-stone-700">
                  Nenhum medicamento corresponde aos filtros selecionados.
                </p>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 rounded-xl text-xs font-bold transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  <RotateCcw aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  <span>Limpar filtros</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredMedications.map((med) => (
                  <MedicationCard
                    key={med.id}
                    med={med}
                    canManage={Boolean(permissions.canManageMedications)}
                    onEdit={openEditModal}
                    onRequestDelete={setDeleteConfirmMed}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Modal de Confirmação de Exclusão Acessível */}
      <AccessibleModal
        isOpen={Boolean(deleteConfirmMed)}
        onClose={() => {
          if (!deleting) setDeleteConfirmMed(null);
        }}
        title={`Excluir "${deleteConfirmMed?.name || ""}"?`}
        subtitle="Confirmação de exclusão permanente"
        icon={<AlertTriangle aria-hidden="true" className="w-5 h-5" />}
        iconContainerClassName="bg-rose-100 text-rose-800"
        maxWidthClassName="max-w-md"
        disableClose={deleting}
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-700 leading-relaxed">
            Esta ação removerá o medicamento, seu cronograma de horários, as doses
            associadas e o item de estoque vinculado.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-stone-200">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteConfirmMed(null)}
              className="min-h-[44px] px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 text-xs sm:text-sm font-bold rounded-xl transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() =>
                deleteConfirmMed && handleDeleteMedication(deleteConfirmMed.id)
              }
              className="min-h-[44px] px-5 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold rounded-xl transition motion-reduce:transition-none shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2"
            >
              {deleting ? "Excluindo..." : "Sim, excluir"}
            </button>
          </div>
        </div>
      </AccessibleModal>

      {/* Modal Reutilizável de Medicamento */}
      <MedicationModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        mode={modalMode}
        initialData={selectedMedication}
        onSuccess={(med) => {
          showSuccess(
            modalMode === "create"
              ? `Medicamento "${med.name}" cadastrado com sucesso!`
              : `Medicamento "${med.name}" atualizado!`
          );
        }}
      />
    </div>
  );
}
