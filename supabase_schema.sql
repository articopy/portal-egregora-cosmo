-- Esquema SQL para criar as tabelas no Supabase
-- Você pode copiar e colar este script no SQL Editor do seu projeto Supabase.

-- 1. Tabela de Condôminos
CREATE TABLE IF NOT EXISTS public.condominos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome_completo VARCHAR(255) NOT NULL,
    nome_comercial VARCHAR(255) NOT NULL,
    razao_social VARCHAR(255),
    cnpj_cpf VARCHAR(20) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    telefone VARCHAR(50),
    status VARCHAR(50) NOT NULL DEFAULT 'AGUARDANDO_ASSINATURA', -- AGUARDANDO_ASSINATURA, ATIVO_PENDENTE_PAGAMENTO, ATIVO_ADIMPLENTE, SUSPENSO_INADIMPLENCIA, BLOQUEADO_ASSIDUIDADE
    asaas_id VARCHAR(255),
    zapsign_doc_id VARCHAR(255),
    zapsign_sign_url VARCHAR(512),
    youtube_id VARCHAR(255),
    chave_pix VARCHAR(255),
    contrato_path VARCHAR(512),
    genero VARCHAR(50),
    estado_civil VARCHAR(50),
    cep VARCHAR(20),
    endereco VARCHAR(255),
    cidade VARCHAR(100),
    uf VARCHAR(10),
    pais VARCHAR(100) DEFAULT 'Brasil',
    boas_vindas_enviada BOOLEAN DEFAULT FALSE,
    boas_vindas_enviada_em TIMESTAMP WITH TIME ZONE,
    drive_folder_url TEXT,
    data_onboarding TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Índices para otimização
CREATE INDEX IF NOT EXISTS idx_condominos_cnpj_cpf ON public.condominos(cnpj_cpf);
CREATE INDEX IF NOT EXISTS idx_condominos_email ON public.condominos(email);

-- 2. Tabela de Entregas de Vídeos
CREATE TABLE IF NOT EXISTS public.entregas_video (
    id BIGSERIAL PRIMARY KEY,
    condomino_id UUID NOT NULL REFERENCES public.condominos(id) ON DELETE CASCADE,
    semana_codigo VARCHAR(20) NOT NULL, -- Ex: "2026-W23"
    qtd_entregue INTEGER DEFAULT 0 NOT NULL,
    status_valido BOOLEAN DEFAULT TRUE NOT NULL
);

