# `PRD.md` — Documento de Requisitos do Produto (Portal Egrégora)

**Produto:** Portal Egrégora — Cosmo Alma TV LTDA (CMS — Condominium Management System)  
**Versão:** 2.0 (Baseline Consolidado em Produção + Visão da Arquitetura com Agentes de IA)  
**Última Atualização:** Dezembro de 2026  
**Produção:** `https://portal.cosmoalmatv.com.br`  
**Público-Alvo:** Diretoria/Gestores (`admin`), Equipe de Produção (`producao`) e Criadores Parceiros (`creator` / Condôminos).

---

## 1. Visão Geral e Objetivos de Negócio

O **Portal Egrégora** é o sistema operacional do condomínio audiovisual da **Cosmo Alma TV**. Ele integra, em uma única aplicação web, governança contratual, cobrança recorrente, prestação de contas do split AdSense 70/30, auditoria de assiduidade no YouTube, capacitação de criadores, esteira de pós-produção com editores e inteligência editorial assistida por IA.

### Metas e KPIs Centrais
1. **Inadimplência Zero:** Automação de assinaturas recorrentes (Asaas v3), cobrança via PIX/Boleto e suspensão automática via webhook após atraso contratual.
2. **Consistência Algorítmica & Watch Time (4.000h+):** Garantir cadência regular de vídeos por criador/playlist, alimentando retenção e descoberta no YouTube.
3. **Transparência Operacional (Split 70/30):** Painel auditável com retenção de 30% (custos operacionais, tráfego, IA, impostos) e partilha líquida de 70% entre os condôminos aptos.
4. **Escala Editorial com Qualidade (Foco da Próxima Fase — Agentes de IA):** Evoluir as ferramentas atuais de IA pontuais para uma arquitetura orquestrada de agentes especializados que aumentem a qualidade editorial, eliminem repetição de pautas e reduzam o esforço operacional da gestão e dos criadores.

---

## 2. Módulos Atualmente em Produção (Baseline v2.0)

### Módulo 1: Onboarding Cósmico, Convites & Contratos
- **Convites Seguros:** Geração de tokens de convite com validade (`convites_onboarding`) e proteção anti-bot via Cloudflare Turnstile.
- **Cadastro de Condômino:** Coleta de dados civis, fiscais (CPF/CNPJ), chave PIX, canal/playlist do YouTube e pasta no Google Drive.
- **Minuta Contratual Dinâmica:** Compilação automática do template `.docx` (`docxtemplater` + `pizzip`) com download autenticado por token HMAC (`src/lib/auth.ts`).
- **Assinatura Eletrônica:** Integração principal com **Assinafy v1** (`/api/condominos/[id]/assinar` e webhook `/api/webhooks/assinafy` escutando `document_ready`) + suporte legado a ZapSign.

### Módulo 2: Motor Financeiro, Caixa & Split 70/30 (Asaas v3)
- **Assinatura Recorrente Automática:** Após assinatura do contrato, cria cliente e assinatura recorrente no Asaas e disponibiliza QR Code PIX ao criador (`/api/condominos/[id]/pix-qr`).
- **Trava Contratual via Webhook (`/api/webhooks/asaas`):**
  - `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED` → mantém/ativa `ATIVO_ADIMPLENTE`.
  - `PAYMENT_OVERDUE` (> 10 dias de atraso) → aplica `SUSPENSO_INADIMPLENCIA`.
- **Gestão Financeira Completa (`/financeiro`):** Controle de entradas/saídas, categorias (`categorias_financeiras`), saldo Asaas em tempo real, sincronização de cobranças, deduplicação e fluxo de migração PJ.
- **Fechamento Mensal AdSense (`fechamentos_financeiros`):** Regra 30% Administração / 70% Fundo de Partilha dividido entre os condôminos elegíveis.

### Módulo 3: Monitor de Assiduidade & Evolução Cósmica (YouTube)
- **Auditoria Semanal (`/api/admin/cron/youtube`):** Consulta a YouTube Data API v3 por playlist do criador, registra em `entregas_video` e sinaliza quebra de ritmo (`BLOQUEADO_ASSIDUIDADE`).
- **Painel de Performance (`/api/condominos/[id]/performance`):** Métricas agregadas da playlist do criador (visualizações, curtidas, comentários, média por vídeo, vídeos recentes e top vídeo) + diagnósticos orientativos.
- *Limitação atual conhecida:* Utiliza `YOUTUBE_API_KEY` (YouTube Data API v3 — dados públicos). Métricas privadas de retenção aos 30s, CTR de impressão e watch time detalhado exigirão **OAuth 2.0 (YouTube Analytics API)** na próxima fase.

