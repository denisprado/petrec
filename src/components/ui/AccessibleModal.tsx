"use client";

import React, { useEffect, useId } from "react";
import { X } from "lucide-react";

interface AccessibleModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconContainerClassName?: string;
  maxWidthClassName?: string;
  disableClose?: boolean;
  children: React.ReactNode;
}

export function AccessibleModal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  iconContainerClassName = "bg-brand-50 text-brand-700",
  maxWidthClassName = "max-w-md",
  disableClose = false,
  children,
}: AccessibleModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !disableClose) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, disableClose, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !disableClose) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`bg-white rounded-3xl ${maxWidthClassName} w-full p-5 sm:p-6 shadow-xl border border-stone-200 space-y-4 max-h-[90vh] overflow-y-auto`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconContainerClassName}`}
              >
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-bold text-stone-900 text-sm sm:text-base leading-snug"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-stone-600 mt-0.5 leading-snug">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={disableClose}
            aria-label="Fechar janela"
            className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 flex items-center justify-center text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-xl transition cursor-pointer disabled:opacity-50 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}
