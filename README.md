# Portal Egrégora — Cosmo Alma TV LTDA

Plataforma full-stack de gestão do **Condomínio Audiovisual Cosmo Alma TV**, centralizando onboarding contratual, financeiro recorrente e split 70/30, assiduidade e métricas de YouTube, academia de treinamentos (LMS), esteira de editores, projeção de loja POD e ferramentas de IA para pautas, roteiros, SEO/GEO e thumbnails.

> **Estado Atual (Dezembro/2026):** Produção ativa em `https://portal.cosmoalmatv.com.br` rodando em **Next.js 16.5.0 + MySQL 8 (Hostinger)**, 100% desacoplado do Supabase, com autenticação própria segura por cookie `HttpOnly`, storage local protegido e webhooks de produção ativos (**Asaas v3** e **Assinafy v1**).

---

## Mapa da Documentação do Projeto

| Documento | Finalidade |
| :--- | :--- |
| [PRD.md](./PRD.md) | Requisitos de produto (v2.0): todos os módulos em produção, regras de negócio, máquina de estados e escopo da evolução com Agentes de IA. |
| [design.md](./design.md) | Arquitetura técnica atual, identidade visual, schema completo das 21 tabelas MySQL, mapa de APIs, integrações e análise de base para Agentes de IA. |
| [ROADMAP.md](./ROADMAP.md) | Histórico das Fases 1–5 concluídas e planejamento da Fase 6 (Nova Arquitetura com Agentes de IA / Orquestração de Skills). |
| [AGENTS.md](./AGENTS.md) | Diretrizes operacionais para agentes de código (regras Next.js 16.5 + convenções do Portal Egrégora). |
| [performance-criador-code-1782188237718.md](./performance-criador-code-1782188237718.md) | Especificação do módulo Evolução Cósmica (Consultor de Performance) com status de implementação atual vs. OAuth YouTube Analytics. |
| [src/app/otimizador-youtube/cerebro_seo_geo.md](./src/app/otimizador-youtube/cerebro_seo_geo.md) | Base de conhecimento permanente (system context) injetada nas gerações do Otimizador YouTube SEO/GEO. |

---

## Stack Tecnológica Atual

- **Framework:** Next.js `16.5.0` (App Router, `src/proxy.ts`, Webpack build) + React `19.2.4` + TypeScript `5`
- **Estilização:** Tailwind CSS `4` + CSS Modules + suporte a tema Dark/Light (`ThemeContext`)
- **Banco de Dados:** MySQL 8 (`mysql2/promise`, pool singleton em `src/lib/db.ts`, 21 tabelas em `database/mysql_schema.sql`)
- **Autenticação & Sessão:** Própria (`src/lib/auth.ts`), senhas em `scrypt`, Magic Links por SMTP, sessões com token SHA-256 em `auth_sessions` e cookie `egregora_session` (`HttpOnly`, `Secure`, `SameSite=Lax`)
- **Storage de Arquivos:** Sistema de arquivos protegido fora de `public/` (`STORAGE_DIR=./storage/treinamentos`, validação de extensão, magic bytes e limite de 25 MB em `src/lib/storage.ts`)
- **Contratos & Documentos:** `docxtemplater` + `pizzip` (geração de minutas `.docx` e exportação de roteiros)
- **E-mails:** `nodemailer` via SMTP corporativo Hostinger (`src/lib/services/email.ts`)
- **Integrações Externas:**
  - **Asaas v3** (clientes, assinaturas recorrentes, QR PIX, sincronização de caixa e webhooks)
  - **Assinafy v1** (assinatura eletrônica de contratos + webhook `document_ready`; suporte legado a ZapSign mantido)
  - **YouTube Data API v3** (estatísticas do canal, uploads semanais e métricas por playlist)
  - **Google Gemini API** (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.5-flash-image` / Nano Banana)
  - **Descript API** (listagem de projetos e exportação de transcrições)
  - **Cloudflare Turnstile** (proteção anti-bot no onboarding)
- **Hospedagem:** Hostinger Node.js Web App (Phusion Passenger) via pacote `egregora-deploy.zip` (`npm run pack:source`)

---

## Estrutura de Pastas

```text
portal-egregora/
├── database/
│   ├── mysql_schema.sql           # Schema oficial completo (21 tabelas MySQL 8)
│   └── seed_initial_data.sql      # Dados iniciais migrados (gitignored)
├── scripts/
│   ├── init-db.mjs                # Inicialização do schema MySQL
│   ├── seed-admin.mjs             # Criação/atualização de contas admin
│   └── migrate-supabase-to-mysql.mjs # Script de migração histórica
├── src/
│   ├── proxy.ts                   # Middleware Next.js 16 (auth /api/admin/* + Cache-Control)
│   ├── app/
│   │   ├── [[...tab]]/page.tsx    # Portal Principal (Onboarding, Admin, Criador, Financeiro)
│   │   ├── login/page.tsx         # Login (Admin por senha / Criador por Magic Link)
│   │   ├── treinamentos/page.tsx  # Academia Cosmo (LMS interno)
│   │   ├── gestao-editores/       # Esteira Kanban de edição e fechamento mensal
│   │   ├── gestao-loja/           # Simulador/projeção financeira POD (WooCommerce/Dimona)
│   │   ├── otimizador-youtube/    # Otimizador SEO/GEO + Nano Banana Thumbnails + Descript
│   │   └── api/                   # 50+ Route Handlers (auth, admin, condominos, webhooks, IA)
│   ├── components/
│   │   ├── LaboratorioRoteiros.tsx # UI do Laboratório de Pautas & Roteiros IA (v1)
│   │   └── ThemeToggle.tsx
│   ├── context/ThemeContext.tsx
│   └── lib/
│       ├── db.ts                  # Pool MySQL + auto-init seguro
│       ├── auth.ts / client-auth.ts
│       ├── security.ts            # Anti-SSRF + guards de endpoints de teste
│       ├── storage.ts             # Upload/download autenticado em disco
│       ├── rate-limit.ts
│       ├── webhook-auth.ts        # Validação fail-closed de webhooks
│       └── services/              # asaas, assinafy, contract, cron, email, roteiros-ia, split, youtube, zapsign
├── pack-source.js / build-deploy.js # Empacotamento para Hostinger Passenger
├── .env.example                   # Modelo de variáveis de ambiente
└── Contrato/                      # Templates DOCX contratuais
```

> **Arquivos Legados (não utilizados em produção):** A pasta `backend/` (protótipo inicial em FastAPI/SQLite), `docker-compose.yml`, `supabase_schema.sql` e `src/lib/supabase_laboratorio_roteiros.sql` são artefatos históricos mantidos apenas como referência da migração.

---

## Desenvolvimento Local & Deploy

1. Copie `.env.example` para `.env.local` e preencha as credenciais (`MYSQL_*`, `AUTH_SECRET`, `WEBHOOK_SECRET`, chaves de integrações e SMTP).
2. Inicialize o banco MySQL e crie o administrador inicial:
   ```bash
   npm run db:init
   npm run db:seed-admin
   ```
3. Execute o ambiente de desenvolvimento:
   ```bash
   npm run dev
   ```
4. Build e empacotamento para Hostinger:
   ```bash
   npm run build
   npm run pack:source
   ```
   O comando `pack:source` gera `egregora-deploy.zip` (e `egregora-deploy-source.zip`) com `server.js` compatível com Phusion Passenger, headers de segurança e inicialização automática controlada do banco.
