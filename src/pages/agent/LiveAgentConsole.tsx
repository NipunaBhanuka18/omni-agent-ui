import { useState, useEffect, useRef, type FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Headset, Power, MessageSquare, Send, Search } from 'lucide-react';
import { apiClient } from '@/api/apiClient';
import { getInbox, LiveRequestError, newLiveId, replyToThread, resolveThread, type Inbox, type StaffAccess } from '@/api/liveConsole';
import { useAuthStore } from '@/store/authStore';
import { appendHandoffMessage, newHandoffMessage, readHandoffs, writeHandoffs, readMessages } from '@/store/handoffStorage';
import ConsoleLink from './ConsoleLink';

export default function LiveAgentConsole() {
  const { consoleTenantId } = useParams();
  const { user, token, logout } = useAuthStore();
  const tenantId: string = user?.tenantId || user?.['custom:tenant_id'] || '';
  const standalone = consoleTenantId !== undefined;

  useEffect(() => {
    // Do not leave a previous company's inbox on screen when a different tab switches accounts.
    const onAccountChange = (event: StorageEvent) => {
      if (event.key === 'omni_token' || event.key === 'omni_user' || event.key === null) {
        window.location.reload();
      }
    };
    window.addEventListener('storage', onAccountChange);
    return () => window.removeEventListener('storage', onAccountChange);
  }, []);

  if (standalone && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(consoleTenantId)) {
    return <main className="min-h-screen bg-white p-8 text-slate-900">Invalid console link.</main>;
  }
  if (!token || !user || !localStorage.getItem('omni_token')) {
    return <Navigate to="/login" replace state={{ consoleTenantId }} />;
  }
  if (!tenantId || (standalone && consoleTenantId !== tenantId) || !['company', 'live_agent'].includes(user.role)) {
    return (
      <main className="min-h-screen bg-white p-8 text-slate-900 flex flex-col items-center justify-center">
        <h1 className="text-xl font-bold text-slate-900">This account cannot open this console</h1>
        <p className="my-3 text-slate-600">Sign in as a live agent or administrator for the company that shared the link.</p>
        <Link className="text-indigo-600 underline" to="/login" state={{ consoleTenantId }}>Use another account</Link>
      </main>
    );
  }

  const consoleView = <InboxView key={JSON.stringify([tenantId, token, standalone])} tenantId={tenantId} token={token} standalone={standalone} />;
  if (!standalone) return consoleView;
  return (
    <main className="min-h-screen bg-slate-50 p-3 text-slate-900 sm:p-6">
      <div className="mx-auto mb-4 flex max-w-7xl items-center justify-between gap-3 text-sm">
        <span className="truncate font-bold text-slate-900">{user.companyName || tenantId}</span>
        <button type="button" onClick={logout} className="shrink-0 text-indigo-600 hover:underline font-medium">Sign out</button>
      </div>
      {consoleView}
    </main>
  );
}

