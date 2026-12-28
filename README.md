# Omni Channel AI Frontend

Enterprise CRM-style frontend for the SLT-Mobitel Omni Channel Platform — React 19 single-page application giving company administrators and live agents everything they need to run AI-powered customer service: agent studio, connected tools and forms, live chat console, hosted web widget, knowledge bases, and tenant administration.

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss)](https://tailwindcss.com/)

## What it does

A clean, light-mode Enterprise SaaS/CRM design system across every screen:

- **Authentication** — sign-up workspace creation (company profile + admin account) and sign-in with bearer-token session handling.
- **AI Agent Fleet** — browse agents, view status and connected tools, open private local previews, copy preview links, create agents with FAQ answers and suggested prompts, connect knowledge bases and forms.
- **Tools & Forms** — knowledge bases, website imports, customer forms, REST API and MCP gateway configurations; toggle enable/disable, view form submissions, create and edit tools.
- **Live Agent Console** — per-company inbox with online/away presence, queue list, search, real-time messaging, and session resolution.
- **Hosted Chat Widget** — embeddable per-company web chat with AI assistant answers, shortcut prompts, and live-agent escalation.
- **Knowledge Bases** — Bedrock-style RAG knowledge base records with sync status, document counts, and file upload.
- **Super Admin Portal** — organization directory by industry, company detail profiles with login history and permissions, user deactivation, export reports.

## Tech stack

- **Framework**: React 19, React Router 7, Vite 8
- **Styling**: Tailwind 4 (enterprise light-mode design system: slate/indigo palette, `.crm-card` utilities, status badges, table styles)
- **State**: Zustand (`useAuthStore`) with `localStorage` persistence; bearer token sent as `Authorization: Bearer` and `x-session-token`
- **Icons**: lucide-react
- **API**: fetch client against `ENV.API_BASE_URL` from the Omni Channel backend (`omni-runtime-ai`)

## Repository layout

```
omni-ui-ai/
├── index.html
├── src/
│   ├── main.tsx, index.css              # Entry and light-mode design-system CSS
│   ├── config/env.ts                    # ENV.API_BASE_URL
│   ├── store/authStore.ts               # Zustand auth state (user, token, login, logout)
│   ├── services/api.ts                  # API fetch helpers (ENV-based)
│   ├── api/                             # agentTools, apiClient, liveConsole bindings
│   ├── components/                      # Button, InputField, Navbar, Toast, AgentChatForm, ToolShortcuts…
│   ├── layouts/                         # AdminLayout
│   ├── pages/                           # auth, agents, agent, tools, knowledge, superadmin, public, dashboard…
│   └── types/, types/agent.ts           # Shared TypeScript types
├── index.html, vite.config.ts, tailwind.config.js
├── tsconfig.app.json, tsconfig.node.json
└── package.json                         # scripts: dev, build, lint, preview
```

## Getting started

### Prerequisites

- Node.js 18+
- Backend running (`omni-runtime-ai`, default `http://localhost:3000`)

### Install

```bash
npm ci
```

### Develop

```bash
npm run dev          # Vite dev server (HMR)
```

### Type-check & build

```bash
npx tsc --noEmit -p tsconfig.app.json
npm run build        # Vite production build to dist/
npm run preview      # Serve production build locally
```

### Lint

```bash
npm run lint         # Oxlint
```

### Environment

Create a `.env` (gitignored) if needed and set `VITE_API_BASE_URL=http://localhost:3000`; consumed via `ENV.API_BASE_URL` in `src/config/env.ts`.

## Design system

All pages were polished to a consistent light-mode Enterprise CRM look (2026-12-28):

- Background `#f8fafc` slate-50, surface white, borders `slate-200`
- Primary accent indigo-600 with subtle shadows; active states indigo-700
- Text `#0f172a` slate-900, secondary `#64748b` slate-500
- Reusable utilities: `.crm-card`, `.crm-card-hover`, status badges (`.badge-active`, `.badge-pending`, `.badge-handoff`, `.badge-published`, `.badge-disabled`), `.crm-table` row styles
- Removed all dark/cyberpunk gradients, glows, and gradient-mesh backgrounds

No API calls, state logic, routing, or existing features were changed during the polish — visual consistency, layout hierarchy, and theme only.

## Branch & contribution workflow

Active development happens on `integration/reconcile-frontend-2026-12-28`:

```text
feature/<feature-name>  -->  integration/reconcile-frontend-2026-12-28  -->  dev  -->  main
```

- Direct commits to `dev` and `main` are strictly forbidden; all changes go through a PR.
- PRs must pass `npm run build` and `npx tsc --noEmit -p tsconfig.app.json` before review.

## Related repositories

- Backend: `omni-runtime-ai` (Node.js/Express, AWS SDK v3, Bedrock, local MCP server)

---

Omni Channel Platform · SLT-Mobitel · Enterprise AI Customer Engagement