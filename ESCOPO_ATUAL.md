# Escopo Atual e Funcionalidades em Produção — Portal Egrégora

**Produto:** Portal Egrégora CMS (*Condominium Management System*) — **Cosmo Alma TV LTDA**  
**Produção:** `https://portal.cosmoalmatv.com.br`  
**Repositório:** `https://github.com/articopy/portal-egregora-cosmo`  
**Data de Referência:** Dezembro de 2026 (Baseline Pós-Fase 6 — Fases 1 a 6 Concluídas)

---

## 1. Visão Geral do Sistema

O **Portal Egrégora** é o sistema operacional completo do condomínio audiovisual da **Cosmo Alma TV**. Ele unifica em uma única aplicação web:

- **Governança de Condôminos:** onboarding com convites seguros, geração de contrato V3, assinatura eletrônica (Assinafy), controle de vigência (6 meses) e trava de adimplência/assiduidade.
- **Gestão Financeira & Split 70/30:** cobrança recorrente (Asaas v3), conciliação bancária, DRE gerencial, fechamento mensal (30% reserva ADM / 70% fundo de partilha) e prestação de contas em PDF para os sócios.
- **Linha de Produção Audiovisual Ponta a Ponta:** planejamento mensal de pautas (**4 Vídeos Longos + 12 Shorts/mês**), estúdio do criador com roteiros assistidos por IA, esteira de pós-produção com editores e embalagem SEO/GEO + thumbnails 16:9.
- **Capacitação (LMS) & Performance Real:** Academia Cosmo integrada à Evolução Cósmica (métricas públicas + YouTube Analytics OAuth 2.0).
- **Orquestração Multi-Agentes de IA (Skills 1 a 6):** camada unificada em TypeScript conectada ao Cofre Obsidian (`editorial-vault/`), Google Gemini AI Studio e telemetria auditável no MySQL 8.

### Números Técnicos Atuais
| Dimensão | Estado Atual |
| :--- | :--- |
| **Stack Principal** | Next.js `16.5.0` (App Router, Webpack, `src/proxy.ts`), React 19, TypeScript, Tailwind CSS 4 |
| **Banco de Dados** | MySQL 8 na Hostinger (`mysql2/promise`), **31 tabelas** (`database/mysql_schema.sql`) |
| **APIs Backend** | **89 Route Handlers** (`src/app/api/**/route.ts`) |
| **Agentes & Ferramentas IA** | **6 Skills ativas** + **8 DNAs de criadores** (`editorial-vault/`) + **Núcleo Determinístico YouTube PT-BR** (`src/lib/youtube-tools/`) |
| **Hospedagem & Deploy** | Hostinger Node.js 22 (Phusion Passenger), empacotado via `npm run pack:source` |
| **Design System** | Stitch Light-First (`#F8F9FC` / `#FFFFFF` / Azul Safira `#0035B9`) + CTAs Ouro Cosmo (`#E2B042`) + Modo Escuro (`#11131B`) |

---

## 2. Perfis de Acesso e Governança

| Perfil | Autenticação | Acesso |
| :--- | :--- | :--- |
| **Público (com Convite)** | Token único (`convites_onboarding`) + Cloudflare Turnstile | Formulário de inscrição (`/onboarding`), geração da minuta V3 e link de assinatura Assinafy. |
| **Criador (`creator`)** | Magic Link por e-mail SMTP (`/login?mode=creator`) | Menu enxuto com **Área do Criador** (`/creator/gerais`, `/creator/cosmica`, `/creator/roteiros`) e **Academia Cosmo** (`/treinamentos`). |
| **Gestão (`admin` / `producao`)** | E-mail + senha com hash `scrypt` (`/login`) | Acesso completo à navegação unificada (`PortalSidebar`), operações financeiras, contratos, pautas, editores, otimizador, loja e Central de IA. |

**Regra de Governança Editorial:** funcionalidades de criação/sugestão de **thumbnails e embalagem SEO/GEO** são restritas à Gestão (`/otimizador-youtube` / Skill 4). Todos os fluxos voltados ao criador (`forCreator: true`) aplicam sanitização automática contra sugestões de capa.

---

## 3. Mapa de Navegação Unificada (`PortalSidebar`)

Todas as telas administrativas compartilham a mesma barra lateral responsiva (`src/components/PortalSidebar.tsx`) com ícones **Material Symbols** e agrupamento por áreas da esteira:

