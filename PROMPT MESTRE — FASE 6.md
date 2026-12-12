# PROMPT MESTRE — IMPLEMENTAÇÃO DA FASE 6: ORQUESTRAÇÃO DE AGENTES IA & GESTÃO DE PAUTAS V2 (PORTAL EGRÉGORA)

## 1. CONTEXTO E RESTRIÇÕES DA STACK
Você está evoluindo o **Portal Egrégora (Cosmo Alma TV LTDA)**, um monólito modular full-stack em produção na **Hostinger (Phusion Passenger)**:
- **Stack:** Next.js 16.5.0 (App Router, `src/proxy.ts`, Webpack build) + React 19.2.4 + TypeScript 5 + Tailwind CSS 4 + MySQL 8 (`mysql2/promise`, pool singleton em `src/lib/db.ts`).
- **Dependências:** Instalar explicitamente `zod` em `"dependencies"` no `package.json` (atualmente consta apenas em `"overrides"`). Para leitura de frontmatter YAML em `editorial-vault/`, utilizar parser leve nativo em TypeScript (zero dependências extras) ou `js-yaml` já presente.
- **Segurança & Convenções:**
  - Consultas 100% parametrizadas; nunca expor segredos no client.
  - Rotas `/api/admin/*` protegidas por `src/proxy.ts` + checagem de role (`admin` / `producao` via `isUserAdmin`) no handler; rotas `/api/condominos/*` validadas para o `creator` logado (ou admin/producao).
  - Identidade Visual: **Dark Mode Místico** (`#111622` Deep Space, `#1A1D29` Nebula Mist, `#E2B042` Ouro Místico, `#38A169` Sucesso, `#E53E3E` Bloqueio) com suporte a `ThemeContext`.
- **Provedor de IA nesta fase:** **100% Google Gemini via Google AI Studio (`AIza...`)** (`gemini-2.5-pro`, `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-embedding-001`), encapsulado em uma interface limpa de Orquestrador (`LLMProvider`) para permitir futura expansão multi-provedor.
- **Resiliência contra atualização/sobrecarga de modelos e tokens:**
  - Nomes de modelos configuráveis dinamicamente via env (`GEMINI_MODEL_PRO`, `GEMINI_MODEL_FLASH`, `GEMINI_MODEL_FALLBACK`, `GEMINI_MODEL_EMBEDDING`) e/ou `portal_configs` no MySQL, com fallback automático em `404`.
  - Retry com backoff curto em `429`/`503` + queda automática na cascata (`pro` → `flash` → `flash-lite`) + suporte opcional a chave reserva (`GEMINI_API_KEY_FALLBACK`).
  - Cache permanente de embeddings em `youtube_videos_catalog.embedding_json` e `pautas_v2.embedding_json` (0 tokens extras na checagem anti-duplicidade).
  - Orçamento de contexto (Context Budgeting): envio compacto de top-N vídeos/títulos relevantes + truncamento seguro das notas do `editorial-vault/` + controle de rate limit por criador e telemetria de tokens/custo USD em `agent_runs`.

---

