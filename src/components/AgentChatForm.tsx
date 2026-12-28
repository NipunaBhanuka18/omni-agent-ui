import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookOpen, FileText, Globe } from 'lucide-react';
import { submitAgentForm, type ChatForm, type ConnectedTool, type ToolSource } from '@/api/agentTools';
import { newLiveId } from '@/api/liveConsole';

const toolIcons = { knowledge: BookOpen, website: Globe, form: FileText };

export function ToolShortcuts({ tools, disabled, onSelect }: {
  tools?: ConnectedTool[];
  disabled: boolean;
  onSelect: (text: string, toolId: string) => void;
}) {
  if (!tools?.length) return null;
  return (
    <div className="flex flex-wrap gap-2" aria-label="Connected tools and forms">
      {tools.map(tool => {
        const Icon = toolIcons[tool.type];
        const prompt = tool.triggers[0] || tool.displayName;
        return (
          <button key={tool.toolId} type="button" disabled={disabled} onClick={() => onSelect(prompt, tool.toolId)}
            title={prompt}
            className="flex max-w-full items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-left text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50">
            <Icon size={15} className="shrink-0" />
            <span className="break-words">{tool.displayName}</span>
          </button>
        );
      })}
    </div>
  );
}

export function AnswerSource({ source }: { source: ToolSource }) {
  return (
    <p className="mt-2 break-words text-xs text-slate-600">
      Source: {source.url?.startsWith('https://')
        ? <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline">{source.displayName}</a>
        : source.displayName}
    </p>
  );
}

interface AgentChatFormProps {
  form: ChatForm;
  target: Parameters<typeof submitAgentForm>[0];
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}

export default function AgentChatForm({ form, target, disabled, onBusyChange }: AgentChatFormProps) {
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const mounted = useRef(false);
  const attempt = useRef<{ id: string; payload: string } | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled || submitting || receipt) return;
    const data = new FormData(event.currentTarget);
    const values: Record<string, string> = {};
    for (const field of form.fields) {
      const value = String(data.get(field.name) ?? '').trim();
      if (field.required && !value) {
        setError('Please fill in ' + field.label + '.');
        return;
      }
      if (field.type === 'tel' && value && !/^[+()\d.\s-]*\d[+()\d.\s-]*$/.test(value)) {
        setError('Enter a valid phone number for ' + field.label + '.');
        return;
      }
      values[field.name] = value;
    }
    // A retry after an interrupted response must not create a second submission.
    const payload = JSON.stringify(values);
    if (attempt.current?.payload !== payload) attempt.current = { id: newLiveId(), payload };
    setError('');
    setSubmitting(true);
    onBusyChange(true);
    try {
      const id = await submitAgentForm(target, form, values, attempt.current.id);
      if (mounted.current) {
        attempt.current = null;
        setReceipt(id);
      }
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : 'Unable to submit this form. Please retry.');
    } finally {
      if (mounted.current) {
        setSubmitting(false);
        onBusyChange(false);
      }
    }
  };

  if (receipt) {
    return <p role="status" className="mt-3 break-words rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
      {form.title} submitted. Reference: {receipt}
    </p>;
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-indigo-200 bg-white p-4 text-slate-900">
      <fieldset disabled={disabled || submitting} className="space-y-3">
        <legend className="font-bold">{form.title}</legend>
        {'agentId' in target && <p className="text-xs text-slate-600">Submitting saves a test response in Tools &amp; Forms.</p>}
        {form.fields.map(field => {
          const inputProps = {
            name: field.name,
            required: field.required,
            className: 'mt-1 block w-full rounded-lg border border-slate-300 p-2 text-sm font-normal focus:border-indigo-500',
          };
          return (
            <label key={field.name} className="block text-xs font-semibold">
              {field.label}{field.required && ' *'}
              {field.type === 'textarea'
                ? <textarea {...inputProps} rows={3} maxLength={2000} />
                : <input {...inputProps} type={field.type} maxLength={250}
                    step={field.type === 'number' ? 'any' : undefined} />}
            </label>
          );
        })}
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
          {submitting ? 'Submitting...' : 'Submit form'}
        </button>
      </fieldset>
    </form>
  );
}
