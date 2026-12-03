"use client";

import React, { useEffect, useId, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  FileCheck,
  FileText,
  Lock,
  Scale,
  Stethoscope,
  Syringe,
} from "lucide-react";
import { format } from "date-fns";
import { AccessibleModal } from "@/components/ui/AccessibleModal";
import { formatSafeDate } from "@/lib/dateUtils";

const INPUT_CLASS =
  "w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 placeholder:text-stone-500 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700";
const TEXTAREA_CLASS =
  "w-full px-3 py-2.5 text-base sm:text-sm text-stone-900 placeholder:text-stone-500 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700";
const LABEL_CLASS = "text-xs font-bold text-stone-800 block mb-1.5";
const CANCEL_BTN_CLASS =
  "min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700";

export interface PrescriptionFormPayload {
  name: string;
  activeIngredient: string;
  presentation: string;
  dosage: string;
  unit: string;
  frequency: string;
  times: string[];
  durationDays: number | null;
  instructions: string;
  clinicalNotes: string;
}

export interface ClinicalNoteFormPayload {
  content: string;
  visibility: "ALL_TUTORS" | "PROFESSIONALS_ONLY";
}

export interface WeightFormPayload {
  weight: number;
  date?: string;
  notes: string;
}

export interface VaccineFormPayload {
  name: string;
  applicationDate: string;
  nextDueDate: string | null;
  veterinarian: string;
}

export interface AppointmentFormPayload {
  title: string;
  type: string;
  date: string;
  time: string;
  location: string;
  veterinarian: string;
}

function ModalErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800"
    >
      <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
      <span>{message}</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Aprovar Prescrição Médica                                               */
/* -------------------------------------------------------------------------- */

interface ApprovePrescriptionModalProps {
  medication: any | null;
  onClose: () => void;
  onConfirm: (medication: any, initialStockQuantity: number) => Promise<string | null>;
}

