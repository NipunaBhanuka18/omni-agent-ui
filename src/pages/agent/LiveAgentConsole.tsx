import React, { useState, useEffect, useRef } from 'react';
import { Headset, Power, MessageSquare, Send, User, CheckCircle2, Clock, Shield, Search, RefreshCw, AlertCircle } from 'lucide-react';
import { apiClient } from '@/api/apiClient';
import { ENV } from '@/config/env';
import { useAuthStore } from '@/store/authStore';
import { appendHandoffMessage, readHandoffs, writeHandoffs, readMessages, type HandoffSession as ChatSession, type HandoffMessage as ChatMessage } from '@/store/handoffStorage';

export default function LiveAgentConsole() {
  const { user } = useAuthStore();
  const [isOnline, setIsOnline] = useState(true);
  const [presenceLoading, setPresenceLoading] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [messagesMap, setMessagesMap] = useState<Record<string, ChatMessage[]>>({});

  const [sendError, setSendError] = useState('');
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Only read data belonging to the current tenant. Old global keys have no
  // reliable ownership and must not be displayed in any tenant's inbox.
  const tenantId = user?.tenantId || user?.['custom:tenant_id'] || '';
  useEffect(() => {
    setSessions([]);
    setMessagesMap({});
    setActiveSessionId('');
    const syncFromStorage = () => {
      const nextSessions = readHandoffs(tenantId);
      setSessions(nextSessions);
      setMessagesMap(readMessages(tenantId));
      setActiveSessionId((current) => nextSessions.some((s) => s.id === current) ? current : nextSessions[0]?.id || '');
    };
    syncFromStorage();
    const interval = setInterval(syncFromStorage, 2000);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, [tenantId]);

  const tenantSessions = sessions.filter((s) => tenantId && s.tenantId === tenantId);
  const activeSession = tenantSessions.find((s) => s.id === activeSessionId);
  const currentMessages = activeSession ? messagesMap[activeSessionId] || [] : [];
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages]);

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
    } catch {
      // Simulation mode fallback
      setIsOnline(targetState);
    } finally {
      setPresenceLoading(false);
    }
  };

  // Send Live Chat Message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !activeSessionId || !tenantId || !activeSession) return;

    const newMsg: ChatMessage = {
      id: `m-${Date.now()}`,
      sender: 'agent',
      text: inputText.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    try {
      const { sessions, transcripts } = appendHandoffMessage(tenantId, activeSessionId, newMsg);
      setSessions(sessions);
      setMessagesMap(transcripts);
      setSendError('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Could not save this reply.');
      return;
    }

    const sentText = inputText;
    setInputText('');
    if (activeSessionId.startsWith('preview-')) return;

    try {
      await apiClient.post(`/tenant/${encodeURIComponent(tenantId)}/agent/inbox/message`, {
        sessionId: activeSessionId,
        text: sentText,
        sender: 'agent',
      });
    } catch {
      // Request sent in simulation mode
    }
  };

  const handleResolveSession = (sessionIdToResolve: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionIdToResolve ? { ...s, status: 'RESOLVED' } : s))
    );
    try {
      const storedHandoffs = readHandoffs(tenantId);
      const updatedHandoffs = storedHandoffs.map((s: ChatSession) =>
        s.id === sessionIdToResolve ? { ...s, status: 'RESOLVED' } : s
      );
      writeHandoffs(tenantId, updatedHandoffs);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="h-[calc(100vh-8.5rem)] min-h-[500px] flex flex-col font-sans space-y-4 max-w-7xl mx-auto w-full pb-2">
      {sendError && <p role="alert">{sendError}</p>}
      {/* Top Banner Header with Presence Toggle */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-4 sm:p-5 rounded-3xl border border-indigo-900/50 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center text-cyan-400 shadow-md">
            <Headset className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight">Live Agent Inbox & Presence Console</h1>
            <p className="text-xs text-slate-300">
              Agent ID: <span className="font-mono text-cyan-300">{user?.email || 'Unavailable'}</span> | Tenant: <span className="font-mono text-emerald-300">{tenantId || 'Unavailable'}</span>
            </p>
          </div>
        </div>

        {/* Online / Offline Presence Switcher */}
        <div className="flex items-center gap-3 bg-slate-800/80 p-2 rounded-2xl border border-slate-700">
          <div className="flex items-center gap-2 px-2">
            <span className={`w-3 h-3 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
              {isOnline ? 'ONLINE (READY FOR CHATS)' : 'OFFLINE (INACTIVE)'}
            </span>
          </div>

          <button
            onClick={togglePresence}
            disabled={presenceLoading || !tenantId || !user?.id}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md ${
              isOnline
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{presenceLoading ? 'Updating...' : isOnline ? 'Go Offline' : 'Go Online'}</span>
          </button>
        </div>
      </div>

      {/* Main Console Split View */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-4 min-h-0">
        
        {/* Left Column: Queued & Active Customer Sessions List */}
        <div className="md:col-span-4 bg-white rounded-3xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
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
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {tenantSessions.length === 0 && (
              <p className="p-4 text-xs text-slate-500">No customer handoffs for this company in this browser.</p>
            )}
            {tenantSessions.filter((s) => s.customerName.toLowerCase().includes(searchQuery.toLowerCase())).map((s) => {
              const active = s.id === activeSessionId;
              return (
                <div
                  key={s.id}
                  onClick={() => setActiveSessionId(s.id)}
                  className={`p-3.5 transition-all cursor-pointer flex items-start justify-between gap-2 ${
                    active ? 'bg-indigo-50/80 border-l-4 border-indigo-600' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">{s.customerName}</span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-600 text-[9px] font-mono uppercase">
                        {s.channel}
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
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Active Live Chat Window */}
        <div className="md:col-span-8 bg-white rounded-3xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          {/* Active Chat Header */}
          {activeSession ? (
            <>
              <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white font-black flex items-center justify-center text-sm shadow-sm">
                    {activeSession.customerName.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">{activeSession.customerName}</h3>
                    <span className="text-[10px] text-slate-400 block font-mono">
                      Session ID: {activeSession.id} | Channel: {activeSession.channel.toUpperCase()}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => handleResolveSession(activeSessionId)}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-bold border border-emerald-300 transition-colors"
                >
                  Mark Session Resolved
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
                        <p className="leading-relaxed">{m.text}</p>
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
                  placeholder="Type message to customer..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-inner transition-colors"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
                >
                  <span>Send</span>
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-400 text-xs">
              <MessageSquare className="w-10 h-10 mb-2" />
              <span>No customer session selected. New handoffs for this company will appear here.</span>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