```text
[ ⊞ Dashboard ]  (/admin)

① GESTÃO
 ├─ Gerenciador de Convites   (/convites)
 ├─ Onboarding Público        (/onboarding)
 ├─ Controle Financeiro       (/financeiro)  [badge de pendências Asaas]
 ├─ Academia Cosmo            (/treinamentos)
 └─ Insights do Canal         (/gestao/insights)

② LINHA DE PRODUÇÃO
 ├─ Gestão de Pautas          (/gestao-pautas)
 ├─ Área do Criador           (/creator)
 ├─ Gestão de Editores        (/gestao-editores)
 └─ Otimizador YouTube        (/otimizador-youtube)

③ MONETIZAÇÃO
 └─ Gestão da Loja            (/gestao-loja)  [POD]

⚡ AUTOMAÇÕES & IA
 └─ Central de IA e Briefing Executivo dos Sócios  (/gestao-pautas?tab=agentes)
```

---

## 4. Funcionalidades Atuais por Módulo

### 0. Dashboard Principal (`/admin`)
Organizado com *progressive disclosure* em duas abas:
- **Aba `Operação & Financeiro`:**
  - **KPIs de Auditoria:** Receita Bruta AdSense, Fundo de Caixa (30%), Repasse Condôminos (70%) e Cota por Condômino Ativo.
  - **Saúde do Canal Principal (Cosmo Alma TV):** inscritos, visualizações e vídeos em tempo real via YouTube Data API v3 + barras de progresso de monetização YPP (500/1.000 inscritos e horas públicas).
  - **Gráficos Gerenciais:** histórico AdSense (6 meses) e investimento em Tráfego Pago integrado ao módulo financeiro.
  - **Painel `Condôminos Registrados`:** lista completa dos criadores com status operacional, entregas semanais, AdSense bruto, ações rápidas (pagamento, atraso, associação de playlist YouTube, exclusão) e **Coluna de Vigência Contratual (6 meses — Cláusula 13ª)** sincronizada com o **Assinafy** (cache de 10 min), exibindo contagem regressiva em dias, selo `Assinafy ✓`, data de vencimento e alertas no cabeçalho para contratos vencidos ou vencendo em até 30 dias.
- **Aba `Sistema & APIs`:**
  - Disparo manual da auditoria semanal de assiduidade YouTube (CRON).
  - Hub de testes/homologação de conexões (**Assinafy**, **Asaas** e **YouTube API**).
  - Gatilho de **Fechamento Financeiro Mensal (70/30)**.
  - Registro cronológico de eventos (`system_logs`).

---

### ① Gestão

#### 1.1 Gerenciador de Convites (`/convites`)
- Emissão de links seguros com token exclusivo, restrição opcional por e-mail/nome e prazo de validade configurável.
- Cópia rápida de link, visualização de status (`ATIVO`, `UTILIZADO`, `EXPIRADO`) e revogação individual.

#### 1.2 Onboarding Público (`/onboarding`)
- Validação automática do token de convite + proteção anti-bot **Cloudflare Turnstile**.
- Fluxo explicado em 3 passos (Cadastro → Assinatura Assinafy → Ativação Asaas).
- Coleta de dados civis/fiscais (PF/CPF ou PJ/CNPJ com consulta de CEP via ViaCEP), chave PIX, nome do canal/playlist e dados de faturamento.
- Geração dinâmica do contrato `.docx` (`Contrato/CONTRATO_COSMO_ALMA_TV_V3.docx` via `docxtemplater` + `pizzip`), download autenticado por token HMAC e disparo automático para assinatura eletrônica via **Assinafy v1**.

#### 1.3 Controle Financeiro e Conciliação (`/financeiro`)
- **4 KPIs fixos no topo:** Saldo Real em Conta (API Asaas) com indicador de conciliação (`100% Conciliado` vs. divergência), Entradas do Mês (Cotas + AdSense), Saídas do Mês e Resultado do Mês + Acumulado Histórico.
- **3 Abas de Trabalho:**
  1. **`Conciliação & Extrato`:** fila de movimentações Asaas pendentes de aprovação (com ajuste de categoria, *Aprovar* e *Rejeitar*) + histórico paginado de lançamentos do mês.
  2. **`DRE & Adimplência`:** gráfico donut de despesas por categoria, termômetro de taxa de adimplência de cotas e DRE gerencial sintético do período.
  3. **`Lançamento Manual`:** cadastro de entradas/saídas avulsas e modal de gestão do plano de categorias (`categorias_financeiras`).
