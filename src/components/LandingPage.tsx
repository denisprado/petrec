"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import {
  PawPrint,
  MessageCircle,
  Sparkles,
  Boxes,
  Pill,
  HeartPulse,
  ShoppingCart,
  ShieldCheck,
  Mic,
  ArrowRight,
  UserPlus,
  LogIn,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  Lock,
} from "lucide-react";

type PreviewScenario = "exception" | "prescription";

const CORE_PILLARS = [
  {
    icon: Sparkles,
    badgeClass: "bg-brand-50 text-brand-800",
    title: "Modo por Exceção sem registro repetitivo",
    description:
      "A rotina regular de ração e horários de medicamentos segue em dia automaticamente. Você só avisa quando houver desvio — como jejum, sobra no pote ou dose pulada.",
    cue: "Rotina regular automática · Desvios em 1 mensagem",
  },
  {
    icon: Boxes,
    badgeClass: "bg-amber-50 text-amber-900",
    title: "Estoque guiado pelo consumo real e prazo de entrega",
    description:
      "Em vez de lembretes por data fixa, o PetRec cruza o ritmo efetivo de consumo com o prazo de reposição configurado para calcular dias restantes e a data ideal de compra.",
    cue: "Dias restantes · Previsão de término · Data ideal de compra",
  },
  {
    icon: MessageCircle,
    badgeClass: "bg-sky-50 text-sky-900",
    title: "WhatsApp por texto, áudio ou foto sincronizado ao painel",
    description:
      "Envie mensagens livres, áudios ou fotos de receitas e embalagens. O assistente identifica o pet pelo nome e atualiza saldos, agenda e compras em tempo real.",
    cue: "Leitura de receitas e embalagens · Troca de pet pelo nome",
  },
];

const COMPLEMENTARY_CAPABILITIES = [
  {
    icon: HeartPulse,
    badgeClass: "bg-rose-50 text-rose-800",
    title: "Prontuário, vacinas e peso",
    description:
      "Registre pesagens, calendário vacinal, consultas agendadas e anotações clínicas em um histórico único para levar pronto ao atendimento veterinário.",
  },
  {
    icon: ShoppingCart,
    badgeClass: "bg-sky-50 text-sky-900",
    title: "Lista de compras vinculada ao saldo",
    description:
      "Itens próximos do limite crítico entram na lista de compras. Ao lançar uma nova compra no painel ou pelo WhatsApp, o saldo e a previsão recalculam na hora.",
  },
  {
    icon: PawPrint,
    badgeClass: "bg-brand-50 text-brand-800",
    title: "Múltiplos pets na mesma conta",
    description:
      "Acompanhe cães e gatos com rotinas, receitas e estoques independentes, alternando o foco no topo do painel ou mencionando o pet na conversa.",
  },
];

const GETTING_STARTED_STEPS = [
  {
    step: "1",
    title: "Crie sua conta e adicione seus pets",
    description:
      "Cadastre seus dados de acesso e informe a alimentação diária, os medicamentos e o estoque atual de cada pet.",
  },
  {
    step: "2",
    title: "Vincule o WhatsApp e convide sua equipe",
    description:
      "Conecte seu número ao assistente ou compartilhe um código de convite com familiares, cuidadores e veterinários.",
  },
  {
    step: "3",
    title: "Acompanhe tudo por exceção",
    description:
      "Receba avisos antes da data crítica de compra e registre sobras, compras ou doses puladas por texto, áudio ou foto.",
  },
];

const COLLABORATOR_ROLES = [
  {
    role: "Tutores e familiares",
    detail:
      "Acompanham a rotina diária, aprovam novas receitas enviadas pela clínica, controlam compras e configuram quais alertas cada pessoa recebe no WhatsApp.",
  },
  {
    role: "Cuidadores e pet sitters",
    detail:
      "Visualizam horários de refeições, medicações e alertas críticos do período em que estão cuidando do pet, registrando intercorrências com horário e autoria.",
  },
  {
    role: "Veterinários e clínicas",
    detail:
      "Prescrevem medicações, registram vacinas, consultas e notas técnicas com acesso restrito — dados financeiros e compras ficam ocultos para profissionais externos.",
  },
];

