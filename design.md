# `design.md` — Arquitetura do Sistema, Engenharia de Dados & Design System

**Sistema:** Portal Egrégora — Cosmo Alma TV LTDA  
**Versão:** 2.0 (Produção Next.js 16.5 + MySQL 8 Hostinger + Preparação para Agentes de IA)  
**Última Atualização:** Dezembro de 2026  

---

## 1. Visão Geral da Arquitetura Atual (Produção)

O Portal Egrégora opera como um **monólito modular full-stack em Next.js 16.5 (App Router)** hospedado em **Hostinger Node.js Web App (Phusion Passenger)** com banco de dados relacional **MySQL 8** local na Hostinger (`127.0.0.1:3306`) e storage protegido em sistema de arquivos (`./storage/treinamentos`).

```text
                    ┌─────────────────────────────────────────┐
                    │   BROWSER (Admin / Produção / Criador)  │
                    │  Dark/Light Místico • React 19 • TW v4  │
                    └────────────────────┬────────────────────┘
                                         │ HTTPS + Cookie HttpOnly (egregora_session)
                                         ▼
                    ┌─────────────────────────────────────────┐
                    │       src/proxy.ts (Next.js 16)         │
                    │  • Valida sessão em /api/admin/*        │
                    │  • Aplica Cache-Control: no-store       │
                    └────────────────────┬────────────────────┘
                                         ▼
        ┌────────────────────────────────────────────────────────────────┐
        │             NEXT.JS 16.5 APP ROUTER (Hostinger Passenger)      │
        │                                                                │
        │  UI Pages:                      API Route Handlers (50+):      │
        │  • /[[...tab]] (Core CMS)       • /api/auth/*                  │
        │  • /login                       • /api/condominos/*            │
        │  • /treinamentos (LMS)          • /api/admin/*                 │
        │  • /gestao-editores             • /api/treinamentos/*          │
        │  • /gestao-loja                 • /api/webhooks/{asaas,assinafy}│
        │  • /otimizador-youtube          • /api/gemini/generate         │
        │                                 • /api/youtube-creator/*       │
        │                                 • /api/descript/*              │
        ├────────────────────────────────────────────────────────────────┤
        │  CAMADA DE DOMÍNIO & SEGURANÇA (src/lib/)                      │
        │  db.ts │ auth.ts │ storage.ts │ security.ts │ rate-limit.ts    │
        │  webhook-auth.ts │ services/{asaas,assinafy,contract,cron,     │
        │                              email,roteiros-ia,split,youtube}  │
        └──────────────┬───────────────────────────┬─────────────────────┘
                       │                           │
       ┌───────────────┴──────────────┐    ┌───────┴──────────────────────────┐
       ▼                              ▼    ▼                                  ▼
┌──────────────┐            ┌──────────────────┐               ┌──────────────────────────┐
│   MySQL 8    │            │  Storage Disco   │               │    Integrações Externas  │
│ (21 tabelas) │            │  ./storage/      │               │ • Asaas v3 (Financeiro)  │
│  Hostinger   │            │  treinamentos/   │               │ • Assinafy v1 (Contratos)│
└──────────────┘            └──────────────────┘               │ • YouTube Data API v3    │
                                                               │ • Google Gemini API      │
                                                               │ • Descript API           │
                                                               │ • SMTP Hostinger         │
                                                               │ • Cloudflare Turnstile   │
                                                               └──────────────────────────┘
```

### Decisões Arquiteturais Consolidadas
- **Desacoplamento 100% do Supabase:** Zero dependências de `@supabase/supabase-js` no código de produção; banco, auth e storage residem integralmente na infraestrutura Hostinger.
- **Auto-inicialização Segura (`src/lib/db.ts` + `server.js`):** O schema (`database/mysql_schema.sql`) e o seed inicial (protegido pela flag `portal_configs.key = 'initial_seed_v1_applied'`) são verificados sob demanda sem sobrescrever dados existentes.
- **Segurança por Padrão:**
  - Sessões com token aleatório armazenado apenas como hash SHA-256 (`auth_sessions`) e cookie `HttpOnly; Secure; SameSite=Lax`.
  - Senhas de gestão com `scrypt` (`salt:hash`); criadores autenticam via Magic Link enviado por SMTP (`auth_magic_links`).
  - Webhooks (`Asaas` via header `asaas-access-token` e `Assinafy` via query `?secret=...`) operam em modo **fail-closed** (`WEBHOOK_SECRET_REQUIRED=true`).
  - Downloads de contratos usam tokens HMAC com expiração; anexos de treinamento passam por rota autenticada (`/api/treinamentos/arquivos/[filename]`) com validação contra path traversal.
  - Scraping de URLs de referência no Otimizador YouTube usa `safeFetchExternalHtml` (`src/lib/security.ts`) bloqueando loopback, RFC1918, link-local, metadados cloud e redirecionamentos.

