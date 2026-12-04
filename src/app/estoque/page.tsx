"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { StockForecastBadge } from "@/components/StockForecastBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FeedbackToast, useFeedbackToast } from "@/components/ui/FeedbackToast";
import {
  EditInventoryItemModal,
  InventoryItemRecord,
  NewInventoryItemModal,
  TransactionModal,
  TransactionType,
} from "@/components/estoque/EstoqueModals";
import { formatSafeDate } from "@/lib/dateUtils";
import {
  AlertTriangle,
  Boxes,
  Edit2,
  Minus,
  PenLine,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingDown,
} from "lucide-react";

const CATEGORY_LABELS: Record<string, string> = {
  racao: "Ração",
  petisco: "Petisco",
  medicamento: "Medicamento",
  suplemento: "Suplemento",
  higiene: "Higiene",
  outro: "Outro",
};

export default function EstoquePage() {
  const {
    activePetId,
    setActivePetId,
    pets,
    currentUser,
    permissions,
    refreshTrigger,
    triggerRefresh,
  } = useApp();

  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [routineMode, setRoutineMode] = useState<string>("automatic_by_exception");
  const [isTogglingMode, setIsTogglingMode] = useState(false);

  // Estado para Modal de Transação (Consumo / Entrada / Ajuste / Exceção)
  const [transactionModalState, setTransactionModalState] = useState<{
    item: InventoryItemRecord;
    initialType: TransactionType;
    initialQuantity: string;
  } | null>(null);

  // Estado para Modal de Edição completa do item
  const [editItem, setEditItem] = useState<InventoryItemRecord | null>(null);

  // Estado para Modal de Confirmação de Exclusão
  const [itemToDelete, setItemToDelete] = useState<InventoryItemRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Estado para Modal de Cadastro de Novo Item
  const [showNewItemModal, setShowNewItemModal] = useState(false);

  const { toast, showSuccess, showError, clearToast } = useFeedbackToast();

  useEffect(() => {
    let isCancelled = false;

    async function fetchInventory() {
      const petIdToFetch = activePetId || pets[0]?.id;
      if (!petIdToFetch) {
        setLoading(false);
        setLoadError(null);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const [invRes, dashRes] = await Promise.all([
          fetch(`/api/inventory?petId=${petIdToFetch}`),
          fetch(`/api/dashboard?petId=${petIdToFetch}`),
        ]);

        if (invRes.ok) {
          const data = await invRes.json();
          if (!isCancelled) {
            setItems(data.items || []);
            if (!activePetId && petIdToFetch) {
              setActivePetId(petIdToFetch);
            }
          }
        } else {
          const err = await invRes.json().catch(() => ({}));
          if (!isCancelled) {
            setLoadError(err.error || "Não foi possível carregar os itens de estoque.");
          }
        }

        if (dashRes.ok) {
          const dashData = await dashRes.json();
          if (!isCancelled && dashData.activePet?.routineMode) {
            setRoutineMode(dashData.activePet.routineMode);
          }
        }
      } catch (err) {
        console.error("Erro ao carregar estoque:", err);
        if (!isCancelled) {
          setLoadError(
            "Erro de conexão ao carregar o estoque. Verifique sua internet e tente novamente."
          );
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    fetchInventory();

    return () => {
      isCancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePetId, pets, refreshTrigger]);

  const handleToggleRoutineMode = async (
    newMode: "manual" | "automatic_by_exception"
  ) => {
    const petId = activePetId || pets[0]?.id;
    if (!petId || isTogglingMode) return;

    setIsTogglingMode(true);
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
            ? "Modo por Exceção ativado! Rações e remédios são consumidos automaticamente."
            : "Modo Manual ativado! Estoque deduzido apenas quando você confirmar."
        );
        triggerRefresh();
      } else {
        const err = await res.json().catch(() => ({}));
        showError(err.error || "Não foi possível alterar o modo de rotina.");
      }
    } catch (err) {
      console.error(err);
      showError("Erro de conexão ao alterar o modo de rotina.");
    } finally {
      setIsTogglingMode(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!itemToDelete || isDeleting) return;

    setIsDeleting(true);
    try {
      const itemId = itemToDelete.id || itemToDelete._id;
      const res = await fetch(
        `/api/inventory?id=${itemId}&userId=${currentUser.id}`,
        {
          method: "DELETE",
        }
      );

      if (res.ok) {
        showSuccess(`"${itemToDelete.name}" foi excluído do estoque com sucesso.`);
        setItemToDelete(null);
        triggerRefresh();
      } else {
        const err = await res.json().catch(() => ({}));
        showError(err.error || "Erro ao excluir item do estoque.");
      }
    } catch (err) {
      console.error(err);
      showError("Erro ao excluir item.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleModalSuccess = useCallback(
    (message: string) => {
      showSuccess(message);
      triggerRefresh();
    },
    [showSuccess, triggerRefresh]
  );

  const handleCloseTransactionModal = useCallback(() => {
    setTransactionModalState(null);
  }, []);

  const handleCloseEditModal = useCallback(() => {
    setEditItem(null);
  }, []);

  const handleRequestDeleteFromEdit = useCallback(
    (item: InventoryItemRecord) => {
      setEditItem(null);
      setItemToDelete(item);
    },
    []
  );

  const handleCloseNewModal = useCallback(() => {
    setShowNewItemModal(false);
  }, []);

  const effectivePetId = activePetId || pets[0]?.id || "";

  return (
    <div className="max-w-6xl mx-auto px-4 py-4 sm:py-6 space-y-6">
      <FeedbackToast toast={toast} onDismiss={clearToast} />

      {/* Header da Página */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight flex items-center gap-2.5">
            <Boxes aria-hidden="true" className="w-7 h-7 text-brand-700 shrink-0" />
            <span>Controle Inteligente de Estoque</span>
          </h1>
          <p className="text-sm text-stone-600 mt-1 leading-relaxed">
            O estoque e o consumo real determinam a data ideal de compra com antecedência configurada.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewItemModal(true)}
          className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
        >
          <Plus aria-hidden="true" className="w-4 h-4" />
          <span>Cadastrar Item / Ração</span>
        </button>
      </header>

      {/* Banner de Erro de Carregamento */}
      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3.5 text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              aria-hidden="true"
              className="w-5 h-5 text-rose-700 shrink-0 mt-0.5"
            />
            <p className="text-sm font-medium leading-snug">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={triggerRefresh}
            className="min-h-[40px] px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs sm:text-sm font-bold rounded-xl transition flex items-center justify-center gap-1.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <RotateCcw aria-hidden="true" className="w-4 h-4" />
            <span>Tentar novamente</span>
          </button>
        </div>
      )}

      {/* Banner de Modo de Rotina e Consumo de Estoque */}
      <section
        aria-label="Modo de rotina do estoque"
        className={`rounded-2xl p-4 sm:p-5 border transition-colors ${
          routineMode === "automatic_by_exception"
            ? "bg-gradient-to-r from-brand-50 via-surface-warm to-brand-50 border-brand-200"
            : "bg-gradient-to-r from-amber-50 via-surface-warm to-amber-50 border-amber-200"
        }`}
      >
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`p-2.5 rounded-xl shadow-sm shrink-0 ${
                routineMode === "automatic_by_exception"
                  ? "bg-brand-700 text-white"
                  : "bg-amber-800 text-white"
              }`}
            >
              <Sparkles aria-hidden="true" className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-sm text-stone-900 flex items-center gap-1.5">
                  {routineMode === "automatic_by_exception" ? (
                    <>
                      <RefreshCw
                        aria-hidden="true"
                        className="w-4 h-4 text-brand-700 shrink-0"
                      />
                      <span>Modo por Exceção Ativo (Rotina Regular)</span>
                    </>
                  ) : (
                    <>
                      <PenLine
                        aria-hidden="true"
                        className="w-4 h-4 text-amber-800 shrink-0"
                      />
                      <span>Modo Manual Ativo (Confirmação Pontual)</span>
                    </>
                  )}
                </h2>
                <span
                  className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${
                    routineMode === "automatic_by_exception"
                      ? "bg-brand-100 text-brand-900 border-brand-200"
                      : "bg-amber-100 text-amber-950 border-amber-300"
                  }`}
                >
                  {routineMode === "automatic_by_exception"
                    ? "Automático por Tempo"
                    : "Manual"}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-stone-700 mt-1.5 max-w-2xl leading-relaxed">
                {routineMode === "automatic_by_exception" ? (
                  <>
                    A alimentação e medicamentos são deduzidos automaticamente pelo consumo diário previsto. Registros só são necessários quando houver <strong>exceções</strong> (jejum, sobras de ração ou doses não administradas).
                  </>
                ) : (
                  <>
                    O estoque só é reduzido quando você clica em confirmar cada refeição ou medicamento manualmente.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-stretch md:self-center shrink-0">
            <button
              type="button"
              disabled={isTogglingMode}
              onClick={() =>
                handleToggleRoutineMode(
                  routineMode === "automatic_by_exception"
                    ? "manual"
                    : "automatic_by_exception"
                )
              }
              className={`min-h-[44px] w-full md:w-auto px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition shadow-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 ${
                routineMode === "automatic_by_exception"
                  ? "bg-white hover:bg-stone-100 text-stone-800 border border-stone-300"
                  : "bg-brand-700 hover:bg-brand-800 text-white"
              }`}
            >
              <span>
                {isTogglingMode
                  ? "Alterando..."
                  : routineMode === "automatic_by_exception"
                  ? "Alternar para Modo Manual"
                  : "Ativar Modo por Exceção (Regular)"}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Regra de Ouro Explicativa Banner */}
      <section
        aria-label="Princípio de cálculo de estoque"
        className="bg-stone-900 text-stone-100 rounded-2xl p-4 sm:p-5 border border-stone-800 shadow-sm"
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-brand-800 text-brand-100 rounded-xl shrink-0">
            <TrendingDown aria-hidden="true" className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-white">
              Princípio Central: Previsão Contínua Baseada em Consumo Real
            </h2>
            <p className="text-xs sm:text-sm text-stone-200 mt-1 leading-relaxed">
              O sistema calcula:{" "}
              <code className="bg-stone-800 text-brand-100 px-1.5 py-0.5 rounded font-mono text-xs">
                Quantidade Disponível ÷ Consumo Diário = Dias Restantes
              </code>
              . A data ideal de compra é sempre{" "}
              <code className="bg-stone-800 text-brand-100 px-1.5 py-0.5 rounded font-mono text-xs">
                Término Estimado − Antecedência Mínima (Lead Time)
              </code>
              . Se a data ideal já passou, o status torna-se imediatamente{" "}
              <strong className="text-white">COMPRAR AGORA</strong> com indicação de dias de atraso.
            </p>
          </div>
        </div>
      </section>

      {/* Lista de Itens de Estoque */}
      <section aria-label="Itens cadastrados no estoque">
        {loading ? (
          <div role="status" className="text-center py-12">
            <div className="inline-block animate-spin motion-reduce:animate-none rounded-full h-8 w-8 border-2 border-stone-200 border-t-brand-700 mb-3" />
            <p className="text-stone-600 text-sm font-medium">
              Carregando itens de estoque...
            </p>
          </div>
        ) : items.length === 0 && !loadError ? (
          <div className="text-center py-12 px-4 bg-white rounded-2xl border border-stone-200 shadow-sm">
            <Boxes
              aria-hidden="true"
              className="w-12 h-12 text-stone-500 mx-auto mb-3"
            />
            <p className="text-stone-700 font-semibold text-sm sm:text-base">
              Nenhum item cadastrado no estoque deste pet.
            </p>
            <button
              type="button"
              onClick={() => setShowNewItemModal(true)}
              className="mt-4 min-h-[44px] px-5 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <Plus aria-hidden="true" className="w-4 h-4" />
              <span>Cadastrar Primeiro Item / Ração</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => {
              const fc = item.forecast;
              const formattedEndDate = fc?.estimatedEndDate
                ? formatSafeDate(fc.estimatedEndDate, "dd/MM/yyyy") || "Indeterminado"
                : "Indeterminado";
              const formattedDaysRemaining =
                fc && fc.daysRemaining !== null && fc.daysRemaining !== undefined && Number.isFinite(fc.daysRemaining)
                  ? `~${Math.round(fc.daysRemaining)} dias`
                  : "Sob demanda";
              const isCriticalStatus =
                fc?.status === "COMPRAR AGORA" || fc?.status === "SEM ESTOQUE";

              return (
                <article
                  key={item.id}
                  className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition"
                >
                  <div>
                    {/* Topo do Card com Categoria, Status e Ações Rápidas */}
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="text-xs font-bold uppercase tracking-wider text-stone-700 bg-stone-100 border border-stone-200 px-2.5 py-0.5 rounded-md">
                          {CATEGORY_LABELS[item.category] || item.category}
                        </span>
                        {item.notes && (
                          <span
                            className="text-xs text-stone-600 italic truncate max-w-[140px]"
                            title={item.notes}
                          >
                            • {item.notes}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {fc && (
                          <StockForecastBadge
                            status={fc.status}
                            overdueDays={fc.overdueDays}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setEditItem(item)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-brand-800 hover:bg-brand-50 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                          title="Editar ração / item"
                          aria-label="Editar item"
                        >
                          <Edit2 aria-hidden="true" className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemToDelete(item)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                          title="Excluir ração / item"
                          aria-label="Excluir item"
                        >
                          <Trash2 aria-hidden="true" className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <h3 className="text-base font-bold text-stone-900 leading-snug">
                      {item.name}
                    </h3>

                    {/* Informações Numéricas de Estoque */}
                    <div className="mt-3 p-3 bg-surface-warm border border-stone-200/80 rounded-xl space-y-1.5 text-xs">
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-stone-600">Estoque atual:</span>
                        <strong className="text-stone-900 text-sm font-black tabular-nums">
                          {item.currentQuantity} {item.unit}
                        </strong>
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-stone-600">Consumo diário:</span>
                        <span className="text-stone-800 font-semibold tabular-nums">
                          {item.dailyConsumption} {item.unit}/dia
                        </span>
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-stone-600">Duração estimada:</span>
                        <span className="text-stone-800 font-semibold tabular-nums">
                          {formattedDaysRemaining}
                        </span>
                      </div>

                      <div className="flex justify-between items-center gap-2">
                        <span className="text-stone-600">
                          Antecedência (lead time):
                        </span>
                        <span className="text-stone-800 font-semibold tabular-nums">
                          {item.purchaseLeadTimeDays ?? 7} dias antes
                        </span>
                      </div>
                    </div>

                    {/* Previsão de Compra e Datas */}
                    <div className="mt-3 space-y-1.5 text-xs">
                      <div className="flex justify-between items-center gap-2 text-stone-600">
                        <span>Término estimado:</span>
                        <strong className="text-stone-800 tabular-nums">
                          {formattedEndDate}
                        </strong>
                      </div>

                      <div className="flex justify-between items-center gap-2 text-stone-600">
                        <span>Comprar até:</span>
                        <strong
                          className={`tabular-nums ${
                            isCriticalStatus
                              ? "text-rose-700 font-bold"
                              : "text-stone-800"
                          }`}
                        >
                          {fc?.comprarAteLabel || "Indeterminado"}
                        </strong>
                      </div>

                      {fc?.isOverdue && (
                        <p className="text-xs text-rose-700 font-bold mt-1.5 flex items-start gap-1.5 tabular-nums">
                          <AlertTriangle
                            aria-hidden="true"
                            className="w-4 h-4 shrink-0 mt-0.5"
                          />
                          <span>
                            Prazo ideal ultrapassado há {fc.overdueDays} dia(s)!
                          </span>
                        </p>
                      )}

                      {permissions?.canViewFinancials &&
                        (isCriticalStatus || fc?.status === "ATENÇÃO") && (
                          <div className="mt-2.5 pt-2.5 border-t border-stone-200/80 space-y-2">
                            {item.requiresPrescription ? (
                              <>
                                <p className="text-xs font-semibold text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-snug">
                                  Item com receita: solicite a renovação ao
                                  veterinário com antecedência.
                                </p>
                                {item.purchaseUrl && (
                                  <a
                                    href={`/api/recompra/${encodeURIComponent(item.id)}?channel=web`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-h-[40px] w-full px-3 py-2 bg-white hover:bg-amber-50 text-amber-950 border border-amber-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"
                                  >
                                    <span>Abrir link da farmácia</span>
                                  </a>
                                )}
                              </>
                            ) : item.purchaseUrl ? (
                              <>
                                <a
                                  href={`/api/recompra/${encodeURIComponent(item.id)}?channel=web`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[40px] w-full px-3 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                                >
                                  <span>Recomprar agora</span>
                                </a>
                                <p className="text-xs text-stone-600">
                                  Link de parceiro afiliado (sem custo extra).
                                </p>
                              </>
                            ) : null}
                          </div>
                        )}
                    </div>
                  </div>

                  {/* Botões de Ação na Base do Card */}
                  <div className="mt-4 pt-3 border-t border-stone-200 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setTransactionModalState({
                          item,
                          initialType: "consumption",
                          initialQuantity: String(item.dailyConsumption || 1),
                        })
                      }
                      className="flex-1 min-h-[40px] py-2 px-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                      title="Registrar consumo real"
                    >
                      <Minus aria-hidden="true" className="w-3.5 h-3.5" />
                      <span>Consumo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setTransactionModalState({
                          item,
                          initialType: "purchase",
                          initialQuantity: "",
                        })
                      }
                      className="flex-1 min-h-[40px] py-2 px-2.5 bg-brand-50 hover:bg-brand-100 text-brand-800 border border-brand-200 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                      title="Registrar entrada/compra"
                    >
                      <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                      <span>Entrada</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditItem(item)}
                      className="min-h-[40px] py-2 px-3 bg-white hover:bg-stone-100 text-stone-800 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border border-stone-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                      title="Editar informações completas deste item"
                    >
                      <Edit2 aria-hidden="true" className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setItemToDelete(item)}
                      className="min-h-[40px] min-w-[40px] p-2 bg-white hover:bg-rose-50 text-stone-600 hover:text-rose-700 rounded-xl text-xs transition border border-stone-200 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                      title="Excluir ração / item do estoque"
                      aria-label="Excluir ração / item"
                    >
                      <Trash2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modais extraídos para evitar re-renders na página durante digitação */}
      <TransactionModal
        item={transactionModalState?.item ?? null}
        initialType={transactionModalState?.initialType ?? "consumption"}
        initialQuantity={transactionModalState?.initialQuantity ?? ""}
        activePetId={effectivePetId}
        currentUserId={currentUser.id}
        currentUserName={currentUser.name}
        onClose={handleCloseTransactionModal}
        onSuccess={handleModalSuccess}
        onError={showError}
      />

      <EditInventoryItemModal
        item={editItem}
        currentUserId={currentUser.id}
        onClose={handleCloseEditModal}
        onRequestDelete={handleRequestDeleteFromEdit}
        onSuccess={handleModalSuccess}
        onError={showError}
      />

      <NewInventoryItemModal
        isOpen={showNewItemModal}
        petId={effectivePetId}
        currentUserId={currentUser.id}
        onClose={handleCloseNewModal}
        onSuccess={handleModalSuccess}
        onError={showError}
      />

      <ConfirmDialog
        isOpen={Boolean(itemToDelete)}
        title="Excluir Item do Estoque"
        description={
          itemToDelete
            ? `Tem certeza que deseja remover "${itemToDelete.name}"? Todas as movimentações de consumo, entradas registradas e itens da lista de compras associados a esta ração serão removidos permanentemente. Esta ação não pode ser desfeita.`
            : ""
        }
        confirmLabel="Excluir Definitivamente"
        cancelLabel="Cancelar"
        variant="danger"
        loading={isDeleting}
        onConfirm={handleDeleteItem}
        onCancel={() => {
          if (!isDeleting) {
            setItemToDelete(null);
          }
        }}
      />
    </div>
  );
}
