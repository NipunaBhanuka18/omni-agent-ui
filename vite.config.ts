import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  // Keep the API on loopback. If Vite is explicitly served on a network
  // address, forward only the standalone console and public chat routes.
  server: {
    proxy: {
      '^/api/auth/login$': 'http://127.0.0.1:3001',
      '^/api/resolve-chat-url[?]': 'http://127.0.0.1:3001',
      '^/api/chat/(?:answer|forms)$': 'http://127.0.0.1:3001',
      '^/api/live-chat(?:/[a-zA-Z0-9_-]+(?:/message)?)?$': 'http://127.0.0.1:3001',
      '^/api/live-console(?:/[a-zA-Z0-9_-]+(?:/(?:reply|resolve|message))?)?$': 'http://127.0.0.1:3001',
      '^/agent/presence/(?:online|offline)$': 'http://127.0.0.1:3001',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
