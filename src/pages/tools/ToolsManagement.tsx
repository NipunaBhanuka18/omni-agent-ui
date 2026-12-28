import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Cable, ClipboardList, Code, Globe, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toolLabels, useAgentTools, type AgentTool, type ToolSubmission } from '@/api/agentTools';
import { useAuthStore } from '@/store/authStore';
import { ToolDialog, ToolEditor } from './ToolEditor';

type Client = NonNullable<ReturnType<typeof useAgentTools>>;
const icons = { knowledge: BookOpen, website: Globe, form: ClipboardList, api: Code, mcp: Cable };
const actionClass = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold hover:bg-indigo-50 disabled:opacity-50';

function Responses({ client, tool, close }: { client: Client; tool: AgentTool; close: () => void }) {
  const [items, setItems] = useState<ToolSubmission[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    client.submissions(tool.toolId)
      .then(results => { if (active) setItems(results); })
      .catch(err => { if (active) setError(err.message || 'Cannot load responses.'); });
    return () => { active = false; };
  }, [client, tool.toolId]);

  return (
    <ToolDialog title={tool.displayName + ' responses'} close={close}>
      <div className="space-y-3 overflow-y-auto p-5 text-sm">
        {error && <p role="alert" className="rounded-lg p-3 bg-red-50 border border-red-100 text-sm text-red-700">{error}</p>}
        {!error && !items && <p role="status" className="text-sm text-slate-500 italic">Loading responses...</p>}
        {items?.length === 0 && <p className="text-sm text-slate-500">No responses yet.</p>}
        {items?.map(item => (
          <article key={item.id} className="rounded-xl border border-slate-200 p-4 bg-white">
            <header className="text-xs text-slate-600">
              <p className="font-bold text-indigo-700">{item.preview ? 'Agent preview' : 'Customer chat'} · {new Date(item.createdAt).toLocaleString()}</p>
              <p className="mt-1 break-all">Agent: {item.agentId}</p>
              <p className="break-all">Reference: {item.id}</p>
            </header>
            <dl className="space-y-2">
              {Object.entries(item.values).map(([name, value]) => (
                <div key={name}>
                  <dt className="text-xs font-bold text-slate-700">{tool.formSchema?.fields.find(field => field.name === name)?.label || name}</dt>
                  <dd className="whitespace-pre-wrap break-words text-slate-900">{value || '—'}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </ToolDialog>
  );
}

export default function ToolsManagement() {
  const client = useAgentTools();
  const user = useAuthStore(state => state.user);
  if (!client) {
    return <p className="text-slate-900"><Link className="underline text-indigo-600 font-semibold" to="/login">Sign in</Link> with a company administrator account to manage tools.</p>;
  }
  return <ToolLibrary key={JSON.stringify([user?.tenantId || user?.['custom:tenant_id'], user?.id])} client={client} />;
}

function ToolLibrary({ client }: { client: Client }) {
  const [tools, setTools] = useState<AgentTool[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<AgentTool | 'new' | null>(null);
  const [responses, setResponses] = useState<AgentTool | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setNotice('');
    client.list(controller.signal)
      .then(items => { if (!controller.signal.aborted) setTools(items); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Could not load tools.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [client, refresh]);

  function saved(tool: AgentTool) {
    setTools(previous => [tool, ...previous.filter(item => item.toolId !== tool.toolId)]);
    setNotice(tool.displayName + ' saved.');
    setError('');
    setEditor(null);
  }

  async function update(tool: AgentTool, action: 'toggle' | 'delete') {
    if (busy) return;
    const warning = tool.type === 'form' ? ' This also deletes all responses.' : '';
    if (action === 'delete' && !window.confirm('Delete “' + tool.displayName + '”? Connected agents will lose access.' + warning)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'delete') {
        await client.remove(tool);
        setTools(previous => previous.filter(item => item.toolId !== tool.toolId));
        setNotice(tool.displayName + ' deleted.');
      } else {
        const { updatedAt: _version, toolId: _id, ...input } = tool;
        const updated = await client.save({ ...input, enabled: !tool.enabled }, tool);
        setTools(previous => previous.map(item => item.toolId === updated.toolId ? updated : item));
        setNotice(updated.displayName + (updated.enabled ? ' enabled.' : ' disabled.'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this tool.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 font-sans">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Tools &amp; Forms</h1>
          <p className="mt-1 text-sm text-slate-500">Create resources here, then connect them in <Link className="font-bold text-indigo-600 underline" to="/agents">AI Agents</Link>.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={busy || loading} onClick={() => setRefresh(value => value + 1)}
            className="rounded-lg bg-white p-2.5 border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition-all" aria-label="Refresh tools" title="Refresh tools">
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
          <button type="button" disabled={busy || loading} onClick={() => setEditor('new')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 disabled:opacity-50 transition-all">
            <Plus size={16} /> Create tool
          </button>
        </div>
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 border border-red-100 p-4 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 border border-emerald-100 p-4 text-sm text-emerald-700">{notice}</p>}
      {loading && <p role="status" className="text-sm text-slate-500 italic">Loading tools...</p>}
      {!loading && !error && tools.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center">
          <BookOpen size={30} className="mx-auto mb-4 text-slate-400" />
          <h2 className="font-bold text-slate-800">No tools yet</h2>
          <p className="mt-1 text-sm text-slate-500">Start with a knowledge base, a web page, or a customer form.</p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {tools.map(tool => {
          const Icon = icons[tool.type];
          const configOnly = tool.type === 'api' || tool.type === 'mcp';
          return (
            <article key={tool.toolId} className="flex min-w-0 flex-col gap-3 rounded-xl bg-white border border-slate-200 p-5 text-slate-900 hover:shadow-md transition-all group">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-indigo-600"><Icon size={17} /> {toolLabels[tool.type]}</span>
                {!configOnly && (
                  <button type="button" role="switch" aria-checked={tool.enabled} aria-label={'Enable ' + tool.displayName}
                    disabled={busy || loading} onClick={() => void update(tool, 'toggle')}
                    className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold disabled:opacity-50 transition-all ' + (tool.enabled ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-white text-slate-600 border border-slate-200')}>
                    <span className={'flex w-6 rounded-full p-0.5 ' + (tool.enabled ? 'justify-end bg-emerald-600' : 'bg-slate-400')}><span className="h-2.5 w-2.5 rounded-full bg-white" /></span>
                    {tool.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                )}
              </div>
              <div className="grow space-y-1.5 break-words">
                <h2 className="font-bold text-slate-900">{tool.displayName}</h2>
                {tool.description && <p className="line-clamp-3 text-sm text-slate-500">{tool.description}</p>}
                {configOnly && <p className="text-xs text-amber-600">Configuration only · not run in chat</p>}
                {tool.type === 'website' && <p className="truncate text-xs text-slate-500" title={tool.url}>{tool.url}</p>}
                {tool.type === 'knowledge' && <p className="line-clamp-2 whitespace-pre-line text-xs text-slate-500">{tool.content}</p>}
                {tool.formSchema && <p className="text-xs text-slate-500">{tool.formSchema.fields.map(field => field.label).join(' · ')}</p>}
                {tool.triggers.length > 0 && <p className="line-clamp-2 text-xs text-indigo-600 font-medium">Try: {tool.triggers.join(' · ')}</p>}
              </div>
              <footer className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2">
                <button type="button" className={actionClass} disabled={busy || loading} onClick={() => setEditor(tool)}><Pencil size={14} /> Edit</button>
                {tool.type === 'form' && <button type="button" className={actionClass + ' text-indigo-700'} disabled={busy || loading} onClick={() => setResponses(tool)}>View responses</button>}
                <button type="button" className={actionClass + ' ml-auto text-red-600'} disabled={busy || loading} onClick={() => void update(tool, 'delete')}><Trash2 size={14} /> Delete</button>
              </footer>
            </article>
          );
        })}
      </div>
      {editor && <ToolEditor client={client} existing={editor === 'new' ? undefined : editor} onSaved={saved} close={() => setEditor(null)} />}
      {responses && <Responses client={client} tool={responses} close={() => setResponses(null)} />}
    </div>
  );
}
