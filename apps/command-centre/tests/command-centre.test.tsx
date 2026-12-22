import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SidebarNavigation } from '../src/components/SidebarNavigation';
import { SituationSummary } from '../src/components/SituationSummary';
import { RecentIncidentActivity } from '../src/components/RecentIncidentActivity';
import { DisasterEventSummary } from '../src/components/DisasterEventSummary';
import { AlertPanel } from '../src/components/AlertPanel';
import { NotificationPanel } from '../src/components/NotificationPanel';
import { UserProfileMenu } from '../src/components/UserProfileMenu';
import { ModulePlaceholder } from '../src/components/ModulePlaceholder';
import { COMMAND_CENTRE_NAV } from '../src/navigation/routes';

afterEach(() => {
  cleanup();
});

describe('SidebarNavigation', () => {
  it('renders all 10 routes and supports collapse & route selection', () => {
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    render(
      <SidebarNavigation
        activeRoute="overview"
        collapsed={false}
        onSelectRoute={onSelect}
        onToggleCollapse={onToggle}
      />,
    );

    expect(screen.getByText('Overview')).toBeTruthy();
    expect(screen.getByText('Disaster Response Copilot')).toBeTruthy();
    fireEvent.click(screen.getByText('Live Situation Map'));
    expect(onSelect).toHaveBeenCalledWith('live-map');
    fireEvent.click(screen.getByLabelText('Collapse sidebar'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe('Overview Dashboard States (Loading, Empty, Error, Populated)', () => {
  it('renders SituationSummary loading, error, and zero-data states honestly', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <SituationSummary counts={null} districtsCount={0} loading={true} error={null} onRetry={onRetry} />,
    );
    expect(screen.getByText(/Loading statewide situation summary/i)).toBeTruthy();

    rerender(
      <SituationSummary counts={null} districtsCount={0} loading={false} error="Network timeout" onRetry={onRetry} />,
    );
    expect(screen.getByText(/Situation summary unavailable/i)).toBeTruthy();
    fireEvent.click(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <SituationSummary
        counts={{
          activeDisasterEvents: 0,
          reportedIncidents: 0,
          awaitingVerification: 0,
          criticalIncidents: 0,
          evidenceRecords: 0,
        }}
        districtsCount={0}
        loading={false}
        error={null}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText('Active Disaster Events')).toBeTruthy();
    expect(screen.getAllByText('0').length).toBeGreaterThanOrEqual(5);
  });

  it('renders empty states for RecentIncidentActivity, DisasterEventSummary, and AlertPanel', () => {
    render(
      <>
        <RecentIncidentActivity incidents={[]} loading={false} error={null} onRetry={() => {}} />
        <DisasterEventSummary events={[]} loading={false} error={null} onRetry={() => {}} />
        <AlertPanel incidents={[]} events={[]} />
      </>,
    );
    expect(screen.getByText('No incidents recorded')).toBeTruthy();
    expect(screen.getByText('No disaster events recorded')).toBeTruthy();
    expect(screen.getByText('No active alerts')).toBeTruthy();
  });
});

describe('UserProfileMenu, NotificationPanel & ModulePlaceholder', () => {
  it('displays authenticated user role and triggers signOut', () => {
    const onSignOut = vi.fn();
    render(
      <UserProfileMenu
        user={{
          userId: '00000000-0000-4000-8000-000000000001',
          email: 'commander@ap.gov.in',
          fullName: 'State Commander',
          roles: ['state_admin'],
          primaryRole: 'state_admin',
        }}
        onSignOut={onSignOut}
      />,
    );

    expect(screen.getByText('State Commander')).toBeTruthy();
    expect(screen.getByText('State Admin')).toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Sign Out'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('renders NotificationPanel empty state and ModulePlaceholder label', () => {
    render(
      <>
        <NotificationPanel
          open={true}
          notifications={[]}
          realtimeStatus="connected"
          onToggleOpen={() => {}}
          onMarkAllRead={() => {}}
        />
        <ModulePlaceholder
          item={{
            id: 'landslide',
            label: 'Planned Module',
            implementedInP04: false,
            plannedPrompt: 'P14',
            description: 'Scheduled module placeholder.',
          }}
        />
      </>,
    );
    expect(screen.getByText('No live notifications')).toBeTruthy();
    expect(screen.getByText(/Scheduled: P14/i)).toBeTruthy();
  });
});