## 2. REGRAS DE NEGÓCIO INEGOCIÁVEIS
1. **Cadência Mensal Padrão:** **4 Vídeos Longos/mês** (1 por semana) + **12 Shorts inéditos/mês** (3 por semana) por criador.
2. **Referência Cruzada Obrigatória em Shorts:** Todo Short inédito (< 60s) deve possuir `referenced_youtube_video_id` apontando para um vídeo longo já publicado do catálogo, com CTA direcionando audiência para ele.
3. **Trava Anti-Duplicidade Semântica (≥ 75%):** Bloquear temas cuja similaridade de cosseno (via embeddings em Node.js) contra `youtube_videos_catalog` ou `pautas_v2` do criador seja `>= 0.75`.
4. **Respeito ao DNA & Linhas Vermelhas:** Toda geração e revisão deve respeitar `condominos.perfil_editorial` enriquecido pelas notas do Obsidian (`editorial-vault/`).
5. **PROIBIÇÃO ESTRITA DE THUMBNAIL PARA O CRIADOR:** Nenhuma Skill, API ou tela voltada ao criador pode gerar, sugerir ou exibir design, texto ou conceito de thumbnail (responsabilidade exclusiva da Gestão em `/otimizador-youtube`).
6. **Fluxo de Status & Via Rápida (Adesão Fluida):**
   - **Ciclo Mensal (`editorial_cycles`):** `draft` (IA gerou) → `in_review` (Produção revisa) → `published_to_creator` (liberado ao criador) → `completed` (ciclo concluído).
   - **Pautas (`pautas_v2`):**
     - *Padrão Produção:* `ai_draft` → `approved` (liberada ao criador) → `recorded`.
     - *Ideia Original / Edição do Criador (Pitch Autoral):* `creator_review` → passa pelo Copiloto (Skill 2):
       - **Via Rápida:** Se não violar linhas vermelhas e tiver similaridade `< 0.75`, vai direto para `approved` (liberada para gravar imediatamente, notificando a Produção para ciência).
       - **Via de Ajuste:** Se houver conflito `>= 0.75` ou risco de linha vermelha, vai para `production_review` aguardando validação humana.
7. **Ponte 1-Clique para Pós-Produção:** Ao marcar uma pauta como gravada (`recorded`), um botão de 1 clique cria automaticamente a demanda em `demandas_edicao` (`/gestao-editores`) com status inicial `BRUTOS_DISPONIVEIS` e grava `demanda_edicao_id` na `pautas_v2`.

---

## 3. ESTRUTURA DO COFRE OBSIDIAN (`editorial-vault/`) & DEPLOY HOSTINGER
Criar na raiz do projeto a estrutura de contexto editorial (lida pelo backend com cache em memória e fallback seguro para `condominos.perfil_editorial`):
- `editorial-vault/00-Entrada/`
- `editorial-vault/01-Criadores/` (1 `.md` por criador com frontmatter YAML: `type: creator_dna`, `condomino_id`, `pilares`, `linhas_vermelhas`)
- `editorial-vault/02-Reunioes-e-Tendencias/` (atas/tendências ligadas via `criadores: ["[[slug]]"]`)
- `editorial-vault/03-Skills/` (`skill-1-metricas-dedup.md`, `skill-2-curadoria-triagem.md`, `skill-3-roteiro-crossref.md`) — importar e renomear os arquivos já preparados em `../updates/Nova gestao de pauta/editorial-vault/03-Skills/` (`editorial-vault-03-Skills-skill-*.md`).
- `editorial-vault/99-Templates/` (modelos para DNA do criador e notas de reunião)
- **Empacotamento Hostinger:** Atualizar `pack-source.js` e `build-deploy.js` para copiar `editorial-vault/` para o pacote `egregora-deploy.zip`, **excluindo** a subpasta `.obsidian/` (configurações locais do aplicativo Obsidian).

---