const CLINICAL_SAFEGUARDS = [
  {
    icon: CheckCircle2,
    iconClass: "text-brand-800",
    label: "Aprovação do tutor em prescrições:",
    text: "receitas inseridas por veterinários aguardam confirmação do tutor antes de alterar horários e saldo.",
  },
  {
    icon: Lock,
    iconClass: "text-amber-900",
    label: "Notas clínicas reservadas:",
    text: "anotações marcadas como exclusivas para profissionais ficam restritas a veterinários e equipe da clínica, sem envio para tutores.",
  },
  {
    icon: ShieldCheck,
    iconClass: "text-sky-900",
    label: "Controle e proteção conforme a LGPD:",
    text: "autenticação em sessão segura, histórico de atividades por participante e exclusão completa dos dados do pet sob decisão do tutor.",
  },
];

export function LandingPage() {
  const { openAuthModal, isAuthenticated, setShowLandingPage, currentUser } =
    useApp();
  const [scenario, setScenario] = useState<PreviewScenario>("exception");

  const firstName = currentUser?.name?.trim().split(/\s+/)[0] || "sua conta";

  return (
    <div className="bg-surface-warm text-stone-900">
      {/* Band 1: Hero acolhedor + Prévia interativa Painel ↔ WhatsApp */}
      <section className="bg-surface-warm">
        <div className="max-w-6xl mx-auto px-4 pt-10 pb-14 sm:pt-14 sm:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Coluna Esquerda: Proposta de Valor + CTAs */}
          <div className="lg:col-span-6 space-y-6">
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-[-0.02em] leading-[1.08] text-stone-900 text-balance">
              Ração, remédios e saúde do seu pet em dia — direto pelo WhatsApp.
            </h1>

            <p className="text-base sm:text-lg text-stone-700 leading-relaxed max-w-[56ch]">
              O <strong className="font-semibold text-stone-900">PetRec</strong>{" "}
              acompanha a rotina regular automaticamente e calcula quando a ração ou
              os medicamentos vão acabar. Você só avisa quando algo muda — por texto,
              áudio ou foto.
            </p>

            {/* CTAs */}
            {isAuthenticated ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowLandingPage(false)}
                  className="min-h-[48px] px-6 py-3 bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm rounded-2xl shadow-sm transition motion-reduce:transition-none flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                >
                  <LayoutDashboard aria-hidden="true" className="w-4 h-4" />
                  <span>Abrir painel de {firstName}</span>
                  <ArrowRight aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => openAuthModal("register")}
                  className="min-h-[48px] px-6 py-3 bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm rounded-2xl shadow-sm transition motion-reduce:transition-none flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                >
                  <UserPlus aria-hidden="true" className="w-4 h-4" />
                  <span>Criar conta</span>
                  <ArrowRight aria-hidden="true" className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal("login")}
                  className="min-h-[48px] px-5 py-3 bg-white hover:bg-stone-100 text-stone-900 border border-stone-300 font-bold text-sm rounded-2xl transition motion-reduce:transition-none flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                >
                  <LogIn aria-hidden="true" className="w-4 h-4" />
                  <span>Entrar</span>
                </button>
              </div>
            )}

            {/* Destaques reais sem métricas fabricadas ou avatares sem contexto */}
            <ul className="pt-4 border-t border-stone-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-medium text-stone-700">
              <li className="flex items-center gap-2">
                <Mic aria-hidden="true" className="w-4 h-4 text-brand-700 shrink-0" />
                <span>Texto, áudio e foto</span>
              </li>
              <li className="flex items-center gap-2">
                <PawPrint aria-hidden="true" className="w-4 h-4 text-pet-amber shrink-0" />
                <span>Múltiplos pets na conta</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck aria-hidden="true" className="w-4 h-4 text-pet-sky shrink-0" />
                <span>Família e veterinário</span>
              </li>
            </ul>
          </div>

          {/* Coluna Direita: Prévia Interativa Painel ↔ WhatsApp */}
          <div className="lg:col-span-6">
            <div className="bg-white rounded-3xl border border-stone-200/90 shadow-[0_20px_50px_-24px_rgba(28,25,23,0.16)] overflow-hidden divide-y divide-stone-200/80">
              {/* Cabeçalho honesto da simulação */}
              <div className="px-5 py-3.5 bg-surface-sand/60 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageCircle aria-hidden="true" className="w-4 h-4 text-brand-700 shrink-0" />
                  <span className="text-xs font-bold text-stone-900">
                    WhatsApp sincronizado ao painel
                  </span>
                </div>
                <span className="text-xs font-medium text-stone-600">
                  Exemplo ilustrativo
                </span>
              </div>

              {/* Abas de cenário interativo */}
              <div
                role="tablist"
                aria-label="Exemplos de uso no WhatsApp e painel"
                className="px-4 py-3 bg-white flex flex-wrap gap-2"
              >
                <button
                  type="button"
                  role="tab"
                  id="tab-exception"
                  aria-selected={scenario === "exception"}
                  aria-controls="panel-exception"
                  onClick={() => setScenario("exception")}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                    scenario === "exception"
                      ? "bg-brand-50 text-brand-800 border border-brand-700/25"
                      : "bg-stone-100 text-stone-700 hover:bg-stone-200/70 border border-transparent"
                  }`}
                >
                  Exceção de alimentação
                </button>
                <button
                  type="button"
                  role="tab"
                  id="tab-prescription"
                  aria-selected={scenario === "prescription"}
                  aria-controls="panel-prescription"
                  onClick={() => setScenario("prescription")}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                    scenario === "prescription"
                      ? "bg-brand-50 text-brand-800 border border-brand-700/25"
                      : "bg-stone-100 text-stone-700 hover:bg-stone-200/70 border border-transparent"
                  }`}
                >
                  Receita e aprovação
                </button>
              </div>

              {/* Conteúdo do cenário ativo */}
              {scenario === "exception" ? (
                <div
                  role="tabpanel"
                  id="panel-exception"
                  aria-labelledby="tab-exception"
                  className="p-5 space-y-4"
                >
                  <div className="space-y-3 text-xs sm:text-sm">
                    <div className="flex justify-end">
                      <div className="bg-brand-700 text-white px-4 py-2.5 rounded-2xl rounded-tr-sm max-w-[85%] shadow-sm font-medium leading-snug">
                        “Gengibre deixou metade do pote hoje cedo”
                      </div>
                    </div>
                    <div className="flex justify-start">
                      <div className="bg-surface-warm border border-stone-200 text-stone-900 px-4 py-3 rounded-2xl rounded-tl-sm max-w-[92%] space-y-1.5">
                        <div className="font-bold text-brand-800 flex items-center gap-1.5 text-xs sm:text-sm">
                          <Clock aria-hidden="true" className="w-4 h-4 shrink-0" />
                          <span>Exceção registrada no consumo</span>
                        </div>
                        <p className="text-xs text-stone-700 leading-relaxed">
                          120 g preservados no saldo da Ração Renal. A previsão de
                          reposição foi recalculada automaticamente.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Leitura sincronizada do painel (sem card aninhado) */}
                  <div className="border-t border-stone-200 pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-600">
                        Painel de estoque · Gengibre
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-50 text-brand-800 text-xs font-semibold">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full bg-pet-emerald"
                        />
                        <span>Estoque em dia</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="text-xs text-stone-600">
                          Ração Renal 7,5 kg
                        </div>
                        <div className="text-sm font-bold text-stone-900 tabular-nums mt-0.5">
                          Restam 32 dias
                        </div>
                        <div className="text-xs text-stone-600">
                          Consumo real ajustado hoje
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-stone-600">
                          Data ideal de compra
                        </div>
                        <div className="text-sm font-bold text-brand-800 tabular-nums mt-0.5">
                          Até 18/05
                        </div>
                        <div className="text-xs text-stone-600">
                          Inclui 5 dias de prazo de entrega
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  role="tabpanel"
                  id="panel-prescription"
                  aria-labelledby="tab-prescription"
                  className="p-5 space-y-4"
                >
                  <div className="space-y-3 text-xs sm:text-sm">
                    <div className="flex justify-end">
                      <div className="bg-brand-700 text-white px-4 py-2.5 rounded-2xl rounded-tr-sm max-w-[85%] shadow-sm font-medium leading-snug">
                        “Receita do Gengibre: Sepurim 20 mg, 1 comp. às 08h e 20h por
                        14 dias”
                      </div>
                    </div>
                    <div className="flex justify-start">
                      <div className="bg-surface-warm border border-stone-200 text-stone-900 px-4 py-3 rounded-2xl rounded-tl-sm max-w-[92%] space-y-1.5">
                        <div className="font-bold text-amber-900 flex items-center gap-1.5 text-xs sm:text-sm">
                          <Pill aria-hidden="true" className="w-4 h-4 shrink-0" />
                          <span>Receita lida — aguardando sua confirmação</span>
                        </div>
                        <p className="text-xs text-stone-700 leading-relaxed">
                          Identifiquei Sepurim 20 mg (08:00 e 20:00, 28 comprimidos).
                          Confirme no painel ou responda “aprovar” para ativar a agenda
                          e o controle de estoque.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Leitura sincronizada da agenda (sem card aninhado) */}
                  <div className="border-t border-stone-200 pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-600">
                        Agenda de medicações · Gengibre
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 text-xs font-semibold">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full bg-pet-amber"
                        />
                        <span>Aguardando tutor</span>
                      </span>
                    </div>

                    <div className="pt-1 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-stone-100">
                        <div>
                          <span className="font-bold text-stone-900">
                            Sepurim 20 mg
                          </span>
                          <span className="text-stone-600 ml-2 tabular-nums">
                            08:00 e 20:00
                          </span>
                        </div>
                        <span className="font-semibold text-amber-900">
                          Pendente de aprovação
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 py-1">
                        <div>
                          <span className="font-bold text-stone-900">
                            Retenic 5 mg
                          </span>
                          <span className="text-stone-600 ml-2 tabular-nums">
                            20:00
                          </span>
                        </div>
                        <span className="font-semibold text-brand-800">
                          Ativo (Modo por Exceção)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Band 2: Os 3 Pilares do PetRec + Capacidades complementares */}
      <section
        id="funcionalidades"
        className="scroll-mt-28 md:scroll-mt-20 bg-white border-y border-stone-200/80 py-14 sm:py-20"
      >
        <div className="max-w-6xl mx-auto px-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 text-balance">
              Pensado para a rotina real de quem cuida todos os dias
            </h2>
            <p className="text-base text-stone-700 leading-relaxed max-w-[65ch] mt-3">
              Em vez de exigir marcações repetitivas o dia inteiro, o PetRec combina
              painel web e WhatsApp em uma única fonte de verdade.
            </p>
          </div>

          {/* 3 pilares principais em lista editorial dividida por filetes */}
          <div className="mt-10 divide-y divide-stone-200 border-t border-b border-stone-200">
            {CORE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="py-7 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start"
                >
                  <div className="md:col-span-5 flex items-start gap-3.5">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${pillar.badgeClass}`}
                    >
                      <Icon aria-hidden="true" className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-stone-900 leading-snug">
                      {pillar.title}
                    </h3>
                  </div>
                  <div className="md:col-span-7 space-y-2">
                    <p className="text-sm sm:text-base text-stone-700 leading-relaxed max-w-[65ch]">
                      {pillar.description}
                    </p>
                    <p className="text-xs font-semibold text-stone-600">
                      {pillar.cue}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Capacidades complementares sem cards redundantes */}
          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
            {COMPLEMENTARY_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="space-y-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${cap.badgeClass}`}
                  >
                    <Icon aria-hidden="true" className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-bold text-stone-900">
                    {cap.title}
                  </h3>
                  <p className="text-sm text-stone-700 leading-relaxed">
                    {cap.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Band 3: Como Começar */}
      <section
        id="como-funciona"
        className="scroll-mt-28 md:scroll-mt-20 bg-surface-warm py-14 sm:py-20"
      >
        <div className="max-w-6xl mx-auto px-4">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900">
              Como começar no PetRec
            </h2>
            <p className="text-base text-stone-700 leading-relaxed max-w-[60ch] mt-3">
              Configure a rotina uma vez e atualize o cuidado falando como no dia a
              dia.
            </p>
          </div>

          <ol className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
            {GETTING_STARTED_STEPS.map((item) => (
              <li
                key={item.step}
                className="border-t-2 border-brand-700/25 pt-5 space-y-2.5"
              >
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-xl bg-brand-700 text-white font-bold text-sm tabular-nums flex items-center justify-center"
                >
                  {item.step}
                </div>
                <h3 className="text-base font-bold text-stone-900">
                  {item.title}
                </h3>
                <p className="text-sm text-stone-700 leading-relaxed">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Band 4: Colaboração, Segurança Clínica e Privacidade (LGPD) */}
      <section
        id="privacidade"
        className="scroll-mt-28 md:scroll-mt-20 bg-white border-y border-stone-200/80 py-14 sm:py-20"
      >
        <div className="max-w-6xl mx-auto px-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 text-balance">
              Família, cuidadores e veterinários conectados com privacidade sob medida
            </h2>
            <p className="text-base text-stone-700 leading-relaxed max-w-[65ch] mt-3">
              Cada perfil enxerga apenas o necessário para cuidar do pet com segurança,
              preservando dados financeiros e sigilo clínico.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-6 space-y-5">
              <h3 className="text-lg font-bold text-stone-900">
                Quem participa do cuidado
              </h3>
              <dl className="divide-y divide-stone-200 border-t border-b border-stone-200">
                {COLLABORATOR_ROLES.map((item) => (
                  <div key={item.role} className="py-4 space-y-1">
                    <dt className="text-sm font-bold text-stone-900">
                      {item.role}
                    </dt>
                    <dd className="text-sm text-stone-700 leading-relaxed">
                      {item.detail}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:col-span-6 rounded-2xl bg-surface-warm border border-stone-200/90 p-6 sm:p-7 space-y-5">
              <h3 className="text-lg font-bold text-stone-900">
                Regras clínicas e proteção de dados (LGPD)
              </h3>
              <ul className="space-y-4">
                {CLINICAL_SAFEGUARDS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.label} className="flex items-start gap-3">
                      <Icon
                        aria-hidden="true"
                        className={`w-5 h-5 shrink-0 mt-0.5 ${item.iconClass}`}
                      />
                      <p className="text-sm text-stone-700 leading-relaxed">
                        <strong className="font-semibold text-stone-900">
                          {item.label}
                        </strong>{" "}
                        {item.text}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Band 5: Banner CTA Final */}
      <section className="bg-surface-warm py-14 sm:py-20">
        <div className="max-w-6xl mx-auto px-4">
          <div className="bg-brand-900 text-white rounded-3xl px-6 py-10 sm:px-10 sm:py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-[0_24px_48px_-24px_rgba(6,78,59,0.45)]">
            <div className="space-y-2.5 max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                Centralize a rotina e o estoque dos seus pets em um só lugar
              </h2>
              <p className="text-sm sm:text-base text-brand-100 leading-relaxed">
                Crie sua conta ou acesse o painel para conectar o WhatsApp, acompanhar
                os saldos em tempo real e compartilhar o cuidado com tranquilidade.
              </p>
            </div>

            {!isAuthenticated ? (
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => openAuthModal("register")}
                  className="min-h-[48px] px-5 py-3 bg-white text-brand-900 hover:bg-brand-50 font-bold text-sm rounded-2xl shadow-sm transition motion-reduce:transition-none flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-900"
                >
                  <UserPlus aria-hidden="true" className="w-4 h-4" />
                  <span>Criar conta</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal("login")}
                  className="min-h-[48px] px-5 py-3 bg-brand-800 hover:bg-brand-700 text-white border border-brand-500/40 font-bold text-sm rounded-2xl transition motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-900"
                >
                  Entrar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowLandingPage(false)}
                className="min-h-[48px] px-5 py-3 bg-white text-brand-900 hover:bg-brand-50 font-bold text-sm rounded-2xl shadow-sm transition motion-reduce:transition-none flex items-center gap-2 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-900"
              >
                <LayoutDashboard aria-hidden="true" className="w-4 h-4" />
                <span>Abrir painel de {firstName}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Band 6: Rodapé Funcional */}
      <footer className="border-t border-stone-200 bg-white py-8">
        <div className="max-w-6xl mx-auto px-4 space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-2 font-bold text-sm text-stone-900">
              <PawPrint aria-hidden="true" className="w-4 h-4 text-brand-700 shrink-0" />
              <span>PetRec — Rotina, estoque e prontuário colaborativo do pet</span>
            </div>

            <nav
              aria-label="Navegação do rodapé"
              className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs font-semibold text-stone-700"
            >
              <a
                href="#funcionalidades"
                className="min-h-[44px] inline-flex items-center hover:text-brand-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:rounded-md"
              >
                Recursos
              </a>
              <a
                href="#como-funciona"
                className="min-h-[44px] inline-flex items-center hover:text-brand-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:rounded-md"
              >
                Como começar
              </a>
              <a
                href="#privacidade"
                className="min-h-[44px] inline-flex items-center hover:text-brand-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:rounded-md"
              >
                Privacidade e LGPD
              </a>
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => setShowLandingPage(false)}
                  className="min-h-[44px] inline-flex items-center text-brand-800 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:rounded-md"
                >
                  Abrir painel
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openAuthModal("login")}
                    className="min-h-[44px] inline-flex items-center hover:text-brand-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:rounded-md"
                  >
                    Entrar
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal("register")}
                    className="min-h-[44px] inline-flex items-center text-brand-800 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:rounded-md"
                  >
                    Criar conta
                  </button>
                </>
              )}
            </nav>
          </div>

          <div className="border-t border-stone-200/80 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-stone-600">
            <span>
              Dados usados exclusivamente para acompanhar a rotina dos pets cadastrados.
            </span>
            <span>
              Sincronização de rotinas em horário de Brasília (America/Sao_Paulo).
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