- **Ferramentas Executivas:** Sincronização com Asaas, Auditoria/Remoção de Duplicidades, Migração de Condôminos para conta Asaas PJ, Exportação CSV e modal **Apresentação aos Sócios (PDF/Impressão)** com parecer da diretoria.

#### 1.4 Academia Cosmo — LMS (`/treinamentos`)
- Catálogo estilo streaming com banner de destaque, barra de progresso individual e módulos obrigatórios/recomendados.
- Player integrado **YouTube / Vimeo** com auto-detecção de duração/metadados (`/api/treinamentos/video-info`), capas do Google Drive liberadas via CSP, materiais anexos protegidos fora da pasta `public/` (`/api/treinamentos/arquivos/[filename]`), controle de conclusão por criador e fórum de dúvidas com respostas da gestão e disparo de notificações por e-mail.
- Visão administrativa de gestão de módulos/aulas, auditoria de progresso por criador e lembretes individuais ou por módulo.

#### 1.5 Insights do Canal — Ambiente da Gestão (`/gestao/insights` & `/gestao/insights/[id]`)
- **Painel Macro da Grade (`/gestao/insights`):** leitura 100% em cache MySQL (zero chamadas ao YouTube ao abrir), seletor de janela (`30d` / `90d` / `180d`), botão `Sincronizar` otimizado (sem gasto de embeddings) e **3 cards KPI clicáveis como filtro** (*Saúde da Grade*, *Alerta de Roteiro* e *Fila da Produção*).
- **Aba `Visão por Playlist`:** tabela comparativa com semáforo automático (`OK` / `Atenção` / `Crítico`), pontuação do Checklist Cósmico (`X / 5`), Retenção Média, Watch Time e Views com deltas `▲/▼` contra o período anterior (`youtube_playlist_period_snapshots`).
- **Aba `Fila de Ações da Produção`:** motor determinístico (custo zero de IA) que compara cada vídeo à média da própria playlist e classifica alertas com guia explicativo clicável: **`Embalagem`** (retenção alta + views baixas → Teste A/B capa/título), **`Potencial Shorts`** (longos no Top 25% de retenção), **`Gancho / Roteiro`** (queda nos 30s iniciais ou ritmo) e **`Conversão`** (views altas + baixa taxa de novos inscritos), com atalhos diretos para `/otimizador-youtube`, `/gestao-pautas` e `/gestao-editores`.
- **Drill-Down do Programa (`/gestao/insights/[id]`):**
  - **Aba `Visão Espelho do Criador`:** reutiliza sem duplicação os 3 componentes extraídos de `/creator/cosmica` (`PlaylistPerformanceCard`, `CosmicChecklistCard`, `CosmicGuidelinesCard`) em modo leitura + botão sob demanda para atualizar diretrizes com IA.
  - **Aba `Ações da Gestão & Log`:** diretrizes operacionais filtradas para a playlist + formulário rápido e linha do tempo de intervenções (`gestao_intervencoes_log`) com captura automática de `metrica_baseline` e comparativo **Antes × Atual**.

---

### ② Linha de Produção

