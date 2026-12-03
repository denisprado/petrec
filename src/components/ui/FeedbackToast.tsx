"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";

export interface FeedbackMessage {
  type: "success" | "error";
  text: string;
}

export function useFeedbackToast(durationMs = 4500) {
  const [toast, setToast] = useState<FeedbackMessage | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (type: "success" | "error", text: string) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      setToast({ type, text });
      timerRef.current = setTimeout(() => {
        setToast(null);
        timerRef.current = null;
      }, durationMs);
    },
    [durationMs]
  );

  const showSuccess = useCallback(
    (text: string) => showToast("success", text),
    [showToast]
  );

  const showError = useCallback(
    (text: string) => showToast("error", text),
    [showToast]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { toast, showSuccess, showError, clearToast };
}

export function FeedbackToast({
  toast,
  onDismiss,
}: {
  toast: FeedbackMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const isError = toast.type === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={`fixed top-16 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-md z-50 px-4 py-3 rounded-2xl shadow-lg text-sm font-semibold flex items-start justify-between gap-3 ${
        isError ? "bg-rose-800 text-white" : "bg-brand-800 text-white"
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {isError ? (
          <AlertTriangle aria-hidden="true" className="w-5 h-5 shrink-0 mt-0.5" />
        ) : (
          <CheckCircle2 aria-hidden="true" className="w-5 h-5 shrink-0 mt-0.5" />
        )}
        <span className="leading-snug">{toast.text}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar aviso"
        className="min-h-[32px] min-w-[32px] -mr-1 -mt-0.5 flex items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <X aria-hidden="true" className="w-4 h-4" />
      </button>
    </div>
  );
}
