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
        className="flex items-center gap-2.5 rounded-lg border border-[#DFE7F0] bg-white px-3 py-1.5 text-left text-xs hover:bg-[#F5F8FC] focus:outline-none focus:ring-2 focus:ring-[#1769E0]/30"
      >
        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#EBF3FE] text-[#1769E0]">
          <User className="h-3.5 w-3.5" />
        </div>
        <div className="hidden sm:block">
          <p className="text-[12px] font-medium text-[#17243A] leading-tight">{user.fullName}</p>
          <p className="text-[11px] text-[#64748B] leading-tight">
            {ROLE_LABELS[user.primaryRole] ?? user.primaryRole}
          </p>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-1.5 w-56 rounded border border-slate-300 bg-white p-2 text-xs shadow-2xl"
        >
          <div className="border-b border-slate-200 px-2 py-1.5">
            <p className="font-semibold text-slate-900">{user.fullName}</p>
            {user.email && !user.email.endsWith('@trinetra.internal') && (
              <p className="truncate text-[11px] text-slate-600">{user.email}</p>
            )}
            <p className="mt-1 text-[10px] text-sky-600 uppercase">
              Role: {user.primaryRole}
            </p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={onSignOut}
            className="mt-1.5 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-rose-600 hover:bg-rose-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
}
