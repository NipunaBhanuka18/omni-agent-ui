import test from 'node:test';
import assert from 'node:assert/strict';
import { requestsLiveAgent, queuePreview, appendHandoffMessage, newHandoffMessage, readHandoffs, writeHandoffs, readMessages, writeMessages, handoffStorageKey } from '../src/store/handoffStorage.ts';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

function session(tenantId, id) {
  return { tenantId, id, customerName: tenantId, channel: 'web', lastMessage: '', timestamp: '', status: 'QUEUED' };
}

test('handoffs and messages stay separate when companies share a browser and session ID', () => {
  const storage = memoryStorage();
  writeHandoffs('company-a', [session('company-a', 'same-id')], storage);
  writeHandoffs('company-b', [session('company-b', 'same-id')], storage);
  writeMessages('company-a', { 'same-id': [{ id: 'a', sender: 'customer', text: 'A private', timestamp: '' }] }, storage);
  writeMessages('company-b', { 'same-id': [{ id: 'b', sender: 'customer', text: 'B private', timestamp: '' }] }, storage);

  assert.deepEqual(readHandoffs('company-a', storage).map((s) => s.customerName), ['company-a']);
  assert.deepEqual(readHandoffs('company-b', storage).map((s) => s.customerName), ['company-b']);
  assert.equal(readMessages('company-a', storage)['same-id'][0].text, 'A private');
  assert.equal(readMessages('company-b', storage)['same-id'][0].text, 'B private');
  assert.deepEqual(readHandoffs('company-c', storage), []);
});

test('a preview request and console reply share one company conversation until resolution', () => {
  const storage = memoryStorage();
  const request = 'I want to connect with a live agent.';
  assert.equal(requestsLiveAgent(request), true);
  assert.equal(requestsLiveAgent('What is my account balance?'), false);
  const history = newHandoffMessage('system', 'DemoConnect: Welcome');
  const { id } = queuePreview('demo', 'DemoConnect', request, storage);
  assert.equal(readHandoffs('demo', storage)[0].status, 'QUEUED');
  assert.deepEqual(readHandoffs('other', storage), []);
  assert.deepEqual(readMessages('demo', storage)[id].map(m => m.text), [request]);
  appendHandoffMessage('demo', id, newHandoffMessage('customer', 'Still here'), storage);
  appendHandoffMessage('demo', id, newHandoffMessage('agent', 'How can I help?'), storage);
  assert.deepEqual(readMessages('demo', storage)[id].map(m => m.text), [request, 'Still here', 'How can I help?']);
  const sessions = readHandoffs('demo', storage);
  assert.equal(sessions[0].status, 'ACTIVE');
  sessions[0].status = 'RESOLVED';
  writeHandoffs('demo', sessions, storage);
  assert.throws(() => appendHandoffMessage('demo', id, history, storage), /closed/);
});

test('legacy records and foreign sessions are not shown for a tenant', () => {
  const storage = memoryStorage();
  storage.setItem('omni_active_handoffs', JSON.stringify([session('company-a', 'legacy')]));
  storage.setItem('omni_handoff_messages', JSON.stringify({ legacy: [{ text: 'legacy' }] }));
  storage.setItem(handoffStorageKey('company-a', 'sessions'), JSON.stringify([session('company-a', 'own'), session('company-b', 'foreign'), { id: 'unknown' }]));
  assert.deepEqual(readHandoffs('company-a', storage).map((s) => s.id), ['own']);
  assert.deepEqual(readMessages('company-a', storage), {});
  writeHandoffs('company-a', [session('company-a', 'new'), session('company-b', 'foreign')], storage);
  assert.deepEqual(readHandoffs('company-a', storage).map((s) => s.id), ['new']);
});

test('missing tenant and corrupt stored data fail closed', () => {
  const storage = memoryStorage();
  storage.setItem(handoffStorageKey('company-a', 'sessions'), '{bad json');
  storage.setItem(handoffStorageKey('company-a', 'messages'), '[]');
  assert.deepEqual(readHandoffs('company-a', storage), []);
  assert.deepEqual(readMessages('company-a', storage), {});
  assert.deepEqual(readHandoffs('', storage), []);
  assert.deepEqual(readMessages('', storage), {});
  assert.throws(() => writeHandoffs('', [], storage));
  assert.throws(() => writeMessages('', {}, storage));
});
