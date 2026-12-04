"use client";

import React, { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Edit2,
  ExternalLink,
  Lightbulb,
  Package,
  Pill,
  Plus,
  Trash2,
} from "lucide-react";
import { AccessibleModal } from "@/components/ui/AccessibleModal";
import { getDefaultStorePreview } from "@/lib/affiliateLinks";
import type { StockCalculationResult } from "@/lib/stockCalculation";

export interface InventoryItemRecord {
  id: string;
  _id?: string;
  name: string;
  category: string;
  unit: string;
  currentQuantity: number;
  dailyConsumption: number;
  purchaseLeadTimeDays?: number;
  notes?: string;
  purchaseUrl?: string;
  requiresPrescription?: boolean;
  forecast?: StockCalculationResult | null;
}

export type TransactionType =
  | "consumption"
  | "purchase"
  | "adjustment"
  | "routine_exception";

export const INVENTORY_CATEGORY_OPTIONS = [
  { value: "racao", label: "Ração" },
  { value: "petisco", label: "Petisco" },
  { value: "suplemento", label: "Suplemento" },
  { value: "higiene", label: "Higiene" },
  { value: "outro", label: "Outro" },
] as const;

export const INVENTORY_UNIT_OPTIONS = [
  { value: "g", label: "Gramas (g)" },
  { value: "kg", label: "Quilos (kg)" },
  { value: "unidades", label: "Unidades" },
  { value: "comprimidos", label: "Comprimidos" },
  { value: "ml", label: "Mililitros (ml)" },
] as const;

const FIELD_CLASS =
  "w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm border border-stone-300 rounded-xl bg-white text-stone-900 placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-brand-700 focus:border-brand-700 transition";
const LABEL_CLASS = "text-xs font-bold text-stone-800 block mb-1.5";
const HINT_CLASS = "text-xs text-stone-600 mt-1 block";

interface ItemFormState {
  name: string;
  category: string;
  unit: string;
  currentQty: string;
  dailyConsumption: string;
  leadTime: string;
  notes: string;
  purchaseUrl: string;
  requiresPrescription: boolean;
}

interface InventoryItemFormFieldsProps {
  values: ItemFormState;
  onChange: <K extends keyof ItemFormState>(key: K, value: ItemFormState[K]) => void;
  showHints?: boolean;
  namePlaceholder: string;
  notesLabel: string;
  notesPlaceholder: string;
  currentQtyPlaceholder?: string;
  dailyConsumptionPlaceholder?: string;
  leadTimePlaceholder?: string;
}

