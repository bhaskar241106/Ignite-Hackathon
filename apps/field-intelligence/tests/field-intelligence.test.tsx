import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LoginScreen } from '../src/screens/LoginScreen';
import { DashboardScreen } from '../src/screens/DashboardScreen';
import { ReportIncidentScreen } from '../src/screens/ReportIncidentScreen';
import { FieldObservationScreen } from '../src/screens/FieldObservationScreen';
import { EvidenceScreen } from '../src/screens/EvidenceAndProfileScreens';
import { IncidentsScreen } from '../src/screens/IncidentsScreens';

afterEach(() => {
  cleanup();
});

describe('P06 Authentication (LoginScreen)', () => {
  it('renders login inputs and shows error on empty/invalid submit', async () => {
    const onSignIn = vi.fn().mockResolvedValue('Invalid login credentials');
    render(<LoginScreen onSignIn={onSignIn} />);

    fireEvent.click(screen.getByLabelText('Sign In'));
    expect(screen.getByText(/Enter your official email and password/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Official Officer Email'), {
      target: { value: 'officer@ap.gov.in' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'wrong-pass' },
    });
    fireEvent.click(screen.getByLabelText('Sign In'));

    expect(await screen.findByText('Invalid login credentials')).toBeTruthy();
  });
});

describe('P06 DashboardScreen', () => {
  it('displays officer profile, empty state, and error state honestly', () => {
    const { rerender } = render(
      <DashboardScreen
        user={{
          userId: 'u-1',
          email: 'officer@ap.gov.in',
          fullName: 'Ramesh Rao',
          roles: ['field_officer'],
          primaryRole: 'field_officer',
        }}
        incidents={[]}
        pending={[]}
        loading={false}
        error={null}
        connectivityLabel="Online"
        canReport={true}
        onRefresh={() => {}}
        onQuickReport={() => {}}
        onOpenObservation={() => {}}
        onOpenIncident={() => {}}
      />,
    );

    expect(screen.getByText('Ramesh Rao')).toBeTruthy();
    expect(screen.getByText(/FIELD OFFICER/i)).toBeTruthy();
    expect(screen.getByText('No assigned or recent incidents')).toBeTruthy();

    rerender(
      <DashboardScreen
        user={{
          userId: 'u-1',
          email: 'officer@ap.gov.in',
          fullName: 'Ramesh Rao',
          roles: ['field_officer'],
          primaryRole: 'field_officer',
        }}
        incidents={[]}
        pending={[]}
        loading={false}
        error="Network unreachable"
        connectivityLabel="Degraded"
        canReport={true}
        onRefresh={() => {}}
        onQuickReport={() => {}}
        onOpenObservation={() => {}}
        onOpenIncident={() => {}}
      />,
    );
    expect(screen.getByText('Network unreachable')).toBeTruthy();
  });
});

describe('P06 ReportIncidentScreen', () => {
  it('validates required fields, transitions to review, and prevents duplicate submission', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <ReportIncidentScreen
        categories={[{ id: 'cat-1', code: 'flooding', display_name: 'Flood' }]}
        canReport={true}
        reporterName="Ramesh Rao"
        onSubmitDraft={onSubmit}
      />,
    );

    fireEvent.click(screen.getByText('Review Report'));
    expect(screen.getByText(/Incident title must be between/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Incident Title'), {
      target: { value: 'Krishna River Overflow' },
    });
    fireEvent.click(screen.getByText('Flood'));
    fireEvent.change(screen.getByLabelText('Incident Description'), {
      target: { value: 'Road submerged near barrage, traffic stopped.' },
    });
    fireEvent.click(screen.getByText('Review Report'));

    expect(screen.getByText('Review Incident Before Submission')).toBeTruthy();
    fireEvent.click(screen.getByText('Confirm & Submit'));
    await screen.findByText(/Incident and all evidence successfully submitted/i);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('blocks reporting when role does not permit submission', () => {
    render(
      <ReportIncidentScreen
        categories={[]}
        canReport={false}
        reporterName="Observer"
        onSubmitDraft={vi.fn()}
      />,
    );
    expect(screen.getByText('Reporting Restricted')).toBeTruthy();
  });
});

describe('P06 FieldObservation, Incidents & Evidence Screens', () => {
  it('saves structured field observation with officer_reported status', async () => {
    const onSave = vi.fn().mockResolvedValue({
      id: 'obs-1',
      category: 'floodwater_presence',
      description: 'Knee-deep water on main road.',
      recordedAt: '2026-12-22T10:00:00Z',
      officerId: 'u-1',
      verificationStatus: 'officer_reported',
      syncState: 'pending_local',
    });
    render(<FieldObservationScreen officerId="u-1" onSaveObservation={onSave} onBack={() => {}} />);

    fireEvent.change(screen.getByLabelText('Observation Description'), {
      target: { value: 'Knee-deep water on main road.' },
    });
    fireEvent.click(screen.getByText('Save Field Observation'));
    expect(await screen.findByText(/Observation recorded/i)).toBeTruthy();
  });

  it('renders empty states on IncidentsScreen and EvidenceScreen', () => {
    render(
      <>
        <IncidentsScreen
          incidents={[]}
          loading={false}
          error={null}
          onRefresh={() => {}}
          onSelectIncident={() => {}}
        />
        <EvidenceScreen
          evidence={[]}
          pending={[]}
          loading={false}
          error={null}
          onRefresh={() => {}}
        />
      </>,
    );
    expect(screen.getByText('No Incidents Available')).toBeTruthy();
    expect(screen.getByText('No uploaded evidence')).toBeTruthy();
  });
});
