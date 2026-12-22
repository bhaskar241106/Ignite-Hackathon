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
        className="flex items-center gap-2 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-left text-xs hover:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
      >
        <User className="h-3.5 w-3.5 text-sky-400" />
        <div className="hidden sm:block">
          <p className="font-medium text-slate-100 leading-tight">{user.fullName}</p>
          <p className="text-[10px] text-slate-400 leading-tight">
            {ROLE_LABELS[user.primaryRole] ?? user.primaryRole}
          </p>
        </div>
        <ChevronDown className="h-3 w-3 text-slate-400" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-1.5 w-56 rounded border border-slate-700 bg-slate-900 p-2 text-xs shadow-2xl"
        >
          <div className="border-b border-slate-800 px-2 py-1.5">
            <p className="font-semibold text-slate-100">{user.fullName}</p>
            {user.email && <p className="truncate text-[11px] text-slate-400">{user.email}</p>}
            <p className="mt-1 text-[10px] text-sky-400 uppercase">
              Role: {user.primaryRole}
            </p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={onSignOut}
            className="mt-1.5 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-rose-300 hover:bg-rose-950/60"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
}
