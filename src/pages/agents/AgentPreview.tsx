import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ENV } from '@/config/env';
import { useAuthStore } from '@/store/authStore';
import type { ChatForm, ConnectedTool, ToolSource } from '@/api/agentTools';
import AgentChatForm, { AnswerSource, ToolShortcuts } from '@/components/AgentChatForm';
import { appendHandoffMessage, newHandoffMessage, readHandoffs, readMessages, requestsLiveAgent } from '@/store/handoffStorage';
import { consolePath, getPreviewThread, LiveRequestError, newLiveId, requestPreviewHandoff, sendPreviewMessage, type LiveThread } from '@/api/liveConsole';

interface AgentDetail {
  agentId: string;
  displayName: string;
  status: string;
  modelId?: string;
  welcomeMessage?: string;
  suggestedPrompts?: string[];
  previewFaq?: { question: string; answer: string }[];
  connectedTools?: ConnectedTool[];
}
type PreviewMode = 'guided' | 'local-model';
type Message = { role: 'user'; text: string }
  | { role: 'assistant'; text: string; mode: PreviewMode; source?: ToolSource; form?: ChatForm };

function isLocalMode(mode: unknown): mode is PreviewMode {
  return mode === 'guided' || mode === 'local-model';
}

function checkThread(thread: LiveThread, tenantId: string, threadId: string) {
  if (thread.session.tenantId !== tenantId || (threadId && thread.session.id !== threadId)) {
    throw new LiveRequestError(403, 'The server returned a different conversation.');
  }
}

