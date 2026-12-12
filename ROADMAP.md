# `ROADMAP.md` — Roadmap de Evolução do Portal Egrégora

**Produto:** Portal Egrégora — Cosmo Alma TV LTDA  
**Última Atualização:** Dezembro de 2026  

```text
[Fases 1–4: MVP → Portal Completo] ➔ [Fase 5: Segurança & MySQL Hostinger] ➔ [Fase 6: Arquitetura com Agentes de IA]
            ✅ Concluídas                         ✅ Concluída (Dez/2026)                🚧 Em Análise Arquitetural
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

## ✅/🚧 Fase 6 — Nova Arquitetura do Portal com Agentes de IA

**Objetivo:** Transformar as chamadas pontuais de IA existentes em uma **camada arquitetural unificada de Orquestração de Agentes / Skills** sobre MySQL 8 + Next.js 16.5 (Hostinger), começando pela **Nova Gestão de Pautas v2** e preparando a base para agentes transversais no portal.

### ✅ Bloco 6.1 — Núcleo de Orquestração de Agentes (`src/lib/agents/`) — Implementado (Dez/2026)
- [x] Arquitetura do **Orquestrador Central** (`gemini-orchestrator.ts`) com contratos JSON `zod`, retry de autocorreção, backoff `429`/`503`, fallback de modelos configurável via env/`portal_configs`, rotação `GEMINI_API_KEY_FALLBACK` e sanitização anti-thumbnail.
- [x] Tabelas de governança no MySQL (`youtube_videos_catalog`, `agent_runs`, `editorial_cycles`, `pautas_v2`) com auto-init não destrutivo.
- [x] **Cofre Obsidian (`editorial-vault/`)** com 3 Skills, 8 DNAs de criadores, templates e leitor com cache + context budgeting (`vault-loader.ts`), incluído no pacote Hostinger (`pack-source.js` / `build-deploy.js`, excluindo `.obsidian/`).
- [x] Motor **anti-duplicidade semântica (≥ 75%)** compatível com MySQL 8 (`dedup.ts` com embeddings em cache + cosseno em Node.js).

### ✅ Bloco 6.2 — Nova Gestão de Pautas v2 (Primeiro Módulo Multi-Agentes) — Implementado (Dez/2026)
- [x] **Skill 1 (Métricas YouTube & Anti-Duplicidade):** enriquecimento do YouTube Data API v3 (`videos?part=snippet,contentDetails,statistics`) + seleção de vídeos-alvo para referência cruzada nos Shorts.
- [x] **Skill 2 (Curadoria de Pauta, DNA & Triagem):** grade mensal padrão (**4 Vídeos Longos + 12 Shorts inéditos/mês**) + **Copiloto de Ideia Original** com **Via Rápida** (`< 0.75` e sem violação de linhas vermelhas → `approved`).
- [x] **Skill 3 (Roteiro & Referência Cruzada):** roteiros longos (4 blocos) e Shorts inéditos (`< 60s` com CTA cruzado) + teleprompter + exportação `.md`/`.txt`/`.docx` sem campos de thumbnail.
- [x] **Duas Interfaces Dedicadas:**
  - Painel Administrativo/Produção (`/gestao-pautas`) com sync por criador, geração 4+12, revisão/edição inline, publicação e telemetria `agent_runs`.
  - Estúdio Simplificado do Criador (`EstudioPautasV2.tsx` em `/creator`) com abas Longos/Shorts, Copiloto "Nova Ideia Original", leitor Teleprompter, exportação e atalho **1 clique "Enviar para Edição"** → `demandas_edicao`.

### Bloco 6.3 — Integração YouTube Analytics OAuth 2.0 (Evolução Cósmica Real)
- [ ] Conectar OAuth 2.0 do canal Cosmo Alma TV para coletar métricas privadas indisponíveis na API Key pública (**CTR de impressão, retenção aos 30s, retenção média, watch time e retorno de audiência**).
- [ ] Alimentar simultaneamente a **Skill 1 (Pautas)** e o **Consultor de Performance Automatizado** ([performance-criador-code-1782188237718.md](./performance-criador-code-1782188237718.md)).

### Bloco 6.4 — Expansão para Agentes Transversais no Portal (Visão Futura)
- [ ] **Agente SEO/GEO & Embalagem:** evoluir `/otimizador-youtube` para consumir diretamente a pauta/roteiro aprovado + transcrição do Descript + `cerebro_seo_geo.md` como uma Skill conectada à mesma esteira.
- [ ] **Agente Operacional & Diretoria:** síntese periódica para sócios (saúde da grade, gargalos de edição, inadimplência Asaas, assiduidade e projeção de split).
- [ ] **Agente de Academia & Onboarding:** recomendações personalizadas de aulas da Academia Cosmo baseadas nos diagnósticos de performance de cada criador.

---

## Decisões Arquiteturais em Aberto para Análise
1. **Runtime dos Agentes:** Orquestração nativa em TypeScript dentro do próprio Next.js (`src/lib/agents/`) vs. serviço/worker dedicado externo (considerando limites de memória/timeout da Hostinger).
2. **Escopo de Dados YouTube na Fase 6.2:** Iniciar a Skill 1 já com **YouTube Analytics OAuth 2.0** ou lançar v2.1 com **YouTube Data API v3** (views/likes/comentários/catálogo) + importação manual de CSV/PDF do YouTube Studio e plugar OAuth na sequência.
3. **Provedor de LLM:** Padronizar 100% em Google Gemini (`gemini-2.5-pro` para raciocínio/curadoria + `gemini-2.5-flash` para roteiros/triagem + `gemini-embedding-001` para anti-duplicidade) ou criar abstração multi-provedor (Gemini / OpenAI / Anthropic).
4. **Migração de Dados Existentes:** Evoluir as tabelas atuais `pautas_sugeridas` e `roteiros_criador` ou criar tabelas v2 mantendo histórico legado para leitura.
5. **Governança de Prompts/Skills:** Manter prompts das Skills versionados em arquivos `.md` no repositório (como `cerebro_seo_geo.md`) ou editáveis via painel Admin no MySQL.
