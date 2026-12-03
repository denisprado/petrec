"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";
import { AccessibleModal } from "@/components/ui/AccessibleModal";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      icon={<AlertTriangle aria-hidden="true" className="w-4 h-4" />}
      iconContainerClassName={
        variant === "danger"
          ? "bg-rose-100 text-rose-800"
          : "bg-brand-50 text-brand-700"
      }
      maxWidthClassName="max-w-md"
      disableClose={loading}
    >
      <div className="space-y-4">
        <p className="text-sm text-stone-700 leading-relaxed">{description}</p>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-200">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-h-[44px] px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 font-semibold text-xs sm:text-sm rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`min-h-[44px] px-5 py-2 disabled:opacity-60 text-white font-bold text-xs sm:text-sm rounded-xl transition shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              variant === "danger"
                ? "bg-rose-700 hover:bg-rose-800 focus-visible:ring-rose-700"
                : "bg-brand-700 hover:bg-brand-800 focus-visible:ring-brand-700"
            }`}
          >
            {loading ? "Processando..." : confirmLabel}
          </button>
        </div>
      </div>
    </AccessibleModal>
  );
}