---

## 2. Identidade Visual & Design System (Mística Corporativa)

Inspirada nas logomarcas oficiais da **Cosmo Alma TV** (nebulosas, geometria sagrada e contraste dourado metálico), com suporte adicional a tema claro via `ThemeToggle` / `ThemeContext`:

### Paleta Dark Mode Padrão
- **Background Primário (Deep Space):** `#111622`
- **Superfícies / Cards (Nebula Mist):** `#1A1D29`
- **Texto Primário (Stellar White):** `#FFFFFF`
- **Destaque Primário (Ouro Místico):** `#E2B042` / `#D69E2E` (CTAs, status ativos, badges)
- **Sucesso / Adimplência:** `#38A169` (Verde Esmeralda)
- **Alerta / Inadimplência / Bloqueio:** `#E53E3E` (Vermelho Rubi)

### Tipografia
- **Títulos:** `Josefin Sans` (carregada via `next/font/google`)
- **Corpo e Controles:** `Inter`

---

## 3. Mapa de Interfaces (Frontend Routes)

| Rota | Perfil | Responsabilidade |
| :--- | :--- | :--- |
| `/login` | Público | Login de gestão (e-mail + senha) e login de criador (Magic Link por e-mail). |
| `/onboarding` (`[[...tab]]`) | Público c/ convite | Formulário de inscrição, Turnstile, geração de contrato e disparo Assinafy. |
| `/admin` (`[[...tab]]`) | `admin` / `producao` | Gestão de condôminos, status, convites, configurações globais, cron YouTube, logs e DNA editorial. |
| `/financeiro` (`[[...tab]]`) | `admin` | Caixa, categorias, saldo/sincronização Asaas, migração PJ e fechamento mensal 70/30. |
| `/creator` (`[[...tab]]`) | `creator` / `admin` | Painel do criador: status, PIX, assiduidade, **Evolução Cósmica + Mentor Academia Cosmo (Skill 6)**, extrato e **Estúdio de Pautas V2** (`EstudioPautasV2.tsx` — Kanban espelhado + Skill 3). |
| `/gestao-pautas` | `admin` / `producao` | Gestão de Pautas V2 (Calendário Mensal 4×4, Kanban 4 colunas, Envio E-mail/WhatsApp), **Central de Agentes & YouTube OAuth 2.0 (Skill 5)** e Telemetria IA (`agent_runs`). |
| `/treinamentos` | Autenticado | Academia Cosmo (LMS): módulos, aulas, anexos protegidos, progresso e comentários. |
| `/gestao-editores/[[...tab]]` | `admin` / `producao` | Cadastro de editores, Kanban de demandas de edição e fechamento financeiro de editores. |
| `/gestao-loja/[[...tab]]` | `admin` | Projeção financeira 12m e premissas da loja POD (WooCommerce + Dimona). |
| `/otimizador-youtube` | `admin` | Otimizador SEO/GEO com **Importação Pautas V2 (Skill 4)**, Gemini, `cerebro_seo_geo.md`, Descript e Nano Banana Thumbnails 16:9. |

---

## 4. Engenharia de Dados — Schema MySQL 8 (28 Tabelas)

Definido em [`database/mysql_schema.sql`](./database/mysql_schema.sql) (`InnoDB`, `utf8mb4_unicode_ci`):

