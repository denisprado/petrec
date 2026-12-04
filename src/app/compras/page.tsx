"use client";

import React, { useId, useState, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { AccessibleModal } from "@/components/ui/AccessibleModal";
import { FeedbackToast, useFeedbackToast } from "@/components/ui/FeedbackToast";
import { formatSafeDate } from "@/lib/dateUtils";
import { buildRecompraPath, getDefaultStoreName } from "@/lib/affiliateLinks";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  Store,
} from "lucide-react";
import { ptBR } from "date-fns/locale";

interface ShoppingItem {
  id: string;
  customName?: string | null;
  quantity?: number | null;
  unit?: string | null;
  isPurchased: boolean;
  purchasedAt?: string | number | Date | null;
  purchasedBy?: { name?: string | null } | null;
  inventoryItem?: { name?: string | null } | null;
}

interface PurchaseLineItem {
  id: string;
  quantity: number;
  total: number;
  inventoryItem?: {
    name?: string | null;
    unit?: string | null;
  } | null;
}

interface PurchaseRecord {
  id: string;
  supplier?: string | null;
  total: number;
  date: string | number | Date;
  user?: { name?: string | null } | null;
  items?: PurchaseLineItem[];
}

interface InventoryItemOption {
  id: string;
  name: string;
  currentQuantity: number;
  unit: string;
}

function formatBRL(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `R$ ${safe.toFixed(2).replace(".", ",")}`;
}

