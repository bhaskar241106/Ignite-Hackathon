import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { buildAnalyticsCsv } from '../src/components/AnalyticsReportingView';
import { IncidentManagementView } from '../src/components/IncidentManagementView';

afterEach(() => {
  cleanup();
});

describe('P05 Analytics & CSV Export', () => {
  it('generates CSV with timestamp, date range, and distribution counts', () => {
    const csv = buildAnalyticsCsv({
      generatedAt: '2026-12-22T10:30:00Z',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-22',
      totalIncidents: 3,
      totalEvents: 1,
      totalEvidence: 2,
      byCategory: [{ label: 'Flood', count: 3 }],
      byDistrict: [{ label: 'Unassigned', count: 3 }],
      byStatus: [{ label: 'reported', count: 3 }],
      bySeverity: [{ label: 'high', count: 3 }],
      byVerification: [{ label: 'unverified', count: 3 }],
      incidentTrend: [{ date: '2026-12-22', count: 3 }],
      evidenceTrend: [{ date: '2026-12-22', count: 2 }],
    });

    expect(csv).toContain('TRINETRA Situation Report');
    expect(csv).toContain('Generated At,2026-12-22T10:30:00Z');
    expect(csv).toContain('Category,"Flood",3');
    expect(csv).toContain('Total Incidents,3');
  });
});

describe('P05 IncidentManagementView', () => {
  it('renders filter controls and empty state when no incidents exist', async () => {
    const mockApi = {
      listIncidentCategories: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      listIncidentsFiltered: vi.fn().mockResolvedValue({
        ok: true,
        data: { items: [], total: 0 },
      }),
    } as unknown as Parameters<typeof IncidentManagementView>[0]['apiClient'];

    render(
      <IncidentManagementView
        apiClient={mockApi}
        user={{
          userId: '00000000-0000-4000-8000-000000000001',
          email: 'op@ap.gov.in',
          fullName: 'Operator',
          roles: ['command_operator'],
          primaryRole: 'command_operator',
        }}
        districts={[]}
      />,
    );

    expect(await screen.findByText('No matching incidents')).toBeTruthy();
    expect(screen.getByLabelText('Search incidents by ID or title')).toBeTruthy();
  });
});
