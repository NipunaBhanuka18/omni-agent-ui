import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, Bot, Plus, RefreshCw, X } from 'lucide-react';
import { ENV } from '@/config/env';
import { useAuthStore } from '@/store/authStore';
import { Link } from 'react-router-dom';
import { toolLabels, useAgentTools, type AgentTool, type ConnectedTool } from '@/api/agentTools';
import { ToolDialog, ToolEditor } from '@/pages/tools/ToolEditor';

interface AgentRecord {
  agentId: string;
  displayName: string;
  brandName?: string;
  modelId?: string | null;
  publicAgentKey?: string | null;
  status: string;
  deploymentStatus?: string;
  toolIds?: string[];
  connectedTools?: ConnectedTool[];
  enabledSubAgents?: string[];
}

interface AgentListResponse {
  tenantId: string;
  items: AgentRecord[];
}

const initialForm = {
  displayName: '', publicAgentKey: '', brandName: '', modelId: 'amazon.nova-lite-v1:0',
  suggestedPrompts: '', welcomeMessage: '', systemPrompt: '',
  previewFaq: [] as { question: string; answer: string }[],
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed. Please try again.';
}

export default function Agents() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const tenantId: string = user?.tenantId || user?.['custom:tenant_id'] || '';
  const companyName: string = user?.companyName || 'Your company';
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const client = useAgentTools();
  const [editing, setEditing] = useState<AgentRecord | null>(null);
  const [tools, setTools] = useState<AgentTool[]>([]);
  const [toolIds, setToolIds] = useState<string[]>([]);
  const [addingTool, setAddingTool] = useState(false);
  const [toolsError, setToolsError] = useState('');
  const [loadingTools, setLoadingTools] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [loadedIdentity, setLoadedIdentity] = useState<{ tenantId: string; token: string | null } | null>(null);
  const identityRef = useRef({ tenantId, token });
  identityRef.current = { tenantId, token };
  const isCurrentResult = loadedIdentity?.tenantId === tenantId && loadedIdentity?.token === token;

  const request = useCallback(async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
    if (!tenantId || !token || !localStorage.getItem('omni_token')) {
      throw new Error('A company session is required. Please sign in again.');
    }
    const response = await fetch(`${ENV.API_BASE_URL.replace(/\/$/, '')}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`,
        'x-tenant-id': tenantId,
      },
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error('Your session has expired. Please log out and sign in again.');
    if (!response.ok) throw new Error(data?.error?.message || data?.error || `Request failed (HTTP ${response.status}).`);
    // The POST /api/dev/admin/agents response shapes its payload as { success, item, agent }
    // (the GET list endpoint returns top-level tenantId). Read the tenant id from where the
    // backend actually returns it — the value is always req.authorizedTenantId, so this keeps
    // multi-tenant isolation intact while matching the real response shape.
    const returnedTenantId = data.item?.tenantId ?? data.agent?.tenantId ?? data.tenantId;
    if (returnedTenantId !== tenantId) throw new Error('The server returned data for a different company.');
    return data as T;
  }, [tenantId, token]);

  const loadAgents = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadedIdentity(null);
    setError('');
    setAgents([]);
    try {
      const data = await request<AgentListResponse>('/api/dev/admin/agents', { signal });
      if (!Array.isArray(data.items)) throw new Error('The server returned an invalid agent list.');
      if (!signal?.aborted && identityRef.current.tenantId === tenantId && identityRef.current.token === token) setAgents(data.items);
    } catch (err) {
      if (!signal?.aborted && identityRef.current.tenantId === tenantId && identityRef.current.token === token) setError(errorMessage(err));
    } finally {
      if (!signal?.aborted && identityRef.current.tenantId === tenantId && identityRef.current.token === token) {
        setLoadedIdentity({ tenantId, token });
        setLoading(false);
      }
    }
  }, [request, tenantId, token]);

  useEffect(() => {
    const controller = new AbortController();
    setShowCreate(false);
    setEditing(null);
    setAddingTool(false);
    setToolIds([]);
    setTools([]);
    setCopyMessage('');
    setForm(initialForm);
    setFormError('');
    setSaving(false);
    void loadAgents(controller.signal);
    return () => controller.abort();
  }, [loadAgents]);

  useEffect(() => {
    if ((!showCreate && !editing) || !client) return;
    const controller = new AbortController();
    setLoadingTools(true);
    setToolsError('');
    setTools([]);
    setToolIds([]);
    client.list(controller.signal).then(items => {
      if (controller.signal.aborted) return;
      setTools(items);
      setToolIds(items.filter(tool => editing?.toolIds?.includes(tool.toolId)).map(tool => tool.toolId));
    }).catch(err => {
      if (!controller.signal.aborted) setToolsError(errorMessage(err));
    }).finally(() => {
      if (!controller.signal.aborted) setLoadingTools(false);
    });
    return () => controller.abort();
  }, [client, showCreate, editing]);

  const saveConnections = async () => {
    if (!client || !editing || saving || loadingTools || toolsError) return;
    setSaving(true);
    setFormError('');
    const current = () => identityRef.current.tenantId === tenantId && identityRef.current.token === token;
    try {
      await client.assign(editing.agentId, toolIds, editing.toolIds || []);
      if (!current()) return;
      setEditing(null);
      setCopyMessage('Connections saved for ' + editing.displayName + '.');
      await loadAgents();
    } catch (err) {
      if (current()) setFormError(errorMessage(err));
    } finally {
      if (current()) setSaving(false);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    const publicAgentKey = (form.publicAgentKey.trim() || form.displayName.trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).toLowerCase();
    try {
      const previewFaq = form.previewFaq.map(({ question, answer }) => ({
        question: question.trim(), answer: answer.trim(),
      }));
      if (previewFaq.some(({ question, answer }) => !question || !answer)) {
        throw new Error('Complete each saved question and answer or remove the unused entry.');
      }
      await request<{ tenantId?: string; item?: AgentRecord; agent?: AgentRecord }>('/api/dev/admin/agents', {
        method: 'POST',
        body: JSON.stringify({
          displayName: form.displayName.trim(), publicAgentKey, brandName: form.brandName.trim(),
          modelId: form.modelId.trim(), knowledgeBaseRef: '', toolIds, enabledSubAgents: [],
          suggestedPrompts: form.suggestedPrompts.split(',').map((s) => s.trim()).filter(Boolean),
          welcomeMessage: form.welcomeMessage.trim(), systemPrompt: form.systemPrompt.trim(),
          ...(previewFaq.length ? { previewFaq } : {}),
        }),
      });
      if (identityRef.current.tenantId !== tenantId || identityRef.current.token !== token) return;
      setShowCreate(false);
      setForm(initialForm);
      await loadAgents();
    } catch (err) {
      if (identityRef.current.tenantId === tenantId && identityRef.current.token === token) setFormError(errorMessage(err));
    } finally {
      if (identityRef.current.tenantId === tenantId && identityRef.current.token === token) setSaving(false);
    }
  };

  const copyPreviewLink = async (agentId: string) => {
    const url = `${window.location.origin}/agents/${encodeURIComponent(agentId)}/preview`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyMessage('Private preview link copied.');
    } catch {
      setCopyMessage('Unable to copy automatically. Select the link below and copy it.');
    }
  };

  const available = tools.filter(tool => tool.type !== 'api' && tool.type !== 'mcp');
  const picker = (
    <fieldset disabled={saving || loadingTools} className="space-y-3 rounded-xl border border-slate-200 dark:border-[var(--slate-card-border)] p-4 text-[var(--slate-text)]">
      <legend className="px-1 text-sm font-bold text-slate-700 dark:text-[var(--slate-text-muted)]">Tools &amp; forms</legend>
      <p className="text-xs text-slate-500 dark:text-[var(--slate-text-dim)]">The agent can use these until a customer requests a live agent.</p>
      {loadingTools && <p role="status" className="text-sm text-slate-500 dark:text-[var(--slate-text-dim)] italic">Loading tools...</p>}
      {toolsError && <p role="alert" className="rounded-lg p-2 bg-red-50 dark:bg-[rgba(239,68,68,0.10)] border border-red-100 dark:border-[rgba(239,68,68,0.25)] text-sm text-red-700 dark:text-red-400">{toolsError}</p>}
      {!loadingTools && !toolsError && available.length === 0 &&
        <p className="text-sm text-slate-500 dark:text-[var(--slate-text-dim)]">Add a knowledge base, import a website, or create a customer form.</p>}
      {available.map(tool => {
        const selected = toolIds.includes(tool.toolId);
        return (
          <label key={tool.toolId} className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-[var(--slate-bg-muted)] p-3 text-sm">
            <input type="checkbox" className="mt-1 accent-indigo-600" checked={selected}
              disabled={!selected && (!tool.enabled || toolIds.length >= 25)}
              onChange={() => setToolIds(previous => selected ? previous.filter(id => id !== tool.toolId) : [...previous, tool.toolId])} />
            <span className="min-w-0 break-words">
              <strong className="text-slate-900 dark:text-[var(--slate-text)]">{tool.displayName}</strong>
              <span className="ml-2 text-xs text-indigo-600 dark:text-[var(--brand-blue-2)]">{toolLabels[tool.type]}{!tool.enabled && ' (disabled)'}</span>
              {tool.triggers.length > 0 && <span className="block text-xs text-slate-500 dark:text-[var(--slate-text-dim)]">Try: {tool.triggers.join(', ')}</span>}
            </span>
          </label>
        );
      })}
      <button type="button" onClick={() => setAddingTool(true)} disabled={!client || !!toolsError}
        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-[rgba(99,102,241,0.25)] px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-400 disabled:opacity-50 hover:bg-indigo-50 dark:hover:bg-[rgba(99,102,241,0.10)]">
        <Plus size={14} /> Add tool or form
      </button>
    </fieldset>
  );

  return (
    <div className="space-y-6 font-sans">
      {/* Header Banner */}
      <div className="bg-white dark:bg-[var(--slate-card)] border border-slate-200 dark:border-[var(--slate-card-border)] p-6 rounded-xl shadow-sm flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[var(--slate-text)] tracking-tight">AI Agents</h1>
          <p className="text-xs text-[var(--slate-text-muted)] mt-1">Agent configurations for {companyName}</p>
        </div>
        <span className="px-3 py-1 rounded-full bg-indigo-100 dark:bg-[rgba(99,102,241,0.18)] text-indigo-700 dark:text-indigo-400 text-[10px] font-bold">
          {agents.length} configured
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[var(--slate-text)]">AI Agent Fleet</h2>
          {isCurrentResult && !loading && !error && <p className="text-xs text-[var(--slate-text-muted)]">{agents.length} configured</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/tools" className="rounded-xl border border-slate-200 dark:border-[var(--slate-card-border)] px-4 py-2 text-xs font-bold text-indigo-600 dark:text-[var(--brand-blue-2)] hover:bg-indigo-50 dark:hover:bg-[rgba(99,102,241,0.10)] transition-all">Manage tools &amp; forms</Link>
          <button type="button" onClick={() => void loadAgents()} disabled={loading} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[var(--slate-card-border)] bg-white dark:bg-[var(--slate-card)] text-slate-600 dark:text-[var(--slate-text-muted)] text-xs font-bold disabled:opacity-50 flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-[var(--slate-bg-muted)] transition-all">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
          <button type="button" onClick={() => { setFormError(''); setForm(initialForm); setShowCreate(true); }} disabled={!tenantId || !isCurrentResult || loading || !!error} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20">
            <Plus className="w-4 h-4" /> Create Agent
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-amber-100 dark:border-[rgba(245,158,11,0.25)] bg-amber-50 dark:bg-[rgba(245,158,11,0.10)] p-4 text-sm text-amber-800 dark:text-amber-400">
        Use Open private preview to test a draft locally. No API key is needed. Only signed-in company administrators can open its link.
      </div>
      {copyMessage && <p role="status" className="text-sm text-indigo-700 dark:text-[var(--brand-blue-2)] font-medium">{copyMessage}</p>}

      {loading || !isCurrentResult ? (
        <div role="status" className="rounded-xl bg-white dark:bg-[var(--slate-card)] p-8 text-slate-600 dark:text-[var(--slate-text-muted)] border border-slate-100 dark:border-[var(--slate-border-soft)]">Loading company agents...</div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-rose-100 dark:border-[rgba(225,29,72,0.25)] bg-rose-50 dark:bg-[rgba(225,29,72,0.10)] p-6 text-rose-800 dark:text-rose-400">
          <div className="flex gap-2 font-bold"><AlertTriangle className="w-5 h-5" /> Unable to load agents</div>
          <p className="mt-2 text-sm">{error}</p>
          {!error.includes('session has expired') && <p className="mt-1 text-sm text-[var(--slate-text-dim)]">Check that the backend and its agent storage are available, then refresh.</p>}
        </div>
      ) : agents.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[var(--slate-card)] p-10 text-center border border-slate-200 dark:border-[var(--slate-card-border)] text-slate-600 dark:text-[var(--slate-text-muted)]">
          <Bot className="w-10 h-10 mx-auto mb-3 text-indigo-400" />
          <h3 className="font-bold text-[var(--slate-text)]">No AI agents yet</h3>
          <p className="text-sm mt-1 text-[var(--slate-text-muted)]">Create an agent configuration to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {agents.map((agent) => (
            <article key={agent.agentId} className="bg-white dark:bg-[var(--slate-card)] rounded-xl border border-slate-200 dark:border-[var(--slate-card-border)] p-5 flex flex-col hover:shadow-md transition-all group">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-indigo-50 dark:bg-[rgba(99,102,241,0.12)] text-indigo-600 dark:text-[var(--brand-blue-2)]"><Bot className="w-6 h-6" /></div>
                  <div>
                    <h3 className="font-black text-[var(--slate-text)]">{agent.displayName}</h3>
                    {agent.agentId === 'main-agent' && <span className="text-xs text-indigo-700 dark:text-indigo-400 font-bold">Default agent</span>}
                    <p className="text-xs text-[var(--slate-text-muted)]">Model: {agent.modelId || 'Not specified'}</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[var(--slate-bg-muted)] text-slate-700 dark:text-[var(--slate-text-muted)] text-xs font-bold">{agent.status || 'UNKNOWN'}</span>
              </div>
              <div className="text-xs text-[var(--slate-text-muted)] space-y-1 flex-1">
                <p>Deployment: <strong className="text-[var(--slate-text)]">{agent.deploymentStatus || 'Unknown'}</strong></p>
                <p>Brand: {agent.brandName || 'Not specified'}</p>
                <p>Public key: <span className="font-mono text-[var(--slate-text-muted)]">{agent.publicAgentKey || 'Not specified'}</span></p>
                <p>{agent.connectedTools?.length ? 'Connected: ' + agent.connectedTools.map(tool => tool.displayName).join(', ') : 'No enabled tools or forms connected'}</p>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-slate-100 dark:border-[var(--slate-border-soft)] pt-3 mt-3">
                <button type="button" onClick={() => { setFormError(''); setEditing(agent); }}
                  className="rounded-xl border border-indigo-200 dark:border-[rgba(99,102,241,0.25)] px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-[rgba(99,102,241,0.10)]">Connect tools &amp; forms</button>
                <button type="button" disabled title="Changing publication status is unavailable in this interface." className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[var(--slate-bg-muted)] text-slate-500 dark:text-[var(--slate-text-dim)] text-xs font-bold cursor-not-allowed">{agent.status?.toUpperCase() === 'PUBLISHED' ? 'Unpublish' : 'Publish'}</button>
                <a href={`/agents/${encodeURIComponent(agent.agentId)}/preview`} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-indigo-600 text-white text-xs font-bold shadow-sm shadow-indigo-500/20 hover:bg-indigo-700 px-3 py-2">Open private preview</a>
                <button type="button" onClick={() => void copyPreviewLink(agent.agentId)} className="rounded-xl border border-indigo-200 dark:border-[rgba(99,102,241,0.25)] px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-[rgba(99,102,241,0.10)]">Copy preview link</button>
              </div>
              <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1">Private preview link
                <input readOnly value={`${window.location.origin}/agents/${encodeURIComponent(agent.agentId)}/preview`} onFocus={(event) => event.currentTarget.select()} aria-label={`Private preview link for ${agent.displayName}`} className="w-full rounded-lg border border-slate-200 dark:border-[var(--slate-border)] p-2 text-xs font-normal text-slate-700 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
              </label>
              <p className="text-xs text-[var(--slate-text-muted)]">Open in this browser while signed in. This is not a public customer link.</p>
            </article>
          ))}
        </div>
      )}

      {isCurrentResult && addingTool && client && (
        <ToolEditor client={client} close={() => setAddingTool(false)} onSaved={tool => {
          setTools(previous => [tool, ...previous]);
          if (tool.enabled && toolIds.length < 25) setToolIds(previous => [...previous, tool.toolId]);
          setAddingTool(false);
        }} />
      )}
      {isCurrentResult && editing && (
        <ToolDialog title={'Connect tools to ' + editing.displayName} busy={saving} close={() => setEditing(null)}>
          <div className="space-y-4 overflow-y-auto p-5">
            {editing.status !== 'DRAFT' && <p className="text-sm text-amber-800 dark:text-amber-400">Changes will apply to this agent's customer chat immediately.</p>}
            {picker}
            {formError && <p className="text-sm text-rose-700 dark:text-rose-400 rounded-lg p-2 bg-red-50 dark:bg-[rgba(239,68,68,0.10)] border border-red-100 dark:border-[rgba(239,68,68,0.25)]" role="alert">{formError}</p>}
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-100 dark:border-[var(--slate-border-soft)] p-4 text-sm font-bold">
            <button type="button" disabled={saving} onClick={() => setEditing(null)} className="rounded-xl border border-slate-200 dark:border-[var(--slate-card-border)] bg-white dark:bg-[var(--slate-card)] px-4 py-2 text-slate-700 dark:text-[var(--slate-text-muted)] hover:bg-slate-50 dark:hover:bg-[var(--slate-bg-muted)]">Cancel</button>
            <button type="button" onClick={saveConnections} disabled={saving || loadingTools || !!toolsError || !client}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-white disabled:opacity-50 shadow-sm shadow-indigo-500/20 hover:bg-indigo-700">{saving ? 'Saving...' : 'Save connections'}</button>
          </div>
        </ToolDialog>
      )}
      {isCurrentResult && showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="create-agent-title" className="bg-white dark:bg-[var(--slate-card)] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-[var(--slate-shadow-hover)] border border-slate-200 dark:border-[var(--slate-card-border)]">
            <div className="flex justify-between items-center px-6 py-4 border-b border-slate-200 dark:border-[var(--slate-card-border)]">
              <h2 id="create-agent-title" className="text-lg font-bold text-[var(--slate-text)]">Create AI agent configuration</h2>
              <button type="button" onClick={() => setShowCreate(false)} aria-label="Close" disabled={saving}><X className="w-5 h-5 text-slate-400 dark:text-slate-500 hover:text-[var(--slate-text-muted)]" /></button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4 text-[var(--slate-text)]">
              <p className="text-sm text-[var(--slate-text-muted)]">After saving, you can open a private local preview of this draft.</p>
              {formError && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-[rgba(225,29,72,0.10)] border border-rose-100 dark:border-[rgba(225,29,72,0.25)] p-3 text-sm text-rose-800 dark:text-rose-400">{formError}</p>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1">Display name *
                  <input required maxLength={100} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1">Public URL key
                  <input maxLength={63} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={form.publicAgentKey} onChange={(e) => setForm({ ...form, publicAgentKey: e.target.value })} placeholder="Generated from name if blank" className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1">Brand name
                  <input maxLength={100} value={form.brandName} onChange={(e) => setForm({ ...form, brandName: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1">Deployment model ID *
                  <input required maxLength={180} value={form.modelId} onChange={(e) => setForm({ ...form, modelId: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" /><span className="mt-1 block text-xs text-slate-500 dark:text-[var(--slate-text-dim)]">Stored for deployment; the local preview does not call this model.</span>
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1 md:col-span-2">Suggested prompts (comma separated)
                  <input value={form.suggestedPrompts} onChange={(e) => setForm({ ...form, suggestedPrompts: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1 md:col-span-2">Welcome message
                  <textarea maxLength={1000} value={form.welcomeMessage} onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)] mb-1 md:col-span-2">System instruction
                  <textarea maxLength={8000} value={form.systemPrompt} onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                </label>
              </div>
              <fieldset className="space-y-3 rounded-xl border border-slate-200 dark:border-[var(--slate-card-border)] p-3">
                <legend className="px-1 text-sm font-bold text-slate-700 dark:text-[var(--slate-text-muted)]">Local preview FAQ (optional)</legend>
                <p className="text-xs text-slate-500 dark:text-[var(--slate-text-dim)]">Add a customer question and the exact answer the guided preview should give.</p>
                {form.previewFaq.map((entry, index) => (
                  <div key={index} className="grid gap-2 rounded-lg bg-slate-50 dark:bg-[var(--slate-bg-muted)] p-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)]">Question {index + 1}
                      <input required maxLength={160} value={entry.question} onChange={(event) => setForm({ ...form, previewFaq: form.previewFaq.map((item, i) => i === index ? { ...item, question: event.target.value } : item) })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                    </label>
                    <label className="block text-xs font-bold text-slate-700 dark:text-[var(--slate-text-muted)]">Answer {index + 1}
                      <textarea required maxLength={1000} value={entry.answer} onChange={(event) => setForm({ ...form, previewFaq: form.previewFaq.map((item, i) => i === index ? { ...item, answer: event.target.value } : item) })} className="w-full rounded-xl border border-slate-200 dark:border-[var(--slate-border)] p-2 text-sm text-slate-900 dark:text-[var(--slate-text)] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400" />
                    </label>
                    <button type="button" aria-label={`Remove question ${index + 1}`} onClick={() => setForm({ ...form, previewFaq: form.previewFaq.filter((_, i) => i !== index) })} className="justify-self-start text-xs font-bold text-indigo-600 dark:text-[var(--brand-blue-2)] hover:underline">Remove</button>
                  </div>
                ))}
                <button type="button" disabled={form.previewFaq.length >= 12} onClick={() => setForm({ ...form, previewFaq: [...form.previewFaq, { question: '', answer: '' }] })} className="rounded-lg border border-indigo-200 dark:border-[rgba(99,102,241,0.25)] px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-400 disabled:opacity-50 hover:bg-indigo-50 dark:hover:bg-[rgba(99,102,241,0.10)]">Add question</button>
              </fieldset>
              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-[var(--slate-border-soft)]">
                <button type="button" disabled={saving} onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[var(--slate-card-border)] bg-white dark:bg-[var(--slate-card)] text-sm font-bold text-slate-700 dark:text-[var(--slate-text-muted)] hover:bg-slate-50 dark:hover:bg-[var(--slate-bg-muted)]">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold disabled:opacity-50 shadow-sm shadow-indigo-500/20 hover:bg-indigo-700">{saving ? 'Saving...' : 'Save draft'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