### Módulo 4: Laboratório de Pautas & Roteiros IA (v1 — Em Produção)
- **DNA Editorial do Criador (`condominos.perfil_editorial`):** JSON estruturado com `nome_programa`, `nicho`, `tom_de_voz`, `pilares`, `publico_alvo` e `linhas_vermelhas`.
- **Etapa 1 — Pitches Semanais (`pautas_sugeridas`):** Geração sob demanda via Gemini (`gemini-2.5-flash` com fallback) retornando título principal, 3 títulos alternativos (SEO Semântico, Hype/Curiosidade, Busca Direta), sinopse, justificativa viral e gancho de 30s.
- **Etapa 2 — Roteiro Completo (`roteiros_criador`):** Ao aceitar uma pauta, gera roteiro estruturado em 4 blocos Markdown, texto para teleprompter e sugestão de Short spin-off, com exportação em `.docx` / `.txt` / `.md`.
- **Regra de Governança:** Proibição explícita de gerar ou sugerir texto/design de thumbnail na interface do criador (responsabilidade exclusiva da Gestão).

### Módulo 5: Otimizador YouTube SEO/GEO & Estúdio de Thumbnails (`/otimizador-youtube`)
- **Uso Exclusivo Admin:** Ferramenta completa para embalagem de vídeos antes da publicação.
- **Base de Conhecimento Permanente:** Injeta automaticamente `src/app/otimizador-youtube/cerebro_seo_geo.md` + scraping seguro (anti-SSRF) de URLs de referência.
- **Integração Descript:** Importa projetos e transcrições direto da API do Descript (`/api/descript/*`).
- **Geração Multimodal:** Gera títulos, descrições GEO, tags estruturadas, conceito de thumbnail, bloco shopping e comentário fixado (`/api/gemini/generate`), além de **3 variações de thumbnail 16:9** via Google Nano Banana (`gemini-2.5-flash-image` em `/api/youtube-creator/generate-thumbnail`) com sobreposição configurável de logo em canvas.

### Módulo 6: Academia de Treinamentos — LMS (`/treinamentos`)
- Módulos e aulas com vídeo, materiais anexos armazenados com segurança em disco (`STORAGE_DIR`), controle de progresso por criador (`treinamento_progresso`), fórum de comentários com respostas (`treinamento_comentarios`) e disparo de notificações por e-mail.

### Módulo 7: Gestão de Editores & Esteira de Pós-Produção (`/gestao-editores`)
- Cadastro de editores (`editores`), Kanban de demandas de edição (`demandas_edicao`: `BRUTOS_DISPONIVEIS` → `EM_EDICAO` → `AJUSTES_REVISAO` → `PRONTO_PUBLICACAO` → `PUBLICADO`), checklists (transcrição, aprovação do criador), pastas do Drive por criador e fechamento mensal de editores (`fechamentos_editores`) integrado a `transacoes_financeiras`.

### Módulo 8: Gestão da Loja POD (`/gestao-loja`)
- Simulador financeiro de 12 meses para linha de produtos sob demanda (WooCommerce + API Dimona: camisetas, canecas, ecobags), com premissas configuráveis de crescimento, tráfego pago, taxas de gateway e margens.

### Módulo 9: Autenticação, Governança & Auditoria
- Perfis (`admin`, `producao`, `creator`) em `auth_users`, sessões revogáveis em `auth_sessions`, Magic Links em `auth_magic_links`, gestão de sócios notificáveis (`socios`), configurações globais (`portal_configs`) e trilha de auditoria (`system_logs`).

---

## 3. Máquina de Estados do Condômino