| Domínio | Tabelas | Papel Principal |
| :--- | :--- | :--- |
| **Autenticação Própria** | `auth_users`, `auth_sessions`, `auth_magic_links` | Contas (`admin`, `producao`, `creator`), sessões revogáveis com SHA-256, tokens de Magic Link e proteção contra brute force. |
| **Core Condôminos & Onboarding** | `condominos`, `convites_onboarding`, `socios`, `portal_configs` | Cadastro mestre + `perfil_editorial` (JSON com DNA do criador), convites com expiração, diretoria notificável e configs do portal. |
| **Assiduidade & Split** | `entregas_video`, `fechamentos_financeiros` | Auditoria semanal de uploads no YouTube e histórico de fechamentos mensais 70/30. |
| **Financeiro & Caixa** | `transacoes_financeiras`, `categorias_financeiras` | Fluxo de caixa (Asaas + lançamentos manuais) e plano de categorias. |
| **Academia (LMS)** | `treinamento_modulos`, `treinamento_aulas`, `treinamento_progresso`, `treinamento_comentarios` | Estrutura de cursos, anexos JSON, conclusão por criador e discussões aninhadas. |
| **Pós-Produção (Editores)** | `editores`, `demandas_edicao`, `fechamentos_editores` | Editores parceiros, Kanban de vídeos vinculados ao Drive e fechamento mensal ligado a `transacoes_financeiras`. |
| **IA Editorial (v1 Legado)** | `pautas_sugeridas`, `roteiros_criador` | Pitches semanais sugeridos na v1 e roteiros históricos preservados para leitura. |
| **Orquestração de Agentes IA (v2)** | `youtube_videos_catalog`, `editorial_cycles`, `pautas_v2`, `agent_runs` | Catálogo YouTube com embeddings de anti-duplicidade, ciclos mensais 4+12, pautas/roteiros v2 integrados à edição e telemetria completa de tokens/custos. |
| **YouTube Analytics OAuth & Diretoria** | `youtube_oauth_tokens`, `youtube_video_analytics`, `executive_briefings` | Tokens OAuth 2.0 cifrados (AES-256-GCM), métricas privadas de Watch Time/Retenção 30s/Retenção Média e histórico de briefings executivos da Skill 5. |
| **Auditoria** | `system_logs` | Registro cronológico de eventos (`SISTEMA`, `ASAAS`, `YOUTUBE`, `CONTRATO`, etc.). |

---

## 5. Mapa de APIs (`src/app/api/`)

- **Auth:** `/api/auth/{login,magic-link,verify,logout,me,change-password}`
- **Condôminos & Criador:** `/api/condominos`, `/api/condominos/[id]`, `assinar`, `contrato`, `pix-qr`, `performance`, `perfil-editorial`, `pautas`, `pautas/[pautaId]/acao`, `roteiros/[roteiroId]`, `roteiros/[roteiroId]/export`
- **Admin & Operação:** `/api/admin/{convites,condominos-drive,cron/youtube,youtube-stats,fechamento,fechamentos,logs,editores,demandas-edicao,editores-fechamento}`
- **Admin Financeiro:** `/api/admin/financeiro`, `/api/admin/financeiro/[id]`, `asaas-balance`, `categorias`, `categorias/[id]`, `sincronizar-asaas`, `deduplicar`, `migrar-asaas-pj`
- **Webhooks & Configs:** `/api/webhooks/{asaas,assinafy,zapsign}`, `/api/configs`, `/api/configs/keys-status`, `/api/convites/validar`
- **Treinamentos:** `/api/treinamentos`, `progresso`, `comentarios`, `upload`, `arquivos/[filename]`, `video-info`, `notificar-criadores`
- **IA & Conteúdo:** `/api/gemini/generate`, `/api/youtube-creator/generate-thumbnail`, `/api/descript/{projects,export-transcript}`

---

## 6. Arquitetura Atual de IA & Análise para Evolução com Agentes de IA

### 6.1 Como a IA Funciona Hoje (Estado Atual — Stateless)
Atualmente existem **3 pontos isolados** chamando a API REST do Google Gemini diretamente (`generativelanguage.googleapis.com/v1beta`):
1. **Laboratório de Roteiros (`src/lib/services/roteiros-ia.ts`):**
   - `generateWeeklyPitch()` e `generateFullScript()` com fallback `gemini-2.5-flash` → `gemini-2.5-flash-lite` → `gemini-2.0-flash`.
   - Recebe `perfil_editorial` e títulos recentes como texto no prompt; **não** faz checagem semântica estruturada contra todo o catálogo do YouTube nem gerencia grade mensal 4 Longos + 12 Shorts.
