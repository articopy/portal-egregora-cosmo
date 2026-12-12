<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Contexto do Projeto — Portal Egrégora (Cosmo Alma TV LTDA)

- **Documentação principal:** leia [README.md](./README.md), [PRD.md](./PRD.md), [design.md](./design.md) e [ROADMAP.md](./ROADMAP.md) antes de propor mudanças arquiteturais.
- **Stack atual em produção (Dez/2026):** Next.js `16.5.0` (App Router, `src/proxy.ts`, Webpack), React 19, TypeScript, Tailwind CSS 4 e **MySQL 8 na Hostinger** via `mysql2/promise` (`src/lib/db.ts`, schema em `database/mysql_schema.sql`).
- **Sem Supabase:** o projeto foi 100% migrado para MySQL + autenticação própria (`src/lib/auth.ts` com cookies `HttpOnly` e `scrypt`) + storage local protegido (`src/lib/storage.ts`). Não reintroduza `@supabase/supabase-js` nem use `backend/` (legado FastAPI).
- **Segurança obrigatória:**
  - Todas as rotas `/api/admin/*` exigem sessão autenticada + verificação explícita de role (`isUserAdmin`).
  - Webhooks (`/api/webhooks/asaas` e `/api/webhooks/assinafy`) operam em modo fail-closed com `WEBHOOK_SECRET`.
  - Nunca exponha segredos de `.env.local` / `.env.production` em logs ou pacotes de deploy (`npm run pack:source`).
- **Deploy Hostinger:** empacotado com `npm run pack:source` (`egregora-deploy.zip`) para Phusion Passenger. Ao projetar novos fluxos de **Agentes de IA**, considere limites de timeout HTTP do Passenger e persistência de estado/fila no MySQL 8.


<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
