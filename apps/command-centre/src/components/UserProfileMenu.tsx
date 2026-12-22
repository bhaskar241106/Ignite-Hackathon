import { useState } from 'react';
import { ChevronDown, LogOut, User } from 'lucide-react';
import type { AuthenticatedUserContext } from '@trinetra/api-client';

export interface UserProfileMenuProps {
  user: AuthenticatedUserContext;
  onSignOut: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  state_admin: 'State Admin',
  command_operator: 'Command Operator',
  field_officer: 'Field Officer',
  analyst: 'Analyst',
  observer: 'Observer (Read-Only)',
};

export function UserProfileMenu({ user, onSignOut }: UserProfileMenuProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-2.5 rounded-md border border-black/20 bg-white px-3 py-1.5 text-left text-xs transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#FFE47A]/40 hover:shadow-[2px_2px_0_#111111] focus:outline-none"
      >
        <div className="flex h-6 w-6 items-center justify-center rounded border border-black/15 bg-[#FFE47A] text-[#3B2B00]">
          <User className="h-3.5 w-3.5" />
        </div>
        <div className="hidden sm:block">
          <p className="text-[12px] font-semibold text-[#111111] leading-tight">{user.fullName}</p>
          <p className="font-mono text-[10px] text-[#514F4B] leading-tight">
            {ROLE_LABELS[user.primaryRole] ?? user.primaryRole}
          </p>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-[#514F4B]" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-1.5 w-56 rounded-lg border border-[#111111] bg-white p-2 text-xs shadow-[4px_4px_0_#111111]"
        >
          <div className="border-b border-black/15 px-2 py-1.5">
            <p className="font-semibold text-[#111111]">{user.fullName}</p>
            {user.email && !user.email.endsWith('@trinetra.internal') && (
              <p className="truncate text-[11px] text-[#514F4B]">{user.email}</p>
            )}
            <p className="mt-1 font-mono text-[10px] font-semibold text-[#C73A04] uppercase">
              Role: {user.primaryRole}
            </p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={onSignOut}
            className="mt-1.5 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-medium text-[#B31B0E] hover:bg-[#FFF0EB]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
}
