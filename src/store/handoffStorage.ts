// This storage only supports the local, same-browser handoff demonstration.
// Legacy global keys are intentionally ignored because their owner is unknown.
export interface HandoffSession {
  id: string;
  customerName: string;
  channel: 'web' | 'whatsapp' | 'messenger' | 'sms';
  tenantId: string;
  lastMessage: string;
  timestamp: string;
  status: 'QUEUED' | 'ACTIVE' | 'RESOLVED';
  unreadCount?: number;
}

export interface HandoffMessage {
  id: string;
  sender: 'customer' | 'agent' | 'system';
  text: string;
  timestamp: string;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
type Messages = Record<string, HandoffMessage[]>;

export const handoffStorageKey = (tenantId: string, kind: 'sessions' | 'messages') =>
  `omni_handoff_v2:${encodeURIComponent(tenantId)}:${kind}`;

export function readHandoffs(tenantId: string, storage: StorageLike = localStorage): HandoffSession[] {
  if (!tenantId) return [];
  try {
    const value = JSON.parse(storage.getItem(handoffStorageKey(tenantId, 'sessions')) || '[]');
    return Array.isArray(value) ? value.filter((session) => session?.tenantId === tenantId && typeof session.id === 'string') : [];
  } catch {
    return [];
  }
}

export function writeHandoffs(tenantId: string, sessions: HandoffSession[], storage: StorageLike = localStorage): void {
  if (!tenantId) throw new Error('A tenant is required for handoff storage.');
  storage.setItem(handoffStorageKey(tenantId, 'sessions'), JSON.stringify(sessions.filter((session) => session.tenantId === tenantId)));
}

export function readMessages(tenantId: string, storage: StorageLike = localStorage): Messages {
  if (!tenantId) return {};
  try {
    const value = JSON.parse(storage.getItem(handoffStorageKey(tenantId, 'messages')) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function writeMessages(tenantId: string, messages: Messages, storage: StorageLike = localStorage): void {
  if (!tenantId) throw new Error('A tenant is required for handoff storage.');
  storage.setItem(handoffStorageKey(tenantId, 'messages'), JSON.stringify(messages));
}

export function requestsLiveAgent(text: string): boolean {
  return /\b(?:live agent|human agent|human representative|(?:speak|talk) to (?:a )?human)\b/i.test(text)
    && !/\b(?:not|never|don't|don’t|no)\b/i.test(text);
}

export function newHandoffMessage(sender: HandoffMessage['sender'], text: string): HandoffMessage {
  return { id: crypto.randomUUID(), sender, text, timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
}

export function queuePreview(tenantId: string, name: string, request: string, storage: StorageLike = localStorage) {
  const id = 'preview-' + crypto.randomUUID();
  const message = newHandoffMessage('customer', request);
  const session: HandoffSession = { id, tenantId, customerName: name + ' (preview)', channel: 'web', lastMessage: request, timestamp: message.timestamp, status: 'QUEUED' };
  writeMessages(tenantId, { ...readMessages(tenantId, storage), [id]: [message] }, storage);
  try {
    writeHandoffs(tenantId, [session, ...readHandoffs(tenantId, storage)], storage);
  } catch (error) {
    const transcripts = readMessages(tenantId, storage);
    delete transcripts[id];
    writeMessages(tenantId, transcripts, storage);
    throw error;
  }
  return session;
}

export function appendHandoffMessage(tenantId: string, id: string, message: HandoffMessage, storage: StorageLike = localStorage) {
  const sessions = readHandoffs(tenantId, storage);
  const session = sessions.find((entry) => entry.id === id);
  if (!session || session.status === 'RESOLVED') throw new Error('This conversation is closed.');
  const transcripts = readMessages(tenantId, storage);
  transcripts[id] = [...(transcripts[id] || []), message];
  writeMessages(tenantId, transcripts, storage);
  session.lastMessage = message.text;
  session.timestamp = message.timestamp;
  if (message.sender === 'agent') session.status = 'ACTIVE';
  writeHandoffs(tenantId, sessions, storage);
  return { sessions, transcripts };
}
