"use client";

import React, { useEffect, useState } from "react";

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  size?: "sm" | "md" | "lg";
  ringClassName?: string;
  lazy?: boolean;
  title?: string;
}

const SIZE_CONFIG = {
  sm: { px: 24, box: "w-6 h-6 text-xs" },
  md: { px: 44, box: "w-10 h-10 sm:w-11 sm:h-11 text-sm" },
  lg: { px: 80, box: "w-16 h-16 sm:w-20 sm:h-20 text-lg" },
} as const;

export function getInitials(name?: string | null): string {
  const clean = (name || "").trim();
  if (!clean) return "P";
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export function UserAvatar({
  src,
  name,
  size = "sm",
  ringClassName = "ring-1 ring-stone-200",
  lazy = false,
  title,
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const safeName = (name || "").trim() || "Participante";
  const cfg = SIZE_CONFIG[size];

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={safeName}
        title={title}
        width={cfg.px}
        height={cfg.px}
        loading={lazy ? "lazy" : "eager"}
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`${cfg.box} rounded-full object-cover shrink-0 ${ringClassName}`}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label={safeName}
      title={title || safeName}
      className={`${cfg.box} rounded-full bg-brand-50 text-brand-800 border border-brand-700/20 font-bold inline-flex items-center justify-center shrink-0 select-none ${ringClassName}`}
    >
      {getInitials(safeName)}
    </span>
  );
}