function InventoryItemFormFields({
  values,
  onChange,
  showHints = false,
  namePlaceholder,
  notesLabel,
  notesPlaceholder,
  currentQtyPlaceholder,
  dailyConsumptionPlaceholder,
  leadTimePlaceholder,
}: InventoryItemFormFieldsProps) {
  const nameId = useId();
  const categoryId = useId();
  const unitId = useId();
  const currentQtyId = useId();
  const dailyConsumptionId = useId();
  const leadTimeId = useId();
  const notesId = useId();
  const purchaseUrlId = useId();

  return (
    <>
      <div>
        <label htmlFor={nameId} className={LABEL_CLASS}>
          Nome do Produto / Ração
        </label>
        <input
          id={nameId}
          type="text"
          required
          placeholder={namePlaceholder}
          value={values.name}
          onChange={(e) => onChange("name", e.target.value)}
          className={FIELD_CLASS}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={categoryId} className={LABEL_CLASS}>
            Categoria
          </label>
          <select
            id={categoryId}
            value={values.category}
            onChange={(e) => onChange("category", e.target.value)}
            className={FIELD_CLASS}
          >
            {values.category === "medicamento" && (
              <option value="medicamento">Medicamento</option>
            )}
            {INVENTORY_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <Link
            href="/medicamentos"
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded"
          >
            <Pill aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>Cadastrar medicamento na aba Medicamentos</span>
          </Link>
        </div>

        <div>
          <label htmlFor={unitId} className={LABEL_CLASS}>
            Unidade de Medida
          </label>
          <select
            id={unitId}
            value={values.unit}
            onChange={(e) => onChange("unit", e.target.value)}
            className={FIELD_CLASS}
          >
            {INVENTORY_UNIT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={currentQtyId} className={LABEL_CLASS}>
            Estoque Atual ({values.unit})
          </label>
          <input
            id={currentQtyId}
            type="number"
            step="any"
            required
            placeholder={currentQtyPlaceholder}
            value={values.currentQty}
            onChange={(e) => onChange("currentQty", e.target.value)}
            className={`${FIELD_CLASS} tabular-nums`}
          />
          {showHints && <span className={HINT_CLASS}>Saldo disponível hoje</span>}
        </div>

        <div>
          <label htmlFor={dailyConsumptionId} className={LABEL_CLASS}>
            Consumo Diário ({values.unit}/dia)
          </label>
          <input
            id={dailyConsumptionId}
            type="number"
            step="any"
            required
            placeholder={dailyConsumptionPlaceholder}
            value={values.dailyConsumption}
            onChange={(e) => onChange("dailyConsumption", e.target.value)}
            className={`${FIELD_CLASS} tabular-nums`}
          />
          {showHints && <span className={HINT_CLASS}>Dose ou consumo por dia</span>}
        </div>
      </div>

      <div>
        <label htmlFor={leadTimeId} className={LABEL_CLASS}>
          Antecedência para Compra (Lead Time em dias)
        </label>
        <input
          id={leadTimeId}
          type="number"
          min="1"
          required
          placeholder={leadTimePlaceholder}
          value={values.leadTime}
          onChange={(e) => onChange("leadTime", e.target.value)}
          className={`${FIELD_CLASS} tabular-nums`}
        />
        {showHints && (
          <span className={HINT_CLASS}>
            Quantos dias antes do término emitir o alerta para comprar
          </span>
        )}
      </div>

      <div>
        <label htmlFor={notesId} className={LABEL_CLASS}>
          {notesLabel}
        </label>
        <input
          id={notesId}
          type="text"
          placeholder={notesPlaceholder}
          value={values.notes}
          onChange={(e) => onChange("notes", e.target.value)}
          className={FIELD_CLASS}
        />
      </div>

      <div>
        <label htmlFor={purchaseUrlId} className={LABEL_CLASS}>
          Link de recompra ou farmácia (opcional, https://)
        </label>
        <input
          id={purchaseUrlId}
          type="url"
          placeholder="https://www.loja.com.br/produto"
          value={values.purchaseUrl}
          onChange={(e) => onChange("purchaseUrl", e.target.value)}
          className={FIELD_CLASS}
        />
        <span className={HINT_CLASS}>
          Usado nos alertas de estoque baixo. Em lojas parceiras, o link pode incluir
          tag de afiliado sem custo extra para você.
        </span>
        {!values.purchaseUrl.trim() &&
          (() => {
            const autoPreview = getDefaultStorePreview(values.name);
            if (!autoPreview) return null;
            return (
              <div className="mt-2 p-2.5 bg-brand-50/70 border border-brand-700/20 rounded-xl text-xs text-stone-700 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Sem link? Vamos buscar{" "}
                  <strong className="text-stone-900">
                    &quot;{autoPreview.searchTerm}&quot;
                  </strong>{" "}
                  na {autoPreview.storeName}.
                </span>
                <a
                  href={autoPreview.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-brand-700 hover:text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded"
                >
                  <span>Testar busca</span>
                  <ExternalLink aria-hidden="true" className="w-3 h-3 shrink-0" />
                </a>
              </div>
            );
          })()}
      </div>
    </>
  );
}

interface TransactionModalProps {
  item: InventoryItemRecord | null;
  initialType: TransactionType;
  initialQuantity: string;
  activePetId: string;
  currentUserId: string;
  currentUserName: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function TransactionModal({
  item,
  initialType,
  initialQuantity,
  activePetId,
  currentUserId,
  currentUserName,
  onClose,
  onSuccess,
  onError,
}: TransactionModalProps) {
  const [transactionType, setTransactionType] =
    useState<TransactionType>(initialType);
  const [transQuantity, setTransQuantity] = useState(initialQuantity);
  const [transNotes, setTransNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const qtyId = useId();
  const notesId = useId();

  useEffect(() => {
    if (item) {
      setTransactionType(initialType);
      setTransQuantity(initialQuantity);
      setTransNotes("");
    }
  }, [item, initialType, initialQuantity]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item || !transQuantity || submitting) return;

    const parsedQuantity = parseFloat(transQuantity);
    if (!Number.isFinite(parsedQuantity)) {
      onError("Informe uma quantidade numérica válida.");
      return;
    }

    setSubmitting(true);
    try {
      let body: Record<string, unknown> = {
        inventoryItemId: item.id,
        type: transactionType,
        quantity: parsedQuantity,
        notes: transNotes,
        userId: currentUserId,
        petId: activePetId,
      };

      if (transactionType === "routine_exception") {
        body = {
          action: "feeding_exception",
          inventoryItemId: item.id,
          quantityNotConsumed: parsedQuantity,
          reason: transNotes || "Exceção de alimentação (Jejum / Sobrou ração)",
          userId: currentUserId,
          petId: activePetId,
        };
      }

      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        onSuccess(
          transactionType === "routine_exception"
            ? "Exceção de alimentação registrada! Quantidade mantida no estoque."
            : "Transação registrada e previsão recalculada com sucesso!"
        );
        setTransQuantity("");
        setTransNotes("");
        onClose();
      } else {
        const err = await res.json().catch(() => ({}));
        onError(err.error || "Erro ao registrar transação.");
      }
    } catch (err) {
      console.error(err);
      onError("Erro ao comunicar com o servidor.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={Boolean(item)}
      onClose={onClose}
      title="Registrar Movimentação de Estoque"
      subtitle={
        item
          ? `Item: ${item.name} • Tutor: ${currentUserName || "Tutor"}`
          : undefined
      }
      icon={<Package aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-brand-50 text-brand-700"
      maxWidthClassName="max-w-md"
      disableClose={submitting}
    >
      {item && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset>
            <legend className={LABEL_CLASS}>Tipo da Transação</legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                aria-pressed={transactionType === "consumption"}
                onClick={() => setTransactionType("consumption")}
                className={`min-h-[44px] py-2 px-2 text-xs font-bold rounded-xl border transition cursor-pointer flex items-center justify-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  transactionType === "consumption"
                    ? "bg-stone-900 text-white border-stone-900"
                    : "bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100"
                }`}
              >
                Consumo Extra
              </button>
              <button
                type="button"
                aria-pressed={transactionType === "routine_exception"}
                onClick={() => setTransactionType("routine_exception")}
                className={`min-h-[44px] py-2 px-2 text-xs font-bold rounded-xl border transition cursor-pointer flex items-center justify-center gap-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  transactionType === "routine_exception"
                    ? "bg-rose-700 text-white border-rose-700 shadow-sm"
                    : "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
                }`}
              >
                <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>Exceção / Jejum</span>
              </button>
              <button
                type="button"
                aria-pressed={transactionType === "purchase"}
                onClick={() => setTransactionType("purchase")}
                className={`min-h-[44px] py-2 px-2 text-xs font-bold rounded-xl border transition cursor-pointer flex items-center justify-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  transactionType === "purchase"
                    ? "bg-brand-700 text-white border-brand-700"
                    : "bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100"
                }`}
              >
                Entrada
              </button>
              <button
                type="button"
                aria-pressed={transactionType === "adjustment"}
                onClick={() => setTransactionType("adjustment")}
                className={`min-h-[44px] py-2 px-2 text-xs font-bold rounded-xl border transition cursor-pointer flex items-center justify-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  transactionType === "adjustment"
                    ? "bg-amber-800 text-white border-amber-800"
                    : "bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100"
                }`}
              >
                Ajuste Físico
              </button>
            </div>
            {transactionType === "routine_exception" && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl mt-2.5 text-xs text-rose-900 flex items-start gap-2 leading-relaxed">
                <Lightbulb
                  aria-hidden="true"
                  className="w-4 h-4 text-rose-700 shrink-0 mt-0.5"
                />
                <p>
                  <strong>Registro de Exceção:</strong> Informe a quantidade que o pet{" "}
                  <strong>deixou de comer</strong> (ex: sobrou no prato ou dia de
                  jejum). Essa quantidade será mantida/creditada no estoque para não
                  ser deduzida indevidamente pela rotina.
                </p>
              </div>
            )}
          </fieldset>

          <div>
            <label htmlFor={qtyId} className={LABEL_CLASS}>
              Quantidade ({item.unit})
            </label>
            <input
              id={qtyId}
              type="number"
              step="any"
              required
              value={transQuantity}
              onChange={(e) => setTransQuantity(e.target.value)}
              placeholder={`Ex: ${item.dailyConsumption || 10}`}
              className={`${FIELD_CLASS} tabular-nums`}
            />
          </div>

          <div>
            <label htmlFor={notesId} className={LABEL_CLASS}>
              Observações / Motivo
            </label>
            <input
              id={notesId}
              type="text"
              value={transNotes}
              onChange={(e) => setTransNotes(e.target.value)}
              placeholder="Ex: Refeição da tarde, pacote novo, etc."
              className={FIELD_CLASS}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-200">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 text-white rounded-xl transition shadow-sm cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              {submitting ? "Gravando..." : "Salvar Transação"}
            </button>
          </div>
        </form>
      )}
    </AccessibleModal>
  );
}

interface EditInventoryItemModalProps {
  item: InventoryItemRecord | null;
  currentUserId: string;
  onClose: () => void;
  onRequestDelete: (item: InventoryItemRecord) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function EditInventoryItemModal({
  item,
  currentUserId,
  onClose,
  onRequestDelete,
  onSuccess,
  onError,
}: EditInventoryItemModalProps) {
  const [form, setForm] = useState<ItemFormState>({
    name: "",
    category: "racao",
    unit: "g",
    currentQty: "",
    dailyConsumption: "",
    leadTime: "7",
    notes: "",
    purchaseUrl: "",
    requiresPrescription: false,
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (item) {
      setForm({
        name: item.name || "",
        category: item.category || "racao",
        unit: item.unit || "g",
        currentQty: String(item.currentQuantity ?? 0),
        dailyConsumption: String(item.dailyConsumption ?? 0),
        leadTime: String(item.purchaseLeadTimeDays ?? 7),
        notes: item.notes || "",
        purchaseUrl: item.purchaseUrl || "",
        requiresPrescription: Boolean(item.requiresPrescription),
      });
    }
  }, [item]);

  const handleFieldChange = <K extends keyof ItemFormState>(
    key: K,
    value: ItemFormState[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item || !form.name.trim() || submitting) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id || item._id,
          name: form.name.trim(),
          category: form.category,
          unit: form.unit,
          currentQuantity: parseFloat(form.currentQty || "0"),
          dailyConsumption: parseFloat(form.dailyConsumption || "0"),
          purchaseLeadTimeDays: parseInt(form.leadTime || "7", 10),
          notes: form.notes.trim(),
          purchaseUrl: form.purchaseUrl.trim(),
          requiresPrescription: form.requiresPrescription,
          userId: currentUserId,
        }),
      });

      if (res.ok) {
        onSuccess(`"${form.name.trim()}" atualizado com sucesso!`);
        onClose();
      } else {
        const err = await res.json().catch(() => ({}));
        onError(err.error || "Erro ao atualizar dados do item.");
      }
    } catch (err) {
      console.error(err);
      onError("Erro ao atualizar item.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={Boolean(item)}
      onClose={onClose}
      title="Editar Item de Estoque / Ração"
      subtitle="Atualize nome, categoria, saldo atual, consumo diário ou observações."
      icon={<Edit2 aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-brand-50 text-brand-700"
      maxWidthClassName="max-w-lg"
      disableClose={submitting}
    >
      {item && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <InventoryItemFormFields
            values={form}
            onChange={handleFieldChange}
            showHints
            namePlaceholder="Ex: Ração Premier Formula Adulto Raças Grandes"
            notesLabel="Observações / Marca / Sabor (Opcional)"
            notesPlaceholder="Ex: Sabor frango, embalagem fechada, lote..."
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-200">
            <button
              type="button"
              disabled={submitting}
              onClick={() => onRequestDelete(item)}
              className="min-h-[44px] px-3 py-2 text-xs sm:text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60 rounded-xl transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
            >
              <Trash2 aria-hidden="true" className="w-4 h-4" />
              <span>Excluir este item</span>
            </button>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 text-white rounded-xl transition shadow-sm cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
              >
                {submitting ? "Salvando..." : "Salvar Alterações"}
              </button>
            </div>
          </div>
        </form>
      )}
    </AccessibleModal>
  );
}

interface NewInventoryItemModalProps {
  isOpen: boolean;
  petId: string;
  currentUserId: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

const INITIAL_NEW_FORM: ItemFormState = {
  name: "",
  category: "racao",
  unit: "g",
  currentQty: "",
  dailyConsumption: "",
  leadTime: "7",
  notes: "",
  purchaseUrl: "",
  requiresPrescription: false,
};

export function NewInventoryItemModal({
  isOpen,
  petId,
  currentUserId,
  onClose,
  onSuccess,
  onError,
}: NewInventoryItemModalProps) {
  const [form, setForm] = useState<ItemFormState>(INITIAL_NEW_FORM);
  const [submitting, setSubmitting] = useState(false);

  const handleFieldChange = <K extends keyof ItemFormState>(
    key: K,
    value: ItemFormState[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !petId || submitting) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isNewItem: true,
          petId,
          name: form.name.trim(),
          category: form.category,
          unit: form.unit,
          currentQuantity: parseFloat(form.currentQty || "0"),
          dailyConsumption: parseFloat(form.dailyConsumption || "0"),
          purchaseLeadTimeDays: parseInt(form.leadTime || "7", 10),
          notes: form.notes.trim(),
          purchaseUrl: form.purchaseUrl.trim(),
          requiresPrescription: form.requiresPrescription,
          userId: currentUserId,
        }),
      });

      if (res.ok) {
        const createdName = form.name.trim();
        setForm(INITIAL_NEW_FORM);
        onSuccess(`"${createdName}" adicionado ao estoque com sucesso!`);
        onClose();
      } else {
        const err = await res.json().catch(() => ({}));
        onError(err.error || "Erro ao cadastrar novo item.");
      }
    } catch (err) {
      console.error(err);
      onError("Erro ao cadastrar item no estoque.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title="Cadastrar Item no Estoque"
      subtitle="Adicione rações, suplementos, petiscos ou itens de higiene com controle de duração e compra."
      icon={<Plus aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName="bg-brand-50 text-brand-700"
      maxWidthClassName="max-w-md"
      disableClose={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <InventoryItemFormFields
          values={form}
          onChange={handleFieldChange}
          namePlaceholder="Ex: Ração Golden Formula Frango 15kg"
          notesLabel="Observações (Opcional)"
          notesPlaceholder="Ex: sabor frango & arroz, embalagem fechada"
          currentQtyPlaceholder="Ex: 15000"
          dailyConsumptionPlaceholder="Ex: 350"
          leadTimePlaceholder="Ex: 7"
        />

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-200">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold bg-brand-700 hover:bg-brand-800 text-white rounded-xl transition shadow-sm cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            {submitting ? "Cadastrando..." : "Cadastrar no Estoque"}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}
