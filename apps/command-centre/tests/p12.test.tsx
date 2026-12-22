import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CopilotView } from '../src/components/CopilotView';

afterEach(() => {
  cleanup();
});

describe('P12 CopilotView', () => {
  it('renders empty state, submits a query, and displays grounded source citations', async () => {
    const mockApi = {
      listCopilotConversations: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      createCopilotConversation: vi.fn().mockResolvedValue({
        ok: true,
        data: {
          id: 'conv-1',
          user_id: 'u-1',
          title: 'Summarise current high-priority incidents.',
          context_incident_id: null,
          status: 'active',
          created_at: '2026-12-22T10:00:00Z',
          updated_at: '2026-12-22T10:00:00Z',
        },
      }),
      listCopilotMessages: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      askCopilot: vi.fn().mockResolvedValue({
        ok: true,
        data: {
          userMessage: {
            id: 'm-1',
            conversation_id: 'conv-1',
            role: 'user',
            content: 'Summarise current high-priority incidents.',
            intent: null,
            provider_status: null,
            model_used: null,
            safety_flags: [],
            created_at: '2026-12-22T10:00:01Z',
          },
          assistantMessage: {
            id: 'm-2',
            conversation_id: 'conv-1',
            role: 'assistant',
            content: '[Deterministic Evidence Summary] Incident [inc-1]: Vijayawada Flood',
            intent: 'incident_discovery',
            provider_status: 'provider_unavailable',
            model_used: 'deterministic_evidence_grounder',
            safety_flags: [],
            created_at: '2026-12-22T10:00:02Z',
            copilot_response_sources: [
              {
                id: 'src-1',
                message_id: 'm-2',
                source_type: 'incident',
                source_id: 'inc-1',
                source_label: 'Incident: Vijayawada Flood',
                observed_at: '2026-12-22T09:00:00Z',
              },
            ],
          },
        },
      }),
    } as unknown as Parameters<typeof CopilotView>[0]['apiClient'];

    render(
      <CopilotView
        apiClient={mockApi}
        user={{
          userId: 'u-1',
          email: 'operator@ap.gov.in',
          fullName: 'Operator',
          roles: ['command_operator'],
          primaryRole: 'command_operator',
        }}
      />,
    );

    expect(await screen.findByText('Copilot ready')).toBeTruthy();
    fireEvent.click(screen.getByText('Summarise current high-priority incidents.'));

    expect(
      await screen.findByText(/\[Deterministic Evidence Summary\] Incident \[inc-1\]: Vijayawada Flood/),
    ).toBeTruthy();
    expect(screen.getByText(/\[incident\] Incident: Vijayawada Flood/)).toBeTruthy();
  });
});