## 4. BANCO DE DADOS (MYSQL 8 — NÃO DESTRUTIVO)
Preservar `pautas_sugeridas` e `roteiros_criador` intactas como legado somente leitura.
Adicionar em `database/mysql_schema.sql` com `CREATE TABLE IF NOT EXISTS` (garantindo criação automática e idempotente via `ensureMysqlSchema()` em `src/lib/db.ts` sem apagar dados existentes):
1. `youtube_videos_catalog`: `id` (`CHAR(36)` PK), `condomino_id` (`CHAR(36)` FK → `condominos.id`), `youtube_video_id` (`VARCHAR(64)`), `title`, `description` (`TEXT`), `published_at` (`DATETIME(3)`), `duration_seconds` (`INT`), `is_short` (`TINYINT(1)`), `views` (`BIGINT`), `likes` (`BIGINT`), `comments` (`BIGINT`), `embedding_json` (`LONGTEXT`), `synced_at` (`DATETIME(3)`), `UNIQUE KEY uq_yt_catalog_condomino_video (condomino_id, youtube_video_id)`.
2. `agent_runs`: `id` (`CHAR(36)` PK), `agent_name`, `condomino_id` (`CHAR(36)` nullable), `editorial_cycle_id` (`CHAR(36)` nullable), `model`, `prompt_tokens` (`INT`), `completion_tokens` (`INT`), `estimated_cost_usd` (`DOUBLE`), `latency_ms` (`INT`), `status` (`running|success|error`), `error_message` (`TEXT`), `input_summary` (`TEXT`), `output_json` (`LONGTEXT`), `created_at` (`DATETIME(3)`), índices por `(agent_name, created_at)` e `(condomino_id, created_at)`.
3. `editorial_cycles`: `id` (`CHAR(36)` PK), `condomino_id` (`CHAR(36)` FK → `condominos.id`), `competencia` (`VARCHAR(7)` `YYYY-MM`), `status` (`draft|in_review|published_to_creator|completed`), `created_by`, `approved_by`, `created_at`, `updated_at`, `UNIQUE KEY uq_editorial_cycle_condomino_comp (condomino_id, competencia)`.
4. `pautas_v2`: `id` (`CHAR(36)` PK), `cycle_id` (`CHAR(36)` FK → `editorial_cycles.id` `ON DELETE CASCADE`), `condomino_id` (`CHAR(36)` FK → `condominos.id` `ON DELETE CASCADE`), `formato` (`long_4_month|short_12_month`), `semana` (`TINYINT` 1..4), `titulo` (`VARCHAR(500)`), `titulos_alternativos_json` (`JSON`), `sinopse` (`TEXT`), `gancho_inicial` (`TEXT`), `justificativa_viral` (`TEXT`), `referenced_youtube_video_id` (`VARCHAR(64)`), `similarity_score` (`DOUBLE`), `embedding_json` (`LONGTEXT` — obrigatório para evitar recálculo de embeddings no `dedup.ts`), `status` (`ai_draft|creator_review|production_review|approved|recorded|archived`), `copilot_feedback_json` (`JSON`), `roteiro_markdown` (`LONGTEXT`), `teleprompter_text` (`LONGTEXT`), `demanda_edicao_id` (`CHAR(36)` FK → `demandas_edicao.id` `ON DELETE SET NULL`), `created_at`, `updated_at`, índices por `(cycle_id, formato, semana)` e `(condomino_id, status)`.

---

## 5. CAMADA DE ORQUESTRAÇÃO (`src/lib/agents/`)
Implementar:
- `src/lib/agents/schemas.ts`: contratos `zod` estritos para `CreatorDnaSchema`, `Skill1InputSchema`/`Skill1OutputSchema`, `Skill2GenerateGridInputSchema`/`Skill2GenerateGridOutputSchema` (exatamente 4 longos + 12 shorts), `Skill2ReviewPitchInputSchema`/`Skill2ReviewPitchOutputSchema` (modo Copiloto) e `Skill3InputSchema`/`Skill3OutputSchema` (4 blocos para longos; `<= 60s` + vídeo referenciado obrigatório para Shorts).
- `src/lib/agents/vault-loader.ts`: lê `editorial-vault/` (Skills `.md`, DNA do criador e notas conectadas via frontmatter/`[[wikilinks]]`), com cache em memória (invalidável) e merge seguro com `condominos.perfil_editorial`.
- `src/lib/agents/dedup.ts`: gera embeddings via `gemini-embedding-001`, calcula similaridade de cosseno em memória Node.js contra `youtube_videos_catalog.embedding_json` e `pautas_v2.embedding_json` do criador, sinalizando qualquer conflito `>= 0.75` (retornando o maior score e o item mais semelhante).
- `src/lib/agents/gemini-orchestrator.ts`:
  - Lê nomes de modelos de `portal_configs` / env (`GEMINI_MODEL_PRO`, `GEMINI_MODEL_FLASH`, `GEMINI_MODEL_FALLBACK`, `GEMINI_MODEL_EMBEDDING`) e suporta rotação automática para `GEMINI_API_KEY_FALLBACK` em caso de `429`/`401`/`503`.
  - Executa Gemini com retry/backoff curto em `429`/`503` e fallback automático em cascata (`pro` → `flash` → `flash-lite`) também cobrindo `404` (modelo atualizado/descontinuado).
  - Valida o JSON com `.safeParse()` do `zod` (com 1 retry de autocorreção enviando os erros do schema antes do fallback de modelo).
  - Grava telemetria completa na tabela `agent_runs` (tokens, latência, custo estimado e erro quando houver).
  - Aplica sanitização/guardrail bloqueando menções a thumbnail em outputs destinados ao criador.
