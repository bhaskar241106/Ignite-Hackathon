import { useState, type ReactNode } from 'react';
import type { AuthenticatedUserContext, TrinetraApiClient } from '@trinetra/api-client';
import { COMMAND_CENTRE_NAV, type NavRouteId } from '../navigation/routes';
import { SidebarNavigation } from './SidebarNavigation';
import { TopNavigation } from './TopNavigation';
import type { NotificationItem } from './NotificationPanel';

export interface CommandCentreLayoutProps {
  activeRoute: NavRouteId;
  user: AuthenticatedUserContext;
  apiClient: TrinetraApiClient | null;
  notifications: NotificationItem[];
  realtimeStatus: 'connected' | 'disconnected';
  onSelectRoute: (route: NavRouteId) => void;
  onMarkAllNotificationsRead: () => void;
  onSignOut: () => void;
  onNavigateToGeography?: ((unitName: string, level: string) => void) | undefined;
  children: ReactNode;
}

export function CommandCentreLayout({
  activeRoute,
  user,
  apiClient,
  notifications,
  realtimeStatus,
  onSelectRoute,
  onMarkAllNotificationsRead,
  onSignOut,
  onNavigateToGeography,
  children,
}: CommandCentreLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const currentNav = COMMAND_CENTRE_NAV.find((n) => n.id === activeRoute);

  return (
    <div className="trinetra-command-shell flex h-screen w-screen flex-col overflow-hidden bg-[#FAF5EB] text-[#111111]">
      <TopNavigation
        pageTitle={currentNav?.label ?? 'Overview'}
        user={user}
        apiClient={apiClient}
        notifications={notifications}
        notificationsOpen={notificationsOpen}
        realtimeStatus={realtimeStatus}
        onToggleNotifications={() => setNotificationsOpen((o) => !o)}
        onMarkAllNotificationsRead={onMarkAllNotificationsRead}
        onSignOut={onSignOut}
        onToggleMobileMenu={() => setMobileNavOpen((o) => !o)}
        onNavigateToGeography={onNavigateToGeography}
      />

      <div className="relative flex flex-1 overflow-hidden">
        <div className={`${mobileNavOpen ? 'absolute inset-y-0 left-0 z-40 flex' : 'hidden'} lg:flex`}>
          <SidebarNavigation
            activeRoute={activeRoute}
            collapsed={sidebarCollapsed}
            onSelectRoute={(route) => {
              onSelectRoute(route);
              setMobileNavOpen(false);
            }}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          />
        </div>

        <main className="pixel-grid-canvas flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>

      {/* Signature Landing Page 5-Stop Pixel Horizon Bar */}
      <div className="grid h-1.5 w-full shrink-0 grid-cols-5" aria-hidden="true">
        <span className="bg-[#FFE47A]" />
        <span className="bg-[#FFD02F]" />
        <span className="bg-[#FF8205]" />
        <span className="bg-[#FA500F]" />
        <span className="bg-[#E10500]" />
      </div>
    </div>
  );
}