| Status Inicial | Evento Gatilho | Status Destino | Ação Automatizada |
| :--- | :--- | :--- | :--- |
| `NENHUM` | Formulário de Onboarding (com convite válido) | `AGUARDANDO_ASSINATURA` | Gera `.docx`, registra condômino e envia ao Assinafy |
| `AGUARDANDO_ASSINATURA` | Webhook Assinafy (`document_ready`) | `ATIVO_PENDENTE_PAGAMENTO` | Cria cliente/assinatura Asaas e e-mail de boas-vindas |
| `ATIVO_PENDENTE_PAGAMENTO` | Webhook Asaas (`PAYMENT_RECEIVED`/`CONFIRMED`) | `ATIVO_ADIMPLENTE` | Libera operação completa e elegibilidade no split |
| `ATIVO_ADIMPLENTE` | Webhook Asaas (`PAYMENT_OVERDUE` > 10 dias) | `SUSPENSO_INADIMPLENCIA` | Trava contratual: suspende repasses e novas postagens |
| `ATIVO_ADIMPLENTE` | Auditoria Semanal YouTube (sem entrega válida) | `BLOQUEADO_ASSIDUIDADE` | Remove elegibilidade do split 70% na competência |

---

## 4. Requisitos Não-Funcionais (Segurança & Infraestrutura)

- **Banco de Dados:** MySQL 8 na Hostinger (`InnoDB`, `utf8mb4_unicode_ci`), consultas 100% parametrizadas (`mysql2/promise`).
- **Autenticação & Autorização:** Cookies `HttpOnly; Secure; SameSite=Lax`, hashing `scrypt`, proteção de rotas `/api/admin/*` via `src/proxy.ts` + checagem de role em cada handler, bloqueio por tentativas falhas e rate limiting.
- **Webhooks Fail-Closed:** Assinafy e Asaas exigem `WEBHOOK_SECRET` válido em produção (retorno `401` sem segredo).
- **Segurança Web:** CSP e `Cache-Control: no-store` em `/api/*`, proteção anti-SSRF para leitura de URLs externas, uploads validados por extensão + magic bytes fora da pasta pública.
- **Identidade Visual:** Dark Mode Místico (`#111622` Deep Space, `#1A1D29` Nebula, `#E2B042` Ouro Místico) com suporte a alternância de tema (`ThemeToggle`).

---

## 5. Próxima Evolução em Análise: Arquitetura do Portal com Agentes de IA

A próxima grande etapa do Portal Egrégora é migrar de chamadas isoladas de LLM para uma **Arquitetura Modular de Agentes / Skills de IA** governada pelo portal.

### Primeiro Domínio-Alvo: Nova Gestão de Pautas v2 (Editorial & Desempenho)
Evolução do Laboratório de Roteiros v1 para duas interfaces conectadas (Painel Admin/Produção + Estúdio Simplificado do Criador), com:
- **Cadência Mensal Padrão:** **4 Vídeos Longos/mês** (1/semana) + **12 Shorts inéditos/mês** (3/semana) referenciando vídeos já publicados no catálogo do canal.
- **Orquestração de Skills Especializadas:**
  - *Skill 1 — Métricas YouTube & Anti-Duplicidade:* cruza catálogo publicado + métricas reais + histórico de pautas para bloquear temas repetidos (similaridade ≥ 75%) e mapear oportunidades de vídeos longos e referências cruzadas para Shorts.
  - *Skill 2 — Curadoria de Pauta, DNA & Triagem:* monta a grade mensal respeitando o DNA/linhas vermelhas do criador e atua como copiloto construtivo na revisão de pautas criadas ou editadas pelo criador.
  - *Skill 3 — Roteiro & Referência Cruzada:* gera roteiros de Longos (4 blocos) e Shorts inéditos (< 60s com CTA para vídeo existente), exportáveis em `.md`, `.txt` e `.docx`, sempre sem campos de thumbnail para o criador.
- **Ponte Direta com Pós-Produção:** Atalho de 1 clique da pauta `gravada` para abrir demanda na esteira de `/gestao-editores`.

### Visão Expandida de Agentes Transversais (Em Análise Arquitetural)
A análise da nova arquitetura também avaliará como a mesma camada de orquestração de agentes poderá atender outros módulos do portal:
- **Agente de Embalagem SEO/GEO & Thumbnails** (conectado ao Otimizador YouTube + Descript + `cerebro_seo_geo.md`).
- **Agente de Performance & Consultoria Cósmica** (conectado ao YouTube Analytics OAuth para diagnósticos de CTR/retenção).
- **Agente Operacional / Produção & Financeiro** (resumos executivos para sócios, alertas de atraso de edição, inadimplência e assiduidade).
