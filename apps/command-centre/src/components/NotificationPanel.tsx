import { Bell, X } from 'lucide-react';
import { EmptyState } from '@trinetra/shared-ui';

export interface NotificationItem {
  id: string;
  category: 'incident' | 'system' | 'realtime';
  title: string;
  timestamp: string;
  read: boolean;
}

export interface NotificationPanelProps {
  open: boolean;
  notifications: NotificationItem[];
  realtimeStatus: 'connected' | 'disconnected';
  onToggleOpen: () => void;
  onMarkAllRead: () => void;
}

export function NotificationPanel({
  open,
  notifications,
  realtimeStatus,
  onToggleOpen,
  onMarkAllRead,
}: NotificationPanelProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        className="relative rounded-md border border-black/20 bg-white p-1.5 text-[#111111] transition hover:bg-[#FFE47A] hover:shadow-[2px_2px_0_#111111] focus:outline-none"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E10500] px-1 font-mono text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Notification Panel"
          className="absolute right-0 z-50 mt-2 w-80 rounded-lg border border-[#111111] bg-white p-3 shadow-[4px_4px_0_#111111]"
        >
          <div className="flex items-center justify-between border-b border-black/15 pb-2">
            <div>
              <h3 className="text-xs font-semibold text-[#111111]">Notifications</h3>
              <p className="font-mono text-[10px] text-[#514F4B]">
                Realtime stream: {realtimeStatus === 'connected' ? 'Subscribed' : 'Disconnected'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="font-mono text-[10px] font-semibold text-[#C73A04] hover:underline"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                aria-label="Close notifications"
                onClick={onToggleOpen}
                className="text-[#514F4B] hover:text-[#111111]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-2.5 max-h-64 overflow-y-auto">
            {notifications.length === 0 ? (
              <EmptyState
                title="No live notifications"
                description="Live incident and system notifications from Supabase Realtime will appear here."
              />
            ) : (
              <ul className="space-y-1.5">
                {notifications.map((n) => (
                  <li
                    key={n.id}
                    className={`rounded-md border px-2.5 py-2 text-xs ${
                      n.read
                        ? 'border-black/15 bg-[#F2EBD9] text-[#514F4B]'
                        : 'border-[#FFD02F] bg-[#FFE47A]/35 text-[#111111]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#514F4B]">
                      <span>{n.category}</span>
                      <span>{new Date(n.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="mt-0.5 font-medium">{n.title}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
