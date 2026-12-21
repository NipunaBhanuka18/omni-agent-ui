import { useMemo } from 'react';
import { ENV } from '@/config/env';
import { useAuthStore } from '@/store/authStore';

export type ToolType = 'knowledge' | 'website' | 'form' | 'api' | 'mcp';
export const toolLabels: Record<ToolType, string> = {
  knowledge: 'Knowledge base', website: 'Website', form: 'Form', api: 'API', mcp: 'MCP',
};

export type ToolField = {
  name: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'number' | 'textarea';
  required: boolean;
};

export type AgentTool = {
  toolId: string;
  displayName: string;
  name: string;
  type: ToolType;
  description: string;
  enabled: boolean;
  triggers: string[];
  content?: string;
  url?: string;
  formSchema?: { title: string; fields: ToolField[] };
  endpoint?: string;
  secretId?: string;
  gatewayUrl?: string;
  targetToolName?: string;
  inputSchema?: string;
  updatedAt: string;
};

export type ToolInput = Omit<AgentTool, 'toolId' | 'updatedAt'>;
export type ToolSubmission = {
  id: string;
  agentId: string;
  createdAt: string;
  values: Record<string, string>;
  preview: boolean;
};
export type ChatForm = { toolId: string; updatedAt: string; title: string; fields: ToolField[] };
export type ToolSource = { displayName: string; url?: string };
export type ConnectedTool = Pick<AgentTool, 'toolId' | 'displayName' | 'triggers'> & {
  type: 'knowledge' | 'website' | 'form';
};

type Access = { tenantId: string; token: string };
type Hosted = { company: string; agent: string };
const base = ENV.API_BASE_URL.replace(/\/$/, '');
const library = '/api/dev/admin/tools';

async function request<T>(path: string, method: string, body?: object, access?: Access, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  if (body) headers.set('Content-Type', 'application/json');
  if (access) {
    headers.set('Authorization', 'Bearer ' + access.token.replace(/^Bearer\s+/i, ''));
    headers.set('x-tenant-id', access.tenantId);
  }
  const response = await fetch(base + path, {
    signal, method, headers, body: JSON.stringify(body), cache: 'no-store',
  });
  const result = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Please sign in again to use tools and forms.');
  if (!response.ok || !result) throw new Error(result?.error || 'Could not contact the tools service.');
  if (access && result.tenantId !== access.tenantId) throw new Error('Unexpected company response.');
  return result;
}

export function useAgentTools() {
  const token = useAuthStore(state => state.token);
  const user = useAuthStore(state => state.user);
  const tenantId: string = user?.tenantId || user?.['custom:tenant_id'] || '';
  return useMemo(() => {
    if (!tenantId || !token || !localStorage.getItem('omni_token')) return null;
    const access = { tenantId, token };
    return {
      async list(signal?: AbortSignal) {
        return (await request<{items: AgentTool[]}>(library, 'GET', undefined, access, signal)).items;
      },
      async save(input: ToolInput, existing?: AgentTool) {
        const path = existing ? library + '/' + encodeURIComponent(existing.toolId) : library;
        const body = { ...input, updatedAt: existing?.updatedAt };
        return (await request<{item: AgentTool}>(path, existing ? 'PUT' : 'POST', body, access)).item;
      },
      async remove(existing: AgentTool) {
        await request(library + '/' + encodeURIComponent(existing.toolId), 'DELETE', { updatedAt: existing.updatedAt }, access);
      },
      async importWebsite(url: string) {
        return request<{url: string; content: string}>(library + '/import-website', 'POST', { url }, access);
      },
      async submissions(toolId: string) {
        const path = library + '/' + encodeURIComponent(toolId) + '/submissions';
        return (await request<{items: ToolSubmission[]}>(path, 'GET', undefined, access)).items;
      },
      async assign(agentId: string, toolIds: string[], previousToolIds: string[]) {
        const path = '/api/dev/admin/agents/' + encodeURIComponent(agentId) + '/tools';
        await request(path, 'PUT', { toolIds, previousToolIds }, access);
      },
    };
  }, [tenantId, token]);
}

export function askHostedAgent(company: string, agent: string, message: string, toolId?: string) {
  return request<{reply: string; source?: ToolSource; form?: ChatForm}>(
    '/api/chat/answer', 'POST', { company, agent, message, toolId },
  );
}

export async function submitAgentForm(target: (Access & {agentId: string}) | Hosted, form: ChatForm, values: Record<string, string>, submissionId: string) {
  const data = { toolId: form.toolId, updatedAt: form.updatedAt, values, submissionId };
  const result = 'agentId' in target
    ? await request<{id: string}>('/api/dev/admin/agents/' + encodeURIComponent(target.agentId) + '/forms', 'POST', data, target)
    : await request<{id: string}>('/api/chat/forms', 'POST', { ...data, ...target });
  if (!result.id) throw new Error('No submission receipt was received.');
  return result.id;
}