export function ApprovePrescriptionModal({
  medication,
  onClose,
  onConfirm,
}: ApprovePrescriptionModalProps) {
  const idPrefix = useId();
  const [stockQuantity, setStockQuantity] = useState("1");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (medication) {
      setStockQuantity("1");
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [medication]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medication || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const err = await onConfirm(medication, parseFloat(stockQuantity) || 0);
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={Boolean(medication)}
      onClose={onClose}
      title="Aprovar Prescrição Médica"
      subtitle={medication?.name}
      icon={<FileCheck aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-brand-50 text-brand-700"
      maxWidthClassName="max-w-md"
      disableClose={submitting}
    >
      {medication && (
        <div className="space-y-4">
          <div className="bg-surface-warm rounded-xl p-3.5 border border-stone-200 space-y-1.5 text-xs">
            <div className="text-stone-900 font-bold text-sm">{medication.name}</div>
            <div className="text-stone-700 tabular-nums">
              <strong>Posologia:</strong> {medication.dosage || "1 dose"} (
              {medication.presentation || "medicamento"})
            </div>
            {medication.instructions && (
              <div className="text-stone-600 italic">
                &ldquo;{medication.instructions}&rdquo;
              </div>
            )}
            <div className="text-xs text-sky-900 font-semibold pt-1">
              Prescrito por:{" "}
              {medication.prescribedBy?.name || medication.veterinarian || "Veterinário"}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor={`${idPrefix}-stock-qty`} className={LABEL_CLASS}>
                Quantidade Adquirida Inicial (para iniciar o controle de estoque)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={`${idPrefix}-stock-qty`}
                  type="number"
                  step="0.5"
                  min="0"
                  required
                  value={stockQuantity}
                  onChange={(e) => setStockQuantity(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                  placeholder="Ex: 1, 10, 30"
                />
                <span className="text-xs text-stone-700 font-semibold uppercase shrink-0">
                  {medication.unit || "unidades"}
                </span>
              </div>
              <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                O PetRec passará a calcular o consumo diário e preverá automaticamente a data da
                próxima compra.
              </p>
            </div>

            <ModalErrorBanner message={errorMsg} />

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-stone-200">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className={CANCEL_BTN_CLASS}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-xl shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
              >
                {submitting ? "Ativando..." : "Confirmar e Ativar Tratamento"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AccessibleModal>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Rejeitar Prescrição                                                     */
/* -------------------------------------------------------------------------- */

interface RejectPrescriptionModalProps {
  medication: any | null;
  onClose: () => void;
  onConfirm: (medication: any, notes: string) => Promise<string | null>;
}

export function RejectPrescriptionModal({
  medication,
  onClose,
  onConfirm,
}: RejectPrescriptionModalProps) {
  const idPrefix = useId();
  const [rejectionNotes, setRejectionNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (medication) {
      setRejectionNotes("");
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [medication]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medication || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const err = await onConfirm(medication, rejectionNotes);
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={Boolean(medication)}
      onClose={onClose}
      title="Rejeitar Prescrição"
      subtitle={medication?.name}
      icon={<AlertTriangle aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-rose-100 text-rose-800"
      maxWidthClassName="max-w-sm"
      disableClose={submitting}
    >
      {medication && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
            Deseja recusar a sugestão de <strong>{medication.name}</strong>?
          </p>

          <div>
            <label htmlFor={`${idPrefix}-reject-notes`} className={LABEL_CLASS}>
              Motivo (opcional)
            </label>
            <input
              id={`${idPrefix}-reject-notes`}
              type="text"
              placeholder="Ex: Animal já possui medicamento similar"
              value={rejectionNotes}
              onChange={(e) => setRejectionNotes(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <ModalErrorBanner message={errorMsg} />

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-stone-200">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className={CANCEL_BTN_CLASS}
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white rounded-xl shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2"
            >
              {submitting ? "Recusando..." : "Confirmar Rejeição"}
            </button>
          </div>
        </form>
      )}
    </AccessibleModal>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Nova Prescrição Médica                                                  */
/* -------------------------------------------------------------------------- */

interface PrescribeMedicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: PrescriptionFormPayload) => Promise<string | null>;
}

export function PrescribeMedicationModal({
  isOpen,
  onClose,
  onSubmit,
}: PrescribeMedicationModalProps) {
  const idPrefix = useId();
  const [name, setName] = useState("");
  const [activeIngredient, setActiveIngredient] = useState("");
  const [presentation, setPresentation] = useState("Comprimido");
  const [dosage, setDosage] = useState("1 comprimido");
  const [unit, setUnit] = useState("comprimidos");
  const [frequency, setFrequency] = useState("daily");
  const [times, setTimes] = useState("08:00");
  const [durationDays, setDurationDays] = useState("7");
  const [instructions, setInstructions] = useState("");
  const [clinicalNotes, setClinicalNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setActiveIngredient("");
      setPresentation("Comprimido");
      setDosage("1 comprimido");
      setUnit("comprimidos");
      setFrequency("daily");
      setTimes("08:00");
      setDurationDays("7");
      setInstructions("");
      setClinicalNotes("");
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    const timesArray = times
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    try {
      const err = await onSubmit({
        name: name.trim(),
        activeIngredient,
        presentation,
        dosage,
        unit,
        frequency,
        times: timesArray.length > 0 ? timesArray : ["08:00"],
        durationDays: durationDays ? parseInt(durationDays, 10) : null,
        instructions,
        clinicalNotes,
      });
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title="Nova Prescrição Veterinária"
      subtitle="Defina a medicação, posologia e horários do tratamento."
      icon={<Stethoscope aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-sky-100 text-sky-900"
      maxWidthClassName="max-w-lg"
      disableClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label htmlFor={`${idPrefix}-presc-name`} className={LABEL_CLASS}>
            Nome do Medicamento / Produto *
          </label>
          <input
            id={`${idPrefix}-presc-name`}
            type="text"
            required
            placeholder="Ex: Simparic 20mg, Amoxicilina 250mg, Shampoo Clorexiderm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${idPrefix}-presc-active`} className={LABEL_CLASS}>
              Princípio Ativo
            </label>
            <input
              id={`${idPrefix}-presc-active`}
              type="text"
              placeholder="Ex: Sarolaner, Clorexidina"
              value={activeIngredient}
              onChange={(e) => setActiveIngredient(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-presc-presentation`} className={LABEL_CLASS}>
              Apresentação
            </label>
            <input
              id={`${idPrefix}-presc-presentation`}
              type="text"
              placeholder="Ex: Comprimido, Frasco, Gotas"
              value={presentation}
              onChange={(e) => setPresentation(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${idPrefix}-presc-dosage`} className={LABEL_CLASS}>
              Dosagem / Posologia *
            </label>
            <input
              id={`${idPrefix}-presc-dosage`}
              type="text"
              required
              placeholder="Ex: 1 comprimido, 1 banho"
              value={dosage}
              onChange={(e) => setDosage(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-presc-unit`} className={LABEL_CLASS}>
              Unidade de Estoque
            </label>
            <select
              id={`${idPrefix}-presc-unit`}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="comprimidos">comprimidos</option>
              <option value="ml">ml</option>
              <option value="gotas">gotas</option>
              <option value="banhos">banhos</option>
              <option value="unidades">unidades</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor={`${idPrefix}-presc-frequency`} className={LABEL_CLASS}>
              Frequência
            </label>
            <select
              id={`${idPrefix}-presc-frequency`}
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="daily">1x ao dia (24h)</option>
              <option value="every_12h">2x ao dia (12h/12h)</option>
              <option value="every_8h">3x ao dia (8h/8h)</option>
              <option value="every_4_days">A cada 4 dias</option>
              <option value="monthly">Mensal</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-presc-times`} className={LABEL_CLASS}>
              Horários
            </label>
            <input
              id={`${idPrefix}-presc-times`}
              type="text"
              placeholder="08:00, 20:00"
              value={times}
              onChange={(e) => setTimes(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-presc-duration`} className={LABEL_CLASS}>
              Duração (dias)
            </label>
            <input
              id={`${idPrefix}-presc-duration`}
              type="number"
              min="1"
              placeholder="Contínuo ou 7"
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-presc-instructions`} className={LABEL_CLASS}>
            Instruções Posológicas de Uso
          </label>
          <textarea
            id={`${idPrefix}-presc-instructions`}
            rows={2}
            placeholder="Ex: Administrar com alimento. Não interromper sem orientar o veterinário."
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className={TEXTAREA_CLASS}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-presc-notes`} className={LABEL_CLASS}>
            Justificativa / Nota no Prontuário
          </label>
          <input
            id={`${idPrefix}-presc-notes`}
            type="text"
            placeholder="Ex: Prescrito após citologia auricular e retorno clínico"
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <ModalErrorBanner message={errorMsg} />

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-200">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={CANCEL_BTN_CLASS}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-sky-900 hover:bg-sky-950 disabled:opacity-60 text-white rounded-xl shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
          >
            {submitting ? "Emitindo..." : "Emitir Prescrição"}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Nota Clínica no Prontuário                                              */
/* -------------------------------------------------------------------------- */

interface ClinicalNoteModalProps {
  isOpen: boolean;
  editingNote: any | null;
  canViewPrivateVetNotes: boolean;
  onClose: () => void;
  onSubmit: (payload: ClinicalNoteFormPayload) => Promise<string | null>;
}

export function ClinicalNoteModal({
  isOpen,
  editingNote,
  canViewPrivateVetNotes,
  onClose,
  onSubmit,
}: ClinicalNoteModalProps) {
  const idPrefix = useId();
  const [content, setContent] = useState("");
  const [visibility, setVisibility] = useState<"ALL_TUTORS" | "PROFESSIONALS_ONLY">(
    "ALL_TUTORS"
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (editingNote) {
        setContent(editingNote.content || "");
        setVisibility(
          editingNote.visibility === "PROFESSIONALS_ONLY"
            ? "PROFESSIONALS_ONLY"
            : "ALL_TUTORS"
        );
      } else {
        setContent("");
        setVisibility("ALL_TUTORS");
      }
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen, editingNote]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const err = await onSubmit({
        content: content.trim(),
        visibility,
      });
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title={editingNote ? "Editar Nota no Prontuário" : "Nova Nota no Prontuário"}
      subtitle="Registro clínico compartilhado com a equipe do pet."
      icon={<FileText aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-purple-100 text-purple-900"
      maxWidthClassName="max-w-md"
      disableClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor={`${idPrefix}-note-content`} className={LABEL_CLASS}>
            Conteúdo da Anotação Clínica *
          </label>
          <textarea
            id={`${idPrefix}-note-content`}
            required
            rows={4}
            placeholder="Registre a evolução do animal, orientações médicas, conduta clínica ou relatório de cuidado..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className={TEXTAREA_CLASS}
          />
        </div>

        <fieldset className="space-y-2">
          <legend className={LABEL_CLASS}>Nível de Visibilidade</legend>
          <div className="space-y-2">
            <label
              htmlFor={`${idPrefix}-visibility-public`}
              className="flex items-start gap-2.5 p-3 rounded-xl border border-stone-200 cursor-pointer hover:bg-surface-warm transition"
            >
              <input
                id={`${idPrefix}-visibility-public`}
                type="radio"
                name={`${idPrefix}-noteVisibility`}
                checked={visibility === "ALL_TUTORS"}
                onChange={() => setVisibility("ALL_TUTORS")}
                className="mt-1 h-4 w-4 accent-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              />
              <div className="text-xs">
                <span className="font-bold text-stone-900 block">
                  Pública (Tutores & Cuidadores)
                </span>
                <span className="text-xs text-stone-600">
                  Visível para todos os membros associados ao pet.
                </span>
              </div>
            </label>

            {canViewPrivateVetNotes && (
              <label
                htmlFor={`${idPrefix}-visibility-private`}
                className="flex items-start gap-2.5 p-3 rounded-xl border border-purple-200 bg-purple-50/60 cursor-pointer hover:bg-purple-100/60 transition"
              >
                <input
                  id={`${idPrefix}-visibility-private`}
                  type="radio"
                  name={`${idPrefix}-noteVisibility`}
                  checked={visibility === "PROFESSIONALS_ONLY"}
                  onChange={() => setVisibility("PROFESSIONALS_ONLY")}
                  className="mt-1 h-4 w-4 accent-purple-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-800"
                />
                <div className="text-xs">
                  <span className="font-bold text-purple-950 flex items-center gap-1.5">
                    <Lock aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>Confidencial Vet (Somente Profissionais)</span>
                  </span>
                  <span className="text-xs text-purple-900">
                    Anotação técnica inter-veterinária protegida contra visualização leiga.
                  </span>
                </div>
              </label>
            )}
          </div>
        </fieldset>

        <ModalErrorBanner message={errorMsg} />

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-200">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={CANCEL_BTN_CLASS}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-purple-800 hover:bg-purple-900 disabled:opacity-60 text-white rounded-xl shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-800 focus-visible:ring-offset-2"
          >
            {submitting
              ? "Salvando..."
              : editingNote
                ? "Salvar Alterações"
                : "Salvar no Prontuário"}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Registrar / Editar Peso                                                 */
/* -------------------------------------------------------------------------- */

interface WeightModalProps {
  isOpen: boolean;
  editingWeight: any | null;
  onClose: () => void;
  onSubmit: (payload: WeightFormPayload) => Promise<string | null>;
}

export function WeightModal({
  isOpen,
  editingWeight,
  onClose,
  onSubmit,
}: WeightModalProps) {
  const idPrefix = useId();
  const [weightValue, setWeightValue] = useState("");
  const [weightDate, setWeightDate] = useState("");
  const [weightNotes, setWeightNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (editingWeight) {
        setWeightValue(String(editingWeight.weight ?? ""));
        setWeightDate(formatSafeDate(editingWeight.date, "yyyy-MM-dd"));
        setWeightNotes(editingWeight.notes || "");
      } else {
        setWeightValue("");
        setWeightDate(format(new Date(), "yyyy-MM-dd"));
        setWeightNotes("");
      }
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen, editingWeight]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightValue || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    const isoDate = weightDate ? `${weightDate}T12:00:00.000Z` : undefined;
    try {
      const err = await onSubmit({
        weight: parseFloat(weightValue),
        date: isoDate,
        notes: weightNotes.trim(),
      });
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title={editingWeight ? "Editar Registro de Peso" : "Registrar Peso"}
      subtitle="Acompanhamento contínuo da saúde."
      icon={<Scale aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-brand-50 text-brand-700"
      maxWidthClassName="max-w-sm"
      disableClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor={`${idPrefix}-weight-value`} className={LABEL_CLASS}>
            Peso (kg) *
          </label>
          <input
            id={`${idPrefix}-weight-value`}
            type="number"
            step="0.05"
            min="0.05"
            required
            placeholder="Ex: 32.5"
            value={weightValue}
            onChange={(e) => setWeightValue(e.target.value)}
            className={`${INPUT_CLASS} tabular-nums`}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-weight-date`} className={LABEL_CLASS}>
            Data
          </label>
          <input
            id={`${idPrefix}-weight-date`}
            type="date"
            value={weightDate}
            onChange={(e) => setWeightDate(e.target.value)}
            className={`${INPUT_CLASS} tabular-nums`}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-weight-notes`} className={LABEL_CLASS}>
            Observações
          </label>
          <input
            id={`${idPrefix}-weight-notes`}
            type="text"
            placeholder="Ex: Pós-consulta, banho"
            value={weightNotes}
            onChange={(e) => setWeightNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <ModalErrorBanner message={errorMsg} />

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-stone-200">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={CANCEL_BTN_CLASS}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-xl shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            {submitting ? "Salvando..." : editingWeight ? "Atualizar" : "Salvar"}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Registrar / Editar Vacina                                               */
/* -------------------------------------------------------------------------- */

interface VaccineModalProps {
  isOpen: boolean;
  editingVaccine: any | null;
  onClose: () => void;
  onSubmit: (payload: VaccineFormPayload) => Promise<string | null>;
}

export function VaccineModal({
  isOpen,
  editingVaccine,
  onClose,
  onSubmit,
}: VaccineModalProps) {
  const idPrefix = useId();
  const [name, setName] = useState("");
  const [applicationDate, setApplicationDate] = useState("");
  const [nextDueDate, setNextDueDate] = useState("");
  const [veterinarian, setVeterinarian] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (editingVaccine) {
        setName(editingVaccine.name || "");
        setApplicationDate(
          editingVaccine.applicationDate
            ? String(editingVaccine.applicationDate).slice(0, 10)
            : ""
        );
        setNextDueDate(
          editingVaccine.nextDueDate
            ? String(editingVaccine.nextDueDate).slice(0, 10)
            : ""
        );
        setVeterinarian(editingVaccine.veterinarian || "");
      } else {
        setName("");
        setApplicationDate("");
        setNextDueDate("");
        setVeterinarian("");
      }
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen, editingVaccine]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !applicationDate || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const err = await onSubmit({
        name: name.trim(),
        applicationDate,
        nextDueDate: nextDueDate || null,
        veterinarian: veterinarian.trim(),
      });
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title={editingVaccine ? "Editar Vacina" : "Registrar Vacina"}
      subtitle="Adicione o histórico ou reforço."
      icon={<Syringe aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-amber-100 text-amber-900"
      maxWidthClassName="max-w-md"
      disableClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label htmlFor={`${idPrefix}-vacc-name`} className={LABEL_CLASS}>
            Nome da Vacina *
          </label>
          <input
            id={`${idPrefix}-vacc-name`}
            type="text"
            required
            placeholder="Ex: Antirrábica, V10, Giardia"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${idPrefix}-vacc-date`} className={LABEL_CLASS}>
              Data Aplicação *
            </label>
            <input
              id={`${idPrefix}-vacc-date`}
              type="date"
              required
              value={applicationDate}
              onChange={(e) => setApplicationDate(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-vacc-due`} className={LABEL_CLASS}>
              Próximo Reforço
            </label>
            <input
              id={`${idPrefix}-vacc-due`}
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-vacc-vet`} className={LABEL_CLASS}>
            Veterinário / Clínica
          </label>
          <input
            id={`${idPrefix}-vacc-vet`}
            type="text"
            placeholder="Ex: Dra. Camila Ramos"
            value={veterinarian}
            onChange={(e) => setVeterinarian(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <ModalErrorBanner message={errorMsg} />

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-stone-200">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={CANCEL_BTN_CLASS}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-xl shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            {submitting
              ? "Salvando..."
              : editingVaccine
                ? "Atualizar Vacina"
                : "Salvar Vacina"}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Agendar / Editar Compromisso                                            */
/* -------------------------------------------------------------------------- */

interface AppointmentModalProps {
  isOpen: boolean;
  editingAppointment: any | null;
  onClose: () => void;
  onSubmit: (payload: AppointmentFormPayload) => Promise<string | null>;
}

export function AppointmentModal({
  isOpen,
  editingAppointment,
  onClose,
  onSubmit,
}: AppointmentModalProps) {
  const idPrefix = useId();
  const [title, setTitle] = useState("");
  const [type, setType] = useState("consulta");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("14:00");
  const [location, setLocation] = useState("");
  const [veterinarian, setVeterinarian] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (editingAppointment) {
        setTitle(editingAppointment.title || "");
        setType(editingAppointment.type || "consulta");
        setDate(
          editingAppointment.date ? String(editingAppointment.date).slice(0, 10) : ""
        );
        setTime(editingAppointment.time || "14:00");
        setLocation(editingAppointment.location || "");
        setVeterinarian(editingAppointment.veterinarian || "");
      } else {
        setTitle("");
        setType("consulta");
        setDate("");
        setTime("14:00");
        setLocation("");
        setVeterinarian("");
      }
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen, editingAppointment]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const err = await onSubmit({
        title: title.trim(),
        type,
        date,
        time,
        location: location.trim(),
        veterinarian: veterinarian.trim(),
      });
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title={editingAppointment ? "Editar Compromisso" : "Agendar Compromisso"}
      subtitle="Consulta, retorno, banho ou exame."
      icon={<Calendar aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-brand-50 text-brand-700"
      maxWidthClassName="max-w-md"
      disableClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label htmlFor={`${idPrefix}-appt-title`} className={LABEL_CLASS}>
            Título *
          </label>
          <input
            id={`${idPrefix}-appt-title`}
            type="text"
            required
            placeholder="Ex: Consulta Dermatológica"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${idPrefix}-appt-type`} className={LABEL_CLASS}>
              Tipo
            </label>
            <select
              id={`${idPrefix}-appt-type`}
              value={type}
              onChange={(e) => setType(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="consulta">Consulta</option>
              <option value="retorno">Retorno</option>
              <option value="exame">Exame</option>
              <option value="banho">Banho / Tosa</option>
              <option value="cirurgia">Cirurgia</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-appt-date`} className={LABEL_CLASS}>
              Data *
            </label>
            <input
              id={`${idPrefix}-appt-date`}
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${idPrefix}-appt-time`} className={LABEL_CLASS}>
              Horário
            </label>
            <input
              id={`${idPrefix}-appt-time`}
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-appt-vet`} className={LABEL_CLASS}>
              Veterinário
            </label>
            <input
              id={`${idPrefix}-appt-vet`}
              type="text"
              placeholder="Ex: Dra. Camila"
              value={veterinarian}
              onChange={(e) => setVeterinarian(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-appt-location`} className={LABEL_CLASS}>
            Local / Clínica
          </label>
          <input
            id={`${idPrefix}-appt-location`}
            type="text"
            placeholder="Ex: Clínica Morumbi"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <ModalErrorBanner message={errorMsg} />

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-stone-200">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={CANCEL_BTN_CLASS}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-xl shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            {submitting
              ? "Salvando..."
              : editingAppointment
                ? "Salvar Alterações"
                : "Agendar"}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}