export default function AgentPreview() {
  const { agentId = '' } = useParams();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const tenantId: string = user?.tenantId || user?.['custom:tenant_id'] || '';
  const identity = useRef({ tenantId, token, agentId });
  identity.current = { tenantId, token, agentId };
  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [mode, setMode] = useState<PreviewMode | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const [loadedIdentity, setLoadedIdentity] = useState<{ tenantId: string; token: string | null; agentId: string } | null>(null);
  const isCurrentLoad = loadedIdentity?.tenantId === tenantId && loadedIdentity?.token === token && loadedIdentity?.agentId === agentId;
  const visibleAgent = isCurrentLoad ? agent : null;
  const threadKey = JSON.stringify(['preview-live', tenantId, user?.id, agentId]);
  const [threadId, setThreadId] = useState('');
  const [thread, setThread] = useState<LiveThread | null>(null);
  const [syncError, setSyncError] = useState('');
  const [missingThread, setMissingThread] = useState(false);
  const pending = useRef<{ id: string; text: string; threadId: string } | null>(null);
  const legacy = threadId.startsWith('preview-');
  const resolved = thread?.session.status === 'RESOLVED';

  useEffect(() => {
    // A different tab may sign out or switch companies while a form is open.
    const onAccountChange = (event: StorageEvent) => {
      if (event.key === 'omni_user' || event.key === 'omni_token' || event.key === null) window.location.reload();
    };
    window.addEventListener('storage', onAccountChange);
    return () => window.removeEventListener('storage', onAccountChange);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted && identity.current.tenantId === tenantId && identity.current.token === token && identity.current.agentId === agentId;
    setThreadId('');
    setThread(null);
    setSyncError('');
    setMissingThread(false);
    pending.current = null;
    setLoadedIdentity(null); setAgent(null); setMode(null); setError(''); setMessages([]); setInput(''); setSending(false); setLoading(true);
    const load = async () => {
      try {
        if (!tenantId || !token || !localStorage.getItem('omni_token')) throw new Error('Please sign in with a company administrator account to open this preview.');
        const response = await fetch(`${ENV.API_BASE_URL.replace(/\/$/, '')}/api/dev/admin/agents/${encodeURIComponent(agentId)}`, {
          signal: controller.signal,
          headers: { Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`, 'x-tenant-id': tenantId },
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 401) throw new Error('Your session has expired. Please sign in again.');
        if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : `Could not load agent (HTTP ${response.status}).`);
        if (data.tenantId !== tenantId || data.item?.agentId !== agentId) throw new Error('The server returned an unexpected agent.');
        if (!isLocalMode(data.previewMode)) throw new Error('The backend does not support a local preview yet. Restart the updated backend and refresh this page.');
        if (isCurrent()) {
          setThreadId(sessionStorage.getItem(threadKey) || '');
          setMode(data.previewMode);
          setAgent(data.item);
        }
      } catch (err) {
        if (isCurrent()) setError(err instanceof Error ? err.message : 'Could not load the agent.');
      } finally {
        if (isCurrent()) {
          setLoadedIdentity({ tenantId, token, agentId });
          setLoading(false);
        }
      }
    };
    void load();
    return () => controller.abort();
  }, [agentId, tenantId, token, threadKey]);

  useEffect(() => {
    if (!visibleAgent || !token || !threadId || resolved || sending || missingThread) return;
    // Existing browser-only conversations stay local. Never upload their transcripts.
    if (legacy) {
      const readLegacy = () => {
        const session = readHandoffs(tenantId).find((item) => item.id === threadId);
        if (session) {
          setThread({ session, messages: readMessages(tenantId)[threadId] || [] });
        } else {
          setMissingThread(true);
          setSyncError('This browser no longer has the original conversation.');
        }
      };
      readLegacy();
      window.addEventListener('storage', readLegacy);
      return () => window.removeEventListener('storage', readLegacy);
    }

    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      try {
        const next = await getPreviewThread({ tenantId, token }, threadId, controller.signal);
        if (controller.signal.aborted) return;
        checkThread(next, tenantId, threadId);
        setThread(next);
        setSyncError('');
        if (next.session.status === 'RESOLVED') return;
      } catch (err) {
        if (controller.signal.aborted) return;
        setSyncError(err instanceof Error ? err.message : 'Unable to refresh the conversation.');
        if (err instanceof LiveRequestError && (err.status === 401 || err.status === 403)) {
          setThread(null);
          return;
        }
        if (err instanceof LiveRequestError && err.status === 404) {
          setMissingThread(true);
          return;
        }
      }
      timer = window.setTimeout(poll, 2500);
    };
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [legacy, missingThread, resolved, sending, tenantId, threadId, token, visibleAgent]);

  const send = async (text: string, toolId?: string) => {
    const message = text.trim();
    if (!message || !visibleAgent || !mode || !token || !tenantId || sending || resolved || (threadId && !thread)) return;
    const isCurrent = () => identity.current.tenantId === tenantId && identity.current.token === token && identity.current.agentId === agentId;
    setSending(true); setError(''); setInput(message);
    try {
      if (threadId || (!toolId && requestsLiveAgent(message))) {
        if (legacy) {
          const { transcripts } = appendHandoffMessage(tenantId, threadId, newHandoffMessage('customer', message));
          setThread((previous) => previous && { ...previous, messages: transcripts[threadId] });
        } else {
          // An interrupted response can still mean the message reached the server.
          if (pending.current?.text !== message || pending.current.threadId !== threadId) {
            pending.current = { id: newLiveId(), text: message, threadId };
          }
          const access = { tenantId, token };
          const next = threadId
            ? await sendPreviewMessage(access, threadId, message, pending.current.id)
            : await requestPreviewHandoff(access, agentId, visibleAgent.displayName, message, pending.current.id);
          if (!isCurrent()) return;
          checkThread(next, tenantId, threadId);
          pending.current = null;
          setThread(next);
          setThreadId(next.session.id);
          setSyncError('');
          if (!threadId) {
            try {
              sessionStorage.setItem(threadKey, next.session.id);
            } catch {
              setError('Connected, but refreshing this page will lose this conversation.');
            }
          }
        }
        setInput('');
        return;
      }
      const response = await fetch(`${ENV.API_BASE_URL.replace(/\/$/, '')}/api/dev/admin/agents/${encodeURIComponent(agentId)}/local-preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`, 'x-tenant-id': tenantId },
        body: JSON.stringify({ message, toolId }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) throw new Error('Your session has expired. Please sign in again.');
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : `Preview failed (HTTP ${response.status}).`);
      if (typeof data.reply !== 'string' || !data.reply.trim() || data.mode !== mode) throw new Error('The local preview mode has changed. Refresh before sending again.');
      if (!isCurrent()) return;
      const replyMode: PreviewMode = data.mode;
      setMode(replyMode);
      setMessages((previous) => [
        ...previous,
        { role: 'user', text: message },
        { role: 'assistant', text: data.reply, mode: replyMode, form: data.form, source: data.source },
      ]);
      setInput('');
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error ? err.message : 'Could not contact the preview service.');
    } finally { if (isCurrent()) setSending(false); }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };
  const prompts = [...new Set([
    'Connect with a live agent', 'Hello', 'How do I restart my router?',
    ...(visibleAgent?.previewFaq ?? []).map((entry) => entry.question),
    ...(visibleAgent?.suggestedPrompts ?? []),
  ])].filter(Boolean);

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-8 text-slate-900">
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 shadow-lg overflow-hidden flex flex-col">
        <header className="bg-white p-6 border-b border-slate-100">
          <Link to="/agents" className="text-sm text-indigo-600 underline hover:text-indigo-800">Back to AI Agents</Link>
          <h1 className="mt-3 text-xl font-black text-slate-900 tracking-tight">{visibleAgent?.displayName || 'Agent preview'}</h1>
          <p className="mt-1 text-sm text-slate-500">Private company administrator preview{visibleAgent?.status ? ` · ${visibleAgent.status}` : ''}</p>
        </header>
        <div className="p-6 space-y-4 flex-1 overflow-y-auto">
          {(loading || !isCurrentLoad) && <p role="status" className="text-sm text-slate-500 font-medium">Loading agent...</p>}
          {isCurrentLoad && (error || syncError) && (
            <div role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700 flex items-start gap-2">
              <span className="mt-0.5 shrink-0">!</span>
              <p>{error || syncError}</p>
            </div>
          )}
          {visibleAgent && <>
            {!threadId && <p className="text-sm text-slate-500 italic">
              {mode === 'guided'
                ? 'Guided preview uses saved answers, connected tools and built-in support replies. No paid service is called.'
                : 'An on-device model and connected tools answer your questions. No cloud AI service is called.'}
            </p>}
            {visibleAgent.welcomeMessage && <p className="rounded-lg bg-indigo-50 p-3 text-sm border border-indigo-100"><strong>Configured welcome message:</strong> {visibleAgent.welcomeMessage}</p>}
            {!threadId && <ToolShortcuts tools={visibleAgent.connectedTools} disabled={sending} onSelect={send} />}
            {!threadId && <div className="flex flex-wrap gap-2" aria-label="Try a test message">
              {prompts.map((prompt) => <button key={prompt} type="button" disabled={sending} onClick={() => void send(prompt)}
                className="break-words rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-sm text-slate-700 font-medium hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 disabled:opacity-50 transition-all">{prompt}</button>)}
            </div>}
            {threadId && !thread && !syncError && <p role="status" className="text-sm text-slate-500 italic">Loading live conversation...</p>}
            {thread && !missingThread && <div role="status" className="rounded-lg bg-indigo-50 p-3 text-sm border border-indigo-100">
              <strong>{thread.session.status === 'QUEUED' ? 'Waiting for a live agent.' : thread.session.status === 'ACTIVE' ? 'Connected to a live agent.' : 'This conversation has been resolved.'}</strong>
              {' '}<Link to={legacy ? '/live-agent' : consolePath(tenantId)} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">Open Live Agent Console</Link>
              {legacy && ' (this browser only)'}
            </div>}
            <div className="space-y-3" aria-live="polite">
              {messages.map((message, index) => (
                <div key={index} className={`rounded-lg p-3 text-sm ${message.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-100'}`}>
                  <p className="whitespace-pre-line break-words">
                    <strong className={message.role === 'user' ? 'text-indigo-100' : 'text-slate-900'}>
                      {message.role === 'user' ? 'You' : `${visibleAgent.displayName} (${message.mode === 'guided' ? 'guided' : 'local AI'})`}:
                    </strong>{' '}
                    {message.text}
                  </p>
                  {message.role === 'assistant' && !threadId && message.source && <AnswerSource source={message.source} />}
                  {message.role === 'assistant' && !threadId && token && message.form && (
                    <AgentChatForm form={message.form} target={{ agentId, tenantId, token }} disabled={sending} onBusyChange={setSending} />
                  )}
                </div>
              ))}
              {thread?.messages.map((entry) => <p key={entry.id} className="whitespace-pre-line rounded-lg bg-white p-3 text-sm border border-slate-100"><strong>{entry.sender === 'customer' ? 'You' : entry.sender === 'agent' ? 'Live agent' : 'Assistant'}:</strong> {entry.text}</p>)}
            </div>
            {resolved || missingThread ? <button type="button" className="text-indigo-600 underline font-medium hover:text-indigo-800" onClick={() => {
              sessionStorage.removeItem(threadKey);
              pending.current = null;
              setThreadId('');
              setThread(null);
              setMissingThread(false);
              setSyncError('');
              setMessages([]); setInput(''); setError('');
            }}>Start a new preview chat</button> : (!threadId || thread) && <form onSubmit={submit} className="flex gap-2">
              <label className="sr-only" htmlFor="preview-message">Message</label>
              <input id="preview-message" disabled={sending} maxLength={4000} value={input} onChange={(event) => setInput(event.target.value)} placeholder={thread ? 'Message the live agent' : 'Type a test message'} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all placeholder:text-slate-400" />
              <button disabled={sending || !input.trim()} className="rounded-lg bg-indigo-600 px-4 text-sm font-bold text-white disabled:opacity-50 hover:bg-indigo-700 transition-all">{sending ? 'Sending...' : 'Send'}</button>
            </form>}
          </>}
        </div>
        <div className="border-t border-slate-100 bg-white p-3 text-xs text-center text-slate-400">
          OmniAI Platform — Company Preview Mode
        </div>
      </div>
    </main>
  );
}