- `src/lib/agents/skills/`:
  - `skill1-metrics-dedup.ts`: estende `src/lib/services/youtube.ts` para buscar os itens da playlist (`playlistItems`) **e** enriquecer em lotes de até 50 IDs via `youtube/v3/videos?part=snippet,contentDetails,statistics` (preenchendo `duration_seconds` a partir de ISO 8601, `is_short`, `views`, `likes`, `comments`), gera/atualiza embeddings faltantes no `youtube_videos_catalog`, executa `dedup.ts` e seleciona `videosAlvoParaShorts`.
  - `skill2-curadoria-triagem.ts`: gera grade mensal (4 Longos + 12 Shorts) e executa o **Copiloto de Ideia Original/Viral** (sugerindo 3 variações de título — SEO Semântico, Hype/Curiosidade, Busca Direta —, justificativa viral, gancho e aplicando a lógica da Via Rápida).
  - `skill3-roteiro-crossref.ts`: gera roteiro completo (4 blocos para Longos; `< 60s` com CTA cruzado para Shorts) + texto de teleprompter + exportação `.md`, `.txt` e `.docx` (reaproveitando o gerador OpenXML/PizZip de `src/lib/services/roteiros-ia.ts`).

---

## 6. EXECUÇÃO ASSÍNCRONA & CONTRATO DE ROTAS API (COMPATÍVEL COM HOSTINGER PASSENGER)
- Nunca processar múltiplos criadores em uma única requisição HTTP síncrona (evitar timeout do Passenger).
- **Autenticação de Cron Externo vs `src/proxy.ts`:** `src/proxy.ts` exige cookie `egregora_session` ou `Authorization: Bearer <token >= 32 chars>` em `/api/admin/*`. Portanto, `/api/admin/cron/pautas-v2` deve aceitar `Authorization: Bearer <WEBHOOK_SECRET>` (passando naturalmente pelo `proxy.ts`) e validar com `verifyWebhookSecret()` (`src/lib/webhook-auth.ts`) ou sessão admin.

### Endpoints Administrativos (`/api/admin/pautas-v2/*` e cron)
- `GET /api/admin/pautas-v2/cycles?competencia=YYYY-MM&condominoId=...` — lista ciclos, resumo das 16 pautas (4+12), pendências em `production_review` e status de sincronização do catálogo.
- `GET /api/admin/pautas-v2/agent-runs?limit=50&condominoId=...` — retorna telemetria consolidada (total de execuções, tokens, custo estimado em USD e últimas execuções).
- `POST /api/admin/pautas-v2/sync-catalog` — sincroniza `youtube_videos_catalog` + embeddings faltantes para **1 criador** por chamada.
- `POST /api/admin/pautas-v2/generate-cycle` — gera ciclo mensal (Skill 1 + Skill 2) para **1 criador** por chamada, retornando progresso/status.
- `PATCH /api/admin/pautas-v2/[pautaId]` — permite à Produção editar campos, aprovar (`approved`), devolver/arquivar ou solicitar ajuste em pautas `ai_draft` / `production_review`.
- `POST /api/admin/pautas-v2/cycles/[cycleId]/publish` — aprovação humana da Produção liberando o ciclo (`published_to_creator`) e pautas aprovadas ao criador (com notificação por e-mail opcional).
- `POST /api/admin/cron/pautas-v2` — protegido por `Authorization: Bearer <WEBHOOK_SECRET>` (ou sessão admin), processa no máximo **1 criador pendente por disparo** (lote controlado compatível com timeout do Passenger) para execução via cron externo.

