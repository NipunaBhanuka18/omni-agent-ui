import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Bot, Send, Headset, RefreshCw } from 'lucide-react';
import { ENV } from '@/config/env';
import { askHostedAgent, type ChatForm, type ConnectedTool, type ToolSource } from '@/api/agentTools';
import AgentChatForm, { AnswerSource, ToolShortcuts } from '@/components/AgentChatForm';
import { getVisitorChat, newLiveId, sendVisitorMessage, startVisitorChat, type LiveThread } from '@/api/liveConsole';
import { requestsLiveAgent } from '@/store/handoffStorage';

interface Message {
  id: string;
  sender: 'user' | 'bot' | 'agent' | 'system';
  text: string;
  timestamp: string;
  form?: ChatForm;
  source?: ToolSource;
}

export default function HostedChatWidget() {
  const { companySlug = 'slt', agentSlug = 'support' } = useParams<{ companySlug: string; agentSlug: string }>();
  return <WidgetConversation key={JSON.stringify([companySlug, agentSlug])} companySlug={companySlug} agentSlug={agentSlug} />;
}

function WidgetConversation({ companySlug, agentSlug }: { companySlug: string; agentSlug: string }) {
  const [agentInfo, setAgentInfo] = useState<{ name: string; tenantId: string; connectedTools?: ConnectedTool[] }>({
    name: 'Support assistant',
    tenantId: '',
  });
  const [isLoadingAgent, setIsLoadingAgent] = useState(true);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [thread, setThread] = useState<LiveThread | null>(null);
  const [visitorToken, setVisitorToken] = useState('');
  const [sendError, setSendError] = useState('');
  const [pollError, setPollError] = useState('');
  const pendingMessage = useRef<{ id: string; text: string; token: string } | null>(null);
  const sessionId = thread?.session.id;
  const resolved = thread?.session.status === 'RESOLVED';
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const resolveAgent = async () => {
      try {
        const params = new URLSearchParams({ company: companySlug, agent: agentSlug });
        const response = await fetch(ENV.API_BASE_URL.replace(/\/$/, '') + '/api/resolve-chat-url?' + params, {
          signal: controller.signal,
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !data.success || typeof data.tenantId !== 'string' || !data.tenantId) {
          throw new Error('Chat not found');
        }
        setAgentInfo({
          name: data.agentName || 'Support assistant',
          tenantId: data.tenantId,
          connectedTools: data.connectedTools,
        });
        setMessages([{
          id: 'welcome',
          sender: 'bot',
          text: data.welcomeMessage || 'How can I help you?',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }]);
      } catch {
        if (!controller.signal.aborted) setSendError('This chat is unavailable. Check the link or refresh to try again.');
      } finally {
        if (!controller.signal.aborted) setIsLoadingAgent(false);
      }
    };
    void resolveAgent();
    return () => controller.abort();
  }, [companySlug, agentSlug]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending, thread?.messages.length]);

  // A send returns the full thread. Cancel older polls so they cannot undo it.
  useEffect(() => {
    if (!sessionId || !visitorToken || resolved || isSending) return;
    const controller = new AbortController();
    let timer: number;

    const poll = async () => {
      try {
        const updated = await getVisitorChat(sessionId, visitorToken, controller.signal);
        if (controller.signal.aborted) return;
        if (updated.session.id !== sessionId || updated.session.tenantId !== agentInfo.tenantId) {
          throw new Error('Unexpected live chat session.');
        }
        setThread(updated);
        setPollError('');
        const pending = pendingMessage.current;
        if (pending && updated.messages.some(message => message.id === pending.id)) {
          pendingMessage.current = null;
          setInputText(value => value.trim() === pending.text ? '' : value);
          setSendError('');
        }
      } catch {
        if (!controller.signal.aborted) setPollError('Unable to refresh live chat. Reconnecting…');
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 2000);
    };

    timer = window.setTimeout(poll, 2000);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [sessionId, visitorToken, agentInfo.tenantId, resolved, isSending]);

  const sendToAgent = async (text: string, fromInput: boolean) => {
    if (isSending || resolved || !agentInfo.tenantId) return;
    setIsSending(true);
    setSendError('');
    try {
      // Reuse the idempotency key and private visitor credential on a retry.
      if (pendingMessage.current?.text !== text) {
        pendingMessage.current = { text, id: newLiveId(), token: visitorToken || 'visitor-' + newLiveId() };
      }
      const pending = pendingMessage.current;
      let updated: LiveThread;
      if (sessionId) {
        updated = await sendVisitorMessage(sessionId, visitorToken, text, pending.id);
      } else {
        const customerName = (agentInfo.name.replace('Assistant', '').trim() + ' Web Customer').slice(0, 160);
        const created = await startVisitorChat(agentInfo.tenantId, customerName, text, pending.id, pending.token);
        if (!created.visitorToken) throw new Error('Could not connect to the live chat.');
        setVisitorToken(created.visitorToken);
        updated = created;
      }
      if (updated.session.tenantId !== agentInfo.tenantId || (sessionId && updated.session.id !== sessionId)) {
        throw new Error('Unexpected live chat session.');
      }
      setThread(updated);
      pendingMessage.current = null;
      setPollError('');
      if (fromInput) setInputText('');
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Could not send your message. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendQuery = async (input: string, toolId?: string) => {
    const text = input.trim();
    if (!text || !agentInfo.tenantId || isSending || resolved) return;
    if (thread || (!toolId && requestsLiveAgent(text))) {
      await sendToAgent(text, true);
      return;
    }

    setIsSending(true);
    setSendError('');
    try {
      const answer = await askHostedAgent(companySlug, agentSlug, text, toolId);
      const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const exchange: Message[] = [
        { id: newLiveId(), sender: 'user', text, timestamp },
        { id: newLiveId(), sender: 'bot', text: answer.reply, timestamp, form: answer.form, source: answer.source },
      ];
      setMessages(previous => [...previous, ...exchange]);
      if (!toolId) setInputText('');
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Could not send your message. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const liveMessages: Message[] = (thread?.messages ?? []).map(message => ({
    ...message,
    sender: message.sender === 'customer' ? 'user' : message.sender,
  }));
  const statusLabel = thread ? {
    QUEUED: 'Waiting for a live agent',
    ACTIVE: 'Connected to a live agent',
    RESOLVED: 'Conversation resolved',
  }[thread.session.status] : isLoadingAgent ? 'Connecting...' : agentInfo.tenantId ? 'AI Assistant (Online)' : 'Unavailable';

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-3 sm:p-6 font-sans">
      <div className="w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col h-[680px]">
        {/* Widget Top Header */}
        <div className="p-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between border-b border-indigo-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center text-cyan-300 shadow-md">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-tight">{agentInfo.name}</h2>
              <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span role="status">{statusLabel}</span>
              </span>
            </div>
          </div>

          {!thread && (
            <button
              type="button"
              onClick={() => void sendToAgent('I would like to speak to a live agent.', false)}
              disabled={isSending || isLoadingAgent || !agentInfo.tenantId}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white disabled:opacity-50"
            >
              <Headset className="w-3.5 h-3.5" />
              Request Human Assistant
            </button>
          )}
        </div>

        {/* Chat Messages Body */}
        <div className="flex-1 p-4 bg-slate-50 overflow-y-auto space-y-3" aria-live="polite">
          {[...messages, ...liveMessages].map((m) => (
            <div
              key={m.id}
              className={`flex ${
                m.sender === 'user' ? 'justify-end' : m.sender === 'system' ? 'justify-center' : 'justify-start'
              }`}
            >
              {m.sender === 'system' ? (
                <div className="px-3 py-1.5 rounded-2xl bg-amber-100 text-amber-900 text-[11px] font-bold border border-amber-200">
                  {m.text}
                </div>
              ) : (
                <div
                  className={`p-3.5 rounded-2xl max-w-[85%] text-xs shadow-xs space-y-3 ${
                    m.sender === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-none font-medium'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                  }`}
                >
                  <p className="whitespace-pre-line leading-relaxed break-words">
                    {m.sender === 'agent' && <strong>Live agent: </strong>}{m.text}
                  </p>

                  {!thread && m.source && <AnswerSource source={m.source} />}
                  {!thread && m.form && (
                    <AgentChatForm form={m.form} target={{ company: companySlug, agent: agentSlug }}
                      disabled={isSending} onBusyChange={setIsSending} />
                  )}

                  <span
                    className={`text-[9px] block text-right ${
                      m.sender === 'user' ? 'text-indigo-200' : 'text-slate-400'
                    }`}
                  >
                    {m.timestamp}
                  </span>
                </div>
              )}
            </div>
          ))}

          {!thread && <ToolShortcuts tools={agentInfo.connectedTools} disabled={isSending} onSelect={handleSendQuery} />}
          {isSending && (
            <div className="flex items-center gap-2 text-slate-500 text-xs p-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />
              <span>Processing query...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {(sendError || pollError) && (
          <p role="alert" className="bg-rose-50 px-4 py-2 text-xs text-rose-800">{sendError || pollError}</p>
        )}

        {/* Input Bar */}
        <form onSubmit={event => { event.preventDefault(); void handleSendQuery(inputText); }} className="p-3 bg-white border-t border-slate-200 flex gap-2">
          <input
            type="text"
            placeholder={thread ? 'Message the live agent' : 'Type your message or ask a question...'}
            disabled={isSending || !agentInfo.tenantId || resolved}
            maxLength={4000}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
          />
          <button
            type="submit"
            disabled={isSending || !agentInfo.tenantId || resolved || !inputText.trim()}
            className="disabled:opacity-50 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md flex items-center gap-1 text-xs"
          >
            <span>Send</span>
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
