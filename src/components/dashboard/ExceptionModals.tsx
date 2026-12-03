"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Info, Pill, X } from "lucide-react";

interface FeedingExceptionModalProps {
  isOpen: boolean;
  racao: any;
  onClose: () => void;
  onSubmit: (grams: number, reason: string) => Promise<string | null>;
}

const DEFAULT_FEEDING_REASON = "Jejum para exames / cirurgia";

export function FeedingExceptionModal({
  isOpen,
  racao,
  onClose,
  onSubmit,
}: FeedingExceptionModalProps) {
  const [exceptionGrams, setExceptionGrams] = useState<number>(200);
  const [exceptionReason, setExceptionReason] = useState<string>(DEFAULT_FEEDING_REASON);
  const [customExceptionReason, setCustomExceptionReason] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && racao) {
      setExceptionGrams(
        racao.dailyConsumption ? Math.round(racao.dailyConsumption / 2) : 200
      );
      setExceptionReason(DEFAULT_FEEDING_REASON);
      setCustomExceptionReason("");
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen, racao]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen || !racao) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const finalReason =
      exceptionReason === "Outro"
        ? customExceptionReason.trim() || "Exceção de alimentação"
        : exceptionReason;

    setSubmitting(true);
    setErrorMsg(null);
    const err = await onSubmit(Number(exceptionGrams), finalReason);
    if (err) {
      setErrorMsg(err);
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feeding-exception-title"
        className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-stone-200 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
              <AlertTriangle aria-hidden="true" className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="feeding-exception-title"
                className="font-bold text-stone-900 text-sm sm:text-base"
              >
                Registrar exceção de alimentação
              </h3>
              <p className="text-xs text-stone-600 truncate">{racao.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Fechar janela"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-xl transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label
              htmlFor="feeding-exception-grams"
              className="font-bold text-stone-800 block mb-1.5 text-xs"
            >
              Quantidade que não foi consumida
            </label>
            <div className="flex items-center gap-2">
              <input
                id="feeding-exception-grams"
                type="number"
                min="1"
                max="5000"
                required
                value={exceptionGrams}
                onChange={(e) =>
                  setExceptionGrams(Math.max(1, Number(e.target.value) || 1))
                }
                className="flex-1 min-h-[44px] px-3 py-2 border border-stone-300 rounded-xl font-bold text-stone-900 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-700"
              />
              <span className="text-stone-700 font-semibold text-xs">
                {racao.unit || "g"}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 mt-2">
              <button
                type="button"
                onClick={() => setExceptionGrams(200)}
                className="min-h-[40px] px-3 py-1.5 bg-stone-100 hover:bg-amber-50 text-stone-800 hover:text-amber-950 rounded-xl text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
              >
                200g (Refeição)
              </button>
              <button
                type="button"
                onClick={() => setExceptionGrams(400)}
                className="min-h-[40px] px-3 py-1.5 bg-stone-100 hover:bg-amber-50 text-stone-800 hover:text-amber-950 rounded-xl text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
              >
                400g (Dia todo)
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="feeding-exception-reason"
              className="font-bold text-stone-800 block mb-1.5 text-xs"
            >
              Motivo da exceção
            </label>
            <select
              id="feeding-exception-reason"
              value={exceptionReason}
              onChange={(e) => setExceptionReason(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-700"
            >
              <option value="Jejum para exames / cirurgia">
                Jejum para exames / cirurgia
              </option>
              <option value="Não comeu a porção da manhã">
                Não comeu a porção da manhã
              </option>
              <option value="Não comeu a porção da noite">
                Não comeu a porção da noite
              </option>
              <option value="Sobrou ração no pote">Sobrou ração no pote</option>
              <option value="Apetite reduzido / comeu menos">
                Apetite reduzido / comeu menos
              </option>
              <option value="Outro">Outro motivo...</option>
            </select>

            {exceptionReason === "Outro" && (
              <div className="mt-2">
                <label htmlFor="feeding-exception-custom" className="sr-only">
                  Descreva o motivo da exceção
                </label>
                <input
                  id="feeding-exception-custom"
                  type="text"
                  placeholder="Descreva o motivo..."
                  value={customExceptionReason}
                  onChange={(e) => setCustomExceptionReason(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-stone-300 rounded-xl text-sm text-stone-900 placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-700"
                />
              </div>
            )}
          </div>

          <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200 text-xs text-amber-950 leading-relaxed flex items-start gap-2.5">
            <Info aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-amber-800" />
            <p>
              <strong>Efeito no estoque:</strong> como o PetRec deduz o consumo regular
              automaticamente, registrar esta exceção manterá{" "}
              <strong className="tabular-nums">+{exceptionGrams}g</strong> no estoque
              disponível.
            </p>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-rose-700">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-200">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 font-semibold text-xs sm:text-sm rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 bg-amber-800 hover:bg-amber-900 disabled:opacity-60 text-white font-bold text-xs sm:text-sm rounded-xl transition shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800 focus-visible:ring-offset-2"
            >
              {submitting ? "Salvando..." : "Confirmar exceção"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SkipMedicationModalProps {
  isOpen: boolean;
  administration: any;
  formattedTime: string;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<string | null>;
}

const DEFAULT_SKIP_REASON = "Vomitou / recusou o medicamento";

export function SkipMedicationModal({
  isOpen,
  administration,
  formattedTime,
  onClose,
  onSubmit,
}: SkipMedicationModalProps) {
  const [skipMedReason, setSkipMedReason] = useState<string>(DEFAULT_SKIP_REASON);
  const [customSkipReason, setCustomSkipReason] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && administration) {
      setSkipMedReason(DEFAULT_SKIP_REASON);
      setCustomSkipReason("");
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen, administration]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen || !administration) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const finalReason =
      skipMedReason === "Outro"
        ? customSkipReason.trim() || "Dose pulada pelo tutor"
        : skipMedReason;

    setSubmitting(true);
    setErrorMsg(null);
    const err = await onSubmit(finalReason);
    if (err) {
      setErrorMsg(err);
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="skip-med-title"
        className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-stone-200 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
              <Pill aria-hidden="true" className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="skip-med-title"
                className="font-bold text-stone-900 text-sm sm:text-base"
              >
                Pular dose (registrar exceção)
              </h3>
              <p className="text-xs text-stone-600 truncate tabular-nums">
                {administration.medication?.name || "Medicamento"} · Horário:{" "}
                {formattedTime}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Fechar janela"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-xl transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label
              htmlFor="skip-med-reason"
              className="font-bold text-stone-800 block mb-1.5 text-xs"
            >
              Motivo de não ter administrado
            </label>
            <select
              id="skip-med-reason"
              value={skipMedReason}
              onChange={(e) => setSkipMedReason(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-rose-700"
            >
              <option value="Vomitou / recusou o medicamento">
                Vomitou / recusou o medicamento
              </option>
              <option value="Esqueci de administrar no horário">
                Esqueci de administrar no horário
              </option>
              <option value="Jejum / orientação veterinária">
                Jejum / orientação veterinária
              </option>
              <option value="Animal ausente (viagem / clínica)">
                Animal ausente (viagem / clínica)
              </option>
              <option value="Outro">Outro motivo...</option>
            </select>

            {skipMedReason === "Outro" && (
              <div className="mt-2">
                <label htmlFor="skip-med-custom" className="sr-only">
                  Descreva o motivo de pular a dose
                </label>
                <input
                  id="skip-med-custom"
                  type="text"
                  placeholder="Descreva o motivo..."
                  value={customSkipReason}
                  onChange={(e) => setCustomSkipReason(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-stone-300 rounded-xl text-sm text-stone-900 placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-rose-700"
                />
              </div>
            )}
          </div>

          <div className="bg-rose-50 p-3.5 rounded-xl border border-rose-200 text-xs text-rose-950 leading-relaxed flex items-start gap-2.5">
            <Info aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-rose-800" />
            <p>
              <strong>Efeito no estoque:</strong> ao marcar esta dose como pulada, o
              PetRec garante que{" "}
              <strong className="tabular-nums">
                {administration.quantity} {administration.medication?.unit || "dose"}
              </strong>{" "}
              permaneça no estoque disponível do medicamento.
            </p>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-rose-700">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-200">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 font-semibold text-xs sm:text-sm rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white font-bold text-xs sm:text-sm rounded-xl transition shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2"
            >
              {submitting ? "Salvando..." : "Confirmar pulo de dose"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
