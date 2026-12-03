"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Edit2,
  FileText,
  HeartPulse,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Stethoscope,
  Syringe,
  Trash2,
  X,
} from "lucide-react";
import { differenceInCalendarDays, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatSafeDate, parseSafeDate } from "@/lib/dateUtils";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FeedbackToast, useFeedbackToast } from "@/components/ui/FeedbackToast";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import {
  AppointmentFormPayload,
  AppointmentModal,
  ApprovePrescriptionModal,
  ClinicalNoteFormPayload,
  ClinicalNoteModal,
  PrescribeMedicationModal,
  PrescriptionFormPayload,
  RejectPrescriptionModal,
  VaccineFormPayload,
  VaccineModal,
  WeightFormPayload,
  WeightModal,
} from "@/components/saude/SaudeModals";

type DeleteConfirmTarget =
  | { kind: "weight"; id: string; weight: number }
  | { kind: "appointment"; id: string; title: string }
  | { kind: "vaccine"; id: string; name: string }
  | { kind: "note"; id: string };

const DELETE_DIALOG_COPY: Record<
  DeleteConfirmTarget["kind"],
  (target: any) => { title: string; description: string }
> = {
  weight: (target) => ({
    title: "Excluir registro de peso",
    description: `Deseja excluir o registro de peso (${target.weight} kg)? Esta ação não poderá ser desfeita.`,
  }),
  appointment: (target) => ({
    title: "Excluir compromisso",
    description: `Deseja excluir o compromisso "${target.title}"?`,
  }),
  vaccine: (target) => ({
    title: "Excluir vacina",
    description: `Deseja excluir a vacina "${target.name}" do histórico?`,
  }),
  note: () => ({
    title: "Excluir nota clínica",
    description: "Deseja excluir esta nota clínica do prontuário?",
  }),
};

