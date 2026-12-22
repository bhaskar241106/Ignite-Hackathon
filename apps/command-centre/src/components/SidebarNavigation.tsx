import {
  BarChart3,
  Bot,
  Box,
  ChevronLeft,
  ChevronRight,
  CloudLightning,
  CloudRain,
  Compass,
  Droplets,
  FileSearch,
  Flame,
  History,
  LayoutDashboard,
  Map as MapIcon,
  Mountain,
  Satellite,
  Sparkles,
  Target,
  Waves,
} from 'lucide-react';
import { COMMAND_CENTRE_NAV, type NavRouteId } from '../navigation/routes';

const ICONS: Record<NavRouteId, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  'live-map': MapIcon,
  'geographical-intelligence': Compass,
  'satellite-intelligence': Satellite,
  'evidence-reports': FileSearch,
  analytics: BarChart3,
  'ai-assessment': Sparkles,
  copilot: Bot,
  'map-3d': Box,
  'dam-break': Waves,
  'flash-flood': CloudLightning,
  heatwave: Flame,
  'rainfall-ews': CloudRain,
  'urban-flood': Droplets,
  landslide: Mountain,
  'historical-analysis': History,
  'disaster-intelligence': Target,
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
      className={`flex flex-col border-r border-[#DFE7F0] bg-white transition-all duration-150 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      <div className="flex items-center justify-between border-b border-[#DFE7F0] px-3.5 py-3">
        {!collapsed && (
          <span className="text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
            AP State Modules
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="rounded-md p-1 text-[#64748B] hover:bg-[#F5F8FC] hover:text-[#17243A] focus:outline-none focus:ring-2 focus:ring-[#1769E0]/30"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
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
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] transition-colors focus:outline-none focus:ring-2 focus:ring-[#1769E0]/30 ${
                active
                  ? 'bg-[#EBF3FE] font-semibold text-[#1769E0]'
                  : 'font-medium text-[#17243A] hover:bg-[#F5F8FC] hover:text-[#1769E0]'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#1769E0]' : 'text-[#64748B]'}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && !item.implementedInP04 && item.plannedPrompt && (
                <span className="ml-1 shrink-0 rounded bg-[#F5F8FC] px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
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