#### 2.1 Gestão de Pautas V2 (`/gestao-pautas`)
- **Aba `Calendário & Grade`:**
  - Seletor compacto de competência (`YYYY-MM`) + faixa mensal indicando meses já gerados vs. a gerar.
  - Sincronização do catálogo YouTube por criador (`Sync YT` com geração de embeddings `gemini-embedding-001` em cache).
  - Geração em lote da grade mensal **4 Vídeos Longos + 12 Shorts inéditos** (Skills 1 + 2) com trava **anti-duplicidade semântica (≥ 75% de similaridade)** e selos claros (`🟢 Inédito`, `🟡 Atenção`, `🔴 Repetição`).
  - **3 modos de visualização:**
    - **Calendário Mensal (4×4):** Semanas 1 a 4 com slots para 1 Longo + 3 Shorts por semana e criação manual de slots vazios.
    - **Kanban Drag-and-Drop (4 colunas):** `Rascunho IA` → `Revisão Produção` → `Liberada p/ Criador` → `Gravada / Edição` (com status ao vivo da pós-produção).
    - **Lista Detalhada:** filtros por formato, semana e revisão, com edição inline de título, sinopse e gancho.
  - **Termômetro & Laboratório de Ganchos (21 Fórmulas PT-BR):** score heurístico em tempo real (`0–100`) sobre 5 propriedades (`Especificidade`, `Endereçamento`, `Tensão/Valor`, `Curiosidade`, `Brevidade`) + geração de **5 variações ranqueadas** (`POST /api/admin/pautas-v2/[pautaId]/hook-variants`) com aplicação em 1 clique.
  - **Radar de Outliers (`📡 Radar de Outliers`):** monitoramento de até 5 canais públicos de referência por criador (ou lista compartilhada) via YouTube Data API v3 com cache de 24h (`youtube_outlier_cache`), ranqueamento por **múltiplo sobre a mediana do próprio canal** (`≥ 4` vídeos), adaptação autoral ao DNA via IA (`POST /api/admin/pautas-v2/outliers`) e envio direto para o Calendário Mensal respeitando a trava anti-duplicidade `≥ 75%`.
  - **Envio ao Criador (E-mail + WhatsApp):** modal dedicado que publica o ciclo, garante acesso do criador em `auth_users`, dispara **E-mail HTML executivo** via SMTP Hostinger (com opção de envio de teste) e gera mensagem enxuta pronta para **WhatsApp (`wa.me`)**.
- **Aba `Telemetria IA`:** resumo e histórico completo de `agent_runs` (agente, criador, modelo, tokens de entrada/saída, latência, custo estimado em USD e status).

#### 2.2 Área do Criador (`/creator`)
- **`/creator/gerais`:** status contratual e operacional, QR Code PIX (Asaas) quando pendente, auditoria semanal de vídeos, extrato proporcional do split 70/30 e acesso rápido à Academia Cosmo.
- **`/creator/cosmica` (Evolução Cósmica + Mentor IA):**
  - Métricas da playlist individual do criador (views, vídeos, média por episódio, curtidas, comentários e episódio Top 1).
  - **Checklist de Evolução Cósmica (Bloco 6.3):** diagnóstico automático alimentado por métricas privadas do **YouTube Analytics OAuth 2.0** (Watch Time, Retenção Média, Retenção aos 30s e Novos Inscritos) ou fallback inteligente pelo catálogo público.
  - **2 Pilares do Criador** (Retenção nos primeiros 15s / Framework 3A + Estratégia de Shorts magnéticos).
  - **Mentor Academia Cosmo (Skill 6):** cruza o diagnóstico do canal com as aulas não concluídas e recomenda até **3 aulas prioritárias** com justificativa personalizada.
- **`/creator/roteiros` (Estúdio de Pautas V2 & Calendário Editorial — `EstudioPautasV2.tsx`):**
  - Navegação da Área do Criador no **topo horizontal** (100% da largura livre para pautas e roteiros).
  - **Calendário Editorial — Competências** (faixa horizontal de 6 meses com contagem de Longos/Shorts e status por mês) + **3 visualizações:** `📅 Calendário (4 Semanas)` (1 Longo + 3 Shorts por semana), `🗂️ Meu Kanban` (3 colunas com progresso 1/5→5/5 da pós-produção) e `📋 Lista Detalhada`.
  - **Copiloto de Ideia Original (Via Rápida):** criador sugere temas próprios; a Skill 2 avalia aderência ao DNA e anti-duplicidade e aprova automaticamente se inédito (`< 75%`) e sem violação de linhas vermelhas.
  - **Termômetro & Laboratório de Ganchos (21 Fórmulas PT-BR):** exibe a nota heurística (`0–100`) do gancho em cada pauta e permite gerar **5 variações na voz autoral do criador** (`/api/condominos/[id]/pautas-v2/[pautaId]/hook-variants`, 100% sanitizado com `forCreator: true` e zero menções a thumbnail).
  - **Gerador de Roteiro (Skill 3):** roteiros longos em 4 blocos ou Shorts inéditos (`< 60s` com CTA para vídeo longo existente), modo **Teleprompter**, exportação `.md` / `.txt` / `.docx` e botão **1 clique "Enviar p/ Edição"** (cria demanda em `demandas_edicao`, move a pauta para `Gravada` e registra automaticamente na fila do `/otimizador-youtube`).

