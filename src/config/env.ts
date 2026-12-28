const apiUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || 'http://localhost:3001';
const loopback = ['localhost', '127.0.0.1', '[::1]'];
// A teammate opening a shared link must not send credentials to their own localhost.
const remoteBrowser = typeof window !== 'undefined' && !loopback.includes(window.location.hostname);
const useSameOrigin = remoteBrowser && loopback.includes(new URL(apiUrl, window.location.origin).hostname);

export const ENV = {
  API_BASE_URL: useSameOrigin ? window.location.origin : apiUrl,
  WS_URL: import.meta.env.VITE_WS_URL || 'ws://localhost:3001',
  COGNITO_USER_POOL_ID: import.meta.env.VITE_COGNITO_USER_POOL_ID || 'dev-pool-id',
  COGNITO_CLIENT_ID: import.meta.env.VITE_COGNITO_CLIENT_ID || 'dev-client-id',
};
