import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileSearch,
  History,
  LayoutDashboard,
  Map as MapIcon,
  Satellite,
  Sparkles,
} from 'lucide-react';
import { COMMAND_CENTRE_NAV, type NavRouteId } from '../navigation/routes';

const ICONS: Record<NavRouteId, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  'live-map': MapIcon,
  incidents: AlertTriangle,
  'disaster-events': Activity,
  'geographical-intelligence': Compass,
  'satellite-intelligence': Satellite,
  'evidence-reports': FileSearch,
  analytics: BarChart3,
  'ai-assessment': Sparkles,
  copilot: Bot,
  'historical-analysis': History,
};

export interface SidebarNavigationProps {
  activeRoute: NavRouteId;
  collapsed: boolean;
  onSelectRoute: (route: NavRouteId) => void;
  onToggleCollapse: () => void;
}

export function SidebarNavigation({
  activeRoute,
  collapsed,
  onSelectRoute,
  onToggleCollapse,
}: SidebarNavigationProps) {
  return (
    <aside
      aria-label="Primary Command Centre Navigation"
      className={`flex flex-col border-r border-slate-800 bg-slate-900 transition-all duration-150 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
        {!collapsed && (
          <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            AP State Modules
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {COMMAND_CENTRE_NAV.map((item) => {
          const Icon = ICONS[item.id];
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectRoute(item.id)}
              title={collapsed ? item.label : undefined}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                active
                  ? 'bg-sky-950/90 font-semibold text-sky-300 border border-sky-500/40'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && !item.implementedInP04 && item.plannedPrompt && (
                <span className="ml-1 shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {item.plannedPrompt}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
