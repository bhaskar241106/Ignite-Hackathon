import { Menu, Shield } from 'lucide-react';
import type { AuthenticatedUserContext, TrinetraApiClient } from '@trinetra/api-client';
import { GlobalSearch } from './GlobalSearch';
import { NotificationPanel, type NotificationItem } from './NotificationPanel';
import { UserProfileMenu } from './UserProfileMenu';

export interface TopNavigationProps {
  pageTitle: string;
  user: AuthenticatedUserContext;
  apiClient: TrinetraApiClient | null;
  notifications: NotificationItem[];
  notificationsOpen: boolean;
  realtimeStatus: 'connected' | 'disconnected';
  onToggleNotifications: () => void;
  onMarkAllNotificationsRead: () => void;
  onSignOut: () => void;
  onToggleMobileMenu?: (() => void) | undefined;
  onNavigateToGeography?: ((unitName: string, level: string) => void) | undefined;
}

export function TopNavigation({
  pageTitle,
  user,
  apiClient,
  notifications,
  notificationsOpen,
  realtimeStatus,
  onToggleNotifications,
  onMarkAllNotificationsRead,
  onSignOut,
  onToggleMobileMenu,
  onNavigateToGeography,
}: TopNavigationProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2">
      <div className="flex items-center gap-3">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Toggle navigation menu"
            className="rounded p-1 text-slate-300 hover:bg-slate-800 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-sky-400" />
          <span className="text-sm font-bold tracking-wider text-slate-100">TRINETRA</span>
        </div>
        <span className="hidden text-slate-600 sm:inline">|</span>
        <div className="hidden sm:block">
          <p className="text-xs font-semibold text-slate-200">{pageTitle}</p>
          <p className="text-[10px] text-slate-400">Andhra Pradesh State Command Centre</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <GlobalSearch apiClient={apiClient} onNavigateToGeography={onNavigateToGeography} />
        <NotificationPanel
          open={notificationsOpen}
          notifications={notifications}
          realtimeStatus={realtimeStatus}
          onToggleOpen={onToggleNotifications}
          onMarkAllRead={onMarkAllNotificationsRead}
        />
        <UserProfileMenu user={user} onSignOut={onSignOut} />
      </div>
    </header>
  );
}