export default function ComprasPage() {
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
  const defaultStoreName = getDefaultStoreName();
  const baseId = useId();

  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Estado de ocupação para evitar cliques duplos em mutações
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [isSubmittingPurchase, setIsSubmittingPurchase] = useState(false);
  const [isAddingShoppingItem, setIsAddingShoppingItem] = useState(false);

  // Modal nova compra formal
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [selectedInvItemId, setSelectedInvItemId] = useState("");
  const [purchaseQty, setPurchaseQty] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [purchaseSupplier, setPurchaseSupplier] = useState("");
  const [purchaseNotes, setPurchaseNotes] = useState("");

  // Modal novo item lista de compras
  const [showAddShoppingModal, setShowAddShoppingModal] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemQty, setNewItemQty] = useState("");
  const [newItemUnit, setNewItemUnit] = useState("");

  const effectivePetId = activePetId || pets[0]?.id || "";
  const activePet = pets.find((p) => p.id === effectivePetId) || pets[0] || null;
  const firstName = currentUser?.name?.trim().split(/\s+/)[0] || "Tutor";

  useEffect(() => {
    let isCancelled = false;

    async function loadData() {
      const petIdToFetch = activePetId || pets[0]?.id;
      if (!petIdToFetch) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const [shopRes, purRes, invRes] = await Promise.all([
          fetch(`/api/shopping-list?petId=${petIdToFetch}`),
          fetch(`/api/purchases?petId=${petIdToFetch}&userId=${currentUser.id}`),
          fetch(`/api/inventory?petId=${petIdToFetch}`),
        ]);

        const [shopJson, purJson, invJson] = await Promise.all([
          shopRes.json().catch(() => null),
          purRes.json().catch(() => null),
          invRes.json().catch(() => null),
        ]);

        if (!shopRes.ok || !purRes.ok || !invRes.ok) {
          const errorMessage =
            shopJson?.error ||
            purJson?.error ||
            invJson?.error ||
            "Não foi possível carregar a lista de compras e o histórico.";
          if (!isCancelled) {
            setLoadError(errorMessage);
          }
          return;
        }

        if (!isCancelled) {
          setShoppingItems(shopJson?.items || []);
          setPurchases(purJson?.purchases || []);
          setInventoryItems(invJson?.items || []);
          setHasLoadedOnce(true);
          if (!activePetId && petIdToFetch) {
            setActivePetId(petIdToFetch);
          }
        }
      } catch (err) {
        console.error("Erro ao carregar dados de compras:", err);
        if (!isCancelled) {
          setLoadError(
            "Falha de conexão ao carregar a lista e o histórico de compras. Tente novamente."
          );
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
  }, [activePetId, pets, currentUser.id, refreshTrigger]);

  // Alternar status de comprado na lista compartilhada
  const togglePurchased = async (item: ShoppingItem) => {
    if (busyItemId === item.id) return;
    if (!currentUser?.id) {
      showError("Sessão expirada. Entre novamente para atualizar a lista.");
      return;
    }

    setBusyItemId(item.id);
    try {
      const res = await fetch("/api/shopping-list", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          isPurchased: !item.isPurchased,
          userId: currentUser.id,
        }),
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        showError(json?.error || "Não foi possível atualizar o status do item.");
        return;
      }

      showSuccess(
        !item.isPurchased
          ? `Marcado como comprado por ${firstName}!`
          : "Item recolocado como pendente."
      );
      triggerRefresh();
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao atualizar o item na lista.");
    } finally {
      setBusyItemId(null);
    }
  };

  // Registrar compra formal (que atualiza estoque, cria transação e zera lista)
  const handleRegisterPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingPurchase) return;

    if (!effectivePetId) {
      showError("Selecione um pet antes de registrar uma compra.");
      return;
    }
    if (!selectedInvItemId || !purchaseQty) {
      showError("Selecione o item de estoque e informe a quantidade adicionada.");
      return;
    }

    const parsedQty = parseFloat(purchaseQty);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      showError("Informe uma quantidade válida maior que zero.");
      return;
    }

    const parsedPrice = purchasePrice ? parseFloat(purchasePrice) : 0;
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      showError("Informe um preço válido.");
      return;
    }

    setIsSubmittingPurchase(true);
    try {
      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          petId: effectivePetId,
          userId: currentUser.id,
          supplier: purchaseSupplier,
          notes: purchaseNotes,
          items: [
            {
              inventoryItemId: selectedInvItemId,
              quantity: parsedQty,
              unitPrice: parsedPrice,
            },
          ],
        }),
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        showError(json?.error || "Não foi possível registrar a compra formal.");
        return;
      }

      showSuccess("Compra registrada, estoque atualizado e previsão recalculada!");
      setShowPurchaseModal(false);
      setSelectedInvItemId("");
      setPurchaseQty("");
      setPurchasePrice("");
      setPurchaseSupplier("");
      setPurchaseNotes("");
      triggerRefresh();
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao registrar a compra formal.");
    } finally {
      setIsSubmittingPurchase(false);
    }
  };

  // Adicionar item avulso na lista de compras
  const handleAddShoppingItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAddingShoppingItem) return;

    const trimmedName = newItemName.trim();
    if (!effectivePetId) {
      showError("Selecione um pet antes de adicionar um item à lista.");
      return;
    }
    if (!trimmedName) {
      showError("Informe o nome do item que deseja adicionar.");
      return;
    }

    const parsedQty = newItemQty ? parseFloat(newItemQty) : null;
    if (parsedQty !== null && (!Number.isFinite(parsedQty) || parsedQty <= 0)) {
      showError("Informe uma quantidade válida maior que zero.");
      return;
    }

    setIsAddingShoppingItem(true);
    try {
      const res = await fetch("/api/shopping-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          petId: effectivePetId,
          customName: trimmedName,
          quantity: parsedQty,
          unit: newItemUnit.trim() || null,
          userId: currentUser.id,
        }),
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        showError(json?.error || "Não foi possível adicionar o item à lista.");
        return;
      }

      showSuccess(`"${trimmedName}" adicionado à lista compartilhada!`);
      setShowAddShoppingModal(false);
      setNewItemName("");
      setNewItemQty("");
      setNewItemUnit("");
      triggerRefresh();
    } catch (err) {
      console.error(err);
      showError("Falha de conexão ao adicionar o item à lista.");
    } finally {
      setIsAddingShoppingItem(false);
    }
  };

  const pendingItems = shoppingItems.filter((i) => !i.isPurchased);
  const boughtItems = shoppingItems.filter((i) => i.isPurchased);

  const invItemSelectId = `${baseId}-purchase-inv-item`;
  const purchaseQtyInputId = `${baseId}-purchase-qty`;
  const purchasePriceInputId = `${baseId}-purchase-price`;
  const purchaseSupplierInputId = `${baseId}-purchase-supplier`;
  const newItemNameInputId = `${baseId}-new-item-name`;
  const newItemQtyInputId = `${baseId}-new-item-qty`;
  const newItemUnitInputId = `${baseId}-new-item-unit`;

  return (
    <div className="max-w-6xl mx-auto px-4 py-4 sm:py-6 space-y-6">
      <FeedbackToast toast={toast} onDismiss={clearToast} />

      {/* Header */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight flex items-center gap-2.5">
            <ShoppingCart aria-hidden="true" className="w-6 h-6 sm:w-7 sm:h-7 text-brand-700 shrink-0" />
            <span>Lista de Compras &amp; Histórico</span>
          </h1>
          <p className="text-sm text-stone-600">
            Lista compartilhada entre todos os tutores com auditoria de quem comprou
            {activePet ? (
              <>
                {" "}
                para <span className="font-semibold text-stone-800">{activePet.name}</span>.
              </>
            ) : (
              "."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setShowAddShoppingModal(true)}
            className="min-h-[44px] flex-1 sm:flex-initial px-4 py-2 bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 rounded-xl text-sm font-bold transition shadow-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <Plus aria-hidden="true" className="w-4 h-4 text-brand-700" />
            <span>Adicionar à Lista</span>
          </button>
          {permissions.canRegisterPurchases && (
            <button
              type="button"
              onClick={() => setShowPurchaseModal(true)}
              className="min-h-[44px] flex-1 sm:flex-initial px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-sm font-bold transition shadow-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <Receipt aria-hidden="true" className="w-4 h-4" />
              <span>Registrar Compra Formal</span>
            </button>
          )}
        </div>
      </header>

      {/* Banner de erro ao carregar dados */}
      {loadError && (
        <div
          role="alert"
          className="bg-white rounded-2xl border border-rose-200 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle aria-hidden="true" className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold text-stone-900">
                Erro ao carregar compras
              </h2>
              <p className="text-sm text-stone-700">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => triggerRefresh()}
            disabled={loading}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-sm font-bold rounded-xl transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <RefreshCw
              aria-hidden="true"
              className={`w-4 h-4 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`}
            />
            <span>Tentar novamente</span>
          </button>
        </div>
      )}

      {/* Estado de carregamento inicial */}
      {loading && !hasLoadedOnce ? (
        <div
          role="status"
          aria-live="polite"
          className="bg-white rounded-2xl border border-stone-200 p-10 text-center shadow-sm space-y-3"
        >
          <Loader2
            aria-hidden="true"
            className="w-7 h-7 text-brand-700 animate-spin motion-reduce:animate-none mx-auto"
          />
          <p className="text-sm font-medium text-stone-700">
            Carregando lista de compras e histórico...
          </p>
        </div>
      ) : (
        /* Grid: Lista Compartilhada vs Histórico de Compras */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Coluna 1: Lista de Compras Compartilhada */}
          <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-stone-900">
                Itens para Comprar (Compartilhado)
              </h2>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full tabular-nums ${
                  pendingItems.length > 0
                    ? "bg-amber-100 text-amber-950"
                    : "bg-brand-100 text-brand-900"
                }`}
              >
                {pendingItems.length} pendente(s)
              </span>
            </div>

            {/* Pendentes */}
            <div className="space-y-2.5">
              {pendingItems.length === 0 ? (
                <div className="py-8 px-4 text-center bg-surface-warm border border-dashed border-stone-300 rounded-xl space-y-1.5">
                  <CheckCircle2
                    aria-hidden="true"
                    className="w-6 h-6 text-brand-700 mx-auto"
                  />
                  <p className="text-sm font-medium text-stone-700">
                    Tudo comprado! Nenhum item pendente na lista.
                  </p>
                </div>
              ) : (
                pendingItems.map((item) => {
                  const checkboxId = `${baseId}-shopping-item-${item.id}`;
                  const itemName = item.customName || item.inventoryItem?.name || "Item";
                  const isBusy = busyItemId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="p-3 bg-surface-warm hover:bg-surface-sand/70 rounded-xl border border-stone-200 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <label
                        htmlFor={checkboxId}
                        className="flex items-center gap-3 cursor-pointer flex-1 min-w-0 min-h-[40px]"
                      >
                        <input
                          id={checkboxId}
                          type="checkbox"
                          checked={item.isPurchased}
                          disabled={isBusy}
                          onChange={() => togglePurchased(item)}
                          className="w-5 h-5 rounded-md accent-brand-700 border-stone-300 cursor-pointer shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-stone-900 break-words">
                            {itemName}
                          </div>
                          {item.quantity != null && (
                            <div className="text-xs text-stone-600 tabular-nums">
                              Quantidade: {item.quantity} {item.unit || ""}
                            </div>
                          )}
                        </div>
                      </label>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {permissions.canViewFinancials &&
                          (() => {
                            const rawLinkedId =
                              (item.inventoryItem as any)?.id ||
                              (item as any).inventoryItemId;
                            const linkedInv = rawLinkedId
                              ? inventoryItems.find(
                                  (inv: any) =>
                                    String(inv.id || inv._id) ===
                                    String(rawLinkedId)
                                )
                              : null;
                            const url = (linkedInv as any)?.purchaseUrl;
                            const reqRx = Boolean(
                              (linkedInv as any)?.requiresPrescription
                            );
                            const linkedName =
                              (linkedInv as any)?.name || itemName;
                            if (!rawLinkedId || (!url && !linkedName.trim())) {
                              return null;
                            }
                            const targetId = String(
                              (linkedInv as any)?.id ||
                                (linkedInv as any)?._id ||
                                rawLinkedId
                            );
                            return (
                              <>
                                {reqRx && (
                                  <span className="text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg">
                                    Exige receita
                                  </span>
                                )}
                                <a
                                  href={buildRecompraPath(targetId, "web")}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[40px] px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold rounded-lg transition inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                                >
                                  <span>
                                    {url
                                      ? reqRx
                                        ? "Abrir farmácia"
                                        : "Recomprar"
                                      : `Comprar na ${defaultStoreName}`}
                                  </span>
                                  <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                                </a>
                              </>
                            );
                          })()}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => togglePurchased(item)}
                          className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-brand-50 border border-stone-300 text-brand-800 text-xs font-bold rounded-lg transition cursor-pointer disabled:opacity-60 shrink-0 inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                        >
                          {isBusy ? (
                            <>
                              <Loader2
                                aria-hidden="true"
                                className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none"
                              />
                              <span>Atualizando...</span>
                            </>
                          ) : (
                            <span>Marcar Comprado</span>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Itens Já Comprados com Auditoria de quem comprou */}
            {boughtItems.length > 0 && (
              <div className="pt-4 border-t border-stone-200 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-600">
                  Comprados Recentemente
                </h3>
                <div className="space-y-2">
                  {boughtItems.map((item) => {
                    const formattedDate = item.purchasedAt
                      ? formatSafeDate(item.purchasedAt, "dd/MM/yyyy", { locale: ptBR }) ||
                        "Hoje"
                      : "Hoje";

                    return (
                      <div
                        key={item.id}
                        className="p-3 bg-stone-50 rounded-xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2
                            aria-hidden="true"
                            className="w-4 h-4 text-brand-700 shrink-0"
                          />
                          <span className="line-through text-stone-600 font-medium break-words">
                            {item.customName || item.inventoryItem?.name}
                          </span>
                        </div>

                        <div className="text-xs text-stone-600 sm:text-right tabular-nums shrink-0">
                          Comprado por{" "}
                          <strong className="text-stone-800">
                            {item.purchasedBy?.name || "Tutor"}
                          </strong>{" "}
                          em {formattedDate}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Coluna 2: Histórico de Compras Realizadas */}
          <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-stone-900">
                Histórico de Compras Realizadas
              </h2>
              {permissions.canViewFinancials && (
                <span className="text-xs font-semibold text-stone-600 bg-stone-100 px-2.5 py-1 rounded-full tabular-nums">
                  {purchases.length} compra(s)
                </span>
              )}
            </div>

            {!permissions.canViewFinancials ? (
              <div className="p-6 sm:p-8 text-center bg-surface-warm border border-stone-200 rounded-xl space-y-3">
                <div className="w-12 h-12 bg-sky-100 text-sky-900 rounded-full flex items-center justify-center mx-auto">
                  <Lock aria-hidden="true" className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-stone-900">
                  Privacidade Financeira Protegida
                </h3>
                <p className="text-xs text-stone-600 max-w-sm mx-auto leading-relaxed">
                  Notas fiscais, custos e histórico de compras são confidenciais dos tutores e
                  proprietários. Como profissional de saúde ou cuidador, suas permissões são
                  direcionadas ao prontuário, receitas e rotinas de cuidado.
                </p>
              </div>
            ) : purchases.length === 0 ? (
              <div className="py-8 px-4 text-center bg-surface-warm border border-dashed border-stone-300 rounded-xl space-y-1.5">
                <Receipt aria-hidden="true" className="w-6 h-6 text-stone-600 mx-auto" />
                <p className="text-sm font-medium text-stone-700">
                  Nenhuma compra registrada ainda.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {purchases.map((pur) => {
                  const formattedPurchaseDate =
                    formatSafeDate(pur.date, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) ||
                    "—";

                  return (
                    <article
                      key={pur.id}
                      className="p-3.5 rounded-xl border border-stone-200 bg-surface-warm space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 font-bold text-stone-900 min-w-0">
                          <Store aria-hidden="true" className="w-4 h-4 text-stone-600 shrink-0" />
                          <span className="truncate">{pur.supplier || "Loja Pet"}</span>
                        </div>
                        <span className="font-extrabold text-brand-800 text-sm tabular-nums shrink-0">
                          {formatBRL(pur.total)}
                        </span>
                      </div>

                      <div className="text-stone-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                        <span>Data: {formattedPurchaseDate}</span>
                        <span>
                          Registrado por:{" "}
                          <strong className="text-stone-800">
                            {pur.user?.name || "Tutor"}
                          </strong>
                        </span>
                      </div>

                      {pur.items && pur.items.length > 0 && (
                        <ul className="pt-2.5 border-t border-stone-200 space-y-1 text-stone-700">
                          {pur.items.map((it) => (
                            <li
                              key={it.id}
                              className="flex items-center justify-between gap-3 tabular-nums"
                            >
                              <span className="min-w-0 truncate">
                                {it.inventoryItem?.name} ({it.quantity}{" "}
                                {it.inventoryItem?.unit})
                              </span>
                              <span className="font-semibold text-stone-800 shrink-0">
                                {formatBRL(it.total)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal Registrar Compra Formal */}
      <AccessibleModal
        isOpen={showPurchaseModal}
        onClose={() => {
          if (!isSubmittingPurchase) setShowPurchaseModal(false);
        }}
        title="Registrar Compra Formal"
        subtitle="Irá abastecer o estoque automaticamente, registrar transação e recalcular a data ideal de compra."
        icon={<Receipt aria-hidden="true" className="w-5 h-5" />}
        iconContainerClassName="bg-brand-50 text-brand-700"
        disableClose={isSubmittingPurchase}
      >
        <form onSubmit={handleRegisterPurchase} className="space-y-4">
          <div>
            <label
              htmlFor={invItemSelectId}
              className="text-xs font-bold text-stone-700 block mb-1.5"
            >
              Item de Estoque Comprado
            </label>
            <select
              id={invItemSelectId}
              required
              disabled={isSubmittingPurchase}
              value={selectedInvItemId}
              onChange={(e) => setSelectedInvItemId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
            >
              <option value="">Selecione o produto...</option>
              {inventoryItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name} (Atual: {it.currentQuantity} {it.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={purchaseQtyInputId}
                className="text-xs font-bold text-stone-700 block mb-1.5"
              >
                Quantidade Adicionada
              </label>
              <input
                id={purchaseQtyInputId}
                type="number"
                step="any"
                min="0.01"
                required
                disabled={isSubmittingPurchase}
                placeholder="Ex: 12000 (g) ou 30"
                value={purchaseQty}
                onChange={(e) => setPurchaseQty(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor={purchasePriceInputId}
                className="text-xs font-bold text-stone-700 block mb-1.5"
              >
                Preço Total (R$)
              </label>
              <input
                id={purchasePriceInputId}
                type="number"
                step="any"
                min="0"
                disabled={isSubmittingPurchase}
                placeholder="Ex: 189.90"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={purchaseSupplierInputId}
              className="text-xs font-bold text-stone-700 block mb-1.5"
            >
              Fornecedor / Pet Shop / Loja
            </label>
            <input
              id={purchaseSupplierInputId}
              type="text"
              disabled={isSubmittingPurchase}
              placeholder="Ex: Cobasi, Petz, DrogaVet"
              value={purchaseSupplier}
              onChange={(e) => setPurchaseSupplier(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSubmittingPurchase}
              onClick={() => setShowPurchaseModal(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-bold text-stone-700 hover:bg-stone-100 rounded-xl transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmittingPurchase}
              className="min-h-[44px] px-5 py-2 text-sm font-bold bg-brand-700 hover:bg-brand-800 text-white rounded-xl transition shadow-sm cursor-pointer disabled:opacity-60 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              {isSubmittingPurchase && (
                <Loader2
                  aria-hidden="true"
                  className="w-4 h-4 animate-spin motion-reduce:animate-none"
                />
              )}
              <span>{isSubmittingPurchase ? "Salvando..." : "Confirmar Compra"}</span>
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* Modal Adicionar Item Avulso à Lista de Compras */}
      <AccessibleModal
        isOpen={showAddShoppingModal}
        onClose={() => {
          if (!isAddingShoppingItem) setShowAddShoppingModal(false);
        }}
        title="Adicionar à Lista de Compras"
        subtitle="Item compartilhado que aparecerá para todos os tutores deste pet."
        icon={<ShoppingBag aria-hidden="true" className="w-5 h-5" />}
        iconContainerClassName="bg-brand-50 text-brand-700"
        disableClose={isAddingShoppingItem}
      >
        <form onSubmit={handleAddShoppingItem} className="space-y-4">
          <div>
            <label
              htmlFor={newItemNameInputId}
              className="text-xs font-bold text-stone-700 block mb-1.5"
            >
              Nome do Item
            </label>
            <input
              id={newItemNameInputId}
              type="text"
              required
              disabled={isAddingShoppingItem}
              placeholder="Ex: Petisco dental, Tapete higiênico, etc."
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={newItemQtyInputId}
                className="text-xs font-bold text-stone-700 block mb-1.5"
              >
                Quantidade
              </label>
              <input
                id={newItemQtyInputId}
                type="number"
                step="any"
                min="0.01"
                disabled={isAddingShoppingItem}
                placeholder="Ex: 2"
                value={newItemQty}
                onChange={(e) => setNewItemQty(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor={newItemUnitInputId}
                className="text-xs font-bold text-stone-700 block mb-1.5"
              >
                Unidade
              </label>
              <input
                id={newItemUnitInputId}
                type="text"
                disabled={isAddingShoppingItem}
                placeholder="Ex: pacotes, un, kg"
                value={newItemUnit}
                onChange={(e) => setNewItemUnit(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm text-stone-900 bg-white border border-stone-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isAddingShoppingItem}
              onClick={() => setShowAddShoppingModal(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-bold text-stone-700 hover:bg-stone-100 rounded-xl transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isAddingShoppingItem}
              className="min-h-[44px] px-5 py-2 text-sm font-bold bg-brand-700 hover:bg-brand-800 text-white rounded-xl transition shadow-sm cursor-pointer disabled:opacity-60 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              {isAddingShoppingItem && (
                <Loader2
                  aria-hidden="true"
                  className="w-4 h-4 animate-spin motion-reduce:animate-none"
                />
              )}
              <span>{isAddingShoppingItem ? "Adicionando..." : "Adicionar"}</span>
            </button>
          </div>
        </form>
      </AccessibleModal>
    </div>
  );
}
