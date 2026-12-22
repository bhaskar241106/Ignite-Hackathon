import { Menu } from 'lucide-react';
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
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-black/15 bg-[#FAF5EB] px-5 py-2.5">
      <div className="flex items-center gap-3.5">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Toggle navigation menu"
            className="rounded-md border border-black/15 bg-white p-1.5 text-[#111111] transition hover:bg-[#FFE47A] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="flex items-center gap-2.5">
          <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect width="32" height="32" fill="#111111" />
            <rect x="4" y="5" width="24" height="4" fill="#FFD02F" />
            <rect x="13" y="9" width="6" height="4" fill="#FFAF00" />
            <rect x="13" y="13" width="6" height="4" fill="#FF8205" />
            <rect x="13" y="17" width="6" height="4" fill="#FA500F" />
            <rect x="13" y="21" width="6" height="5" fill="#E10500" />
          </svg>
          <span className="font-display text-[15px] font-bold tracking-tight text-[#111111]">
            TriNetra
          </span>
        </div>
        <span className="hidden h-7 w-px bg-black/15 sm:inline-block" aria-hidden="true" />
        <div className="hidden sm:block">
          <h1 className="font-display text-[18px] font-bold leading-tight text-[#111111]">
            {pageTitle}
          </h1>
          <p className="font-mono text-[10px] tracking-wider text-[#514F4B] uppercase">
            Andhra Pradesh State Command Centre
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <a
          href="/landing/index.html"
          className="hidden rounded-md border border-[#111111] bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-[#111111] transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#FFE47A] hover:shadow-[2px_2px_0_#111111] md:inline-flex"
        >
          Portal
        </a>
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
