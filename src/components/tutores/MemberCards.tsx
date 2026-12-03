"use client";

import React from "react";
import { differenceInCalendarDays } from "date-fns";
import { CheckCircle2, Trash2 } from "lucide-react";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import type { NotificationCategory } from "@/lib/notificationPreferences";
import {
  MasterNotificationToggle,
  MemberNotificationChips,
} from "@/components/tutores/NotificationPreferencesSection";
import {
  NotificationPreset,
  parseSpecialtiesList,
  ROLE_BADGE,
  TutorMember,
} from "@/components/tutores/tutoresConfig";

interface SharedMemberCardProps {
  member: TutorMember;
  currentUserId?: string;
  canManageMembers: boolean;
  isBusy: boolean;
  onToggleMasterNotif: (memberId: string, currentlyEnabled: boolean) => void;
  onToggleCategory: (
    member: TutorMember,
    category: NotificationCategory,
    nextValue: boolean
  ) => void;
  onApplyPreset: (member: TutorMember, preset: NotificationPreset) => void;
  onRequestRevoke: (memberId: string, memberName: string) => void;
}

export function ProfessionalMemberCard({
  member,
  currentUserId,
  canManageMembers,
  isBusy,
  onToggleMasterNotif,
  onToggleCategory,
  onApplyPreset,
  onRequestRevoke,
}: SharedMemberCardProps) {
  const roleInfo = ROLE_BADGE[member.role] || ROLE_BADGE.vet_limited;
  const profile = member.user?.professionalProfile;
  const memberName = member.user?.name || "Profissional";
  const canEditNotifs =
    (Boolean(currentUserId) && member.user?.id === currentUserId) ||
    canManageMembers;

  const daysRemaining = member.accessExpiresAt
    ? differenceInCalendarDays(new Date(member.accessExpiresAt), new Date())
    : null;
  const specialtiesList = parseSpecialtiesList(profile?.specialties);

  return (
    <article className="p-4 rounded-2xl border border-stone-200 bg-surface-warm/80 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar
            src={member.user?.avatar}
            name={memberName}
            size="md"
            ringClassName="ring-2 ring-indigo-200"
            lazy={true}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-bold text-stone-900 text-sm">
              <span className="truncate">{memberName}</span>
              {profile?.isVerified && (
                <CheckCircle2
                  aria-label="Profissional verificado"
                  className="w-4 h-4 text-brand-700 shrink-0"
                />
              )}
            </div>
            {member.user?.email && (
              <div className="text-xs text-stone-600 truncate">
                {member.user.email}
              </div>
            )}
            {profile?.clinicName && (
              <div className="text-xs text-indigo-800 font-semibold mt-0.5 truncate">
                {profile.clinicName}
              </div>
            )}
          </div>
        </div>

        <span
          className={`text-xs font-bold px-2.5 py-1 rounded-full border shrink-0 ${roleInfo.color}`}
        >
          {roleInfo.label}
        </span>
      </div>

      {(profile?.registerNumber ||
        specialtiesList.length > 0 ||
        profile?.bio) && (
        <div className="bg-white p-3 rounded-xl border border-stone-200 text-xs space-y-2">
          {profile?.registerNumber && (
            <div className="text-stone-800">
              <strong className="font-bold">Registro:</strong>{" "}
              <span className="tabular-nums">{profile.registerNumber}</span>
            </div>
          )}

          {specialtiesList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-xs text-stone-600 font-medium">
                Especialidades:
              </span>
              {specialtiesList.map((spec, idx) => (
                <span
                  key={`${spec}-${idx}`}
                  className="bg-indigo-50 text-indigo-900 border border-indigo-200 text-xs font-semibold px-2 py-0.5 rounded-md"
                >
                  {spec}
                </span>
              ))}
            </div>
          )}

          {profile?.bio && (
            <p className="text-xs text-stone-600 italic leading-relaxed">
              &ldquo;{profile.bio}&rdquo;
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 pt-2 border-t border-stone-200">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 text-brand-800 font-semibold">
            <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>Prescrição médica</span>
          </span>
          <span aria-hidden="true">•</span>
          {daysRemaining !== null ? (
            <span className="text-amber-900 font-semibold tabular-nums">
              {daysRemaining < 0
                ? "Acesso expirado"
                : `Expira em ${daysRemaining} dia(s)`}
            </span>
          ) : (
            <span className="text-stone-700 font-medium">Acesso contínuo</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MasterNotificationToggle
            member={member}
            canEdit={canEditNotifs}
            isBusy={isBusy}
            onToggle={onToggleMasterNotif}
          />

          {canManageMembers && (
            <button
              type="button"
              onClick={() => onRequestRevoke(member.id, memberName)}
              aria-label={`Revogar acesso de ${memberName}`}
              title="Revogar Acesso"
              className="min-h-[40px] px-2.5 py-1.5 text-rose-700 hover:text-rose-900 hover:bg-rose-50 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <Trash2 aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>Revogar</span>
            </button>
          )}
        </div>
      </div>

      <MemberNotificationChips
        member={member}
        canEdit={canEditNotifs}
        isBusy={isBusy}
        onToggleCategory={onToggleCategory}
        onApplyPreset={onApplyPreset}
      />
    </article>
  );
}

export function FamilyMemberCard({
  member,
  currentUserId,
  canManageMembers,
  isBusy,
  onToggleMasterNotif,
  onToggleCategory,
  onApplyPreset,
  onRequestRevoke,
}: SharedMemberCardProps) {
  const roleInfo = ROLE_BADGE[member.role] || ROLE_BADGE.caregiver;
  const memberName = member.user?.name || "Tutor";
  const isSelf = Boolean(currentUserId) && member.user?.id === currentUserId;
  const canEditNotifs = isSelf || canManageMembers;

  return (
    <article className="py-4 first:pt-1 last:pb-1 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar
            src={member.user?.avatar}
            name={memberName}
            size="md"
            ringClassName="ring-2 ring-stone-200"
            lazy={true}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-stone-900 text-sm">
                {memberName}
              </span>
              {isSelf && (
                <span className="text-xs bg-stone-200 text-stone-800 font-bold px-2 py-0.5 rounded-md">
                  Você
                </span>
              )}
              {member.isPrimary && (
                <span className="text-xs bg-purple-100 text-purple-900 border border-purple-200 font-bold px-2 py-0.5 rounded-md">
                  Principal
                </span>
              )}
            </div>
            {member.user?.email && (
              <div className="text-xs text-stone-600 truncate">
                {member.user.email}
              </div>
            )}
            <div className="text-xs text-stone-600 mt-0.5">{roleInfo.desc}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <MasterNotificationToggle
            member={member}
            canEdit={canEditNotifs}
            isBusy={isBusy}
            onToggle={onToggleMasterNotif}
          />

          <span
            className={`text-xs font-bold px-3 py-1 rounded-full border ${roleInfo.color}`}
          >
            {roleInfo.label}
          </span>

          {canManageMembers && !member.isPrimary && !isSelf && (
            <button
              type="button"
              onClick={() => onRequestRevoke(member.id, memberName)}
              aria-label={`Remover tutor ${memberName}`}
              title="Remover Tutor"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-stone-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <Trash2 aria-hidden="true" className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <MemberNotificationChips
        member={member}
        canEdit={canEditNotifs}
        isBusy={isBusy}
        onToggleCategory={onToggleCategory}
        onApplyPreset={onApplyPreset}
      />
    </article>
  );
}