### Endpoints do Criador (`/api/condominos/[id]/pautas-v2/*`)
- `GET /api/condominos/[id]/pautas-v2?competencia=YYYY-MM` — lista o ciclo publicado e pautas do criador (separadas em Longos e Shorts), sempre sem campos de thumbnail.
- `POST /api/condominos/[id]/pautas-v2/pitch` — criador envia ideia original ou edita pauta → roda Copiloto Skill 2 + `dedup.ts` → aplica **Via Rápida** (`approved`, notificando Produção) ou `production_review`.
- `POST /api/condominos/[id]/pautas-v2/[pautaId]/roteiro` — dispara Skill 3 e persiste `roteiro_markdown` e `teleprompter_text`.
- `GET /api/condominos/[id]/pautas-v2/[pautaId]/export?format=md|txt|docx` — exporta o roteiro formatado para download.
- `POST /api/condominos/[id]/pautas-v2/[pautaId]/enviar-edicao` — marca a pauta como `recorded`, cria automaticamente o card em `demandas_edicao` (`status = 'BRUTOS_DISPONIVEIS'`) e grava `demanda_edicao_id`.

---

## 7. INTERFACES (APP ROUTER)
1. **Painel Admin/Produção:** nova aba/página para gerenciar ciclos mensais (`4 Longos + 12 Shorts`), revisar pautas (`ai_draft` / `production_review`), aprovar liberação para o criador, sincronizar catálogo YouTube (1 criador por clique) e visualizar resumo de `agent_runs` (tokens e custo USD).
2. **Estúdio Simplificado do Criador (integrado em `/creator`, preservando acesso legado ao Laboratório v1 se houver roteiros antigos):**
   - Visual limpo e sem atrito, com abas/seções separadas: **Vídeos Longos (4/mês)** e **Shorts Inéditos (12/mês)**.
   - Botão **"Nova Ideia Original"** com feedback instantâneo do Copiloto IA (3 ângulos virais + checagem anti-duplicidade + Via Rápida).
   - Leitor de roteiro com modo **Teleprompter**, exportação (`.md`, `.txt`, `.docx`) e **zero campos de thumbnail**.
   - Botão de **1 clique "Enviar para Edição"** conectado a `/gestao-editores`.

---

## 8. ORDEM DE EXECUÇÃO RECOMENDADA
Execute passo a passo, validando o typecheck/build (`npx tsc --noEmit` / `npm run build`) ao final de cada etapa:
1. Instalar `zod` em `package.json`, criar `editorial-vault/` (importando/renomeando as 3 Skills de `../updates/Nova gestao de pauta/editorial-vault/03-Skills/`), atualizar `pack-source.js`/`build-deploy.js` e atualizar `database/mysql_schema.sql` + `src/lib/db.ts`.
2. Implementar `src/lib/agents/schemas.ts`, `vault-loader.ts`, `dedup.ts` e `gemini-orchestrator.ts`.
3. Estender `src/lib/services/youtube.ts` (enriquecimento `videos?part=snippet,contentDetails,statistics`) e implementar `skill1-metrics-dedup.ts`, `skill2-curadoria-triagem.ts` e `skill3-roteiro-crossref.ts`.
4. Criar todos os Route Handlers em `src/app/api/admin/pautas-v2/*`, `src/app/api/admin/cron/pautas-v2` e `src/app/api/condominos/[id]/pautas-v2/*`.
5. Construir as interfaces Admin/Produção e Estúdio Simplificado do Criador, validar `npm run build` e gerar novo pacote `npm run pack:source`.