#### 2.3 Gestão de Editores & Pós-Produção (`/gestao-editores`)
- **Cadastro de Editores — CRUD Completo (`editores`):** criação, busca/filtro por status, edição, ativação/inativação em 1 clique, cópia de PIX, exclusão segura (com proteção para histórico de fechamentos pagos), contadores de demandas em aberto/entregues e sinalização **`🛡️ Não necessita contrato • Não remunerado` (`isento_contrato`)** para gestores/sócios e voluntários (zera valor para `R$ 0,00`, torna PIX opcional e dispensa liquidação financeira mantendo controle de produtividade).
- **Esteira de Demandas (`demandas_edicao`):** 5 status (`BRUTOS_DISPONIVEIS` → `EM_EDICAO` → `AJUSTES_REVISAO` → `PRONTO_PUBLICACAO` → `PUBLICADO`), atribuição/troca rápida de editor direto no card, checklists de transcrição e aprovação do criador, vínculo direto com `pautas_v2`, notificação por e-mail/WhatsApp e botão **1 clique `⚡ Otimizador YT / Embalar no Otimizador`** que abre o vídeo já pré-carregado no `/otimizador-youtube`.
- **Pastas do Drive dos Criadores:** gerenciamento centralizado dos links de Google Drive de cada condômino.
- **Fechamento Financeiro de Editores:** cálculo automático de vídeos entregues no mês, envio de extrato por e-mail e liquidação PIX integrada a `transacoes_financeiras`.

#### 2.4 Otimizador YouTube SEO/GEO & Thumbnails (`/otimizador-youtube`)
- **Uso Exclusivo Gestão:** combinação do DNA Editorial do criador + `src/app/otimizador-youtube/cerebro_seo_geo.md` + upload/cola de **Release ou Transcrição (`.TXT`, `.SRT` ou `.VTT`)** + links promocionais + leitura segura anti-SSRF de URLs de referência/NotebookLM. *(Descript descartado do fluxo operacional).*
- **Integração Direta Edição & Pautas V2 (Skill 4):** painel `📥 0. Fila da Edição & Pautas V2` que puxa automaticamente pautas enviadas para edição, vídeos finalizados (`PRONTO_PUBLICACAO`) e demandas avulsas da Gestão de Editores (com filtros rápidos e atalho para o Drive), gerando em 1 clique todos os **7 outputs** (`Títulos`, `Descrição GEO`, `Tags`, `Thumbnail & Prompts`, `YouTube Shopping`, `1º Comentário` e `⏱️ Capítulos`) + texto de capa automático e exportação unificada em `.TXT`.
- **Auditoria em Tempo Real Título × Capa & Teste das 3 Buscas (SEO/GEO):**
  - Na aba `🏷️ Títulos` e no campo `Thumbnail title` do Nano Banana: lint determinístico instantâneo (zero tokens) exibindo preview de corte mobile (`40 chars`), limite desktop (`60/70 chars`), contagem de palavras na capa (ideal 2–4) e alerta vermelho de palavras repetidas entre Título e Capa.
  - Na aba `📝 Descrição`: **Teste das 3 Buscas Reais**, auditando se os termos pesquisados aparecem no Título e nas 2 primeiras linhas da Descrição (âncora GEO).
- **Gerador e Validador Oficial de Capítulos (`⏱️ Capítulos` + `/api/admin/otimizador/chapters`):** detecta fronteiras reais em arquivos `.SRT`/`.VTT` (ou estrutura estimada em `.TXT`/roteiro), retitula cada bloco na voz do criador, valida em tempo real as 3 regras obrigatórias do YouTube (`00:00`, mínimo de 3 capítulos, intervalo `≥ 10s`), permite inserção em 1 clique na Descrição e inclui o bloco no pacote `.TXT`.
- **Estúdio Nano Banana (Thumbnails 16:9):** geração multimodal de 3 variações de imagem com **compositor HD (1280×720)** aplicando co-branding ajustável das duas marcas (chancela **Cosmo Alma TV** + selo do **Criador**).

---

### ③ Monetização

