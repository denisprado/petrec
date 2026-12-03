import type { LucideIcon } from "lucide-react";
import {
  Building2,
  Calendar,
  FileText,
  Package,
  Pill,
  Sparkles,
  Stethoscope,
  Syringe,
  Utensils,
} from "lucide-react";
import type {
  NotificationCategory,
  NotificationPreferences,
} from "@/lib/notificationPreferences";

export type InviteType = "family" | "professional";
export type NotificationPreset = "all" | "clinical" | "none";

export interface TutorProfessionalProfile {
  clinicName?: string;
  registerNumber?: string;
  specialties?: string;
  bio?: string;
  isVerified?: boolean;
}

export interface TutorUser {
  id?: string;
  name?: string;
  email?: string;
  avatar?: string | null;
  whatsappPhoneNumber?: string;
  professionalProfile?: TutorProfessionalProfile | null;
}

export interface TutorMember {
  id: string;
  role: string;
  isPrimary?: boolean;
  notifyWhatsApp?: boolean;
  accessExpiresAt?: string | number | null;
  notificationPreferences?: Partial<NotificationPreferences> | null;
  user?: TutorUser | null;
}

export interface TutorInvitation {
  id: string;
  token: string;
  role: string;
  invitedEmail?: string;
  invitedPhone?: string;
  invitedName?: string;
  accessDays?: number | null;
  acceptedAt?: string | number | null;
  createdAt: string | number;
}

export interface TutorPetInfo {
  id: string;
  name: string;
  species: string;
  shareCode?: string;
}

export interface RoleMeta {
  label: string;
  color: string;
  desc: string;
  icon?: LucideIcon;
}

export const ROLE_BADGE: Record<string, RoleMeta> = {
  owner: {
    label: "Owner (Proprietário)",
    color: "bg-purple-100 text-purple-900 border-purple-200",
    desc: "Controle total, gerencia tutores e estoque.",
  },
  co_owner: {
    label: "Co-owner (Coproprietário)",
    color: "bg-sky-100 text-sky-900 border-sky-200",
    desc: "Cadastra remédios, registra compras e vacinas.",
  },
  caregiver: {
    label: "Caregiver (Cuidador)",
    color: "bg-amber-100 text-amber-950 border-amber-200",
    desc: "Registra alimentação e administra medicamentos.",
  },
  viewer: {
    label: "Viewer (Visualizador)",
    color: "bg-stone-100 text-stone-800 border-stone-300",
    desc: "Somente leitura dos dados e agenda.",
  },
  vet_limited: {
    label: "Médico Veterinário",
    color: "bg-indigo-100 text-indigo-900 border-indigo-200",
    desc: "Prescreve medicações, acessa prontuário e histórico de saúde.",
    icon: Stethoscope,
  },
  clinic_admin: {
    label: "Clínica / Recepção",
    color: "bg-teal-100 text-teal-900 border-teal-200",
    desc: "Gerencia agendamentos e contatos da clínica.",
    icon: Building2,
  },
  caregiver_pro: {
    label: "Pet Sitter / Adestrador",
    color: "bg-brand-100 text-brand-900 border-brand-200",
    desc: "Registra passeios, refeições e ocorrências com notas de cuidado.",
    icon: Sparkles,
  },
};

export const NOTIFICATION_CATEGORY_ICONS: Record<NotificationCategory, LucideIcon> = {
  stock: Package,
  medications: Pill,
  feeding: Utensils,
  vaccinations: Syringe,
  notes: FileText,
  appointments: Calendar,
};

export function isProfessionalRole(role: string): boolean {
  return ["vet_limited", "clinic_admin", "caregiver_pro"].includes(role);
}

export function getPetShareCode(
  petInfo: TutorPetInfo | null,
  petId: string
): string {
  return petInfo?.shareCode || `PET-${petId.slice(-6).toUpperCase()}`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const target =
    digits.length >= 10
      ? digits.startsWith("55")
        ? digits
        : `55${digits}`
      : "";
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function parseSpecialtiesList(raw?: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
    return [String(parsed).trim()].filter(Boolean);
  } catch {
    return [raw.trim()].filter(Boolean);
  }
}
