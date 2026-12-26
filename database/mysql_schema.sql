-- =============================================================================
-- PORTAL EGRÉGORA (COSMO ALMA TV LTDA) — SCHEMA COMPLETO MYSQL 8 / HOSTINGER
-- =============================================================================
-- Instruções para Hostinger hPanel:
--   1. Crie o banco de dados MySQL e o usuário no hPanel > Bancos de Dados.
--   2. Abra o phpMyAdmin no banco criado e importe este arquivo na aba "Importar"
--      (ou cole na aba "SQL").
--   3. Configure as variáveis MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD
--      e MYSQL_DATABASE no painel Node.js da Hostinger (e .env.local em dev).
-- =============================================================================

SET NAMES utf8mb4;
SET TIME_ZONE = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- 1. Tabela de Condôminos (Criadores Parceiros)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `condominos` (
  `id` CHAR(36) NOT NULL,
  `nome_completo` VARCHAR(255) NOT NULL,
  `nome_comercial` VARCHAR(255) NOT NULL,
  `razao_social` VARCHAR(255) DEFAULT NULL,
  `cnpj_cpf` VARCHAR(20) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `telefone` VARCHAR(50) DEFAULT NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'AGUARDANDO_ASSINATURA',
  `asaas_id` VARCHAR(255) DEFAULT NULL,
  `zapsign_doc_id` VARCHAR(255) DEFAULT NULL,
  `zapsign_sign_url` VARCHAR(512) DEFAULT NULL,
  `youtube_id` VARCHAR(255) DEFAULT NULL,
  `chave_pix` VARCHAR(255) DEFAULT NULL,
  `contrato_path` VARCHAR(512) DEFAULT NULL,
  `genero` VARCHAR(50) DEFAULT NULL,
  `estado_civil` VARCHAR(50) DEFAULT NULL,
  `cep` VARCHAR(20) DEFAULT NULL,
  `endereco` VARCHAR(255) DEFAULT NULL,
  `cidade` VARCHAR(100) DEFAULT NULL,
  `uf` VARCHAR(10) DEFAULT NULL,
  `pais` VARCHAR(100) DEFAULT 'Brasil',
  `boas_vindas_enviada` TINYINT(1) NOT NULL DEFAULT 0,
  `boas_vindas_enviada_em` DATETIME(3) DEFAULT NULL,
  `drive_folder_url` TEXT DEFAULT NULL,
  `perfil_editorial` JSON DEFAULT NULL,
  `data_onboarding` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_condominos_cnpj_cpf` (`cnpj_cpf`),
  UNIQUE KEY `uq_condominos_email` (`email`),
  KEY `idx_condominos_status` (`status`),
  KEY `idx_condominos_asaas_id` (`asaas_id`),
  KEY `idx_condominos_zapsign_doc_id` (`zapsign_doc_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. Autenticação Própria Segura (Substitui 100% o Supabase Auth)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auth_users` (
  `id` CHAR(36) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `nome` VARCHAR(255) DEFAULT NULL,
  `password_hash` VARCHAR(512) DEFAULT NULL,
  `role` ENUM('admin', 'producao', 'creator') NOT NULL DEFAULT 'creator',
  `condomino_id` CHAR(36) DEFAULT NULL,
  `ativo` TINYINT(1) NOT NULL DEFAULT 1,
  `failed_login_attempts` INT NOT NULL DEFAULT 0,
  `locked_until` DATETIME(3) DEFAULT NULL,
  `last_login_at` DATETIME(3) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_auth_users_email` (`email`),
  KEY `idx_auth_users_role` (`role`),
  KEY `idx_auth_users_condomino` (`condomino_id`),
  CONSTRAINT `fk_auth_users_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auth_sessions` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `user_agent` VARCHAR(512) DEFAULT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `revoked_at` DATETIME(3) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_auth_sessions_token_hash` (`token_hash`),
  KEY `idx_auth_sessions_user_id` (`user_id`),
  KEY `idx_auth_sessions_expires_at` (`expires_at`),
  CONSTRAINT `fk_auth_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `auth_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auth_magic_links` (
  `id` CHAR(36) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `used_at` DATETIME(3) DEFAULT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_auth_magic_links_token_hash` (`token_hash`),
  KEY `idx_auth_magic_links_email` (`email`),
  KEY `idx_auth_magic_links_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. Entregas de Vídeos Semanais
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `entregas_video` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `condomino_id` CHAR(36) NOT NULL,
  `semana_codigo` VARCHAR(20) NOT NULL,
  `qtd_entregue` INT NOT NULL DEFAULT 0,
  `status_valido` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_entregas_condomino_semana` (`condomino_id`, `semana_codigo`),
  CONSTRAINT `fk_entregas_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 4. Fechamentos Financeiros (Partilha 70/30 AdSense)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `fechamentos_financeiros` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `mes_referencia` VARCHAR(7) NOT NULL,
  `receita_bruta_adsense` DOUBLE NOT NULL,
  `receita_liquida_loja` DOUBLE NOT NULL DEFAULT 0,
  `retencao_adm_30` DOUBLE NOT NULL,
  `fundo_partilha_70` DOUBLE NOT NULL,
  `valor_por_condomino` DOUBLE NOT NULL,
  `qtd_condominos_ativos` INT NOT NULL,
  `observacoes` TEXT DEFAULT NULL,
  `data_fechamento` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_fechamentos_mes` (`mes_referencia`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 5. Configurações Globais do Portal
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `portal_configs` (
  `key` VARCHAR(255) NOT NULL,
  `value` TEXT NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `portal_configs` (`key`, `value`) VALUES
('whatsapp_link', 'https://chat.whatsapp.com/C7nExemploGrupo'),
('onboarding_video_url', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
('production_guidelines', '1. Frequência: Publique entre 1 a 3 vídeos por semana para manter o engajamento algorítmico.\n2. Qualidade: Vídeos em formato 16:9, resolução mínima 1080p, áudio limpo e sem ruídos.\n3. Identidade Visual: Utilize as vinhetas oficiais fornecidas na biblioteca do canal.'),
('support_contact', 'Contato direto: suporte@cosmoalmatv.com.br ou pelo Telegram @SuporteCosmo'),
('youtube_channel_id', 'UCEI3LDmVQceZpC0zagt398Q');

-- -----------------------------------------------------------------------------
-- 6. Transações Financeiras (Controle de Caixa)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `transacoes_financeiras` (
  `id` CHAR(36) NOT NULL,
  `data_transacao` DATE NOT NULL,
  `tipo` VARCHAR(20) NOT NULL,
  `descricao` VARCHAR(255) NOT NULL,
  `valor` DOUBLE NOT NULL,
  `categoria` VARCHAR(100) NOT NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'PAGO',
  `origem` VARCHAR(50) DEFAULT 'MANUAL',
  `asaas_id` VARCHAR(255) DEFAULT NULL,
  `mes_referencia` VARCHAR(7) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_transacoes_mes` (`mes_referencia`),
  KEY `idx_transacoes_status` (`status`),
  KEY `idx_transacoes_asaas_id` (`asaas_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 7. Categorias Financeiras
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `categorias_financeiras` (
  `id` CHAR(36) NOT NULL,
  `nome` VARCHAR(100) NOT NULL,
  `tipo` VARCHAR(20) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categorias_nome` (`nome`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `categorias_financeiras` (`id`, `nome`, `tipo`) VALUES
(UUID(), 'Cota Condominial', 'ENTRADA'),
(UUID(), 'Retenção 30% Adsense', 'ENTRADA'),
(UUID(), 'Tráfego Pago', 'SAIDA'),
(UUID(), 'Ferramentas IA', 'SAIDA'),
(UUID(), 'Impostos', 'SAIDA'),
(UUID(), 'Design/Edição', 'SAIDA'),
(UUID(), 'Outros', 'SAIDA');

-- -----------------------------------------------------------------------------
-- 8. Academia de Treinamentos (LMS)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `treinamento_modulos` (
  `id` CHAR(36) NOT NULL,
  `titulo` VARCHAR(255) NOT NULL,
  `descricao` TEXT DEFAULT NULL,
  `icone` VARCHAR(50) DEFAULT '🎬',
  `ordem` INT DEFAULT 0,
  `obrigatorio` TINYINT(1) NOT NULL DEFAULT 0,
  `ativo` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_treinamento_modulos_ordem` (`ordem`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `treinamento_aulas` (
  `id` CHAR(36) NOT NULL,
  `modulo_id` CHAR(36) NOT NULL,
  `titulo` VARCHAR(255) NOT NULL,
  `descricao` TEXT DEFAULT NULL,
  `video_provider` VARCHAR(50) NOT NULL DEFAULT 'youtube',
  `video_url` VARCHAR(500) NOT NULL,
  `thumbnail_url` VARCHAR(500) DEFAULT NULL,
  `duracao_minutos` INT DEFAULT 0,
  `ordem` INT DEFAULT 0,
  `materiais_anexos` JSON DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_treinamento_aulas_modulo` (`modulo_id`),
  CONSTRAINT `fk_treinamento_aulas_modulo` FOREIGN KEY (`modulo_id`) REFERENCES `treinamento_modulos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `treinamento_progresso` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `aula_id` CHAR(36) NOT NULL,
  `concluido` TINYINT(1) NOT NULL DEFAULT 0,
  `concluido_em` DATETIME(3) DEFAULT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_progresso_condomino_aula` (`condomino_id`, `aula_id`),
  KEY `idx_progresso_aula` (`aula_id`),
  CONSTRAINT `fk_progresso_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_progresso_aula` FOREIGN KEY (`aula_id`) REFERENCES `treinamento_aulas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `treinamento_comentarios` (
  `id` CHAR(36) NOT NULL,
  `aula_id` CHAR(36) NOT NULL,
  `autor_id` VARCHAR(255) DEFAULT NULL,
  `autor_nome` VARCHAR(255) NOT NULL,
  `autor_role` VARCHAR(50) NOT NULL DEFAULT 'creator',
  `comentario` TEXT NOT NULL,
  `resposta_de_id` CHAR(36) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_comentarios_aula` (`aula_id`),
  KEY `idx_comentarios_resposta` (`resposta_de_id`),
  CONSTRAINT `fk_comentarios_aula` FOREIGN KEY (`aula_id`) REFERENCES `treinamento_aulas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comentarios_resposta` FOREIGN KEY (`resposta_de_id`) REFERENCES `treinamento_comentarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 9. Gestão de Editores & Esteira de Edição
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `editores` (
  `id` CHAR(36) NOT NULL,
  `nome` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `telefone` VARCHAR(50) DEFAULT NULL,
  `chave_pix` VARCHAR(255) DEFAULT NULL,
  `valor_padrao` DOUBLE DEFAULT 80.00,
  `status` VARCHAR(20) DEFAULT 'ativo',
  `isento_contrato` TINYINT(1) NOT NULL DEFAULT 0,
  `observacoes` TEXT DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_editores_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `demandas_edicao` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) DEFAULT NULL,
  `editor_id` CHAR(36) DEFAULT NULL,
  `titulo` VARCHAR(255) NOT NULL,
  `drive_folder_url` TEXT NOT NULL,
  `prazo_estimado` DATE DEFAULT NULL,
  `valor` DOUBLE DEFAULT 80.00,
  `instrucoes` TEXT DEFAULT NULL,
  `status` VARCHAR(50) DEFAULT 'BRUTOS_DISPONIVEIS',
  `check_transcricao` TINYINT(1) NOT NULL DEFAULT 0,
  `check_aprovado_criador` TINYINT(1) NOT NULL DEFAULT 0,
  `concluido_em` DATETIME(3) DEFAULT NULL,
  `mes_competencia` VARCHAR(7) NOT NULL,
  `notificacao_email_enviada` TINYINT(1) NOT NULL DEFAULT 0,
  `notificacao_email_enviada_em` DATETIME(3) DEFAULT NULL,
  `rota_edicao` VARCHAR(32) NOT NULL DEFAULT 'EXTERNA',
  `active_edit_job_id` CHAR(36) DEFAULT NULL,
  `video_editado_drive_file_id` VARCHAR(128) DEFAULT NULL,
  `video_editado_drive_url` TEXT DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_demandas_condomino` (`condomino_id`),
  KEY `idx_demandas_editor` (`editor_id`),
  KEY `idx_demandas_competencia` (`mes_competencia`),
  KEY `idx_demandas_status` (`status`),
  CONSTRAINT `fk_demandas_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_demandas_editor` FOREIGN KEY (`editor_id`) REFERENCES `editores` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fechamentos_editores` (
  `id` CHAR(36) NOT NULL,
  `editor_id` CHAR(36) NOT NULL,
  `mes_competencia` VARCHAR(7) NOT NULL,
  `qtd_videos` INT DEFAULT 0,
  `valor_total` DOUBLE DEFAULT 0,
  `status_pagamento` VARCHAR(20) DEFAULT 'PENDENTE',
  `pago_em` DATETIME(3) DEFAULT NULL,
  `comprovante_url` TEXT DEFAULT NULL,
  `observacoes` TEXT DEFAULT NULL,
  `extrato_enviado_em` DATETIME(3) DEFAULT NULL,
  `transacao_id` CHAR(36) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fechamento_editor_mes` (`editor_id`, `mes_competencia`),
  KEY `idx_fechamento_transacao` (`transacao_id`),
  CONSTRAINT `fk_fechamento_editor` FOREIGN KEY (`editor_id`) REFERENCES `editores` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_fechamento_transacao` FOREIGN KEY (`transacao_id`) REFERENCES `transacoes_financeiras` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 10. Sócios / Diretoria & Convites de Onboarding
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `socios` (
  `id` CHAR(36) NOT NULL,
  `nome` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `telefone` VARCHAR(50) DEFAULT NULL,
  `ativo` TINYINT(1) NOT NULL DEFAULT 1,
  `notificar_email` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_socios_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `convites_onboarding` (
  `id` CHAR(36) NOT NULL,
  `token` VARCHAR(64) NOT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `nome_destinatario` VARCHAR(255) DEFAULT NULL,
  `criado_por` VARCHAR(255) NOT NULL,
  `usado` TINYINT(1) NOT NULL DEFAULT 0,
  `usado_em` DATETIME(3) DEFAULT NULL,
  `condomino_id` CHAR(36) DEFAULT NULL,
  `expira_em` DATETIME(3) NOT NULL,
  `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_convites_token` (`token`),
  KEY `idx_convites_condomino` (`condomino_id`),
  CONSTRAINT `fk_convites_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 11. Laboratório de Pautas & Roteiros IA (Existente)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `pautas_sugeridas` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `nicho_programa` TEXT NOT NULL,
  `titulo_principal` TEXT NOT NULL,
  `titulos_alternativos` JSON DEFAULT NULL,
  `sinopse` TEXT NOT NULL,
  `justificativa_viral` TEXT NOT NULL,
  `gancho_30s` TEXT DEFAULT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'pendente',
  `data_geracao` DATE NOT NULL,
  `expira_em` DATE NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_pautas_condomino` (`condomino_id`),
  KEY `idx_pautas_status` (`status`),
  CONSTRAINT `fk_pautas_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `roteiros_criador` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `pauta_origem_id` CHAR(36) DEFAULT NULL,
  `titulo` TEXT NOT NULL,
  `conteudo_blocos_markdown` LONGTEXT NOT NULL,
  `texto_teleprompter` LONGTEXT DEFAULT NULL,
  `shorts_spin_off` TEXT DEFAULT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'rascunho',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_roteiros_condomino` (`condomino_id`),
  KEY `idx_roteiros_pauta` (`pauta_origem_id`),
  CONSTRAINT `fk_roteiros_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_roteiros_pauta` FOREIGN KEY (`pauta_origem_id`) REFERENCES `pautas_sugeridas` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 12. Logs de Auditoria do Sistema
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `system_logs` (
  `id` CHAR(36) NOT NULL,
  `tipo` VARCHAR(50) NOT NULL DEFAULT 'INFO',
  `mensagem` TEXT NOT NULL,
  `usuario_email` VARCHAR(255) DEFAULT NULL,
  `timestamp` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_system_logs_timestamp` (`timestamp`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 13. Fase 6 — Orquestração de Agentes IA & Gestão de Pautas V2
--     (Preserva pautas_sugeridas e roteiros_criador intactas como legado)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `youtube_videos_catalog` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `youtube_video_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(500) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `published_at` DATETIME(3) DEFAULT NULL,
  `duration_seconds` INT NOT NULL DEFAULT 0,
  `is_short` TINYINT(1) NOT NULL DEFAULT 0,
  `views` BIGINT NOT NULL DEFAULT 0,
  `likes` BIGINT NOT NULL DEFAULT 0,
  `comments` BIGINT NOT NULL DEFAULT 0,
  `embedding_json` LONGTEXT DEFAULT NULL,
  `synced_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_yt_catalog_condomino_video` (`condomino_id`, `youtube_video_id`),
  KEY `idx_yt_catalog_condomino_short` (`condomino_id`, `is_short`),
  KEY `idx_yt_catalog_published` (`published_at`),
  CONSTRAINT `fk_yt_catalog_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `editorial_cycles` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `competencia` VARCHAR(7) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `created_by` VARCHAR(255) DEFAULT NULL,
  `approved_by` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_editorial_cycle_condomino_comp` (`condomino_id`, `competencia`),
  KEY `idx_editorial_cycles_status` (`status`),
  CONSTRAINT `fk_editorial_cycles_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `agent_runs` (
  `id` CHAR(36) NOT NULL,
  `agent_name` VARCHAR(100) NOT NULL,
  `condomino_id` CHAR(36) DEFAULT NULL,
  `editorial_cycle_id` CHAR(36) DEFAULT NULL,
  `model` VARCHAR(100) NOT NULL,
  `prompt_tokens` INT NOT NULL DEFAULT 0,
  `completion_tokens` INT NOT NULL DEFAULT 0,
  `estimated_cost_usd` DOUBLE NOT NULL DEFAULT 0,
  `latency_ms` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(20) NOT NULL DEFAULT 'running',
  `error_message` TEXT DEFAULT NULL,
  `input_summary` TEXT DEFAULT NULL,
  `output_json` LONGTEXT DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_agent_runs_name_created` (`agent_name`, `created_at`),
  KEY `idx_agent_runs_condomino_created` (`condomino_id`, `created_at`),
  KEY `idx_agent_runs_cycle` (`editorial_cycle_id`),
  CONSTRAINT `fk_agent_runs_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_agent_runs_cycle` FOREIGN KEY (`editorial_cycle_id`) REFERENCES `editorial_cycles` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pautas_v2` (
  `id` CHAR(36) NOT NULL,
  `cycle_id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `formato` VARCHAR(32) NOT NULL,
  `semana` TINYINT NOT NULL DEFAULT 1,
  `titulo` VARCHAR(500) NOT NULL,
  `titulos_alternativos_json` JSON DEFAULT NULL,
  `sinopse` TEXT NOT NULL,
  `gancho_inicial` TEXT DEFAULT NULL,
  `justificativa_viral` TEXT DEFAULT NULL,
  `referenced_youtube_video_id` VARCHAR(64) DEFAULT NULL,
  `similarity_score` DOUBLE NOT NULL DEFAULT 0,
  `embedding_json` LONGTEXT DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'ai_draft',
  `copilot_feedback_json` JSON DEFAULT NULL,
  `roteiro_markdown` LONGTEXT DEFAULT NULL,
  `teleprompter_text` LONGTEXT DEFAULT NULL,
  `demanda_edicao_id` CHAR(36) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_pautas_v2_cycle_fmt_sem` (`cycle_id`, `formato`, `semana`),
  KEY `idx_pautas_v2_condomino_status` (`condomino_id`, `status`),
  KEY `idx_pautas_v2_demanda` (`demanda_edicao_id`),
  CONSTRAINT `fk_pautas_v2_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `editorial_cycles` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pautas_v2_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pautas_v2_demanda` FOREIGN KEY (`demanda_edicao_id`) REFERENCES `demandas_edicao` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 14. Fase 6.3 & 6.4 — YouTube Analytics OAuth 2.0 & Agentes Transversais
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `youtube_oauth_tokens` (
  `id` VARCHAR(64) NOT NULL DEFAULT 'primary_channel',
  `channel_id` VARCHAR(128) DEFAULT NULL,
  `channel_title` VARCHAR(255) DEFAULT NULL,
  `access_token_enc` TEXT NOT NULL,
  `refresh_token_enc` TEXT NOT NULL,
  `scope` TEXT DEFAULT NULL,
  `expires_at` DATETIME(3) DEFAULT NULL,
  `connected_by` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `youtube_video_analytics` (
  `id` CHAR(36) NOT NULL,
  `youtube_video_id` VARCHAR(64) NOT NULL,
  `condomino_id` CHAR(36) DEFAULT NULL,
  `estimated_minutes_watched` DOUBLE NOT NULL DEFAULT 0,
  `average_view_duration_sec` DOUBLE NOT NULL DEFAULT 0,
  `average_view_percentage` DOUBLE NOT NULL DEFAULT 0,
  `retention_30s_pct` DOUBLE DEFAULT NULL,
  `impression_ctr_pct` DOUBLE DEFAULT NULL,
  `impressions` BIGINT NOT NULL DEFAULT 0,
  `subscribers_gained` INT NOT NULL DEFAULT 0,
  `returning_viewers_pct` DOUBLE DEFAULT NULL,
  `period_days` INT NOT NULL DEFAULT 90,
  `synced_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_yt_analytics_video` (`youtube_video_id`),
  KEY `idx_yt_analytics_condomino` (`condomino_id`),
  CONSTRAINT `fk_yt_analytics_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `executive_briefings` (
  `id` CHAR(36) NOT NULL,
  `competencia` VARCHAR(7) NOT NULL,
  `titulo` VARCHAR(255) NOT NULL,
  `resumo_markdown` LONGTEXT NOT NULL,
  `indicadores_json` JSON DEFAULT NULL,
  `alertas_json` JSON DEFAULT NULL,
  `acoes_json` JSON DEFAULT NULL,
  `enviado_socios_em` DATETIME(3) DEFAULT NULL,
  `agent_run_id` CHAR(36) DEFAULT NULL,
  `created_by` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_exec_briefings_comp` (`competencia`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 15. Radar de Outliers — Cache 24h de Canais Públicos de Referência
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `youtube_outlier_cache` (
  `channel_key` VARCHAR(160) NOT NULL,
  `channel_id` VARCHAR(128) NOT NULL,
  `channel_title` VARCHAR(255) NOT NULL,
  `uploads_playlist_id` VARCHAR(128) NOT NULL,
  `videos_json` LONGTEXT NOT NULL,
  `videos_count` INT NOT NULL DEFAULT 0,
  `fetched_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`channel_key`),
  KEY `idx_outlier_cache_fetched` (`fetched_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 16. Insights do Canal (Ambiente da Gestão) — Snapshots Comparativos & Log
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `youtube_playlist_period_snapshots` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `period_days` INT NOT NULL DEFAULT 90,
  `window_type` ENUM('current', 'previous') NOT NULL,
  `source` VARCHAR(32) NOT NULL DEFAULT 'oauth',
  `views` BIGINT NOT NULL DEFAULT 0,
  `estimated_minutes_watched` DOUBLE NOT NULL DEFAULT 0,
  `average_view_percentage` DOUBLE DEFAULT NULL,
  `retention_30s_pct` DOUBLE DEFAULT NULL,
  `subscribers_gained` INT NOT NULL DEFAULT 0,
  `videos_count` INT NOT NULL DEFAULT 0,
  `synced_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_yt_pl_snapshot` (`condomino_id`, `period_days`, `window_type`),
  KEY `idx_yt_pl_snapshot_synced` (`synced_at`),
  CONSTRAINT `fk_yt_pl_snapshot_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gestao_intervencoes_log` (
  `id` CHAR(36) NOT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `playlist_id` VARCHAR(128) DEFAULT NULL,
  `video_id` VARCHAR(64) DEFAULT NULL,
  `video_title` VARCHAR(500) DEFAULT NULL,
  `categoria` VARCHAR(32) NOT NULL,
  `descricao` TEXT NOT NULL,
  `metrica_baseline` JSON DEFAULT NULL,
  `autor_id` CHAR(36) NOT NULL,
  `autor_nome` VARCHAR(255) DEFAULT NULL,
  `autor_email` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_gestao_interv_condomino` (`condomino_id`, `created_at`),
  KEY `idx_gestao_interv_playlist` (`playlist_id`, `created_at`),
  KEY `idx_gestao_interv_video` (`video_id`),
  CONSTRAINT `fk_gestao_interv_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 17. Edição Automatizada de Vídeos (Skill 7 — Fila Portal <-> Cloud Run / Oracle)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `video_edit_jobs` (
  `id` CHAR(36) NOT NULL,
  `demanda_edicao_id` CHAR(36) NOT NULL,
  `pauta_v2_id` CHAR(36) DEFAULT NULL,
  `condomino_id` CHAR(36) NOT NULL,
  `mode` VARCHAR(32) NOT NULL DEFAULT 'ia_completa',
  `format` VARCHAR(32) NOT NULL DEFAULT 'short_9_16',
  `require_plan_approval` TINYINT(1) NOT NULL DEFAULT 0,
  `source_drive_file_id` VARCHAR(128) NOT NULL,
  `source_drive_file_name` VARCHAR(500) NOT NULL,
  `source_drive_files_json` JSON DEFAULT NULL,
  `source_size_bytes` BIGINT DEFAULT NULL,
  `output_drive_folder_id` VARCHAR(128) DEFAULT NULL,
  `output_drive_folder_url` TEXT DEFAULT NULL,
  `output_video_file_id` VARCHAR(128) DEFAULT NULL,
  `output_video_url` TEXT DEFAULT NULL,
  `status` VARCHAR(40) NOT NULL DEFAULT 'QUEUED',
  `progress_pct` TINYINT NOT NULL DEFAULT 0,
  `progress_label` VARCHAR(160) DEFAULT NULL,
  `preset_json` JSON DEFAULT NULL,
  `assets_json` JSON DEFAULT NULL,
  `edit_plan_json` LONGTEXT DEFAULT NULL,
  `transcript_txt` LONGTEXT DEFAULT NULL,
  `transcript_srt` LONGTEXT DEFAULT NULL,
  `chapters_json` JSON DEFAULT NULL,
  `duration_original_sec` DOUBLE DEFAULT NULL,
  `duration_final_sec` DOUBLE DEFAULT NULL,
  `retakes_removed_count` INT NOT NULL DEFAULT 0,
  `worker_execution_id` VARCHAR(255) DEFAULT NULL,
  `error_message` TEXT DEFAULT NULL,
  `created_by` VARCHAR(255) DEFAULT NULL,
  `approved_by` VARCHAR(255) DEFAULT NULL,
  `approved_at` DATETIME(3) DEFAULT NULL,
  `started_at` DATETIME(3) DEFAULT NULL,
  `finished_at` DATETIME(3) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_video_jobs_demanda` (`demanda_edicao_id`, `created_at`),
  KEY `idx_video_jobs_status` (`status`, `created_at`),
  KEY `idx_video_jobs_condomino` (`condomino_id`, `created_at`),
  CONSTRAINT `fk_video_jobs_demanda` FOREIGN KEY (`demanda_edicao_id`) REFERENCES `demandas_edicao` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_video_jobs_pauta` FOREIGN KEY (`pauta_v2_id`) REFERENCES `pautas_v2` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_video_jobs_condomino` FOREIGN KEY (`condomino_id`) REFERENCES `condominos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