#### 3.1 Gestão da Loja POD (`/gestao-loja`)
- Simulador e projeção financeira de 12 meses para loja oficial *Print-on-Demand* (**WooCommerce + API Dimona**: camisetas, canecas, ecobags).
- Premissas editáveis (crescimento mensal, verba de tráfego, taxas de gateway, custos fixos e margens por SKU), gráfico SVG de fluxo de caixa acumulado, projeção de contribuição para o Fundo de Partilha 70% e exportação CSV.

---

### ⚡ Automações & IA

#### 4.1 Central de IA e Briefing Executivo dos Sócios (`/gestao-pautas?tab=agentes`)
- **YouTube Analytics OAuth 2.0:** fluxo completo de conexão (`/api/admin/youtube/oauth/{start,callback,status,sync}`), armazenamento de tokens criptografados com **AES-256-GCM** no MySQL (`youtube_oauth_tokens`) e sincronização em lote de métricas privadas dos últimos 90 dias (`youtube_video_analytics`).
- **Agente Diretoria & Sócios (Skill 5):** painel com KPIs consolidados ao vivo (condôminos, pautas V2, fila de edição, saldo de caixa e custo IA 30d), geração sob demanda de **Briefings Executivos** com alertas críticos e plano de ação navegável, histórico dos últimos 15 briefings (`executive_briefings`) e disparo por e-mail SMTP para todos os sócios ativos (com opção de e-mail de teste).
- **Mapa das 6 Skills Ativas:** visão consolidada de todo o ecossistema de agentes conectados ao Cofre Obsidian.

---

## 5. Ecossistema de Agentes de IA (`src/lib/agents/` + `editorial-vault/`)

| Skill | Arquivo no Cofre Obsidian | Papel | Público |
| :--- | :--- | :--- | :--- |
| **Skill 1** | `skill-1-metricas-dedup.md` | Catálogo YouTube + Analytics OAuth + trava anti-duplicidade semântica (`≥ 75%`) + seleção de vídeos-alvo para Shorts. | Gestão |
| **Skill 2** | `skill-2-curadoria-triagem.md` | Grade mensal **4 Longos + 12 Shorts** baseada no DNA editorial + Copiloto **Via Rápida** de ideias originais. | Gestão / Criador |
| **Skill 3** | `skill-3-roteiro-crossref.md` | Roteiros completos (4 blocos para Longos; `< 60s` com CTA cruzado para Shorts) + Teleprompter + exportação. | Criador / Gestão |
| **Skill 4** | `skill-4-seo-geo-embalagem.md` | Embalagem pós-gravação (Títulos, Descrição GEO, Tags, Thumbnail/Nano Banana, Shopping e Comentário). | Exclusivo Gestão |
| **Skill 5** | `skill-5-diretoria-operacional.md` | Briefing Executivo periódico dos sócios cruzando adimplência, pautas, edição, caixa e custos de IA. | Exclusivo Gestão |
| **Skill 6** | `skill-6-academia-onboarding.md` | Mentor da Academia Cosmo: recomenda até 3 aulas pendentes com base na Evolução Cósmica do criador. | Criador |

**Infraestrutura do Orquestrador (`gemini-orchestrator.ts`):**
- Roteamento via **Google Gemini AI Studio** (`generativelanguage.googleapis.com`) com validação estrita `zod`, retry automático de autocorreção JSON, backoff para `429`/`503`, cadeia de fallback de modelos (`gemini-pro-latest`, `gemini-flash-latest`, `gemini-3.5-flash-lite`, `gemini-embedding-001`), suporte a chave secundária (`GEMINI_API_KEY_FALLBACK`), sanitização anti-thumbnail para criadores e log integral em `agent_runs`.

---

## 6. Integrações Externas & Webhooks

