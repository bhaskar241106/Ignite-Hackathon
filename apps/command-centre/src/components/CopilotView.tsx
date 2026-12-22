import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthenticatedUserContext,
  CopilotConversationRecord,
  CopilotMessageRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';
import type { NavRouteId } from '../navigation/routes';

const QUICK_PROMPTS = [
  'Summarise current high-priority incidents.',
  'Explain a selected incident priority.',
  'Find incidents with conflicting evidence.',
  'Identify areas with high estimated population exposure.',
  'Summarise recent satellite observations.',
  'Identify missing field verification.',
];

export function CopilotView({
  apiClient,
  user,
  onNavigateSource,
}: {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  onNavigateSource?: (route: NavRouteId, sourceId: string) => void;
}) {
  const [conversations, setConversations] = useState<CopilotConversationRecord[]>([]);
  const [activeConv, setActiveConv] = useState<CopilotConversationRecord | null>(null);
  const [messages, setMessages] = useState<CopilotMessageRecord[]>([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const skipNextFetchConvIdRef = useRef<string | null>(null);

  const loadConversations = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    const res = await apiClient.listCopilotConversations();
    if (res.ok) {
      setConversations(res.data);
      if (res.data.length > 0 && !activeConv) {
        setActiveConv(res.data[0] ?? null);
      }
    } else {
      setError(res.error.message);
    }
    setLoading(false);
  }, [apiClient, activeConv]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!apiClient || !activeConv) {
      setMessages([]);
      return;
    }
    if (skipNextFetchConvIdRef.current === activeConv.id) {
      skipNextFetchConvIdRef.current = null;
      return;
    }
    void apiClient.listCopilotMessages(activeConv.id).then((res) => {
      if (res.ok) setMessages(res.data);
    });
  }, [apiClient, activeConv]);

  const handleNewConversation = async () => {
    if (!apiClient) return;
    setError(null);
    const res = await apiClient.createCopilotConversation(
      user.userId,
      `Session ${new Date().toLocaleTimeString()}`,
    );
    if (res.ok) {
      setConversations((prev) => [res.data, ...prev]);
      setActiveConv(res.data);
      setMessages([]);
    } else {
      setError(res.error.message);
    }
  };

  const handleSend = async (promptText?: string) => {
    if (!apiClient) return;
    const text = (promptText ?? question).trim();
    if (!text) return;

    setSending(true);
    setError(null);
    setFeedbackNotice(null);

    let conv = activeConv;
    if (!conv) {
      const created = await apiClient.createCopilotConversation(user.userId, text.slice(0, 60));
      if (!created.ok) {
        setError(created.error.message);
        setSending(false);
        return;
      }
      conv = created.data;
      skipNextFetchConvIdRef.current = conv.id;
      setConversations((prev) => [conv!, ...prev]);
      setActiveConv(conv);
    }

    const res = await apiClient.askCopilot({
      conversationId: conv.id,
      question: text,
      contextIncidentId: conv.context_incident_id,
    });

    if (res.ok) {
      setMessages((prev) => [...prev, res.data.userMessage, res.data.assistantMessage]);
      if (!promptText) setQuestion('');
    } else {
      setError(res.error.message);
    }
    setSending(false);
  };

  const handleFeedback = async (
    messageId: string,
    rating: 'helpful' | 'inaccurate' | 'missing_context',
  ) => {
    if (!apiClient) return;
    const res = await apiClient.submitCopilotFeedback({
      messageId,
      userId: user.userId,
      rating,
    });
    if (res.ok) {
      setFeedbackNotice(`Feedback recorded (${rating}).`);
    }
  };

  const handleSourceClick = (
    sourceType: string,
    sourceId: string,
  ) => {
    if (!onNavigateSource) return;
    if (sourceType === 'incident') onNavigateSource('incidents', sourceId);
    else if (sourceType === 'evidence') onNavigateSource('evidence-reports', sourceId);
    else if (sourceType === 'assessment') onNavigateSource('ai-assessment', sourceId);
    else if (sourceType === 'satellite_product') onNavigateSource('satellite-intelligence', sourceId);
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
      <aside className="space-y-3 rounded border border-slate-800 bg-slate-900 p-3 text-xs">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold tracking-wider text-slate-300 uppercase">Conversations</h2>
          <button
            type="button"
            onClick={() => void handleNewConversation()}
            className="rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
          >
            New Chat
          </button>
        </div>
        {loading && <LoadingState message="Loading conversations..." />}
        {!loading && conversations.length === 0 && (
          <EmptyState
            title="No conversations yet"
            description="Ask an operational question or start a new conversation."
          />
        )}
        <ul className="space-y-1.5">
          {conversations.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setActiveConv(c)}
                className={`w-full rounded border px-2.5 py-2 text-left ${
                  activeConv?.id === c.id
                    ? 'border-sky-500/50 bg-sky-950/30 text-slate-100'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:bg-slate-800/40'
                }`}
              >
                <p className="truncate font-medium">{c.title}</p>
                <p className="text-[10px] text-slate-500">
                  {new Date(c.updated_at).toLocaleString()}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex flex-col space-y-3 rounded border border-slate-800 bg-slate-900 p-3 text-xs xl:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <div>
            <h2 className="font-semibold text-slate-100">TRINETRA Disaster Response Copilot</h2>
            <p className="text-[11px] text-slate-400">
              Evidence-grounded decision support. Never fabricates data or triggers autonomous emergency actions.
            </p>
          </div>
          {feedbackNotice && <span className="text-[11px] text-emerald-400">{feedbackNotice}</span>}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => void handleSend(p)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-300 hover:border-sky-500/50 hover:text-sky-300"
            >
              {p}
            </button>
          ))}
        </div>

        {error && <ErrorState message={error} />}

        <div className="min-h-[300px] flex-1 space-y-3 overflow-y-auto rounded border border-slate-800 bg-slate-950 p-3">
          {messages.length === 0 ? (
            <EmptyState
              title="Copilot ready"
              description="Ask about high-priority incidents, conflicting evidence, satellite observations, or missing field verification."
            />
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`rounded border p-3 ${
                  m.role === 'user'
                    ? 'ml-8 border-sky-500/30 bg-sky-950/20'
                    : 'mr-8 border-slate-800 bg-slate-900'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-semibold uppercase">{m.role}</span>
                  <div className="flex items-center gap-2">
                    {m.provider_status && <StatusBadge status={m.provider_status} />}
                    <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                  </div>
                </div>
                <p className="whitespace-pre-wrap text-slate-200">{m.content}</p>

                {m.copilot_response_sources && m.copilot_response_sources.length > 0 && (
                  <div className="mt-2 border-t border-slate-800 pt-2">
                    <p className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                      Source Citations ({m.copilot_response_sources.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {m.copilot_response_sources.map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => handleSourceClick(src.source_type, src.source_id)}
                          className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-sky-300 hover:border-sky-500"
                        >
                          [{src.source_type}] {src.source_label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {m.role === 'assistant' && (
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
                    <span>Rate answer:</span>
                    <button
                      type="button"
                      onClick={() => void handleFeedback(m.id, 'helpful')}
                      className="hover:text-emerald-400"
                    >
                      Helpful
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleFeedback(m.id, 'inaccurate')}
                      className="hover:text-rose-400"
                    >
                      Inaccurate
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask TRINETRA Copilot about incidents, evidence, satellite data, or priorities..."
            className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={sending}
            className="rounded bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {sending ? 'Querying...' : 'Send'}
          </button>
        </form>
      </section>
    </div>
  );
}
