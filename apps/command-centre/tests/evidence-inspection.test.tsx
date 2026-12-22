import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthenticatedUserContext, TrinetraApiClient } from '@trinetra/api-client';
import { EvidenceInspectionView } from '../src/components/EvidenceInspectionView';

afterEach(() => {
  cleanup();
});

const OBSERVER_USER: AuthenticatedUserContext = {
  userId: 'u-obs',
  email: 'observer@ap.gov.in',
  fullName: 'AP Observer',
  primaryRole: 'observer',
  roles: ['observer'],
};

const ANALYST_USER: AuthenticatedUserContext = {
  userId: 'u-ana',
  email: 'analyst@ap.gov.in',
  fullName: 'AP Analyst',
  primaryRole: 'analyst',
  roles: ['analyst'],
};

function createMockApiClient() {
  const nowIso = new Date().toISOString();
  return {
    listEvidenceRecords: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: 'ev-11111111-1111-1111-1111-111111111111',
            disaster_event_id: null,
            incident_id: 'inc-1',
            source_type: 'field_photo',
            provenance_class: 'officer_reported',
            title: 'Embankment overflow photo',
            summary: 'Water overtopping canal bank',
            location: { type: 'Point', coordinates: [82.2389, 16.9604] },
            collected_at: nowIso,
            acquired_at: null,
            verification_status: 'unverified',
            confidence_score: null,
            submitted_by: 'u-field',
            metadata: { camera: 'Pixel' },
            created_at: nowIso,
            profiles: { full_name: 'Field Officer Rao' },
            incidents: { id: 'inc-1', title: 'Kakinada Canal Breach' },
          },
          {
            id: 'ev-22222222-2222-2222-2222-222222222222',
            disaster_event_id: null,
            incident_id: 'inc-1',
            source_type: 'text_report',
            provenance_class: 'independently_verified',
            title: 'District control room sitrep',
            summary: 'Verified sitrep',
            location: null,
            collected_at: null,
            acquired_at: null,
            verification_status: 'independently_verified',
            confidence_score: 0.9,
            submitted_by: 'u-ana',
            metadata: {},
            created_at: nowIso,
            profiles: { full_name: 'AP Analyst' },
            incidents: { id: 'inc-1', title: 'Kakinada Canal Breach' },
          },
        ],
        media: [
          {
            id: 'med-1',
            incident_id: 'inc-1',
            evidence_id: 'ev-11111111-1111-1111-1111-111111111111',
            storage_bucket: 'incident-photos',
            storage_path: 'inc-1/photo.jpg',
            media_type: 'photo',
            mime_type: 'image/jpeg',
            byte_size: 204800,
            checksum_sha256: 'abc123def456',
            captured_at: nowIso,
            created_at: nowIso,
          },
        ],
      },
    }),
    listEvidenceVerificationHistory: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    getSignedMediaUrl: vi.fn().mockResolvedValue({
      ok: true,
      data: { signedUrl: 'https://signed.example.com/photo.jpg' },
    }),
    verifyEvidenceRecord: vi.fn().mockResolvedValue({ ok: true, data: { verified: true } }),
  } as unknown as TrinetraApiClient;
}

describe('EvidenceInspectionView', () => {
  it('renders KPI cards, search/filter ledger, 5-tab detail viewer, and observer gating', async () => {
    const apiClient = createMockApiClient();

    render(<EvidenceInspectionView apiClient={apiClient} user={OBSERVER_USER} />);

    await waitFor(() => {
      expect(screen.getAllByText('Embankment overflow photo').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getByText('Total Evidence')).toBeTruthy();
    expect(screen.getByText('Pending Review')).toBeTruthy();
    expect(screen.getByText('Verification Queue (1)')).toBeTruthy();

    // Observer cannot upload or verify
    expect((screen.getByText('Upload Evidence').closest('button') as HTMLButtonElement).disabled).toBe(true);

    // Select first evidence item
    fireEvent.click(screen.getAllByText('Embankment overflow photo')[0]!);

    await waitFor(() => {
      expect(screen.getByText('16.96040')).toBeTruthy();
      expect(screen.getByText('82.23890')).toBeTruthy();
    });

    // Switch through Metadata, Provenance, Verification tabs
    fireEvent.click(screen.getByText('Metadata'));
    expect(screen.getByText('image/jpeg (200 KB)')).toBeTruthy();

    fireEvent.click(screen.getByText('Provenance'));
    expect(screen.getByText('officer_reported')).toBeTruthy();

    fireEvent.click(screen.getByText('Verification'));
    expect(screen.getByText(/Recorded: abc123def456/i)).toBeTruthy();
    expect(screen.queryByText('Submit Verification')).toBeNull();
  });

  it('allows analyst to submit human verification rationale', async () => {
    const apiClient = createMockApiClient();

    render(<EvidenceInspectionView apiClient={apiClient} user={ANALYST_USER} />);

    await waitFor(() => {
      expect(screen.getAllByText('Embankment overflow photo').length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getAllByText('Embankment overflow photo')[0]!);
    fireEvent.click(screen.getByText('Verification'));

    fireEvent.change(screen.getByPlaceholderText(/Verification rationale/i), {
      target: { value: 'Cross-checked with Kakinada field team.' },
    });
    fireEvent.click(screen.getByText('Submit Verification'));

    await waitFor(() => {
      expect(apiClient.verifyEvidenceRecord).toHaveBeenCalledWith({
        evidenceId: 'ev-11111111-1111-1111-1111-111111111111',
        verifiedBy: 'u-ana',
        status: 'independently_verified',
        rationale: 'Cross-checked with Kakinada field team.',
      });
    });
  });
});
