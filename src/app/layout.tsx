import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { ConvexClientProvider } from "@/providers/ConvexClientProvider";
import { AppShell } from "@/components/AppShell";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PetRec — Assistente de Cuidados e Estoque Inteligente do Pet",
  description:
    "Gerenciamento colaborativo de cuidados, medicamentos, alimentação, estoque, saúde e compras de pets baseado em consumo real.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={`${fraunces.variable} ${plusJakarta.variable}`}>
      <body className="min-h-screen bg-surface-warm text-stone-900 font-sans flex flex-col antialiased">
        <ConvexClientProvider>
          <AppProvider>
            <AppShell>{children}</AppShell>
          </AppProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
}