| Serviço | Finalidade | Endpoint / Segurança |
| :--- | :--- | :--- |
| **Asaas v3 (Produção)** | Clientes, assinaturas recorrentes, QR PIX, saldo, conciliação e migração PJ | Webhook `/api/webhooks/asaas` (fail-closed com `WEBHOOK_SECRET`, trava > 10 dias atraso) |
| **Assinafy v1** | Envio de minutas `.docx`, assinatura eletrônica e consulta de vigência (6m) | Webhook `/api/webhooks/assinafy` (fail-closed com `WEBHOOK_SECRET`, evento `document_ready`) |
| **YouTube Data API v3** | Estatísticas do canal, auditoria semanal de uploads e catálogo de playlists | `YOUTUBE_API_KEY` + `/api/admin/cron/youtube` |
| **YouTube Analytics API v2** | Watch Time, Retenção Média, Retenção 30s orgânica e Inscritos Ganhos | OAuth 2.0 (`/api/admin/youtube/oauth/*`), tokens cifrados **AES-256-GCM** |
| **Google Gemini AI Studio** | Orquestração das 6 Skills, embeddings anti-duplicidade, Laboratório de Ganchos, Capítulos e Nano Banana 16:9 | `PAUTAS_GEMINI_API_KEY` / `GEMINI_API_KEY` |
| **SMTP Hostinger** | Magic Links, boas-vindas, notificações de pautas, treinamentos e briefings | `smtp.hostinger.com:465` (leitura dinâmica de credenciais) |
| **Cloudflare Turnstile** | Proteção anti-bot no formulário público de onboarding | Validação server-side em `/api/condominos` |

---

## 7. Banco de Dados MySQL 8 (31 Tabelas) e Segurança

Definido em `database/mysql_schema.sql` (`InnoDB`, `utf8mb4_unicode_ci`):

- **Autenticação (3):** `auth_users`, `auth_sessions`, `auth_magic_links`
- **Core Condôminos & Governança (4):** `condominos`, `convites_onboarding`, `socios`, `portal_configs`
- **Assiduidade & Split (2):** `entregas_video`, `fechamentos_financeiros`
- **Financeiro & Caixa (2):** `transacoes_financeiras`, `categorias_financeiras`
- **Academia Cosmo LMS (4):** `treinamento_modulos`, `treinamento_aulas`, `treinamento_progresso`, `treinamento_comentarios`
- **Pós-Produção / Editores (3):** `editores`, `demandas_edicao`, `fechamentos_editores`
- **IA Editorial Legado v1 (2):** `pautas_sugeridas`, `roteiros_criador`
- **Orquestração de Agentes IA v2 & Outliers (5):** `youtube_videos_catalog`, `editorial_cycles`, `pautas_v2`, `agent_runs`, `youtube_outlier_cache`
- **YouTube OAuth, Insights Gestão & Diretoria (5):** `youtube_oauth_tokens`, `youtube_video_analytics`, `youtube_playlist_period_snapshots`, `gestao_intervencoes_log`, `executive_briefings`
- **Auditoria (1):** `system_logs`

### Controles de Segurança Ativos
- Cookies `HttpOnly; SameSite=Lax; Secure` (em produção), sessões salvas como hash SHA-256 e senhas com `scrypt`.
- Defesa em profundidade: `src/proxy.ts` + verificação explícita `requireAdmin`/`getAuthenticatedUser` em todos os Route Handlers + rate limiting em memória.
- Webhooks fail-closed com `WEBHOOK_SECRET`; proteção anti-SSRF (`src/lib/security.ts`) em leitura de URLs; uploads validados por extensão + *magic bytes* fora de `public/`; cabeçalhos CSP, HSTS e `Cache-Control: no-store` em `/api/*`.
- Zero dependências do Supabase em produção; `.env.*` e `editorial-vault/.obsidian/` excluídos do Git e do deploy.

---

## 8. Status das Fases e Próximos Passos Possíveis (Fase 7)

- **Fases 1 a 6:** **100% concluídas e em produção** (MVP, Financeiro/Asaas, Assiduidade YouTube, Academia/Editores/Loja/Otimizador, Migração 100% MySQL + Hardening, Arquitetura Multi-Agentes Skills 1–6 + YouTube OAuth 2.0 + Novo Design System + Vigência Assinafy).
- **Horizonte de Evolução (Fase 7 — Opcional):**
  1. Agendamento automático de Crons no hPanel (assiduidade semanal, sync Analytics, geração mensal dia 25, briefing semanal aos sócios).
  2. Automação de WhatsApp (disparo automático via API oficial/Evolution/Z-API).
  3. Editor web de Skills e DNA editorial direto no painel Admin.
  4. Publicação direta de metadados/thumbnails (Skill 4) em rascunhos no YouTube Studio.
  5. Integração real da Loja POD (WooCommerce + Dimona API) no fechamento mensal do Split 70/30.
  6. Fluxo automatizado de renovação/termo aditivo de contratos (Assinafy) a partir da contagem regressiva de 6 meses.