function InboxView({ tenantId, token, standalone }: StaffAccess & { standalone: boolean }) {
  const user = useAuthStore(state => state.user);
  const [isOnline, setIsOnline] = useState(true);
  const [presenceLoading, setPresenceLoading] = useState(false);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [accessError, setAccessError] = useState(0);
  const [syncError, setSyncError] = useState('');
  const [sendError, setSendError] = useState('');
  const [busy, setBusy] = useState(false);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pending = useRef<{ sessionId: string; text: string; id: string } | null>(null);

  useEffect(() => {
    if (accessError || busy) return;
    const controller = new AbortController();
    let timer: number;
    const sync = async () => {
      try {
        const next = await getInbox({ tenantId, token }, controller.signal);
        if (controller.signal.aborted) return;
        // Old demo chats stay in the original browser. Never upload them to the shared inbox.
        if (!standalone) {
          const saved = readMessages(tenantId);
          for (const session of readHandoffs(tenantId)) {
            if (!session.id.startsWith('preview-') && !session.id.startsWith('sess-')) continue;
            next.sessions.push(session);
            next.transcripts[session.id] = saved[session.id] || [];
          }
        }
        setInbox(next);
        setActiveSessionId(current => next.sessions.some(s => s.id === current) ? current : next.sessions[0]?.id || '');
        setSyncError('');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof LiveRequestError && [401, 403].includes(error.status)) {
          setAccessError(error.status);
          return;
        }
        setSyncError('Cannot refresh the live inbox. Retrying...');
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(sync, 2000);
      }
    };
    void sync();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [tenantId, token, standalone, accessError, busy]);

  const tenantSessions = inbox?.sessions || [];
  const activeSession = tenantSessions.find(s => s.id === activeSessionId);
  const currentMessages = inbox?.transcripts[activeSessionId] || [];
  const latestMessage = currentMessages.at(-1)?.id;
  useEffect(() => {
    if (latestMessage) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeSessionId, latestMessage]);

  if (accessError === 401) {
    return <Navigate to="/login" replace state={{ consoleTenantId: standalone ? tenantId : undefined }} />;
  }
  if (accessError === 403) {
    return <p role="alert" className="p-5 text-slate-900">Access denied. <Link to="/login" state={{ consoleTenantId: tenantId }} className="underline text-indigo-600 font-medium">Use another account</Link></p>;
  }
  if (!inbox) {
    return <p role="status" className="p-5 text-slate-500 italic">{syncError || 'Opening live inbox...'}</p>;
  }

  // Handle Presence Toggle (POST /agent/presence/online or /offline)
  const togglePresence = async () => {
    if (!tenantId || !user?.id) return;
    setPresenceLoading(true);
    const targetState = !isOnline;
    const endpoint = targetState ? '/agent/presence/online' : '/agent/presence/offline';

    try {
      await apiClient.post(endpoint, {
        agentId: user.id,
        tenantId,
      });
      setIsOnline(targetState);
      setSendError('');
    } catch {
      setSendError('Could not update your availability. Please try again.');
    } finally {
      setPresenceLoading(false);
    }
  };

  const updateSession = async (action: 'reply' | 'resolve') => {
    const text = inputText.trim();
    if (busy || !activeSession || activeSession.status === 'RESOLVED' || (action === 'reply' && !text)) return;
    const id = activeSession.id;
    setBusy(true);
    setSendError('');
    try {
      if (id.startsWith('live-')) {
        const access = { tenantId, token };
        if (action === 'resolve') {
          await resolveThread(access, id);
        } else {
          if (pending.current?.sessionId !== id || pending.current.text !== text) {
            pending.current = { sessionId: id, text, id: newLiveId() };
          }
          await replyToThread(access, id, text, pending.current.id);
        }
      } else if (action === 'reply') {
        appendHandoffMessage(tenantId, id, newHandoffMessage('agent', text));
      } else {
        const sessions = readHandoffs(tenantId);
        const session = sessions.find(item => item.id === id);
        if (session) session.status = 'RESOLVED';
        writeHandoffs(tenantId, sessions);
      }
      pending.current = null;
      setInputText('');
    } catch (error) {
      if (error instanceof LiveRequestError && [401, 403].includes(error.status)) setAccessError(error.status);
      else setSendError(error instanceof Error ? error.message : 'Could not update the conversation.');
    } finally {
      // Restart polling with a fresh snapshot after each mutation.
      setBusy(false);
    }
  };

  const handleSendMessage = (event: FormEvent) => {
    event.preventDefault();
    void updateSession('reply');
  };

  return (
    <div className="h-[calc(100dvh-8.5rem)] min-h-[640px] md:min-h-[530px] flex flex-col font-sans space-y-4 max-w-7xl mx-auto w-full pb-2">
      {(sendError || syncError) && <p className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700" role="alert">{sendError || syncError}</p>}
      {/* Top Banner Header with Presence Toggle */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 shrink-0 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-md">
              <Headset className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-slate-900">Live Agent Console</h1>
              <p className="text-xs text-slate-500 break-all">
                Agent ID: <span className="font-mono text-indigo-600">{user?.email || 'Unavailable'}</span> | Tenant: <span className="font-mono text-indigo-600">{tenantId || 'Unavailable'}</span>
              </p>
            </div>
          </div>

          {/* Online / Offline Presence Switcher */}
          <div className="flex items-center gap-3 bg-slate-100 p-2 rounded-xl border border-slate-200">
            <div className="flex items-center gap-2 px-2">
              <span className={`w-3 h-3 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'}`} />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>

            <button
              onClick={togglePresence}
              disabled={presenceLoading || !tenantId || !user?.id}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm ${
                isOnline
                  ? 'bg-red-100 text-red-700 hover:bg-red-200'
                  : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{presenceLoading ? 'Updating...' : isOnline ? 'Go Offline' : 'Go Online'}</span>
            </button>
          </div>
        </div>
        {!standalone && <ConsoleLink tenantId={tenantId} />}
      </div>

      {/* Main Console Split View */}
      <div className="flex-1 grid grid-cols-1 grid-rows-[minmax(155px,1fr)_2fr] md:grid-rows-1 md:grid-cols-12 gap-4 min-h-0">

        {/* Left Column: Queued & Active Customer Sessions List */}
        <div className="md:col-span-4 bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase text-slate-700 tracking-wider">Incoming Queues</h3>
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-black">
                {tenantSessions.filter((s) => s.status !== 'RESOLVED').length} Active
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search customers..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {tenantSessions.length === 0 && (
              <p className="p-4 text-xs text-slate-500 italic">No customer handoffs for this company yet.</p>
            )}
            {tenantSessions.filter((s) => s.customerName.toLowerCase().includes(searchQuery.toLowerCase())).map((s) => {
              const active = s.id === activeSessionId;
              return (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={active}
                  disabled={busy}
                  onClick={() => {
                    if (busy || active) return;
                    setActiveSessionId(s.id);
                    setInputText('');
                    setSendError('');
                  }}
                  className={`w-full text-left p-3.5 transition-all cursor-pointer flex items-start justify-between gap-2 border border-transparent ${
                    active ? 'bg-indigo-50 border-l-4 border-indigo-600' : 'hover:bg-slate-50 hover:border-slate-200'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">{s.customerName}</span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-600 text-[9px] font-mono uppercase">
                        {s.channel}{!s.id.startsWith('live-') && ' (this browser only)'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{s.lastMessage}</p>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10px] text-slate-400">{s.timestamp}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                        s.status === 'QUEUED'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Active Live Chat Window */}
        <div className="md:col-span-8 bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          {/* Active Chat Header */}
          {activeSession ? (
            <>
              <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white font-black flex items-center justify-center text-sm shadow-sm">
                    {activeSession.customerName.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">{activeSession.customerName}</h3>
                    <span className="text-[10px] text-slate-500 block break-all font-mono">
                      Session ID: {activeSession.id} | Channel: {activeSession.channel.toUpperCase()}
                    </span>
                  </div>
                </div>

                <button
                  disabled={busy || activeSession.status === 'RESOLVED'}
                  onClick={() => void updateSession('resolve')}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-bold border border-emerald-200 transition-colors"
                >
                  {activeSession.status === 'RESOLVED' ? 'Resolved' : 'Mark Session Resolved'}
                </button>
              </div>

              {/* Chat Messages List */}
              <div className="flex-1 p-4 bg-slate-50 overflow-y-auto space-y-3">
                {currentMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.sender === 'agent' ? 'justify-end' : m.sender === 'customer' ? 'justify-start' : 'justify-center'}`}
                  >
                    {m.sender === 'system' ? (
                      <div className="px-3 py-1 rounded-full bg-slate-200 text-slate-600 text-[10px] font-semibold">
                        {m.text}
                      </div>
                    ) : (
                      <div
                        className={`p-3 rounded-2xl max-w-[80%] text-xs shadow-xs ${
                          m.sender === 'agent'
                            ? 'bg-indigo-600 text-white rounded-br-none font-medium'
                            : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                        }`}
                      >
                        <p className="leading-relaxed break-words">{m.text}</p>
                        <span className={`text-[9px] block text-right mt-1 ${m.sender === 'agent' ? 'text-indigo-200' : 'text-slate-400'}`}>
                          {m.timestamp}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input Bar */}
              <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  disabled={busy || activeSession.status === 'RESOLVED'}
                  maxLength={4000}
                  placeholder={activeSession.status === 'RESOLVED' ? 'Conversation closed' : 'Type message to customer...'}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  className="min-w-0 flex-1 px-4 py-2.5 bg-white hover:bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all shadow-inner"
                />
                <button
                  type="submit"
                  disabled={busy || !inputText.trim() || activeSession.status === 'RESOLVED'}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm shadow-indigo-500/20 flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
                >
                  <span>Send</span>
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-500 text-xs italic">
              <MessageSquare className="w-10 h-10 mb-2 text-slate-300" />
              <span>No customer session selected. New handoffs for this company will appear here.</span>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
