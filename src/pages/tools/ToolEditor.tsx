import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Download, Plus, X } from 'lucide-react';
import { toolLabels, type AgentTool, type ToolField, type ToolInput, type ToolType, type useAgentTools } from '@/api/agentTools';

const inputClass = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60';
const secondary = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50';
const defaultFields: ToolField[] = [
  { name: '', label: 'Full name', type: 'text', required: true },
  { name: '', label: 'Email', type: 'email', required: true },
];
const fieldTypes: Record<ToolField['type'], string> = {
  text: 'Short text', textarea: 'Long text', email: 'Email', tel: 'Phone', number: 'Number',
};
const examples: Record<ToolType, string> = {
  knowledge: 'Return policy', website: 'Delivery information', form: 'Request a callback',
  api: 'Check order status', mcp: 'Create a ticket',
};

type DialogProps = { title: string; busy?: boolean; close: () => void; children: ReactNode };

export function ToolDialog({ title, busy, close, children }: DialogProps) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={event => {
      event.preventDefault();
      if (!busy) close();
    }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl [color-scheme:light] backdrop:bg-slate-950/60 open:flex">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <h2 id={titleId} className="break-words text-lg font-bold">{title}</h2>
        <button type="button" aria-label="Close" disabled={busy} onClick={close} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"><X size={19} /></button>
      </header>
      {children}
    </dialog>
  );
}

function identifier(label: string) {
  return label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+/, '').slice(0, 64).replace(/_+$/, '');
}

type EditorProps = {
  client: NonNullable<ReturnType<typeof useAgentTools>>;
  existing?: AgentTool;
  onSaved: (tool: AgentTool) => void;
  close: () => void;
};