-- 3. Tabela de Fechamentos Financeiros
CREATE TABLE IF NOT EXISTS public.fechamentos_financeiros (
    id BIGSERIAL PRIMARY KEY,
    mes_referencia VARCHAR(7) NOT NULL, -- Ex: "2026-06"
    receita_bruta_adsense DOUBLE PRECISION NOT NULL,
    retencao_adm_30 DOUBLE PRECISION NOT NULL,
    fundo_partilha_70 DOUBLE PRECISION NOT NULL,
    valor_por_condomino DOUBLE PRECISION NOT NULL,
    qtd_condominos_ativos INTEGER NOT NULL,
    data_fechamento TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Habilitar acesso a todas as tabelas (você pode ajustar as políticas de RLS posteriormente)
ALTER TABLE public.condominos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entregas_video ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fechamentos_financeiros ENABLE ROW LEVEL SECURITY;

-- Políticas temporárias de acesso completo para simplificação (recomenda-se ajustar em produção)
CREATE POLICY "Allow all public read" ON public.condominos FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.condominos FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.condominos FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.condominos FOR DELETE USING (true);

CREATE POLICY "Allow all public read" ON public.entregas_video FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.entregas_video FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.entregas_video FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.entregas_video FOR DELETE USING (true);

CREATE POLICY "Allow all public read" ON public.fechamentos_financeiros FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.fechamentos_financeiros FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.fechamentos_financeiros FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.fechamentos_financeiros FOR DELETE USING (true);

-- 4. Tabela de Configurações Globais do Portal
CREATE TABLE IF NOT EXISTS public.portal_configs (
    key VARCHAR(255) PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.portal_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all public read" ON public.portal_configs FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.portal_configs FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.portal_configs FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.portal_configs FOR DELETE USING (true);

-- Inserir dados padrão iniciais
INSERT INTO public.portal_configs (key, value) VALUES
('whatsapp_link', 'https://chat.whatsapp.com/C7nExemploGrupo'),
('onboarding_video_url', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
('production_guidelines', '1. Frequência: Publique entre 1 a 3 vídeos por semana para manter o engajamento algorítmico.\n2. Qualidade: Vídeos em formato 16:9, resolução mínima 1080p, áudio limpo e sem ruídos.\n3. Identidade Visual: Utilize as vinhetas oficiais fornecidas na biblioteca do canal.'),
('support_contact', 'Contato direto: suporte@cosmoalmatv.com.br ou pelo Telegram @SuporteCosmo'),
('youtube_channel_id', 'UCEI3LDmVQceZpC0zagt398Q')
ON CONFLICT (key) DO NOTHING;

-- 5. Tabela de Transações Financeiras (Controle de Caixa)
CREATE TABLE IF NOT EXISTS public.transacoes_financeiras (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    data_transacao DATE NOT NULL DEFAULT CURRENT_DATE,
    tipo VARCHAR(20) NOT NULL, -- ENTRADA or SAIDA
    descricao VARCHAR(255) NOT NULL,
    valor DOUBLE PRECISION NOT NULL,
    categoria VARCHAR(100) NOT NULL, -- Tráfego Pago, Ferramentas IA, Impostos, Cota Condominial, Retenção 30% Adsense, Outros
    status VARCHAR(50) NOT NULL DEFAULT 'PAGO', -- PAGO, PENDENTE_APROVACAO, REJEITADO
    origem VARCHAR(50) NOT NULL DEFAULT 'MANUAL', -- MANUAL, ASAAS
    asaas_id VARCHAR(255),
    mes_referencia VARCHAR(7) NOT NULL, -- Ex: 2026-07
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.transacoes_financeiras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read" ON public.transacoes_financeiras FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.transacoes_financeiras FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.transacoes_financeiras FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.transacoes_financeiras FOR DELETE USING (true);

-- 6. Tabela de Categorias Financeiras
CREATE TABLE IF NOT EXISTS public.categorias_financeiras (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(100) UNIQUE NOT NULL,
    tipo VARCHAR(20) NOT NULL, -- ENTRADA or SAIDA
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.categorias_financeiras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read" ON public.categorias_financeiras FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.categorias_financeiras FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.categorias_financeiras FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.categorias_financeiras FOR DELETE USING (true);

-- Inserir dados padrão iniciais
INSERT INTO public.categorias_financeiras (nome, tipo) VALUES
('Cota Condominial', 'ENTRADA'),
('Retenção 30% Adsense', 'ENTRADA'),
('Tráfego Pago', 'SAIDA'),
('Ferramentas IA', 'SAIDA'),
('Impostos', 'SAIDA'),
('Design/Edição', 'SAIDA'),
('Outros', 'SAIDA')
ON CONFLICT (nome) DO NOTHING;

-- 7. Tabelas da Academia de Treinamentos (Estilo Streaming / LMS)

-- 7.1 Módulos / Trilhas de Treinamento
CREATE TABLE IF NOT EXISTS public.treinamento_modulos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo VARCHAR(255) NOT NULL,
    descricao TEXT,
    icone VARCHAR(50) DEFAULT '🎬',
    ordem INTEGER DEFAULT 0,
    obrigatorio BOOLEAN DEFAULT FALSE,
    ativo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.treinamento_modulos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read" ON public.treinamento_modulos FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.treinamento_modulos FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.treinamento_modulos FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.treinamento_modulos FOR DELETE USING (true);

-- 7.2 Videoaulas do Treinamento
CREATE TABLE IF NOT EXISTS public.treinamento_aulas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    modulo_id UUID NOT NULL REFERENCES public.treinamento_modulos(id) ON DELETE CASCADE,
    titulo VARCHAR(255) NOT NULL,
    descricao TEXT,
    video_provider VARCHAR(50) NOT NULL DEFAULT 'youtube', -- 'youtube' ou 'vimeo'
    video_url VARCHAR(500) NOT NULL,
    thumbnail_url VARCHAR(500),
    duracao_minutos INTEGER DEFAULT 0,
    ordem INTEGER DEFAULT 0,
    materiais_anexos JSONB DEFAULT '[]'::jsonb, -- [{nome: "Manual.pdf", url: "https://...", tipo: "pdf"}]
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.treinamento_aulas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read" ON public.treinamento_aulas FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.treinamento_aulas FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.treinamento_aulas FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.treinamento_aulas FOR DELETE USING (true);

-- 7.3 Progresso dos Criadores
CREATE TABLE IF NOT EXISTS public.treinamento_progresso (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    condomino_id UUID NOT NULL REFERENCES public.condominos(id) ON DELETE CASCADE,
    aula_id UUID NOT NULL REFERENCES public.treinamento_aulas(id) ON DELETE CASCADE,
    concluido BOOLEAN DEFAULT FALSE,
    concluido_em TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(condomino_id, aula_id)
);

ALTER TABLE public.treinamento_progresso ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read" ON public.treinamento_progresso FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.treinamento_progresso FOR INSERT WITH CHECK (true);
-- 7.4 Comentários e Dúvidas das Aulas
CREATE TABLE IF NOT EXISTS public.treinamento_comentarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aula_id UUID NOT NULL REFERENCES public.treinamento_aulas(id) ON DELETE CASCADE,
    autor_id VARCHAR(255),
    autor_nome VARCHAR(255) NOT NULL,
    autor_role VARCHAR(50) NOT NULL DEFAULT 'creator', -- 'admin' ou 'creator'
    comentario TEXT NOT NULL,
    resposta_de_id UUID REFERENCES public.treinamento_comentarios(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.treinamento_comentarios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read" ON public.treinamento_comentarios FOR SELECT USING (true);
CREATE POLICY "Allow all public insert" ON public.treinamento_comentarios FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update" ON public.treinamento_comentarios FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete" ON public.treinamento_comentarios FOR DELETE USING (true);

-- 7.5 Bucket do Supabase Storage para Materiais de Aula (PDFs, ZIPs, Imagens)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'treinamentos',
    'treinamentos',
    true,
    104857600, -- 100MB
    ARRAY['application/pdf', 'application/zip', 'application/x-zip-compressed', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png', 'image/jpeg', 'image/webp', 'text/plain']
)
ON CONFLICT (id) DO NOTHING;

-- Políticas de Leitura Pública e Upload de Materiais
DROP POLICY IF EXISTS "Allow public read on treinamentos storage" ON storage.objects;
DROP POLICY IF EXISTS "Allow public upload on treinamentos storage" ON storage.objects;

CREATE POLICY "Allow public read on treinamentos storage"
ON storage.objects FOR SELECT
USING (bucket_id = 'treinamentos');

CREATE POLICY "Allow public upload on treinamentos storage"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'treinamentos');

CREATE POLICY "Allow public update on treinamentos storage"
ON storage.objects FOR UPDATE
USING (bucket_id = 'treinamentos');

CREATE POLICY "Allow public delete on treinamentos storage"
ON storage.objects FOR DELETE
USING (bucket_id = 'treinamentos');

-- 8. Tabela de Editores (Prestadores Autônomos de Vídeo - Rota 2)
CREATE TABLE IF NOT EXISTS public.editores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    telefone VARCHAR(50), -- DDD + número para wa.me
    chave_pix VARCHAR(255),
    valor_padrao DOUBLE PRECISION DEFAULT 80.00,
    status VARCHAR(20) DEFAULT 'ativo', -- 'ativo', 'inativo'
    observacoes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.editores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read editores" ON public.editores FOR SELECT USING (true);
CREATE POLICY "Allow all public insert editores" ON public.editores FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update editores" ON public.editores FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete editores" ON public.editores FOR DELETE USING (true);

-- 9. Tabela de Demandas / Esteira de Edição
CREATE TABLE IF NOT EXISTS public.demandas_edicao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    condomino_id UUID REFERENCES public.condominos(id) ON DELETE SET NULL,
    editor_id UUID REFERENCES public.editores(id) ON DELETE SET NULL,
    titulo VARCHAR(255) NOT NULL,
    drive_folder_url TEXT NOT NULL,
    prazo_estimado DATE,
    valor DOUBLE PRECISION DEFAULT 80.00,
    instrucoes TEXT,
    status VARCHAR(50) DEFAULT 'BRUTOS_DISPONIVEIS', -- 'BRUTOS_DISPONIVEIS', 'EM_EDICAO', 'AJUSTES_REVISAO', 'PRONTO_PUBLICACAO', 'PUBLICADO'
    check_transcricao BOOLEAN DEFAULT FALSE,
    check_aprovado_criador BOOLEAN DEFAULT FALSE,
    concluido_em TIMESTAMP WITH TIME ZONE,
    mes_competencia VARCHAR(7) NOT NULL, -- Ex: '2026-09'
    notificacao_email_enviada BOOLEAN DEFAULT FALSE,
    notificacao_email_enviada_em TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.demandas_edicao ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read demandas_edicao" ON public.demandas_edicao FOR SELECT USING (true);
CREATE POLICY "Allow all public insert demandas_edicao" ON public.demandas_edicao FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update demandas_edicao" ON public.demandas_edicao FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete demandas_edicao" ON public.demandas_edicao FOR DELETE USING (true);

-- 10. Tabela de Fechamentos Financeiros dos Editores
CREATE TABLE IF NOT EXISTS public.fechamentos_editores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    editor_id UUID NOT NULL REFERENCES public.editores(id) ON DELETE CASCADE,
    mes_competencia VARCHAR(7) NOT NULL, -- Ex: '2026-09'
    qtd_videos INTEGER DEFAULT 0,
    valor_total DOUBLE PRECISION DEFAULT 0,
    status_pagamento VARCHAR(20) DEFAULT 'PENDENTE', -- 'PENDENTE', 'PAGO'
    pago_em TIMESTAMP WITH TIME ZONE,
    comprovante_url TEXT,
    observacoes TEXT,
    extrato_enviado_em TIMESTAMP WITH TIME ZONE,
    transacao_id UUID REFERENCES public.transacoes_financeiras(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(editor_id, mes_competencia)
);

ALTER TABLE public.fechamentos_editores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read fechamentos_editores" ON public.fechamentos_editores FOR SELECT USING (true);
CREATE POLICY "Allow all public insert fechamentos_editores" ON public.fechamentos_editores FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update fechamentos_editores" ON public.fechamentos_editores FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete fechamentos_editores" ON public.fechamentos_editores FOR DELETE USING (true);

-- 11. Tabela de Sócios / Diretoria (Notificações Executivas)
CREATE TABLE IF NOT EXISTS public.socios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    telefone VARCHAR(50),
    ativo BOOLEAN DEFAULT TRUE,
    notificar_email BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.socios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all public read socios" ON public.socios FOR SELECT USING (true);
CREATE POLICY "Allow all public insert socios" ON public.socios FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update socios" ON public.socios FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete socios" ON public.socios FOR DELETE USING (true);

-- 12. Tabela de Convites de Onboarding (Tokens de Convite Seguro)
CREATE TABLE IF NOT EXISTS public.convites_onboarding (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token VARCHAR(64) UNIQUE NOT NULL,
    email VARCHAR(255),
    nome_destinatario VARCHAR(255),
    criado_por VARCHAR(255) NOT NULL,
    usado BOOLEAN DEFAULT FALSE NOT NULL,
    usado_em TIMESTAMP WITH TIME ZONE,
    condomino_id UUID REFERENCES public.condominos(id) ON DELETE SET NULL,
    expira_em TIMESTAMP WITH TIME ZONE NOT NULL,
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_convites_onboarding_token ON public.convites_onboarding(token);
ALTER TABLE public.convites_onboarding ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow public token validation" ON public.convites_onboarding FOR SELECT USING (true);
CREATE POLICY "Allow authenticated manage convites" ON public.convites_onboarding FOR ALL TO authenticated USING (true) WITH CHECK (true);


