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
        className="relative rounded border border-slate-300 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Notification Panel"
          className="absolute right-0 z-50 mt-2 w-80 rounded border border-slate-300 bg-white p-3 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">Notifications</h3>
              <p className="text-[10px] text-slate-600">
                Realtime stream: {realtimeStatus === 'connected' ? 'Subscribed' : 'Disconnected'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="text-[11px] text-sky-600 hover:underline"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                aria-label="Close notifications"
                onClick={onToggleOpen}
                className="text-slate-600 hover:text-slate-800"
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
                    className={`rounded border px-2.5 py-2 text-xs ${
                      n.read
                        ? 'border-slate-200 bg-slate-50 text-slate-600'
                        : 'border-sky-300 bg-sky-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] uppercase text-slate-600">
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