export function ToolEditor({ client, existing, onSaved, close }: EditorProps) {
  const [type, setType] = useState<ToolType>(existing?.type || 'knowledge');
  const [displayName, setDisplayName] = useState(existing?.displayName || '');
  const [name, setName] = useState(existing?.name || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [phrases, setPhrases] = useState(existing?.triggers.join(', ') || '');
  const [content, setContent] = useState(existing?.content || '');
  const [url, setUrl] = useState(existing?.url || '');
  const [importedUrl, setImportedUrl] = useState(url);
  const [formTitle, setFormTitle] = useState(existing?.formSchema?.title || '');
  const [fields, setFields] = useState<ToolField[]>(existing?.formSchema?.fields || defaultFields);
  const [endpoint, setEndpoint] = useState(existing?.endpoint || '');
  const [secretId, setSecretId] = useState(existing?.secretId || '');
  const [gatewayUrl, setGatewayUrl] = useState(existing?.gatewayUrl || '');
  const [targetToolName, setTargetToolName] = useState(existing?.targetToolName || '');
  const [inputSchema, setInputSchema] = useState(existing?.inputSchema ?? '{"type":"object","properties":{}}');
  const [busy, setBusy] = useState<'import' | 'save' | null>(null);
  const [error, setError] = useState('');
  const configOnly = type === 'api' || type === 'mcp';

  function editField(index: number, change: Partial<ToolField>) {
    setFields(previous => previous.map((field, i) => i === index ? { ...field, ...change } : field));
  }

  async function importText(file?: File) {
    if (content && !window.confirm('Replace the current text with this import?')) return;
    setError('');
    setBusy('import');
    try {
      if (file) {
        if (!/\.(txt|md)$/i.test(file.name) || file.size > 120000) {
          throw new Error('Choose a .txt or .md file up to 120 KB.');
        }
        const text = (await file.text()).trim();
        if (!text || text.length > 30000) throw new Error('Choose a file with 1–30,000 characters.');
        setContent(text);
      } else {
        const result = await client.importWebsite(url.trim());
        setUrl(result.url);
        setImportedUrl(result.url);
        setContent(result.content);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import text.');
    } finally {
      setBusy(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy('save');
    setError('');
    try {
      const input: ToolInput = {
        type,
        name: name.trim() || identifier(displayName),
        displayName: displayName.trim(),
        description: description.trim(),
        enabled: existing?.enabled ?? !configOnly,
        triggers: configOnly ? [] : phrases.split(/[,\n]/).map(phrase => phrase.trim()).filter(Boolean),
      };
      if (!input.displayName) throw new Error('Enter a display name.');
      if (!input.name) throw new Error('Enter an identifier using English letters.');
      if (input.triggers.length > 12 || input.triggers.some(phrase => phrase.length > 160)) {
        throw new Error('Use up to 12 trigger phrases of 160 characters each.');
      }
      if (type === 'knowledge' || type === 'website') {
        if (type === 'website') {
          if (!importedUrl || url.trim() !== importedUrl) throw new Error('Import this page before saving.');
          input.url = importedUrl;
        }
        if (!content.trim()) throw new Error('Add text for your agent to search.');
        input.content = content.trim();
      }
      if (type === 'form') {
        const formFields = fields.map((field, index) => ({
          ...field,
          label: field.label.trim(),
          name: field.name || identifier(field.label) || 'field_' + (index + 1),
        }));
        const labels = new Set(formFields.map(field => field.label.toLowerCase()));
        if (formFields.some(field => !field.label) || labels.size !== fields.length || new Set(formFields.map(field => field.name)).size !== fields.length) {
          throw new Error('Give each field a distinct, non-empty label.');
        }
        input.formSchema = { title: formTitle.trim() || input.displayName, fields: formFields };
      }
      if (configOnly) {
        if (type === 'api') {
          input.endpoint = endpoint.trim();
          input.secretId = secretId.trim();
        } else {
          input.gatewayUrl = gatewayUrl.trim();
          input.targetToolName = targetToolName.trim();
        }
        input.inputSchema = inputSchema.trim();
      }
      onSaved(await client.save(input, existing));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the tool.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <ToolDialog title={existing ? 'Edit tool' : 'Create tool'} close={close} busy={!!busy}>
      <form onSubmit={save} className="flex min-h-0 flex-col text-xs font-semibold">
        <div className="overflow-y-auto p-5">
          <fieldset disabled={!!busy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label>Tool type
                <select className={inputClass} value={type} disabled={!!existing} onChange={event => {
                  setType(event.target.value as ToolType);
                  setContent('');
                  setImportedUrl('');
                  setError('');
                }}>
                  <option value="knowledge">{toolLabels.knowledge}</option>
                  <option value="website">Website import</option>
                  <option value="form">Customer form</option>
                  <optgroup label="Configuration only">
                    <option value="api">REST API</option>
                    <option value="mcp">MCP gateway</option>
                  </optgroup>
                </select>
              </label>
              <label>Display name *
                <input className={inputClass} placeholder={examples[type]} required maxLength={100} value={displayName} onChange={event => setDisplayName(event.target.value)} />
              </label>
            </div>
            {configOnly && <p className="rounded-xl bg-amber-50 p-3 font-normal text-amber-900">Configuration only. Chat will not call this service. Do not paste passwords or API keys.</p>}
            {type === 'knowledge' && (
              <label className="block">Import a text file (optional)
                <input className="mt-1 block w-full rounded-xl border border-dashed border-slate-300 p-2 font-normal file:mr-2 file:rounded-lg file:bg-indigo-50 file:px-3 file:py-2 file:font-bold file:text-indigo-700"
                  type="file" accept=".txt,.md" onChange={event => {
                    const file = event.target.files?.[0];
                    if (file) void importText(file);
                    event.target.value = '';
                  }} />
              </label>
            )}
            {type === 'website' && (
              <div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-0 grow">Public page URL *
                    <input required type="url" placeholder="https://example.com/delivery" className={inputClass} value={url} maxLength={2048} onChange={event => setUrl(event.target.value)} />
                  </label>
                  <button type="button" className={secondary} disabled={!url.trim() || !!busy} onClick={() => void importText()}>
                    <Download size={15} /> {busy === 'import' ? 'Importing...' : importedUrl && url.trim() === importedUrl ? 'Re-import page' : 'Import page'}
                  </button>
                </div>
                <p className="mt-1 font-normal text-slate-600">Import one public HTTPS page. Review the snapshot below, and re-import to pick up changes.</p>
              </div>
            )}
            {(type === 'knowledge' || type === 'website') && (
              <label className="block">{type === 'knowledge' ? 'Knowledge base text *' : 'Imported text *'}
                <textarea className={inputClass} required maxLength={30000} rows={7} value={content}
                  placeholder={type === 'knowledge' ? 'Paste company information here, such as services, opening hours and policies.' : 'Import a page to review and edit its text.'}
                  disabled={type === 'website' && !importedUrl} onChange={event => setContent(event.target.value)} />
                <span className="mt-1 block text-right font-normal text-slate-500">{content.length.toLocaleString()} / 30,000</span>
              </label>
            )}
            {type === 'form' && (
              <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
                <label className="block">Form title
                  <input className={inputClass} maxLength={100} value={formTitle} placeholder={displayName || 'Defaults to display name'} onChange={event => setFormTitle(event.target.value)} />
                </label>
                {fields.map((field, index) => (
                  <div key={index} className="flex flex-wrap items-end gap-2">
                    <label className="min-w-32 flex-1">Field {index + 1} *
                      <input required className={inputClass} maxLength={100} placeholder="Field label" value={field.label} onChange={event => editField(index, { label: event.target.value })} />
                    </label>
                    <label>Type
                      <select className={inputClass} value={field.type} onChange={event => editField(index, { type: event.target.value as ToolField['type'] })}>
                        {Object.entries(fieldTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                      </select>
                    </label>
                    <label className="flex h-9 items-center gap-1.5"><input type="checkbox" checked={field.required} onChange={event => editField(index, { required: event.target.checked })} /> Required</label>
                    <button type="button" aria-label={'Remove field ' + (index + 1)} disabled={fields.length === 1}
                      className="rounded-lg p-2 text-slate-600 hover:bg-rose-100 hover:text-rose-800 disabled:opacity-30"
                      onClick={() => setFields(previous => previous.filter((_, i) => i !== index))}><X size={16} /></button>
                  </div>
                ))}
                <button type="button" className={secondary} disabled={fields.length >= 12}
                  onClick={() => setFields([...fields, { name: '', label: '', type: 'text', required: false }])}><Plus size={14} /> Add field</button>
              </div>
            )}
            {type === 'api' && <>
              <label className="block">Endpoint URL *
                <input className={inputClass} required type="url" maxLength={2048} value={endpoint} onChange={event => setEndpoint(event.target.value)} placeholder="https://api.example.com/orders" />
              </label>
              <label className="block">Secret ID (not the key)
                <input className={inputClass} maxLength={160} value={secretId} onChange={event => setSecretId(event.target.value)} />
              </label>
            </>}
            {type === 'mcp' && <>
              <label className="block">MCP gateway URL *
                <input className={inputClass} required type="url" maxLength={2048} value={gatewayUrl} onChange={event => setGatewayUrl(event.target.value)} placeholder="https://gateway.example.com/mcp" />
              </label>
              <label className="block">Target tool name *
                <input className={inputClass} required maxLength={160} value={targetToolName} onChange={event => setTargetToolName(event.target.value)} />
              </label>
            </>}
            {configOnly ? (
              <label className="block">Tool input JSON schema
                <textarea className={inputClass + ' font-mono'} maxLength={8000} value={inputSchema} onChange={event => setInputSchema(event.target.value)} rows={3} />
              </label>
            ) : (
              <label className="block">Trigger phrases
                <input className={inputClass} placeholder={type === 'form' ? 'call me, request a callback' : 'delivery time, shipping policy'} value={phrases} onChange={event => setPhrases(event.target.value)} />
                <span className="mt-1 block font-normal text-slate-600">Separate up to 12 phrases with commas. Use words customers might type.</span>
              </label>
            )}
            <label className="block">Description
              <input className={inputClass} value={description} placeholder="When should this be used?" maxLength={500} onChange={event => setDescription(event.target.value)} />
            </label>
            <label className="block">Identifier
              <input className={inputClass + ' font-mono'} maxLength={64} pattern="[a-z][a-z0-9_]{0,63}" title="Use lowercase letters, numbers and underscores, starting with a letter."
                placeholder={identifier(displayName) || 'Generated from display name'} value={name} onChange={event => setName(event.target.value)} />
            </label>
          </fieldset>
        </div>
        <footer className="shrink-0 space-y-3 border-t border-slate-200 px-5 py-4">
          {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-rose-800">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={secondary} disabled={!!busy} onClick={close}>Cancel</button>
            <button type="submit" disabled={!!busy} className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy === 'save' ? 'Saving...' : existing ? 'Save changes' : 'Create tool'}
            </button>
          </div>
        </footer>
      </form>
    </ToolDialog>
  );
}