export default function SaudePage() {
  const {
    activePetId,
    setActivePetId,
    pets,
    currentUser,
    refreshTrigger,
    triggerRefresh,
    permissions,
  } = useApp();

  const [data, setData] = useState<{
    vaccines: any[];
    weightHistory: any[];
    appointments: any[];
    healthEvents: any[];
  }>({
    vaccines: [],
    weightHistory: [],
    appointments: [],
    healthEvents: [],
  });
  const [prescriptions, setPrescriptions] = useState<{
    pending: any[];
    history: any[];
  }>({
    pending: [],
    history: [],
  });
  const [clinicalNotes, setClinicalNotes] = useState<any[]>([]);
  const [userCanViewPrivateVetNotes, setUserCanViewPrivateVetNotes] =
    useState(false);

  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Estados de abertura / alvo dos modais
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [editingWeight, setEditingWeight] = useState<any | null>(null);

  const [showApptModal, setShowApptModal] = useState(false);
  const [editingAppt, setEditingAppt] = useState<any | null>(null);

  const [showVaccineModal, setShowVaccineModal] = useState(false);
  const [editingVaccine, setEditingVaccine] = useState<any | null>(null);

  const [showPrescribeModal, setShowPrescribeModal] = useState(false);
  const [selectedPendingMed, setSelectedPendingMed] = useState<any | null>(null);
  const [selectedRejectMed, setSelectedRejectMed] = useState<any | null>(null);

  const [showNoteModal, setShowNoteModal] = useState(false);
  const [editingNote, setEditingNote] = useState<any | null>(null);

  // Confirmação de exclusão
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmTarget | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const { toast, showSuccess, showError, clearToast } = useFeedbackToast();

  const effectivePetId = activePetId || pets[0]?.id || "";

  useEffect(() => {
    let isCancelled = false;

    async function loadHealthData() {
      const petIdToFetch = activePetId || pets[0]?.id;
      if (!petIdToFetch) {
        setLoading(false);
        setHasLoadedOnce(true);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const [healthRes, prescRes, notesRes] = await Promise.all([
          fetch(`/api/saude?petId=${petIdToFetch}`),
          fetch(`/api/medications/prescriptions?petId=${petIdToFetch}`),
          fetch(`/api/saude/notas?petId=${petIdToFetch}&userId=${currentUser.id}`),
        ]);

        const errors: string[] = [];

        if (healthRes.ok) {
          const json = await healthRes.json();
          if (!isCancelled) {
            setData(json);
            setHasLoadedOnce(true);
          }
        } else {
          const errJson = await healthRes.json().catch(() => null);
          errors.push(
            errJson?.error || "Não foi possível carregar o histórico de saúde."
          );
        }

        if (prescRes.ok) {
          const json = await prescRes.json();
          if (!isCancelled) setPrescriptions(json);
        } else {
          const errJson = await prescRes.json().catch(() => null);
          errors.push(
            errJson?.error || "Não foi possível carregar as prescrições."
          );
        }

        if (notesRes.ok) {
          const json = await notesRes.json();
          if (!isCancelled) {
            setClinicalNotes(json.notes || []);
            setUserCanViewPrivateVetNotes(
              json.userCanViewPrivateVetNotes || false
            );
          }
        } else {
          const errJson = await notesRes.json().catch(() => null);
          errors.push(
            errJson?.error || "Não foi possível carregar as notas clínicas."
          );
        }

        if (!isCancelled && errors.length > 0) {
          setLoadError(errors[0]);
        }

        if (!activePetId && petIdToFetch && !isCancelled) {
          setActivePetId(petIdToFetch);
        }
      } catch (err) {
        console.error("Erro ao carregar dados de saúde:", err);
        if (!isCancelled) {
          setLoadError(
            "Falha de conexão ao carregar os dados de saúde. Verifique sua internet e tente novamente."
          );
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadHealthData();

    return () => {
      isCancelled = true;
    };
  }, [activePetId, pets, currentUser.id, refreshTrigger, setActivePetId]);

  /* ------------------------------------------------------------------------ */
  /* Handlers de Submissão (Peso, Compromisso, Vacina, Prescrição, Nota)      */
  /* ------------------------------------------------------------------------ */

  const handleSaveWeight = async (
    payload: WeightFormPayload
  ): Promise<string | null> => {
    try {
      const res = await fetch("/api/saude", {
        method: editingWeight ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingWeight
            ? {
                type: "weight",
                id: editingWeight.id,
                userId: currentUser.id,
                data: payload,
              }
            : {
                type: "weight",
                petId: effectivePetId,
                userId: currentUser.id,
                data: payload,
              }
        ),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || "Não foi possível salvar o registro de peso.";
        showError(msg);
        return msg;
      }

      showSuccess(
        editingWeight
          ? "Peso atualizado com sucesso!"
          : "Peso registrado com sucesso!"
      );
      setShowWeightModal(false);
      setEditingWeight(null);
      triggerRefresh();
      return null;
    } catch {
      const msg = "Falha de conexão ao salvar o registro de peso.";
      showError(msg);
      return msg;
    }
  };

  const handleSaveAppointment = async (
    payload: AppointmentFormPayload
  ): Promise<string | null> => {
    try {
      const res = await fetch("/api/saude", {
        method: editingAppt ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingAppt
            ? {
                type: "appointment",
                id: editingAppt.id,
                userId: currentUser.id,
                data: payload,
              }
            : {
                type: "appointment",
                petId: effectivePetId,
                userId: currentUser.id,
                data: payload,
              }
        ),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || "Não foi possível salvar o compromisso.";
        showError(msg);
        return msg;
      }

      showSuccess(
        editingAppt ? "Compromisso atualizado!" : "Compromisso agendado!"
      );
      setShowApptModal(false);
      setEditingAppt(null);
      triggerRefresh();
      return null;
    } catch {
      const msg = "Falha de conexão ao salvar o compromisso.";
      showError(msg);
      return msg;
    }
  };

  const handleSaveVaccine = async (
    payload: VaccineFormPayload
  ): Promise<string | null> => {
    try {
      const res = await fetch("/api/saude", {
        method: editingVaccine ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingVaccine
            ? {
                type: "vaccination",
                id: editingVaccine.id,
                userId: currentUser.id,
                data: payload,
              }
            : {
                type: "vaccination",
                petId: effectivePetId,
                userId: currentUser.id,
                data: payload,
              }
        ),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || "Não foi possível salvar a vacina.";
        showError(msg);
        return msg;
      }

      showSuccess(editingVaccine ? "Vacina atualizada!" : "Vacina registrada!");
      setShowVaccineModal(false);
      setEditingVaccine(null);
      triggerRefresh();
      return null;
    } catch {
      const msg = "Falha de conexão ao salvar a vacina.";
      showError(msg);
      return msg;
    }
  };

  const handleCreatePrescription = async (
    payload: PrescriptionFormPayload
  ): Promise<string | null> => {
    try {
      const res = await fetch("/api/medications/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          petId: effectivePetId,
          prescribedById: currentUser.id,
          name: payload.name,
          activeIngredient: payload.activeIngredient,
          presentation: payload.presentation,
          dosage: payload.dosage,
          unit: payload.unit,
          instructions: payload.instructions,
          frequency: payload.frequency,
          times: payload.times,
          durationDays: payload.durationDays,
          clinicalNotes: payload.clinicalNotes,
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || "Erro ao prescrever medicamento.";
        showError(msg);
        return msg;
      }

      const msg =
        json?.initialStatus === "active"
          ? "Prescrição cadastrada e ativada!"
          : "Prescrição enviada! Aguardando aprovação do tutor.";
      showSuccess(msg);
      setShowPrescribeModal(false);
      triggerRefresh();
      return null;
    } catch {
      const msg = "Falha de conexão ao emitir a prescrição.";
      showError(msg);
      return msg;
    }
  };

  const handleApprovePrescription = async (
    medication: any,
    initialStockQuantity: number
  ): Promise<string | null> => {
    try {
      const res = await fetch("/api/medications/prescriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicationId: medication.id,
          action: "approve",
          userId: currentUser.id,
          initialStockQuantity,
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || "Erro ao aprovar prescrição.";
        showError(msg);
        return msg;
      }

      showSuccess(
        `Prescrição de ${medication.name} aprovada! Estoque e horários ativados.`
      );
      setSelectedPendingMed(null);
      triggerRefresh();
      return null;
    } catch {
      const msg = "Falha de conexão ao aprovar prescrição.";
      showError(msg);
      return msg;
    }
  };

  const handleRejectPrescription = async (
    medication: any,
    notes: string
  ): Promise<string | null> => {
    try {
      const res = await fetch("/api/medications/prescriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicationId: medication.id,
          action: "reject",
          userId: currentUser.id,
          notes,
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || "Erro ao rejeitar prescrição.";
        showError(msg);
        return msg;
      }

      showSuccess("Prescrição recusada.");
      setSelectedRejectMed(null);
      triggerRefresh();
      return null;
    } catch {
      const msg = "Falha de conexão ao rejeitar prescrição.";
      showError(msg);
      return msg;
    }
  };

  const handleSaveClinicalNote = async (
    payload: ClinicalNoteFormPayload
  ): Promise<string | null> => {
    try {
      const res = await fetch("/api/saude/notas", {
        method: editingNote ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingNote
            ? {
                noteId: editingNote.id,
                userId: currentUser.id,
                content: payload.content,
                visibility: payload.visibility,
              }
            : {
                petId: effectivePetId,
                authorId: currentUser.id,
                content: payload.content,
                visibility: payload.visibility,
              }
        ),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || "Erro ao salvar nota clínica.";
        showError(msg);
        return msg;
      }

      showSuccess(
        editingNote
          ? "Nota clínica atualizada!"
          : "Nota clínica registrada no prontuário!"
      );
      setShowNoteModal(false);
      setEditingNote(null);
      triggerRefresh();
      return null;
    } catch {
      const msg = "Falha de conexão ao salvar a nota clínica.";
      showError(msg);
      return msg;
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);

    try {
      let url = "";
      let successMsg = "";

      if (deleteTarget.kind === "weight") {
        url = `/api/saude?type=weight&id=${encodeURIComponent(
          deleteTarget.id
        )}&userId=${encodeURIComponent(currentUser.id)}`;
        successMsg = "Registro de peso excluído.";
      } else if (deleteTarget.kind === "appointment") {
        url = `/api/saude?type=appointment&id=${encodeURIComponent(
          deleteTarget.id
        )}&userId=${encodeURIComponent(currentUser.id)}`;
        successMsg = "Compromisso excluído.";
      } else if (deleteTarget.kind === "vaccine") {
        url = `/api/saude?type=vaccination&id=${encodeURIComponent(
          deleteTarget.id
        )}&userId=${encodeURIComponent(currentUser.id)}`;
        successMsg = "Vacina excluída.";
      } else {
        url = `/api/saude/notas?noteId=${encodeURIComponent(
          deleteTarget.id
        )}&userId=${encodeURIComponent(currentUser.id)}`;
        successMsg = "Nota clínica excluída.";
      }

      const res = await fetch(url, { method: "DELETE" });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        showError(json?.error || "Não foi possível excluir o registro.");
        return;
      }

      showSuccess(successMsg);
      setDeleteTarget(null);
      triggerRefresh();
    } catch {
      showError("Falha de conexão ao excluir o registro.");
    } finally {
      setDeleting(false);
    }
  };

  const deleteCopy = deleteTarget
    ? DELETE_DIALOG_COPY[deleteTarget.kind](deleteTarget)
    : { title: "", description: "" };

  return (
    <div className="max-w-6xl mx-auto px-4 py-4 sm:py-6 space-y-6">
      <FeedbackToast toast={toast} onDismiss={clearToast} />

      {/* Header Principal */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight flex items-center gap-2.5">
            <HeartPulse aria-hidden="true" className="w-6 h-6 text-pet-rose shrink-0" />
            <span>Saúde, Prontuário &amp; Prescrições</span>
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Histórico veterinário integrado, prescrições clínicas, controle de vacinas e evolução
            de peso.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {permissions.canPrescribe && (
            <button
              type="button"
              onClick={() => setShowPrescribeModal(true)}
              className="min-h-[44px] px-3.5 py-2 bg-sky-900 hover:bg-sky-950 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <Stethoscope aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>+ Prescrever Medicamento</span>
            </button>
          )}

          {permissions.canAddClinicalNotes && (
            <button
              type="button"
              onClick={() => {
                setEditingNote(null);
                setShowNoteModal(true);
              }}
              className="min-h-[44px] px-3.5 py-2 bg-purple-100 hover:bg-purple-200 text-purple-950 border border-purple-300 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <FileText aria-hidden="true" className="w-4 h-4 text-purple-900 shrink-0" />
              <span>+ Nota Clínica</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingWeight(null);
              setShowWeightModal(true);
            }}
            className="min-h-[44px] px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-900 border border-stone-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <Scale aria-hidden="true" className="w-4 h-4 text-brand-700 shrink-0" />
            <span>+ Peso</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingVaccine(null);
              setShowVaccineModal(true);
            }}
            className="min-h-[44px] px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-900 border border-stone-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <Syringe aria-hidden="true" className="w-4 h-4 text-amber-800 shrink-0" />
            <span>+ Vacina</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingAppt(null);
              setShowApptModal(true);
            }}
            className="min-h-[44px] px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <Calendar aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span>+ Compromisso</span>
          </button>
        </div>
      </header>

      {/* Banner inline de erro ao carregar dados */}
      {loadError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-2.5 text-rose-900">
            <AlertTriangle
              aria-hidden="true"
              className="w-5 h-5 text-rose-700 shrink-0 mt-0.5"
            />
            <div className="space-y-0.5">
              <p className="text-sm font-bold">Erro ao carregar dados de saúde</p>
              <p className="text-xs text-rose-800">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => triggerRefresh()}
            className="min-h-[44px] self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-xl transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2"
          >
            <RefreshCw aria-hidden="true" className="w-4 h-4" />
            <span>Tentar novamente</span>
          </button>
        </div>
      )}

      {/* Estado de carregamento inicial */}
      {loading && !hasLoadedOnce ? (
        <div
          role="status"
          aria-live="polite"
          className="bg-white rounded-2xl border border-stone-200 p-10 text-center shadow-sm"
        >
          <div
            aria-hidden="true"
            className="inline-block animate-spin motion-reduce:animate-none rounded-full h-8 w-8 border-2 border-stone-200 border-b-brand-700 mb-3"
          />
          <p className="text-stone-700 font-medium text-sm">
            Carregando prontuário e histórico de saúde...
          </p>
        </div>
      ) : (
        <>
          {/* Alerta de Prescrições Pendentes de Aprovação (Fluxo Clínico em 2 Etapas) */}
          {prescriptions.pending.length > 0 && (
            <section
              aria-label="Prescrições pendentes"
              className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-950 font-bold text-base">
                  <AlertTriangle
                    aria-hidden="true"
                    className="w-5 h-5 text-amber-800 shrink-0"
                  />
                  <span>
                    {permissions.canApprovePrescriptions
                      ? "Prescrições Veterinárias Pendentes de Aprovação"
                      : "Prescrições Emitidas (Aguardando Aprovação do Tutor)"}
                  </span>
                </div>
                <span className="bg-amber-100 text-amber-950 border border-amber-300 text-xs px-2.5 py-0.5 rounded-full font-bold tabular-nums">
                  {prescriptions.pending.length} pendente(s)
                </span>
              </div>

              <p className="text-xs text-amber-950 leading-relaxed">
                {permissions.canApprovePrescriptions
                  ? "O médico veterinário prescreveu novas medicações. Ao aprovar, o sistema inicializa automaticamente os lembretes de posologia e a gestão contínua de estoque para compras futuras."
                  : "Sua prescrição foi registrada no prontuário. O tutor principal foi notificado para aprovar o início do tratamento e informar a quantidade adquirida para o estoque."}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {prescriptions.pending.map((med: any) => (
                  <div
                    key={med.id}
                    className="bg-white rounded-xl border border-amber-200 p-4 shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-stone-900">{med.name}</h3>
                        {med.activeIngredient && (
                          <p className="text-xs text-stone-600">
                            Princípio: {med.activeIngredient}
                          </p>
                        )}
                      </div>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 shrink-0">
                        Aguardando Tutor
                      </span>
                    </div>

                    <div className="text-xs text-stone-800 bg-surface-warm p-3 rounded-xl border border-stone-200 space-y-1.5">
                      <div className="tabular-nums">
                        <strong>Posologia:</strong> {med.dosage || "Conforme instrução"} (
                        {med.presentation || "uso veterinário"})
                      </div>
                      {med.instructions && (
                        <div className="italic text-stone-700">
                          &ldquo;{med.instructions}&rdquo;
                        </div>
                      )}
                      <div className="text-xs text-stone-600 pt-1 flex items-center gap-1.5">
                        <Stethoscope
                          aria-hidden="true"
                          className="w-3.5 h-3.5 text-sky-900 shrink-0"
                        />
                        <span>
                          Prescrito por:{" "}
                          <strong className="text-stone-900">
                            {med.prescribedBy?.name || med.veterinarian || "Veterinário"}
                          </strong>
                          {med.prescribedBy?.professionalProfile?.registerNumber && (
                            <span className="tabular-nums">
                              {" "}
                              ({med.prescribedBy.professionalProfile.registerNumber})
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    {permissions.canApprovePrescriptions && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedPendingMed(med)}
                          className="min-h-[44px] flex-1 py-2 px-3 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                        >
                          <Check aria-hidden="true" className="w-4 h-4" />
                          <span>Aprovar &amp; Iniciar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedRejectMed(med)}
                          className="min-h-[44px] py-2 px-3.5 bg-stone-100 hover:bg-rose-50 hover:text-rose-800 text-stone-800 border border-stone-200 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2"
                        >
                          <X aria-hidden="true" className="w-4 h-4" />
                          <span>Rejeitar</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Disclaimer Médico Obrigatório (Seção 17 e Regra 5) */}
          <div className="bg-surface-warm border border-stone-200 rounded-2xl p-3.5 sm:p-4 text-stone-800 text-xs flex items-start sm:items-center gap-3">
            <AlertTriangle
              aria-hidden="true"
              className="w-5 h-5 text-amber-800 shrink-0 mt-0.5 sm:mt-0"
            />
            <p className="leading-relaxed">
              <strong>Importante:</strong> O PetRec é uma plataforma colaborativa de cuidados. Não
              substitui diagnóstico médico nem consulta veterinária presencial. Todo protocolo
              posológico deve ser validado com o médico veterinário registrado no CRMV.
            </p>
          </div>

          {/* Seção Prontuário Médico & Notas Clínicas Compartilhadas */}
          <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 pb-3">
              <div className="flex items-start sm:items-center gap-2.5">
                <FileText
                  aria-hidden="true"
                  className="w-5 h-5 text-sky-900 shrink-0 mt-0.5 sm:mt-0"
                />
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    Prontuário Médico &amp; Notas Clínicas Compartilhadas
                  </h2>
                  <p className="text-xs text-stone-600">
                    Histórico de avaliações clínicas, evolução médica e orientações
                    multiprofissionais.
                  </p>
                </div>
              </div>
              {permissions.canAddClinicalNotes && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingNote(null);
                    setShowNoteModal(true);
                  }}
                  className="min-h-[40px] self-start sm:self-auto px-3.5 py-2 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Adicionar Nota</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {clinicalNotes.length === 0 ? (
                <p className="text-xs text-stone-600 py-6 text-center">
                  Nenhuma anotação registrada no prontuário até o momento.
                </p>
              ) : (
                clinicalNotes.map((note) => {
                  const isPrivateVet = note.visibility === "PROFESSIONALS_ONLY";
                  return (
                    <article
                      key={note.id}
                      className={`p-3.5 sm:p-4 rounded-xl border text-xs transition ${
                        isPrivateVet
                          ? "bg-purple-50/80 border-purple-200 text-purple-950"
                          : "bg-surface-warm border-stone-200 text-stone-800"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            src={note.author?.avatar}
                            name={note.author?.name}
                            size="sm"
                            lazy
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-stone-900 flex flex-wrap items-center gap-1.5">
                              <span>{note.author?.name || "Profissional / Tutor"}</span>
                              {note.author?.professionalProfile?.registerNumber && (
                                <span className="text-xs font-semibold px-2 py-0.5 bg-sky-100 text-sky-900 rounded-md tabular-nums">
                                  {note.author.professionalProfile.registerNumber}
                                </span>
                              )}
                              {note.author?.professionalProfile?.clinicName && (
                                <span className="text-xs font-normal text-stone-600">
                                  • {note.author.professionalProfile.clinicName}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-stone-600 tabular-nums mt-0.5">
                              {format(
                                new Date(note.createdAt || note._creationTime || Date.now()),
                                "dd 'de' MMMM 'às' HH:mm",
                                {
                                  locale: ptBR,
                                }
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isPrivateVet ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-950 border border-purple-300">
                              <Lock aria-hidden="true" className="w-3.5 h-3.5" />
                              <span>Confidencial Vet</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-brand-100 text-brand-900 border border-brand-700/20">
                              <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5" />
                              <span>Pública (Tutores)</span>
                            </span>
                          )}

                          {(permissions.canAddClinicalNotes ||
                            note.authorId === currentUser.id) && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNote(note);
                                  setShowNoteModal(true);
                                }}
                                aria-label="Editar nota clínica"
                                title="Editar nota clínica"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-brand-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                              >
                                <Edit2 aria-hidden="true" className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({ kind: "note", id: note.id })
                                }
                                aria-label="Excluir nota clínica"
                                title="Excluir nota clínica"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                              >
                                <Trash2 aria-hidden="true" className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap sm:pl-9">
                        {note.content}
                      </p>
                    </article>
                  );
                })
              )}
            </div>
          </section>

          {/* Grid: Carteira de Vacinas & Agenda */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Coluna 1: Carteira de Vacinação */}
            <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
                  <Syringe aria-hidden="true" className="w-5 h-5 text-amber-800 shrink-0" />
                  <span>Carteira de Vacinas</span>
                </h2>
                <span className="text-xs text-stone-600 tabular-nums">
                  {data.vaccines.length} registrada(s)
                </span>
              </div>

              <div className="space-y-3">
                {data.vaccines.length === 0 ? (
                  <p className="text-xs text-stone-600 py-4 text-center">
                    Nenhuma vacina registrada.
                  </p>
                ) : (
                  data.vaccines.map((v: any) => {
                    const parsedDue = parseSafeDate(v.nextDueDate);
                    const daysUntil = parsedDue
                      ? differenceInCalendarDays(parsedDue, new Date())
                      : null;
                    const isUpcoming =
                      daysUntil !== null && daysUntil >= 0 && daysUntil <= 30;
                    const isOverdue = daysUntil !== null && daysUntil < 0;

                    return (
                      <div
                        key={v.id}
                        className="p-3.5 bg-surface-warm rounded-xl border border-stone-200 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="font-bold text-stone-900 text-sm">{v.name}</div>
                            {isOverdue && (
                              <span className="bg-rose-100 text-rose-900 border border-rose-200 text-xs font-bold px-2.5 py-0.5 rounded-full tabular-nums">
                                Atrasada há {Math.abs(daysUntil)} dias
                              </span>
                            )}
                            {isUpcoming && (
                              <span className="bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold px-2.5 py-0.5 rounded-full tabular-nums">
                                Vence em {daysUntil} dias
                              </span>
                            )}
                          </div>

                          {!permissions.canViewOnly && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingVaccine(v);
                                  setShowVaccineModal(true);
                                }}
                                aria-label={`Editar vacina ${v.name}`}
                                title="Editar vacina"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-brand-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                              >
                                <Edit2 aria-hidden="true" className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "vaccine",
                                    id: v.id,
                                    name: v.name,
                                  })
                                }
                                aria-label={`Excluir vacina ${v.name}`}
                                title="Excluir vacina"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                              >
                                <Trash2 aria-hidden="true" className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 text-xs text-stone-800 gap-2">
                          <div>
                            <span className="text-stone-600 text-xs block">Aplicação:</span>
                            <span className="font-medium tabular-nums">
                              {formatSafeDate(v.applicationDate, "dd/MM/yyyy") ||
                                "Não informado"}
                            </span>
                          </div>
                          <div>
                            <span className="text-stone-600 text-xs block">
                              Próximo Reforço:
                            </span>
                            <span className="font-medium tabular-nums">
                              {v.nextDueDate
                                ? formatSafeDate(v.nextDueDate, "dd/MM/yyyy")
                                : "Não informado"}
                            </span>
                          </div>
                        </div>

                        {v.veterinarian && (
                          <div className="text-xs text-stone-600 pt-1.5 border-t border-stone-200">
                            Aplicado por: {v.veterinarian}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Coluna 2: Próximos Compromissos & Agenda */}
            <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
                  <Calendar aria-hidden="true" className="w-5 h-5 text-brand-700 shrink-0" />
                  <span>Agenda Veterinária &amp; Compromissos</span>
                </h2>
                <span className="text-xs text-stone-600 tabular-nums">
                  {data.appointments.length} evento(s)
                </span>
              </div>

              <div className="space-y-3">
                {data.appointments.length === 0 ? (
                  <p className="text-xs text-stone-600 py-4 text-center">
                    Nenhum compromisso agendado.
                  </p>
                ) : (
                  data.appointments.map((a: any) => (
                    <div
                      key={a.id}
                      className="p-3.5 bg-surface-warm rounded-xl border border-stone-200 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-stone-900 text-sm">{a.title}</div>
                          <span className="text-xs font-bold text-brand-800 uppercase tracking-wider">
                            {a.type}
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <div className="text-right">
                            <div className="text-xs font-bold text-stone-900 tabular-nums">
                              {formatSafeDate(a.date, "dd/MM/yyyy")}
                            </div>
                            {a.time && (
                              <div className="text-xs text-stone-600 flex items-center gap-1 justify-end tabular-nums mt-0.5">
                                <Clock aria-hidden="true" className="w-3.5 h-3.5" />
                                <span>{a.time}</span>
                              </div>
                            )}
                          </div>
                          {!permissions.canViewOnly && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAppt(a);
                                  setShowApptModal(true);
                                }}
                                aria-label={`Editar compromisso ${a.title}`}
                                title="Editar compromisso"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-brand-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                              >
                                <Edit2 aria-hidden="true" className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "appointment",
                                    id: a.id,
                                    title: a.title,
                                  })
                                }
                                aria-label={`Excluir compromisso ${a.title}`}
                                title="Excluir compromisso"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                              >
                                <Trash2 aria-hidden="true" className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {a.location && (
                        <div className="flex items-center gap-1.5 text-stone-700 text-xs">
                          <MapPin
                            aria-hidden="true"
                            className="w-3.5 h-3.5 text-stone-600 shrink-0"
                          />
                          <span>{a.location}</span>
                        </div>
                      )}

                      {a.veterinarian && (
                        <div className="text-xs text-stone-600">
                          Profissional: {a.veterinarian}
                        </div>
                      )}

                      {a.notes && (
                        <p className="text-xs text-stone-700 bg-white p-2.5 rounded-xl border border-stone-200">
                          {a.notes}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Seção 3: Histórico de Peso (Evolução) */}
          <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale aria-hidden="true" className="w-5 h-5 text-brand-700 shrink-0" />
                <h2 className="text-base font-bold text-stone-900">
                  Evolução do Peso Corporal
                </h2>
              </div>
              <span className="text-xs text-stone-600 tabular-nums">
                Última pesagem:{" "}
                <strong className="text-stone-900">
                  {data.weightHistory.length > 0
                    ? `${data.weightHistory[data.weightHistory.length - 1].weight} kg`
                    : "Sem registros"}
                </strong>
              </span>
            </div>

            {data.weightHistory.length === 0 ? (
              <p className="text-xs text-stone-600 py-4 text-center">
                Nenhum registro de peso cadastrado.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {data.weightHistory.map((rec: any) => (
                  <div
                    key={rec.id}
                    className="p-3.5 bg-surface-warm rounded-xl border border-stone-200 text-center space-y-1.5 relative"
                  >
                    {!permissions.canViewOnly && (
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingWeight(rec);
                            setShowWeightModal(true);
                          }}
                          aria-label={`Editar peso ${rec.weight} kg`}
                          title="Editar peso"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-brand-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                        >
                          <Edit2 aria-hidden="true" className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "weight",
                              id: rec.id,
                              weight: rec.weight,
                            })
                          }
                          aria-label={`Excluir peso ${rec.weight} kg`}
                          title="Excluir peso"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-white rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                        >
                          <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <div className="text-xl font-black text-stone-900 tabular-nums">
                      {rec.weight} kg
                    </div>
                    <div className="text-xs text-stone-600 font-medium tabular-nums">
                      {formatSafeDate(rec.date, "dd/MM/yyyy")}
                    </div>
                    {rec.notes && (
                      <div className="text-xs text-stone-700 truncate" title={rec.notes}>
                        {rec.notes}
                      </div>
                    )}
                    {rec.user && (
                      <div className="text-xs text-stone-600">
                        Por {rec.user.name.split(" ")[0]}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Modais Extraídos (AccessibleModal + Form State Isolado) */}
      <ApprovePrescriptionModal
        medication={selectedPendingMed}
        onClose={() => setSelectedPendingMed(null)}
        onConfirm={handleApprovePrescription}
      />

      <RejectPrescriptionModal
        medication={selectedRejectMed}
        onClose={() => setSelectedRejectMed(null)}
        onConfirm={handleRejectPrescription}
      />

      <PrescribeMedicationModal
        isOpen={showPrescribeModal}
        onClose={() => setShowPrescribeModal(false)}
        onSubmit={handleCreatePrescription}
      />

      <ClinicalNoteModal
        isOpen={showNoteModal}
        editingNote={editingNote}
        canViewPrivateVetNotes={userCanViewPrivateVetNotes}
        onClose={() => {
          setShowNoteModal(false);
          setEditingNote(null);
        }}
        onSubmit={handleSaveClinicalNote}
      />

      <WeightModal
        isOpen={showWeightModal}
        editingWeight={editingWeight}
        onClose={() => {
          setShowWeightModal(false);
          setEditingWeight(null);
        }}
        onSubmit={handleSaveWeight}
      />

      <VaccineModal
        isOpen={showVaccineModal}
        editingVaccine={editingVaccine}
        onClose={() => {
          setShowVaccineModal(false);
          setEditingVaccine(null);
        }}
        onSubmit={handleSaveVaccine}
      />

      <AppointmentModal
        isOpen={showApptModal}
        editingAppointment={editingAppt}
        onClose={() => {
          setShowApptModal(false);
          setEditingAppt(null);
        }}
        onSubmit={handleSaveAppointment}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={deleteCopy.title}
        description={deleteCopy.description}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
