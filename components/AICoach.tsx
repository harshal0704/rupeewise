import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, History, Plus, Send, Trash2, User } from 'lucide-react';
import { api } from '../services/api';
import { aiClient, type AiToolCallRecord } from '../services/aiClient';
import MarkdownRenderer from '../services/markdownRenderer';
import { useDialog } from '../context/DialogContext';
import { useAuth } from '../context/AuthContext';
import { mapExtractedItrData } from '../lib/mappers';
import { AmountText } from './ui/AmountText';
import { Sheet } from './ui/Sheet';
import { PageHeader } from './ui/PageHeader';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp?: string;
  local?: boolean;
  toolCalls?: AiToolCallRecord[];
}

interface ApiChatRow {
  id: string | number;
  role: string;
  text?: string | null;
  timestamp?: string;
}

interface ItrDocSummary {
  id?: string;
  fileName?: string;
  blobKey?: string | null;
  extractedData?: Record<string, unknown>;
}

interface SessionInfo {
  sessionId: string;
  messageCount: number;
  lastTimestamp: string | null;
  preview: string;
}

function mapRole(role: string): 'user' | 'assistant' {
  return role === 'model' || role === 'assistant' ? 'assistant' : 'user';
}

const AICoach: React.FC = () => {
  const { toast, confirm: confirmAction } = useDialog();
  const { user, profile } = useAuth();
  const draftKey = `rupeewise_draft_coach_composer_${user?.id ?? 'guest'}`;

  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState(() => {
    try {
      return localStorage.getItem(`rupeewise_draft_coach_composer_${user?.id ?? 'guest'}`) ?? '';
    } catch {
      return '';
    }
  });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [quickPrompts, setQuickPrompts] = useState<string[]>([]);
  const [itrDocs, setItrDocs] = useState<ItrDocSummary[]>([]);
  const [openingItr, setOpeningItr] = useState(false);
  const hydratedDraftKeyRef = useRef(draftKey);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (hydratedDraftKeyRef.current === draftKey) return;
    hydratedDraftKeyRef.current = draftKey;
    try {
      const saved = localStorage.getItem(draftKey) ?? '';
      setInput(saved);
    } catch {
      setInput('');
    }
  }, [draftKey]);

  const updateInput = useCallback(
    (next: string) => {
      setInput(next);
      try {
        if (next.trim()) localStorage.setItem(draftKey, next);
        else localStorage.removeItem(draftKey);
      } catch {
        // ignore storage failures
      }
    },
    [draftKey]
  );

  const loadChat = useCallback(async (targetSession?: string | null) => {
    try {
      const res = await api.chat.list(targetSession ?? undefined);
      const mapped: ChatMessage[] = (res.messages ?? []).map((m) => ({
        id: String(m.id),
        role: mapRole(String(m.role)),
        text: String(m.text ?? ''),
        timestamp: m.timestamp,
      }));
      setMessages(mapped);
      if (res.sessions) setSessions(res.sessions);
      return res;
    } catch {
      // keep existing messages when offline
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const initial = await api.chat.list().catch(() => null);
      if (active && initial?.sessions?.length) {
        setSessions(initial.sessions);
        const latestSessionId = initial.sessions[0].sessionId;
        setSessionId(latestSessionId);
        await loadChat(latestSessionId);
      } else if (active && initial?.messages) {
        setMessages(
          initial.messages.map((m) => ({
            id: String(m.id),
            role: mapRole(String(m.role)),
            text: String(m.text ?? ''),
            timestamp: m.timestamp,
          }))
        );
      }
      try {
        const [health, itr] = await Promise.all([
          api.healthScore.get().catch(() => null),
          api.tax.itr.list().catch(() => null),
        ]);
        if (!active) return;
        const prompts: string[] = [];
        if (health?.safeToSpend) {
          prompts.push(
            `My Safe-to-Spend is ₹${Math.round(Number(health.safeToSpend.amount) || 0).toLocaleString('en-IN')}. How can I improve it this month?`
          );
        }
        prompts.push(
          `Which tax regime is better for me in FY ${profile?.defaultFy ?? '2026-27'}, and what deductions should I claim?`
        );
        prompts.push('Review my spending habits and suggest two practical cuts.');
        prompts.push('Explain SIP vs lumpsum for a beginner in India.');
        setQuickPrompts(prompts);
        if (itr?.documents) setItrDocs(itr.documents);
      } catch {
        if (active) {
          setQuickPrompts([
            'Which tax regime is better for me in FY 2026-27?',
            'How do I start a SIP with ₹5,000 a month?',
          ]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadChat, profile?.defaultFy]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const startNewChat = () => {
    setSessionId(null);
    setMessages([]);
    setError('');
    setHistoryOpen(false);
  };

  const openSession = async (id: string) => {
    setSessionId(id);
    setHistoryOpen(false);
    await loadChat(id);
  };

  const deleteSession = async (id: string) => {
    const ok = await confirmAction({
      title: 'Delete this chat thread?',
      message: 'Messages in this thread are permanently removed.',
      confirmLabel: 'Delete thread',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.chat.clear(id);
      setSessions((prev) => prev.filter((s) => s.sessionId !== id));
      if (sessionId === id) startNewChat();
      toast('Chat thread deleted.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete thread.', 'error');
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    setError('');
    setSending(true);
    updateInput('');

    const tempUserId = `local-user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', text, local: true },
    ]);

    try {
      let activeSessionId = sessionId;
      let persistedUserId: string | null = null;
      try {
        const saved = await api.chat.postMessage(text, activeSessionId ?? undefined);
        activeSessionId = saved.sessionId;
        persistedUserId = String(saved.message?.id ?? '');
        setSessionId(activeSessionId);
      } catch {
        // Continue with AI reply even if persistence fails.
      }

      const history = [...messages, { id: tempUserId, role: 'user' as const, text }]
        .slice(-20)
        .map((msg) => ({
          role: (msg.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
          content: msg.text,
        }));

      const byok = (() => {
        try {
          return sessionStorage.getItem('rupee_ai_byok');
        } catch {
          return null;
        }
      })();

      const response = await aiClient.chat(
        {
          messages: history,
          context: {
            financialYear: profile?.defaultFy ?? '2026-27',
            incomeType: profile?.incomeType ?? 'salaried',
          },
        },
        byok
      );

      const reply = response.reply || 'I could not generate a response right now.';
      let assistantId = `local-assistant-${Date.now()}`;
      if (activeSessionId) {
        try {
          const savedReply = await api.chat.postMessage(reply, activeSessionId, 'assistant');
          assistantId = String(savedReply.message?.id ?? assistantId);
        } catch {
          // local fallback
        }
      }

      setMessages((prev) => {
        const withPersistedId = prev.map((msg) =>
          msg.id === tempUserId && persistedUserId ? { ...msg, id: persistedUserId } : msg
        );
        return [
          ...withPersistedId,
          {
            id: assistantId,
            role: 'assistant',
            text: reply,
            toolCalls: Array.isArray(response.toolCalls) ? response.toolCalls : undefined,
          },
        ];
      });

      if (activeSessionId) {
        // Refresh the thread list in the background.
        api.chat
          .list()
          .then((res) => {
            if (res.sessions) setSessions(res.sessions);
          })
          .catch(() => undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The AI coach is unavailable right now.');
      setMessages((prev) => prev.filter((msg) => msg.id !== tempUserId));
      updateInput(text);
    } finally {
      setSending(false);
    }
  };

  const canonicalItr = useMemo(() => {
    if (itrDocs.length === 0) return null;
    const latest = itrDocs[0];
    const data = mapExtractedItrData(latest.extractedData ?? {});
    return { fileName: latest.fileName, blobKey: latest.blobKey ?? null, data };
  }, [itrDocs]);

  const handleOpenItrFile = async () => {
    if (!canonicalItr?.blobKey || openingItr) return;
    setOpeningItr(true);
    try {
      const blob = await aiClient.fetchPrivateDocument('itr', canonicalItr.blobKey);
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        const a = document.createElement('a');
        a.href = url;
        a.download = canonicalItr.fileName || 'itr-document';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open ITR file.', 'error');
    } finally {
      setOpeningItr(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Bot}
        title="AI Coach"
        subtitle="Context-aware guidance powered by server-side AI. Math and prices stay deterministic."
        actions={
          <>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold flex items-center gap-2"
            >
              <History size={15} /> Threads ({sessions.length})
            </button>
            <button
              type="button"
              onClick={startNewChat}
              className="rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-primary-foreground flex items-center gap-2"
            >
              <Plus size={16} /> New chat
            </button>
          </>
        }
      />

      {canonicalItr && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-surface-3 bg-surface-1 px-4 py-3 text-xs text-text-secondary">
          <div>
            Latest ITR document <span className="font-semibold text-text-main">{canonicalItr.fileName}</span>
            {canonicalItr.data.totalIncome !== undefined && (
              <>
                {' '}· total income{' '}
                <AmountText value={canonicalItr.data.totalIncome} compact />
              </>
            )}
            {canonicalItr.data.regime && <> · {canonicalItr.data.regime} regime</>}
          </div>
          {canonicalItr.blobKey && (
            <button
              type="button"
              onClick={() => void handleOpenItrFile()}
              disabled={openingItr}
              className="rounded-lg border border-surface-3 bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-text-main hover:border-primary/40 disabled:opacity-50"
            >
              {openingItr ? 'Opening…' : 'Open file'}
            </button>
          )}
        </div>
      )}

      <div className="rounded-3xl border border-surface-3 bg-surface-1 flex flex-col h-[62vh] min-h-[420px]">
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="space-y-2">
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton h-4 w-1/2" />
            </div>
          ) : messages.length === 0 ? (
            <div className="py-8 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Bot size={26} />
              </span>
              <h2 className="mt-3 text-base font-bold">Ask anything about your money</h2>
              <p className="mt-1 text-xs text-text-muted max-w-sm mx-auto">
                Tax, SIPs, budgeting, goals or a document — your coach sees the context you approve.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1.5 text-[11px] text-text-secondary hover:border-primary/40 hover:text-primary"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => {
              const isUser = message.role === 'user';
              return (
                <div
                  key={message.id}
                  className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Bot size={16} />
                    </span>
                  )}
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                      isUser
                        ? 'bg-primary text-primary-foreground rounded-br-md'
                        : 'bg-surface-2 text-text-main rounded-bl-md'
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{message.text}</p>
                    ) : (
                      <>
                        <MarkdownRenderer content={message.text} />
                        {message.toolCalls && message.toolCalls.length > 0 && (
                          <details className="mt-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-[11px]">
                            <summary className="cursor-pointer font-semibold text-primary">
                              Verified calculation ({message.toolCalls.map((t) => t.tool).join(', ')})
                            </summary>
                            <div className="mt-1.5 space-y-1 font-mono text-[10px] text-text-secondary">
                              {message.toolCalls.map((tc, i) => (
                                <div key={`${tc.tool}-${i}`} className="break-words">
                                  {JSON.stringify(tc.outputs)}
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </>
                    )}
                  </div>
                  {isUser && (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-text-secondary">
                      <User size={16} />
                    </span>
                  )}
                </div>
              );
            })
          )}
          {sending && (
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              Coach is thinking…
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {messages.length > 0 && !sending && (
          <div className="px-4 pb-2 flex flex-wrap gap-2">
            <Link
              to="/expenses?quick=1"
              className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-[11px] font-medium text-text-secondary hover:text-primary"
            >
              + Log an expense
            </Link>
            <Link
              to="/tax"
              className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-[11px] font-medium text-text-secondary hover:text-primary"
            >
              Open tax plan
            </Link>
            <Link
              to="/goals"
              className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-[11px] font-medium text-text-secondary hover:text-primary"
            >
              Review goals
            </Link>
          </div>
        )}

        {error && (
          <div role="alert" className="mx-4 mb-2 rounded-xl border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-surface-3 p-3 flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => updateInput(e.target.value)}
            placeholder="Ask your money coach…"
            className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="rounded-xl bg-primary px-4 py-2.5 text-primary-foreground disabled:opacity-40"
          >
            <Send size={16} />
          </button>
        </form>
      </div>

      <Sheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Chat threads"
        description="Pick up any earlier conversation — starting a new chat never deletes history."
        size="sm"
      >
        {sessions.length === 0 ? (
          <p className="text-xs text-text-muted">No saved threads yet.</p>
        ) : (
          <ul className="space-y-2">
            {sessions.map((session) => (
              <li
                key={session.sessionId}
                className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${
                  sessionId === session.sessionId
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-surface-3 bg-surface-2'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void openSession(session.sessionId)}
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-xs font-semibold text-text-main truncate">{session.preview}</p>
                  <p className="text-[11px] text-text-muted">
                    {session.messageCount} messages ·{' '}
                    {session.lastTimestamp ? session.lastTimestamp.slice(0, 16).replace('T', ' ') : ''}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label="Delete chat thread"
                  onClick={() => void deleteSession(session.sessionId)}
                  className="rounded-lg p-1.5 text-text-muted hover:text-error"
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
};

export default AICoach;
