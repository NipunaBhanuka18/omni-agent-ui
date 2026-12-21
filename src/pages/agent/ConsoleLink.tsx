import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { consolePath } from '@/api/liveConsole';

export default function ConsoleLink({ tenantId }: { tenantId: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const url = new URL(consolePath(tenantId), window.location.origin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url.href);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  }

  return (
    <section aria-label="Staff console link" className="flex flex-wrap items-center gap-3 border-t border-white/15 pt-3 text-xs">
      <p className="grow text-slate-300">
        Company staff must sign in.{local && ' This localhost link works on this computer only.'}
      </p>
      <a href={url.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 py-2 font-bold text-cyan-200 hover:underline">
        <ExternalLink size={15} /> Open console
      </a>
      <button type="button" onClick={copyLink} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 font-bold text-white hover:bg-indigo-500">
        {copyState === 'copied' ? <Check size={15} /> : <Copy size={15} />}
        <span aria-live="polite">{copyState === 'copied' ? 'Console link copied' : 'Copy console link'}</span>
      </button>
      {copyState === 'manual' && (
        <label className="w-full text-slate-200">
          Select and copy this staff link:
          <input readOnly autoFocus onFocus={event => event.currentTarget.select()} value={url.href}
            className="mt-1 w-full rounded-lg bg-white p-2 text-slate-900" />
        </label>
      )}
    </section>
  );
}