2. **Otimizador YouTube SEO/GEO (`src/app/api/gemini/generate/route.ts`):**
   - Injeta `src/app/otimizador-youtube/cerebro_seo_geo.md` + textos extraídos de URLs de referência + transcrição do Descript; cadeia de fallback `gemini-2.5-pro` / `gemini-2.5-flash` / `gemini-2.5-flash-lite` / `gemini-2.0-flash`.
3. **Gerador de Thumbnails (`src/app/api/youtube-creator/generate-thumbnail/route.ts`):**
   - Dispara 3 variações multimodais em `gemini-2.5-flash-image` (Nano Banana) com fallback para `gemini-2.0-flash-exp-image-generation`.

### 6.2 Lacunas Identificadas para a Nova Arquitetura de Agentes de IA
Para evoluir para um **ecossistema multi-agentes governado pelo Portal Egrégora**, a análise arquitetural precisa resolver 6 pilares técnicos:

1. **Camada de Orquestração & Skills (`src/lib/agents/`):**
   - Separar **Definições de Skills/Prompts versionados** (ex.: Skill 1 Métricas/Anti-Duplicidade, Skill 2 Curadoria/DNA/Triagem, Skill 3 Roteiro/Referência Cruzada, Skill SEO/GEO, Skill Performance) de um **Orquestrador Central** com contratos JSON estritos (validação via `zod` já presente ou schema validator), retries, fallback de modelos e trilha de execução auditável.
2. **Persistência de Estado, Memória e Auditoria de Agentes no MySQL:**
   - Novas tabelas sugeridas para análise: catálogo sincronizado do YouTube (`youtube_videos_catalog` + snapshot de métricas), execuções de agentes (`agent_runs` com `agent_name`, modelo, tokens, latência, custo estimado, status, input/output), ciclos mensais e pautas v2 (`editorial_cycles`, `pautas_v2` suportando `long_4_month` e `short_12_month` + `referenced_youtube_video_id` + workflow de revisão Produção ↔ Criador).
3. **Execução Longa vs. Restrições da Hostinger (Phusion Passenger):**
   - Gerar 16 pautas/mês (4 Longos + 12 Shorts) para 8+ criadores em uma única requisição HTTP pode estourar timeouts do proxy/Passenger.
   - **Opções em análise:** processamento por criador/lote com fila persistida no MySQL + worker/endpoint disparado por cron externo ou streaming progressivo (SSE) por criador no painel admin.
4. **Mecanismo Anti-Duplicidade (≥ 75% de similaridade):**
   - Como o banco oficial agora é **MySQL 8** (sem `pgvector` nativo do PostgreSQL), a deduplicação semântica pode ser implementada de forma leve e 100% compatível com MySQL usando:
     - **Híbrido recomendado:** embeddings via Gemini (`text-embedding-004` / `gemini-embedding-001`) armazenados como JSON/BLOB no MySQL com cálculo de similaridade de cosseno em memória Node.js (extremamente rápido para centenas/milhares de vídeos do canal) **+** validação final pela Skill 1 (LLM).
5. **YouTube Data API v3 vs. YouTube Analytics API (OAuth 2.0):**
   - Hoje o portal usa `YOUTUBE_API_KEY` (somente dados públicos: título, descrição, data, views, likes, comentários).
   - Para a Skill 1 e o Consultor de Performance consumirem **CTR, retenção média, retenção aos 30s, watch time e retorno de audiência (RVR)**, será necessário conectar **OAuth 2.0 (refresh token criptografado do canal Cosmo Alma TV)** para a YouTube Analytics API — ou operar em modo híbrido (Data API imediata + importação/OAuth na fase seguinte).
6. **Governança, Custos e Human-in-the-Loop:**
   - Controle de orçamento/quotas por agente e por criador, aprovação humana obrigatória da Produção antes de liberar o ciclo ao criador, e **hard guardrail** garantindo que nenhuma skill voltada ao criador gere sugestões de thumbnail.
