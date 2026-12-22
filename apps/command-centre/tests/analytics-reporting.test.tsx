import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TrinetraApiClient } from '@trinetra/api-client';
import { AnalyticsReportingView } from '../src/components/AnalyticsReportingView';
import { INITIAL_AND_PLANNED_LAYERS } from '../src/gis/layerRegistry';

vi.mock('../src/components/TrinetraMap', () => ({
  TrinetraMap: () => <div data-testid="protected-trinetra-map">Protected Map</div>,
}));

afterEach(() => {
  cleanup();
});

function createMockApiClient() {
  const nowIso = new Date().toISOString();
  return {
    listIncidentCategories: vi.fn().mockResolvedValue({
      ok: true,
      data: [{ id: 'cat-1', code: 'flood', display_name: 'Flood' }],
    }),
    getAnalyticsReport: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        generatedAt: nowIso,
        dateFrom: null,
        dateTo: null,
        totalIncidents: 3,
        totalEvents: 1,
        totalEvidence: 2,
        byCategory: [{ label: 'Flood', count: 3 }],
        byDistrict: [{ label: 'Kakinada', count: 2 }, { label: 'Guntur', count: 1 }],
        byStatus: [
          { label: 'resolved', count: 2 },
          { label: 'dispatched', count: 1 },
        ],
        bySeverity: [
          { label: 'critical', count: 1 },
          { label: 'medium', count: 2 },
        ],
        byVerification: [
          { label: 'independently_verified', count: 1 },
          { label: 'unverified', count: 1 },
        ],
        incidentTrend: [{ date: nowIso.slice(0, 10), count: 3 }],
        evidenceTrend: [{ date: nowIso.slice(0, 10), count: 2 }],
      },
    }),
    listIncidentsFiltered: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        total: 3,
        items: [
          {
            id: 'inc-1',
            title: 'Kakinada Canal Overflow',
            severity: 'critical',
            current_status: 'dispatched',
            verification_status: 'unverified',
            reported_at: nowIso,
            updated_at: nowIso,
            district_id: 'd-1',
            districts: { name: 'Kakinada' },
            incident_categories: { display_name: 'Flood' },
            location: null,
          },
          {
            id: 'inc-2',
            title: 'Kakinada Road Waterlogging',
            severity: 'medium',
            current_status: 'resolved',
            verification_status: 'independently_verified',
            reported_at: '2026-12-20T10:00:00Z',
            updated_at: '2026-12-20T14:00:00Z',
            district_id: 'd-1',
            districts: { name: 'Kakinada' },
            incident_categories: { display_name: 'Flood' },
            location: null,
          },
          {
            id: 'inc-3',
            title: 'Guntur Drain Blockage',
            severity: 'medium',
            current_status: 'resolved',
            verification_status: 'independently_verified',
            reported_at: '2026-12-21T08:00:00Z',
            updated_at: '2026-12-21T10:00:00Z',
            district_id: 'd-2',
            districts: { name: 'Guntur' },
            incident_categories: { display_name: 'Flood' },
            location: null,
          },
        ],
      },
    }),
    listEvidenceRecords: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: 'ev-1',
            source_type: 'field_photo',
            verification_status: 'independently_verified',
            created_at: nowIso,
          },
          {
            id: 'ev-2',
            source_type: 'text_report',
            verification_status: 'unverified',
            created_at: nowIso,
          },
        ],
        media: [],
      },
    }),
  } as unknown as TrinetraApiClient;
}

describe('AnalyticsReportingView', () => {
  it('renders 6 KPI cards, charts, protected map, AI summary, and reporting centre', async () => {
    const apiClient = createMockApiClient();
    const onNavigateRoute = vi.fn();

    render(
      <AnalyticsReportingView
        apiClient={apiClient}
        districts={[
          {
            id: 'd-1',
            name: 'Kakinada',
            lgd_code: '1',
            area_sq_km: null,
            source_name: 'ap',
            is_active: true,
          },
        ]}
        layers={INITIAL_AND_PLANNED_LAYERS}
        boundaryData={{}}
        onNavigateRoute={onNavigateRoute}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('50.0%')).toBeTruthy(); // Verification rate: 1/2
    });

    expect(screen.getByText('66.7% resolution rate')).toBeTruthy();
    expect(await screen.findByTestId('protected-trinetra-map')).toBeTruthy();

    // View on Map navigates to geographical-intelligence
    fireEvent.click(screen.getByText('View on Map'));
    expect(onNavigateRoute).toHaveBeenCalledWith('geographical-intelligence');

    // Generate Analytical Summary
    fireEvent.click(screen.getByRole('button', { name: /Generate Summary/i }));
    expect(screen.getByText(/3 incident\(s\) recorded/i)).toBeTruthy();

    // Generate a report via Quick Actions -> appears in Recent Reports
    fireEvent.click(screen.getByText('Generate Report'));
    expect(screen.getByText('Recent Reports (1)')).toBeTruthy();

    // Schedule Report shows honest future-integration notice
    fireEvent.click(screen.getByText('Schedule Report'));
    expect(screen.getByText(/Scheduled report delivery is a planned future integration/i)).toBeTruthy();
  });
});
