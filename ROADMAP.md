# `ROADMAP.md` — Roadmap de Evolução do Portal Egrégora

**Produto:** Portal Egrégora — Cosmo Alma TV LTDA  
**Última Atualização:** Dezembro de 2026  

```text
[Fases 1–4: MVP → Portal Completo] ➔ [Fase 5: Segurança & MySQL Hostinger] ➔ [Fase 6: Arquitetura com Agentes de IA]
            ✅ Concluídas                         ✅ Concluída (Dez/2026)                ✅ Concluída (Dez/2026)
```

---

## Histórico de Fases Concluídas

### ✅ Fase 1 — Fundação & Onboarding Cósmico (Concluída)
- Migração do protótipo inicial (FastAPI/Docker) para arquitetura full-stack unificada em **Next.js App Router + TypeScript**.
- Formulário público de onboarding protegido por **convites com token** (`convites_onboarding`) e **Cloudflare Turnstile**.
- Geração dinâmica de minutas contratuais `.docx` (`docxtemplater` + `pizzip`) e assinatura eletrônica integrada via **Assinafy v1** (substituindo ZapSign como provedor principal).

### ✅ Fase 2 — Motor Financeiro, Caixa & Split 70/30 (Concluída)
- Integração completa com **Asaas v3 em produção** (`/v3/customers`, `/v3/subscriptions`, QR PIX, saldo, sincronização e migração PJ).
- Webhooks de produção ativos e validados (`Asaas` + `Assinafy`) com trava contratual de inadimplência (> 10 dias → `SUSPENSO_INADIMPLENCIA`).
- Módulo `/financeiro` com fluxo de caixa, categorias, deduplicação e fechamento mensal AdSense (30% gestão / 70% partilha).

### ✅ Fase 3 — Monitor de Assiduidade & Evolução Cósmica (Concluída — v1 Data API)
- Integração com **YouTube Data API v3** (`src/lib/services/youtube.ts`) para auditoria semanal de uploads (`/api/admin/cron/youtube`) e estatísticas do canal/playlists.
- Painel de performance do criador (`/api/condominos/[id]/performance`) exibindo views, curtidas, comentários, média por vídeo e destaques da playlist.

### ✅ Fase 4 — Ecossistema Operacional & IA v1 (Concluída)
- **Academia Cosmo (`/treinamentos`):** LMS completo com módulos, aulas, anexos, progresso, comentários e notificações.
- **Gestão de Editores (`/gestao-editores`):** Kanban de pós-produção, pastas Drive e fechamento financeiro de editores integrado ao caixa.
- **Gestão da Loja POD (`/gestao-loja`):** Simulador e projeção financeira de 12 meses (WooCommerce + Dimona).
- **Otimizador YouTube SEO/GEO (`/otimizador-youtube`):** Integração Gemini + `cerebro_seo_geo.md` + Descript + Nano Banana Thumbnails 16:9.
- **Laboratório de Roteiros IA v1 (`LaboratorioRoteiros.tsx`):** DNA editorial (`perfil_editorial`), geração de pitches semanais, roteiros em 4 blocos, teleprompter e exportação `.docx`.

### ✅ Fase 5 — Hardening de Segurança & Migração 100% para MySQL Hostinger (Concluída em Dez/2026)
- Atualização de segurança das dependências críticas (`next 16.5.0`, `nodemailer 10.6.4`, `cross-spawn`, `js-yaml`, `flatted`, `zod`).
- Remoção completa do Supabase (Banco, Auth e Storage) e migração integral dos dados para **MySQL 8 na Hostinger** (21 tabelas em `database/mysql_schema.sql`).
- Autenticação própria segura com `scrypt`, Magic Links via SMTP Hostinger, sessões revogáveis (`auth_sessions`) e cookies `HttpOnly`.
- Storage local protegido fora de `public/`, webhooks fail-closed (`WEBHOOK_SECRET`), proteção anti-SSRF, CSP e empacotamento automatizado (`npm run pack:source` → `egregora-deploy.zip`).

---

## ✅ Fase 6 — Nova Arquitetura do Portal com Agentes de IA (Concluída em Dez/2026)

**Objetivo:** Transformar as chamadas pontuais de IA existentes em uma **camada arquitetural unificada de Orquestração de Agentes / Skills** sobre MySQL 8 + Next.js 16.5 (Hostinger), integrando **Gestão de Pautas v2**, **YouTube Analytics OAuth 2.0** e **Agentes Transversais (Skills 1 a 6)**.

### ✅ Bloco 6.1 — Núcleo de Orquestração de Agentes (`src/lib/agents/`) — Implementado (Dez/2026)
- [x] Arquitetura do **Orquestrador Central** (`gemini-orchestrator.ts`) com contratos JSON `zod`, retry de autocorreção, backoff `429`/`503`, fallback de modelos (`gemini-pro-latest`, `gemini-flash-latest`, `gemini-3.5-flash-lite`) configurável via env/`portal_configs`, rotação `GEMINI_API_KEY_FALLBACK` e sanitização anti-thumbnail.
- [x] Tabelas de governança no MySQL (`youtube_videos_catalog`, `agent_runs`, `editorial_cycles`, `pautas_v2`, `youtube_oauth_tokens`, `youtube_video_analytics`, `executive_briefings`) com auto-init não destrutivo.
- [x] **Cofre Obsidian (`editorial-vault/`)** com **6 Skills** (`skill-1` a `skill-6`), 8 DNAs de criadores, templates e leitor com cache + context budgeting (`vault-loader.ts`), incluído no pacote Hostinger (`pack-source.js` / `build-deploy.js`, excluindo `.obsidian/`).
- [x] Motor **anti-duplicidade semântica (≥ 75%)** compatível com MySQL 8 (`dedup.ts` com `gemini-embedding-001` em cache + cosseno em Node.js).

