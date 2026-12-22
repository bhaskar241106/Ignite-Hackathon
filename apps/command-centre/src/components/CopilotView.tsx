import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  Bot,
  ClipboardCheck,
  Info,
  Layers,
  MessageSquare,
  Plus,
  RotateCcw,
  Satellite,
  Search,
  Send,
  Users,
} from 'lucide-react';
import type {
  AuthenticatedUserContext,
  CopilotConversationRecord,
  CopilotMessageRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';
import type { NavRouteId } from '../navigation/routes';

const QUICK_PROMPTS = [
  { text: 'Summarise current high-priority incidents.', icon: Layers },
  { text: 'Explain a selected incident priority.', icon: BarChart3 },
  { text: 'Find incidents with conflicting evidence.', icon: Search },
  { text: 'Identify areas with high estimated population exposure.', icon: Users },
  { text: 'Summarise recent satellite observations.', icon: Satellite },
  { text: 'Identify missing field verification.', icon: ClipboardCheck },
] as const;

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
  const [convSearch, setConvSearch] = useState('');
  const [mobileConvsOpen, setMobileConvsOpen] = useState(false);

  const [question, setQuestion] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const skipNextFetchConvIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleNewConversation = async () => {
    if (!apiClient) return;
    setError(null);
    setLastFailedPrompt(null);
    const res = await apiClient.createCopilotConversation(
      user.userId,
      `Session ${new Date().toLocaleTimeString()}`,
    );
    if (res.ok) {
      setConversations((prev) => [res.data, ...prev]);
      setActiveConv(res.data);
      setMessages([]);
      setMobileConvsOpen(false);
    } else {
      setError(res.error.message);
    }
  };

  const handleArchiveConversation = async (convId: string) => {
    if (!apiClient || typeof apiClient.archiveCopilotConversation !== 'function') return;
    const res = await apiClient.archiveCopilotConversation(convId);
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConv?.id === convId) {
        setActiveConv(null);
        setMessages([]);
      }
    }
  };

  const handleSend = async (promptText?: string) => {
    if (!apiClient || sending) return;
    const text = (promptText ?? question).trim();
    if (!text) return;

    setSending(true);
    setError(null);
    setLastFailedPrompt(null);
    setFeedbackNotice(null);

    let conv = activeConv;
    if (!conv) {
      const created = await apiClient.createCopilotConversation(user.userId, text.slice(0, 60));
      if (!created.ok) {
        setError(created.error.message);
        setLastFailedPrompt(text);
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
      setLastFailedPrompt(text);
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

  const handleSourceClick = (sourceType: string, sourceId: string) => {
    if (!onNavigateSource) return;
    if (sourceType === 'incident') onNavigateSource('overview', sourceId);
    else if (sourceType === 'evidence') onNavigateSource('evidence-reports', sourceId);
    else if (sourceType === 'assessment') onNavigateSource('ai-assessment', sourceId);
    else if (sourceType === 'satellite_product') onNavigateSource('satellite-intelligence', sourceId);
  };

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [convSearch, conversations]);

  return (
    <div className="flex h-[calc(100vh-7.5rem)] min-h-[540px] flex-col gap-4 lg:flex-row">
      {/* Left Panel: Conversations */}
      <aside
        aria-label="Copilot Conversations"
        className={`${
          mobileConvsOpen ? 'flex' : 'hidden'
        } w-full shrink-0 flex-col rounded-xl border border-[#DFE7F0] bg-white p-3.5 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:flex lg:w-72`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-[#17243A]">Conversations</h2>
          <button
            type="button"
            onClick={() => void handleNewConversation()}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1769E0] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1357BD]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Chat</span>
          </button>
        </div>

        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            aria-label="Search conversations"
            value={convSearch}
            onChange={(e) => setConvSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] py-1.5 pr-2.5 pl-8 text-xs text-[#17243A] placeholder:text-[#64748B] focus:border-[#1769E0] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && <LoadingState message="Loading conversations..." />}
          {!loading && filteredConversations.length === 0 && (
            <EmptyState
              title="No conversations yet"
              description="Ask an operational question or start a new conversation."
            />
          )}
          <ul className="space-y-1.5">
            {filteredConversations.map((c) => {
              const active = activeConv?.id === c.id;
              return (
                <li
                  key={c.id}
                  className={`group flex items-center justify-between gap-1 rounded-xl border px-2.5 py-2 transition-colors ${
                    active
                      ? 'border-[#BFDBFE] bg-[#EBF3FE] text-[#17243A]'
                      : 'border-transparent bg-transparent text-[#64748B] hover:border-[#DFE7F0] hover:bg-[#F5F8FC]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConv(c);
                      setMobileConvsOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-start gap-2 text-left"
                  >
                    <MessageSquare
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-[#1769E0]' : 'text-[#64748B]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-xs ${
                          active ? 'font-semibold text-[#17243A]' : 'font-medium text-[#17243A]'
                        }`}
                      >
                        {c.title}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[#64748B]">
                        {new Date(c.updated_at).toLocaleString()}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Archive ${c.title}`}
                    title="Archive conversation"
                    onClick={() => void handleArchiveConversation(c.id)}
                    className="rounded p-1 text-[#64748B] opacity-0 group-hover:opacity-100 hover:bg-white hover:text-[#DC4545]"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>

      {/* Right Panel: Copilot Workspace */}
      <section
        aria-label="Copilot Workspace"
        className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        {/* Top Mobile Controls & Feedback Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileConvsOpen((o) => !o)}
              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 font-medium text-[#17243A] lg:hidden"
            >
              {mobileConvsOpen ? 'Hide History' : `Conversations (${conversations.length})`}
            </button>
            <span className="font-semibold text-[#17243A]">
              {activeConv ? activeConv.title : 'New Operational Session'}
            </span>
          </div>
          {feedbackNotice && <span className="text-[11px] font-medium text-[#159B68]">{feedbackNotice}</span>}
        </div>

        {/* Main Scrollable Chat / Welcome Area */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-6">
          {error && (
            <div className="mb-4">
              <ErrorState
                message={error}
                onRetry={lastFailedPrompt ? () => void handleSend(lastFailedPrompt) : undefined}
              />
            </div>
          )}

          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-3xl flex-col space-y-5 py-2">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EBF3FE] text-[#1769E0]">
                  <Bot className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[20px] font-bold text-[#17243A]">
                      TRINETRA Disaster Response Copilot
                    </h2>
                    <span className="rounded-full border border-[#BCE8D4] bg-[#EAF7F1] px-2.5 py-0.5 text-[10px] font-semibold text-[#159B68]">
                      Copilot ready
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] font-medium text-[#17243A]">
                    Your disaster response intelligence assistant for Andhra Pradesh.
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#64748B]">
                    Ask questions about incidents, evidence, satellite observations and disaster-response priorities.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {QUICK_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.text}
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSend(item.text)}
                      className="flex items-center gap-3 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC]/70 p-3.5 text-left text-xs font-medium text-[#17243A] transition-colors hover:border-[#BFDBFE] hover:bg-[#EBF3FE]/70 disabled:opacity-50"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#1769E0] shadow-xs">
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="leading-snug">{item.text}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[#BFDBFE] bg-[#F5F8FC] p-3.5 text-xs">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1769E0]" />
                <div>
                  <p className="font-semibold text-[#17243A]">Evidence-grounded decision support.</p>
                  <p className="mt-0.5 text-[#64748B]">
                    Never fabricates data or triggers autonomous emergency actions.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3.5 text-xs ${
                    m.role === 'user'
                      ? 'ml-auto max-w-[85%] border-[#BFDBFE] bg-[#EBF3FE] text-[#17243A]'
                      : 'mr-auto max-w-[92%] border-[#DFE7F0] bg-white text-[#17243A] shadow-[0_1px_2px_rgba(23,36,58,0.04)]'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-[#64748B]">
                    <span className="font-semibold uppercase">
                      {m.role === 'user' ? 'Officer' : 'TRINETRA Copilot'}
                    </span>
                    <div className="flex items-center gap-2">
                      {m.provider_status && <StatusBadge status={m.provider_status} />}
                      <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                    </div>
                  </div>

                  <p className="leading-relaxed whitespace-pre-wrap text-[#17243A]">{m.content}</p>

                  {m.copilot_response_sources && m.copilot_response_sources.length > 0 && (
                    <div className="mt-3 border-t border-[#EEF2F7] pt-2.5">
                      <p className="mb-1.5 text-[10px] font-semibold text-[#64748B] uppercase">
                        Source Citations ({m.copilot_response_sources.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {m.copilot_response_sources.map((src) => (
                          <button
                            key={src.id}
                            type="button"
                            onClick={() => handleSourceClick(src.source_type, src.source_id)}
                            className="rounded-lg border border-[#BFDBFE] bg-[#F5F8FC] px-2.5 py-1 text-[10px] font-medium text-[#1769E0] hover:bg-[#EBF3FE]"
                          >
                            [{src.source_type}] {src.source_label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {m.role === 'assistant' && (
                    <div className="mt-2.5 flex items-center gap-3 text-[10px] text-[#64748B]">
                      <span>Rate answer:</span>
                      <button
                        type="button"
                        onClick={() => void handleFeedback(m.id, 'helpful')}
                        className="font-medium hover:text-[#159B68]"
                      >
                        Helpful
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleFeedback(m.id, 'inaccurate')}
                        className="font-medium hover:text-[#DC4545]"
                      >
                        Inaccurate
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {sending && (
                <div className="flex items-center gap-2 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-3 text-xs text-[#64748B]">
                  <RotateCcw className="h-3.5 w-3.5 animate-spin text-[#1769E0]" />
                  <span>Analysing grounded records...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Message Composer */}
        <div className="border-t border-[#DFE7F0] bg-white p-3.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-2 focus-within:border-[#1769E0] focus-within:bg-white"
          >
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Ask TRINETRA Copilot about incidents, evidence, satellite data, or priorities..."
              disabled={sending}
              className="max-h-32 flex-1 resize-none bg-transparent px-2 py-1 text-xs text-[#17243A] placeholder:text-[#64748B] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={sending || !question.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1769E0] text-white hover:bg-[#1357BD] disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
          <p className="mx-auto mt-1.5 max-w-3xl text-center text-[10px] text-[#64748B]">
            Evidence-grounded decision support. Never fabricates data or triggers autonomous emergency actions.
          </p>
        </div>
      </section>
    </div>
  );
}
