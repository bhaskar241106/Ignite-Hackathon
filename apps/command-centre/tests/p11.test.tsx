import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AiAssessmentView } from '../src/components/AiAssessmentView';

afterEach(() => {
  cleanup();
});

describe('P11 AiAssessmentView', () => {
  it('displays approved 30/25/25/20 factor names, 0-100 contributions, and empty/populated states', async () => {
    const mockApi = {
      getActiveAssessmentConfig: vi.fn().mockResolvedValue({
        ok: true,
        data: {
          id: 'cfg-2',
          config_name: 'trinetra_priority_v2',
          version: 2,
          human_exposure_weight: 0.3,
          infrastructure_impact_weight: 0.25,
          hazard_severity_weight: 0.25,
          access_difficulty_weight: 0.2,
          scale_min: 0,
          scale_max: 100,
        },
      }),
      listMultimodalAssessments: vi.fn().mockResolvedValue({
        ok: true,
        data: [
          {
            id: 'res-1',
            assessment_run_id: 'run-1',
            incident_id: null,
            configuration_id: 'cfg-2',
            disaster_type: 'flooding',
            hazard_severity: 'critical',
            confidence_score: 0.42,
            confidence_category: 'low',
            data_completeness: 0.5,
            has_conflicting_evidence: true,
            scoring_methodology:
              'Priority Score = (Human Exposure * 0.30) + (Infrastructure Exposure * 0.25) + (Hazard Severity * 0.25) + (Access Difficulty * 0.20)',
            explanation: { assessment_headline: 'Canal breach risk' },
            missing_evidence: [],
            uncertainty_factors: [],
            review_status: 'pending_review',
            assessed_at: '2026-12-22T10:00:00Z',
            response_priorities: {
              human_exposure_norm: 0.8,
              infrastructure_impact_norm: 0.7,
              hazard_severity_norm: 0.9,
              access_difficulty_norm: 0.6,
              composite_priority_score: 0.76,
              weights_used: {
                human_exposure: 0.3,
                infrastructure_exposure: 0.25,
                hazard_severity: 0.25,
                access_difficulty: 0.2,
              },
            },
          },
        ],
      }),
      listAssessmentReviews: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    } as unknown as Parameters<typeof AiAssessmentView>[0]['apiClient'];

    render(
      <AiAssessmentView
        apiClient={mockApi}
        user={{
          userId: 'u-1',
          email: 'analyst@ap.gov.in',
          fullName: 'Analyst',
          roles: ['analyst'],
          primaryRole: 'analyst',
        }}
      />,
    );

    expect(
      await screen.findByText(
        /Human exposure 30% • Infrastructure exposure 25% • Hazard severity 25% • Access difficulty 20%/i,
      ),
    ).toBeTruthy();

    fireEvent.click(await screen.findByText('Canal breach risk'));
    expect(await screen.findByText(/Priority Score: 76\/100/i)).toBeTruthy();
    expect(screen.getByText(/Human exposure \(30%\)/i)).toBeTruthy();
    expect(screen.getByText(/Infrastructure exposure \(25%\)/i)).toBeTruthy();
    expect(screen.getByText(/Hazard severity \(25%\)/i)).toBeTruthy();
    expect(screen.getByText(/Access difficulty \(20%\)/i)).toBeTruthy();
    expect(screen.getByText(/80\/100 → \+24/i)).toBeTruthy();
    expect(screen.getByText(/60\/100 → \+12/i)).toBeTruthy();
  });
});
