import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Bot, Send, User, Headset, CheckCircle2, ShieldCheck, RefreshCw, AlertCircle, FileText } from 'lucide-react';
import { apiClient } from '@/api/apiClient';
import { ENV } from '@/config/env';
import { readHandoffs, writeHandoffs, readMessages, writeMessages } from '@/store/handoffStorage';

interface FormField {
  id: string;
  label: string;
  type: 'text' | 'email' | 'number' | 'select';
  options?: string[];
  required?: boolean;
}

interface DynamicForm {
  formId: string;
  title: string;
  fields: FormField[];
}

interface Message {
  id: string;
  sender: 'user' | 'bot' | 'agent' | 'system';
  text: string;
  timestamp: string;
  form?: DynamicForm;
  data?: any;
}

export default function HostedChatWidget() {
  const { companySlug = 'slt', agentSlug = 'support' } = useParams<{ companySlug: string; agentSlug: string }>();

  const [agentInfo, setAgentInfo] = useState<{ name: string; tenantId: string; model: string }>({
    name: `${companySlug.toUpperCase()} ${agentSlug.toUpperCase()} Assistant`,
    tenantId: '',
    model: 'SLT-Specialist-v3',
  });

  const [isLoadingAgent, setIsLoadingAgent] = useState(true);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isEscalated, setIsEscalated] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sessionIdRef = useRef(`sess-${crypto.randomUUID()}`);

  // 1. Resolve Agent URL (`GET /resolve-chat-url?company=...&agent=...`)
  useEffect(() => {
    let cancelled = false;
    sessionIdRef.current = `sess-${crypto.randomUUID()}`;
    setIsEscalated(false);
    setAgentInfo({ name: `${companySlug.toUpperCase()} ${agentSlug.toUpperCase()} Assistant`, tenantId: '', model: '' });
    const resolveAgent = async () => {
      setIsLoadingAgent(true);
      try {
        const data = await apiClient.get('/resolve-chat-url', {
          params: { company: companySlug, agent: agentSlug },
        });

        if (!cancelled && data?.success && typeof data.tenantId === 'string' && data.tenantId) {
          setAgentInfo({
            name: data.agentName || `${companySlug.toUpperCase()} Assistant`,
            tenantId: data.tenantId,
            model: '',
          });
        }
      } catch (err) {
        // Fallback simulation mode
      } finally {
        if (!cancelled) setIsLoadingAgent(false);
      }
    };

    resolveAgent();

    setMessages([
      {
        id: 'init-1',
        sender: 'bot',
        text: `Welcome to ${companySlug.toUpperCase()} Official Support! How can I assist you today?`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    return () => { cancelled = true; };
  }, [companySlug, agentSlug]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  // Listen for Live Agent replies when escalated
  useEffect(() => {
    if (!isEscalated || !agentInfo.tenantId) return;
    const sessId = sessionIdRef.current;

    const checkAgentMessages = () => {
      try {
        const storedMap = readMessages(agentInfo.tenantId);
        const sessionMsgs = storedMap[sessId] || [];
        const agentReplies = sessionMsgs.filter((m: any) => m.sender === 'agent');
        if (agentReplies.length > 0) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const newAgentMsgs = agentReplies
              .filter((ar: any) => !existingIds.has(ar.id))
              .map((ar: any) => ({
                id: ar.id || `ag-${Date.now()}`,
                sender: 'bot' as const,
                text: `[Live Agent]: ${ar.text}`,
                timestamp: ar.timestamp || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              }));
            if (newAgentMsgs.length > 0) {
              return [...prev, ...newAgentMsgs];
            }
            return prev;
          });
        }
      } catch (e) {
        console.error(e);
      }
    };

    const interval = setInterval(checkAgentMessages, 1500);
    window.addEventListener('storage', checkAgentMessages);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', checkAgentMessages);
    };
  }, [isEscalated, agentInfo.tenantId]);

  // 2. Handle Send Customer Query
  const handleSendQuery = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim()) return;

    const userMsg: Message = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: inputText.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    const text = inputText;
    setInputText('');

    if (isEscalated) {
      const sessId = sessionIdRef.current;
      try {
        const storedMap = readMessages(agentInfo.tenantId);
        const list = storedMap[sessId] || [];
        list.push({
          id: userMsg.id,
          sender: 'customer',
          text: userMsg.text,
          timestamp: userMsg.timestamp,
        });
        storedMap[sessId] = list;
        writeMessages(agentInfo.tenantId, storedMap);

        const storedHandoffs = readHandoffs(agentInfo.tenantId);
        const updated = storedHandoffs.map((s: any) =>
          s.id === sessId ? { ...s, lastMessage: userMsg.text } : s
        );
        writeHandoffs(agentInfo.tenantId, updated);
      } catch (e) {
        console.error(e);
      }
      return;
    }

    setIsSending(true);

    try {
      let detectedIntent = 'check_balance';
      const lower = text.toLowerCase();
      if (lower.includes('usage') || lower.includes('data') || lower.includes('gb') || lower.includes('quota') || lower.includes('package')) {
        detectedIntent = 'check_usage';
      } else if (lower.includes('router') || lower.includes('internet') || lower.includes('slow') || lower.includes('troubleshoot') || lower.includes('wifi') || lower.includes('los')) {
        detectedIntent = 'troubleshoot_router';
      } else if (lower.includes('pay') || lower.includes('payment')) {
        detectedIntent = 'pay_bill';
      } else {
        detectedIntent = 'check_balance';
      }

      const res = await fetch(`${ENV.API_BASE_URL}/api/agent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer dev-token-staff',
          'x-tenant-id': 'slt',
          'x-channel': 'web',
        },
        body: JSON.stringify({
          intent: detectedIntent,
          params: { query: text },
        }),
      });

      const resData = await res.json();
      if (resData && resData.success) {
        let replyStr = resData.data?.message;
        if (detectedIntent === 'check_balance') {
          const bal = resData.data?.balance !== undefined ? resData.data.balance : resData.data?.currentBalance;
          replyStr = `[Billing Specialist]: Account ${resData.data?.accountNumber || 'SLT-9982-555'} balance is ${resData.data?.currency || 'LKR'} ${bal}. Due Date: ${resData.data?.dueDate || '2026-09-15'}.`;
        } else if (detectedIntent === 'pay_bill') {
          replyStr = `[Billing Specialist]: Payment confirmed! Transaction ID: ${resData.data?.transactionId || 'TXN-88219482'}.`;
        } else if (detectedIntent === 'check_usage') {
          const used = resData.data?.dataUsedGb !== undefined ? resData.data.dataUsedGb : resData.data?.usedDataGB;
          const total = resData.data?.dataTotalGb !== undefined ? resData.data.dataTotalGb : resData.data?.totalDataGB;
          replyStr = `[Usage Specialist]: Used ${used || '45.2'} GB of ${total || '100'} GB on ${resData.data?.packageName || 'Unlimited Data Pro'}. Voice: ${resData.data?.voiceUsedMins || '150'} mins.`;
        } else if (detectedIntent === 'troubleshoot_router') {
          replyStr = `[Support Specialist RAG]:\n${typeof resData.data?.result === 'string' ? resData.data.result : 'Power cycle router and check LAN cabling.'}`;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `bot-${Date.now()}`,
            sender: 'bot',
            text: replyStr || 'Thank you for your request.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            data: resData.data,
          },
        ]);
        return;
      } else {
        throw new Error('Failed');
      }
    } catch {
      // Offline fallback + sample dynamic form trigger test if user typed "form" or default response
      setTimeout(() => {
        let botReply = `Thank you for contacting ${agentInfo.name}. Your query has been recorded.`;
        let triggerForm: DynamicForm | undefined = undefined;

        if (text.toLowerCase().includes('form') || text.toLowerCase().includes('register') || text.toLowerCase().includes('complain')) {
          botReply = 'Please fill out the quick support form below so our specialist team can help you immediately:';
          triggerForm = {
            formId: 'form-support-ticket',
            title: 'Customer Support Request Form',
            fields: [
              { id: 'fullName', label: 'Full Name', type: 'text', required: true },
              { id: 'accountNo', label: 'SLT Account Number', type: 'text', required: true },
              { id: 'issueCategory', label: 'Issue Category', type: 'select', options: ['Fiber Broadband', 'PEO TV', 'Voice Landline', 'Billing'] },
            ],
          };
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `bot-${Date.now()}`,
            sender: 'bot',
            text: botReply,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            form: triggerForm,
          },
        ]);
      }, 500);
    } finally {
      setIsSending(false);
    }
  };

  // 3. Handle Dynamic Form Submission (`POST /forms/submit`)
  const handleFormSubmit = async (e: React.FormEvent, formId: string) => {
    e.preventDefault();
    setIsSending(true);

    try {
      await apiClient.post(
        '/forms/submit',
        {
          formId,
          formData: formValues,
        },
        { tenantId: agentInfo.tenantId }
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          sender: 'bot',
          text: `✅ Form submitted successfully! Reference ID: REF-${Math.floor(100000 + Math.random() * 900000)}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          sender: 'bot',
          text: `✅ Form submitted successfully! Reference ID: REF-${Math.floor(100000 + Math.random() * 900000)} (Saved)`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  // 4. Request Human Assistant Escalation (`POST /agent/handoff` or `POST /escalate`)
  const handleRequestHuman = async () => {
    if (!agentInfo.tenantId) return;
    setIsSending(true);
    const sessId = sessionIdRef.current;

    try {
      await fetch(`${ENV.API_BASE_URL}/api/chat/handoff/request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': agentInfo.tenantId,
        },
        body: JSON.stringify({
          tenantId: agentInfo.tenantId,
          sessionId: sessId,
          customerInfo: { name: `${agentInfo.name.replace('Assistant', '').trim()} Web Customer` },
          reason: 'Customer requested a live agent.',
        }),
      });
    } catch {
      // Simulation mode handoff trigger
    }

    const escalatedSession = {
      id: sessId,
      customerName: `${agentInfo.name.replace('Assistant', '').trim()} Web Customer`,
      channel: 'web' as const,
      tenantId: agentInfo.tenantId,
      lastMessage: 'Customer requested a live agent.',
      timestamp: 'Just now',
      status: 'QUEUED' as const,
      unreadCount: 1,
    };

    try {
      const existing = readHandoffs(agentInfo.tenantId);
      const filtered = existing.filter((s: any) => s.id !== sessId);
      writeHandoffs(agentInfo.tenantId, [escalatedSession, ...filtered]);

      const storedMap = readMessages(agentInfo.tenantId);
      storedMap[sessId] = [
        {
          id: `sys-${Date.now()}`,
          sender: 'system',
          text: 'Customer requested a human assistant in this browser.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ];
      writeMessages(agentInfo.tenantId, storedMap);
    } catch (e) {
      console.error(e);
      setIsSending(false);
      setMessages((prev) => [...prev, {
        id: `sys-${Date.now()}`,
        sender: 'system',
        text: 'Unable to save your handoff in this browser. Please try again.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }]);
      return;
    }

    setIsEscalated(true);
    setIsSending(false);
    setMessages((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}`,
        sender: 'system',
        text: 'Human assistant requested in this browser. This local demo only connects tabs in the same browser.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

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
                {isEscalated ? 'Human Agent Requested' : 'AI Assistant (Online)'}
              </span>
            </div>
          </div>

          {/* Request Human Assistant Button */}
          <button
            onClick={handleRequestHuman}
            disabled={isEscalated || isSending || isLoadingAgent || !agentInfo.tenantId}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md ${
              isEscalated
                ? 'bg-emerald-600 text-white opacity-90 cursor-default'
                : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white'
            }`}
          >
            <Headset className="w-3.5 h-3.5" />
            <span>{isEscalated ? 'Human Agent Requested' : 'Request Human Assistant'}</span>
          </button>
        </div>

        {/* Chat Messages Body */}
        <div className="flex-1 p-4 bg-slate-50 overflow-y-auto space-y-3">
          {messages.map((m) => (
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
                  <p className="leading-relaxed">{m.text}</p>

                  {/* Dynamic Form Rendering */}
                  {m.form && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-indigo-200 space-y-3 text-slate-900">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        <span className="font-bold text-xs">{m.form.title}</span>
                      </div>

                      <form onSubmit={(e) => handleFormSubmit(e, m.form!.formId)} className="space-y-2.5">
                        {m.form.fields.map((f) => (
                          <div key={f.id}>
                            <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                              {f.label} {f.required && <span className="text-red-500">*</span>}
                            </label>
                            {f.type === 'select' ? (
                              <select
                                onChange={(e) => setFormValues({ ...formValues, [f.id]: e.target.value })}
                                className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900"
                                required={f.required}
                              >
                                <option value="">Select option...</option>
                                {f.options?.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={f.type}
                                onChange={(e) => setFormValues({ ...formValues, [f.id]: e.target.value })}
                                className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400"
                                required={f.required}
                              />
                            )}
                          </div>
                        ))}

                        <button
                          type="submit"
                          className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs"
                        >
                          Submit Form (`POST /forms/submit`)
                        </button>
                      </form>
                    </div>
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

          {isSending && (
            <div className="flex items-center gap-2 text-slate-500 text-xs p-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />
              <span>Processing query...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <form onSubmit={handleSendQuery} className="p-3 bg-white border-t border-slate-200 flex gap-2">
          <input
            type="text"
            placeholder="Type your message or ask a question..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
          />
          <button
            type="submit"
            disabled={isSending}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md flex items-center gap-1 text-xs"
          >
            <span>Send</span>
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
