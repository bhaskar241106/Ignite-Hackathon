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
      className={`flex flex-col border-r border-black/15 bg-[#FAF5EB] transition-all duration-150 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      <div className="flex items-center justify-between border-b border-black/15 px-3.5 py-3">
        {!collapsed && (
          <span className="font-mono text-[10px] font-semibold tracking-wider text-[#514F4B] uppercase">
            AP State Modules
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="rounded-md border border-transparent p-1 text-[#514F4B] transition hover:border-black/20 hover:bg-[#FFE47A] hover:text-[#111111] focus:outline-none"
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
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-[13px] transition ${
                active
                  ? 'border border-[#111111] bg-[#FFE47A] font-semibold text-[#111111] shadow-[2px_2px_0_#111111]'
                  : 'border border-transparent font-medium text-[#111111] hover:border-black/15 hover:bg-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[#111111]' : 'text-[#514F4B]'}`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && !item.implementedInP04 && item.plannedPrompt && (
                <span className="ml-1 shrink-0 rounded border border-black/15 bg-[#F2EBD9] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#514F4B]">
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
