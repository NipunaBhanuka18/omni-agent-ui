import { ENV } from '@/config/env';
import type { HandoffMessage, HandoffSession } from '@/store/handoffStorage';

export type StaffAccess = { tenantId: string; token: string };
export type LiveThread = { session: HandoffSession; messages: HandoffMessage[] };
export type Inbox = {
  tenantId: string;
  sessions: HandoffSession[];
  transcripts: Record<string, HandoffMessage[]>;
};

export const consolePath = (tenantId: string) => '/live-agent/console/' + encodeURIComponent(tenantId);

// On a LAN over HTTP, browsers expose getRandomValues but not randomUUID.
export function newLiveId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export class LiveRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Public chat credentials must never inherit the signed-in user's access.
async function request<T>(path: string, access: { token: string; tenantId?: string } | null, body?: object, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  if (access) {
    const token = access.token.replace(/^Bearer\s+/i, '');
    headers.set('Authorization', 'Bearer ' + token);
    if (access.tenantId) headers.set('x-tenant-id', access.tenantId);
  }
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch(ENV.API_BASE_URL.replace(/\/$/, '') + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers,
    body: JSON.stringify(body),
    signal,
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const message = typeof data?.error === 'string' ? data.error : 'Live chat is unavailable. Please try again.';
    throw new LiveRequestError(response.status, message);
  }
  return data;
}

export async function getInbox(access: StaffAccess, signal: AbortSignal) {
  const inbox = await request<Inbox>('live-console', access, undefined, signal);
  if (inbox.tenantId !== access.tenantId || !inbox.sessions.every(s => s.tenantId === access.tenantId)) {
    throw new LiveRequestError(403, 'This inbox belongs to a different company.');
  }
  return inbox;
}

export function replyToThread(access: StaffAccess, id: string, text: string, messageId: string) {
  return request<LiveThread>('live-console/' + encodeURIComponent(id) + '/reply', access, { text, messageId });
}

export function resolveThread(access: StaffAccess, id: string) {
  return request<LiveThread>('live-console/' + encodeURIComponent(id) + '/resolve', access, {});
}

export function requestPreviewHandoff(access: StaffAccess, agentId: string, customerName: string, text: string, messageId: string) {
  return request<LiveThread>('live-console/preview', access, { agentId, customerName, text, messageId });
}

export function getPreviewThread(access: StaffAccess, id: string, signal?: AbortSignal) {
  return request<LiveThread>('live-console/' + encodeURIComponent(id), access, undefined, signal);
}

export function sendPreviewMessage(access: StaffAccess, id: string, text: string, messageId: string) {
  return request<LiveThread>('live-console/' + encodeURIComponent(id) + '/message', access, { text, messageId });
}

export function startVisitorChat(tenantId: string, customerName: string, text: string, messageId: string, visitorToken?: string) {
  return request<LiveThread & { visitorToken: string }>('live-chat', visitorToken ? { token: visitorToken } : null, {
    tenantId, customerName, text, messageId,
  });
}

export function getVisitorChat(id: string, token: string, signal: AbortSignal) {
  return request<LiveThread>('live-chat/' + encodeURIComponent(id), { token }, undefined, signal);
}

export function sendVisitorMessage(id: string, token: string, text: string, messageId: string) {
  return request<LiveThread>('live-chat/' + encodeURIComponent(id) + '/message', { token }, { text, messageId });
}
