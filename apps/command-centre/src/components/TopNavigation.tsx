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
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DFE7F0] bg-white px-5 py-2.5">
      <div className="flex items-center gap-3.5">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Toggle navigation menu"
            className="rounded-lg p-1.5 text-[#17243A] hover:bg-[#F5F8FC] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF3FE] text-[#1769E0]">
            <Shield className="h-4 w-4" />
          </div>
          <span className="text-[15px] font-bold tracking-wider text-[#17243A]">TRINETRA</span>
        </div>
        <span className="hidden h-7 w-px bg-[#DFE7F0] sm:inline-block" aria-hidden="true" />
        <div className="hidden sm:block">
          <h1 className="text-[20px] font-semibold leading-tight text-[#17243A]">{pageTitle}</h1>
          <p className="text-[12px] text-[#64748B]">Andhra Pradesh State Command Centre</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <a
          href="/landing/index.html"
          className="hidden rounded-md border border-[#DFE7F0] px-2.5 py-1 text-xs font-medium text-[#475569] hover:bg-[#F5F8FC] hover:text-[#17243A] md:inline-flex"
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