### ✅ Bloco 6.2 — Nova Gestão de Pautas v2 (Primeiro Módulo Multi-Agentes) — Implementado (Dez/2026)
- [x] **Skill 1 (Métricas YouTube & Anti-Duplicidade):** enriquecimento do YouTube Data API v3 + métricas privadas OAuth (`youtube_video_analytics`) + seleção de vídeos-alvo para referência cruzada nos Shorts.
- [x] **Skill 2 (Curadoria de Pauta, DNA & Triagem):** grade mensal padrão (**4 Vídeos Longos + 12 Shorts inéditos/mês**) + **Copiloto de Ideia Original** com **Via Rápida** (`< 0.75` e sem violação de linhas vermelhas → `approved`).
- [x] **Skill 3 (Roteiro & Referência Cruzada):** roteiros longos (4 blocos) e Shorts inéditos (`< 60s` com CTA cruzado) + teleprompter + exportação `.md`/`.txt`/`.docx` sem campos de thumbnail.
- [x] **Duas Interfaces Dedicadas & Esteira Espelhada:**
  - Painel Administrativo/Produção (`/gestao-pautas`) com Calendário Mensal (4×4), Kanban 4 colunas drag-and-drop, criação manual de slots, modal de envio **E-mail HTML + WhatsApp**, Central de Agentes & OAuth e telemetria `agent_runs`.
  - Estúdio Simplificado do Criador (`EstudioPautasV2.tsx` em `/creator/roteiros`) com Kanban espelhado em 3 colunas, Copiloto "Nova Ideia Original", leitor Teleprompter, exportação e atalho **1 clique "Enviar para Edição"** → `demandas_edicao`.

### ✅ Bloco 6.3 — Integração YouTube Analytics OAuth 2.0 (Evolução Cósmica Real) — Implementado (Dez/2026)
- [x] Fluxo completo **YouTube Analytics OAuth 2.0** (`/api/admin/youtube/oauth/{start,callback,status,sync}` + `src/lib/services/youtube-analytics.ts`) com tokens criptografados AES-256-GCM no MySQL (`youtube_oauth_tokens`) e coleta em lote de Watch Time, Retenção Média, Retenção 30s orgânica e Inscritos Ganhos (`youtube_video_analytics`). *(Aguarda apenas cadastro de `GOOGLE_OAUTH_CLIENT_ID` e `GOOGLE_OAUTH_CLIENT_SECRET` no Google Cloud Console + hPanel para ativar o sync do canal).*
- [x] Alimentação simultânea da **Skill 1 (Pautas)** e do **Checklist de Evolução Cósmica** (`/api/condominos/[id]/performance` + aba `/creator/cosmica`), com fallback inteligente para métricas públicas enquanto o OAuth não for conectado.

### ✅ Bloco 6.4 — Agentes Transversais no Portal (Skills 4, 5 e 6) — Implementado (Dez/2026)
- [x] **Skill 4 — Agente SEO/GEO & Embalagem Pós-Gravação (`/otimizador-youtube` + `/api/admin/agents/seo-packaging`):** importa pautas gravadas/aprovadas de `pautas_v2`, combina com DNA + `cerebro_seo_geo.md` + transcrição opcional e preenche em 1 clique os 6 outputs (Títulos, Descrição GEO, Tags, Conceito + Texto de Thumbnail para Nano Banana, Shopping e Comentário Fixado — uso exclusivo gestão).
- [x] **Skill 5 — Agente Operacional & Diretoria (`/gestao-pautas` aba `Agentes & OAuth` + `/api/admin/agents/diretoria-briefing`):** consolida adimplência, ciclos de Pautas V2, esteira de edição, caixa do mês e custos de IA em `executive_briefings` com disparo SMTP para os sócios ativos.
- [x] **Skill 6 — Agente Mentor da Academia Cosmo (`/creator/cosmica` + `/api/condominos/[id]/academia-recomendacoes`):** cruza o diagnóstico da Evolução Cósmica com as aulas pendentes da Academia Cosmo e recomenda até 3 aulas prioritárias ao criador (respeitando governança sem sugestões de thumbnail).

---

## Decisões Arquiteturais Consolidadas
1. **Runtime dos Agentes:** Orquestração nativa em TypeScript dentro do Next.js (`src/lib/agents/`) com processamento por criador/ação para respeitar limites de timeout do Phusion Passenger.
2. **Escopo de Dados YouTube:** Híbrido — YouTube Data API v3 (catálogo público) + YouTube Analytics OAuth 2.0 (métricas privadas de retenção e watch time).
3. **Provedor de LLM:** Padronizado em Google Gemini AI Studio (`generativelanguage.googleapis.com`) com cadeia configurável (`gemini-pro-latest`, `gemini-flash-latest`, `gemini-3.5-flash-lite`, `gemini-embedding-001`) e rotação de chave fallback.
4. **Persistência MySQL 8:** Novas tabelas v2 dedicadas mantendo histórico legado intacto.
5. **Governança de Prompts/Skills:** Versionados em Markdown no Cofre Obsidian (`editorial-vault/03-Skills/skill-1..6*.md`) + `src/app/otimizador-youtube/cerebro_seo_geo.md`.
