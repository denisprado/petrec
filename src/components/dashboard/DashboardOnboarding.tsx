"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Heart,
  KeyRound,
  MessageCircle,
  Plus,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { PetModal } from "@/components/PetModal";

interface DashboardOnboardingProps {
  currentUser: any;
  onPetLinkedOrCreated: (petId?: string) => void;
  onNotifySuccess: (message: string) => void;
  onOpenProfile: () => void;
}

const WHATSAPP_BOT_NUMBER = (
  process.env.NEXT_PUBLIC_WHATSAPP_BOT_NUMBER || "15551874911"
).replace(/[^\d]/g, "");

export function DashboardOnboarding({
  currentUser,
  onPetLinkedOrCreated,
  onNotifySuccess,
  onOpenProfile,
}: DashboardOnboardingProps) {
  const [showNewPetModal, setShowNewPetModal] = useState(false);
  const [onboardingPhone, setOnboardingPhone] = useState("");
  const [connectingOnboardingWa, setConnectingOnboardingWa] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [joinCodeError, setJoinCodeError] = useState<string | null>(null);

  const firstName = currentUser?.name?.trim().split(/\s+/)[0] || "Tutor";
  const hasConnectedWa = Boolean(currentUser?.whatsappPhoneNumber);
  const waHref = `https://wa.me/${WHATSAPP_BOT_NUMBER || "15551874911"}?text=Oi`;

  const handleQuickConnectWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardingPhone.trim() || !currentUser?.id || connectingOnboardingWa) {
      return;
    }

    setConnectingOnboardingWa(true);
    setWaError(null);
    try {
      const res = await fetch("/api/whatsapp/pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          phone: onboardingPhone.trim(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setWaError(
          json?.error ||
            "Não foi possível conectar seu WhatsApp. Verifique o número com DDD e tente novamente."
        );
        return;
      }
      onNotifySuccess("WhatsApp conectado à sua conta.");
      setOnboardingPhone("");
      onPetLinkedOrCreated();
    } catch {
      setWaError("Falha de conexão ao tentar vincular seu WhatsApp.");
    } finally {
      setConnectingOnboardingWa(false);
    }
  };

  const handleJoinByCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || !currentUser?.id || joiningByCode) return;

    setJoiningByCode(true);
    setJoinCodeError(null);
    try {
      const res = await fetch("/api/tutores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join_by_code",
          userId: currentUser.id,
          code: joinCode.trim(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setJoinCodeError(json?.error || "Código ou ID não encontrado.");
        return;
      }
      setJoinCode("");
      onNotifySuccess(
        `Você se vinculou a ${json?.pet?.name || "um pet"} com sucesso.`
      );
      onPetLinkedOrCreated(json?.pet?.id);
    } catch {
      setJoinCodeError("Falha de conexão ao tentar vincular pelo código.");
    } finally {
      setJoiningByCode(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 sm:py-14 space-y-6">
      {/* Boas-vindas & Cadastro do 1º Pet */}
      <section className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 text-center space-y-5 shadow-sm">
        <div className="w-16 h-16 rounded-3xl bg-brand-50 text-brand-700 border border-brand-700/15 flex items-center justify-center mx-auto">
          <Heart aria-hidden="true" className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
            Bem-vindo ao PetRec, {firstName}
          </h1>
          <p className="text-sm text-stone-700 max-w-lg mx-auto leading-relaxed">
            Comece adicionando seu primeiro pet pelo botão abaixo{" "}
            <strong className="font-semibold text-stone-900">
              ou diretamente pelo WhatsApp
            </strong>{" "}
            para acompanhar medicamentos, ração, estoque e vacinas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewPetModal(true)}
          className="min-h-[48px] inline-flex items-center gap-2 px-6 py-3 bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm rounded-2xl shadow-sm transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
        >
          <Plus aria-hidden="true" className="w-4 h-4" />
          <span>Cadastrar meu primeiro pet</span>
        </button>
      </section>

      {/* Vincular a um Pet Existente (Código ou ID) */}
      <section className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 space-y-3.5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-900 border border-sky-200 flex items-center justify-center shrink-0">
            <KeyRound aria-hidden="true" className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-stone-900">
              Vincular a um pet existente (código ou ID)
            </h2>
            <p className="text-xs text-stone-600 leading-relaxed mt-0.5">
              Outro tutor já cadastrou o pet? Cole o código de convite (
              <strong className="font-semibold text-stone-800">CONV-...</strong>),
              código do pet (
              <strong className="font-semibold text-stone-800">PET-...</strong>) ou o
              ID para acompanhar juntos.
            </p>
          </div>
        </div>

        <form onSubmit={handleJoinByCodeSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="onboarding-join-code" className="sr-only">
            Código de convite, código do pet ou ID
          </label>
          <input
            id="onboarding-join-code"
            type="text"
            required
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Ex: CONV-7K9M2P, PET-8A2C4F ou ID do pet"
            className="flex-1 min-h-[44px] px-3.5 py-2 text-sm font-mono border border-stone-300 rounded-xl text-stone-900 placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-brand-700"
          />
          <button
            type="submit"
            disabled={joiningByCode}
            className="min-h-[44px] px-5 py-2.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold rounded-xl transition motion-reduce:transition-none cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            {joiningByCode ? "Vinculando..." : "Vincular ao pet"}
          </button>
        </form>

        {joinCodeError && (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {joinCodeError}
          </p>
        )}
      </section>

      {/* Onboarding do Assistente WhatsApp */}
      <section className="bg-surface-sand/60 rounded-3xl border border-brand-700/20 p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-700 text-white flex items-center justify-center shadow-sm shrink-0">
              <MessageCircle aria-hidden="true" className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Como usar o PetRec pelo WhatsApp
              </h2>
              <p className="text-xs text-stone-700 mt-0.5 leading-relaxed">
                Converse naturalmente, mande áudios ou fotos de receitas sem precisar
                abrir o painel.
              </p>
            </div>
          </div>

          {hasConnectedWa ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-brand-100 text-brand-900 border border-brand-700/25 px-3 py-1.5 rounded-full self-start sm:self-center shrink-0 tabular-nums">
              <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 text-brand-700" />
              <span>Conectado: {currentUser.whatsappPhoneNumber}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-amber-100 text-amber-950 border border-amber-300 px-3 py-1.5 rounded-full self-start sm:self-center shrink-0">
              <Smartphone aria-hidden="true" className="w-3.5 h-3.5 text-amber-900" />
              <span>Conecte seu número</span>
            </span>
          )}
        </div>

        {!hasConnectedWa && (
          <div className="space-y-2">
            <form
              onSubmit={handleQuickConnectWhatsapp}
              className="flex flex-col sm:flex-row gap-2.5 bg-white p-3 rounded-2xl border border-stone-200"
            >
              <label htmlFor="onboarding-wa-phone" className="sr-only">
                Número do WhatsApp com DDD
              </label>
              <input
                id="onboarding-wa-phone"
                type="tel"
                required
                value={onboardingPhone}
                onChange={(e) => setOnboardingPhone(e.target.value)}
                placeholder="Seu WhatsApp com DDD (ex: 19999999999)"
                className="flex-1 min-h-[44px] px-3.5 py-2 text-sm border border-stone-300 rounded-xl text-stone-900 placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-brand-700"
              />
              <button
                type="submit"
                disabled={connectingOnboardingWa}
                className="min-h-[44px] px-5 py-2.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold rounded-xl transition motion-reduce:transition-none cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
              >
                {connectingOnboardingWa ? "Conectando..." : "Conectar WhatsApp"}
              </button>
            </form>

            {waError && (
              <p role="alert" className="text-xs font-semibold text-rose-700 px-1">
                {waError}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200/90 space-y-1">
            <div className="font-bold text-stone-900">1. Cadastre seu pet</div>
            <p className="text-xs text-stone-700 leading-relaxed">
              Envie por exemplo: <em>&ldquo;Bidu, cão, 10 kg&rdquo;</em> ou{" "}
              <em>&ldquo;Tenho uma gata chamada Luna&rdquo;</em>.
            </p>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200/90 space-y-1">
            <div className="font-bold text-stone-900">2. Informe rotina e estoque</div>
            <p className="text-xs text-stone-700 leading-relaxed">
              Diga: <em>&ldquo;Comprei 15 kg de ração&rdquo;</em> ou{" "}
              <em>&ldquo;Bidu toma Sepurim 20 mg&rdquo;</em>.
            </p>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200/90 space-y-1">
            <div className="font-bold text-stone-900">3. Áudios, fotos e exceções</div>
            <p className="text-xs text-stone-700 leading-relaxed">
              Mande foto de receita ou avise:{" "}
              <em>&ldquo;Deixou metade do pote hoje&rdquo;</em>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            className="min-h-[44px] px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition motion-reduce:transition-none shadow-sm inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <MessageCircle aria-hidden="true" className="w-4 h-4" />
            <span>Conversar no WhatsApp</span>
            <ExternalLink aria-hidden="true" className="w-3.5 h-3.5" />
          </a>
          <Link
            href="/whatsapp"
            className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-brand-50 text-brand-900 border border-brand-700/25 rounded-xl text-xs font-bold transition motion-reduce:transition-none inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <Sparkles aria-hidden="true" className="w-4 h-4 text-brand-700" />
            <span>Testar no simulador web</span>
          </Link>
          <button
            type="button"
            onClick={onOpenProfile}
            className="min-h-[44px] px-3 py-2 text-xs font-semibold text-stone-700 hover:text-stone-900 underline cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            Editar meu perfil
          </button>
        </div>
      </section>

      <PetModal
        isOpen={showNewPetModal}
        onClose={() => setShowNewPetModal(false)}
        mode="create"
        onSuccess={(pet) => onPetLinkedOrCreated(pet.id)}
      />
    </div>
  );
}
