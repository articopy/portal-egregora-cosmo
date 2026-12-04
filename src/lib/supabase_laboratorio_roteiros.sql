-- Esquema SQL: Módulo Laboratório de Conteúdo & Roteiros Virais por IA
-- Portal Egrégora (Cosmo Alma TV)

-- 1. Tabela de Pautas Sugeridas pela IA (Etapa 1: Pitches Semanais Leves e Temporários)
CREATE TABLE IF NOT EXISTS public.pautas_sugeridas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    condomino_id UUID NOT NULL REFERENCES public.condominos(id) ON DELETE CASCADE,
    nicho_programa TEXT NOT NULL,
    titulo_principal TEXT NOT NULL,
    titulos_alternativos JSONB DEFAULT '[]'::jsonb,  -- Array com 2-3 opções extras de títulos (SEO / Hype / Direto)
    sinopse TEXT NOT NULL,
    justificativa_viral TEXT NOT NULL,               -- Racional algorítmico de retenção e watch time
    gancho_30s TEXT,                                 -- Proposta de abertura dos primeiros 30 segundos
    status VARCHAR(30) DEFAULT 'pendente',           -- 'pendente', 'aceita', 'rejeitada', 'expirada'
    data_geracao DATE NOT NULL DEFAULT CURRENT_DATE,
    expira_em DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days'),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pautas_condomino ON public.pautas_sugeridas(condomino_id);
CREATE INDEX IF NOT EXISTS idx_pautas_status ON public.pautas_sugeridas(status);

-- 2. Tabela de Roteiros Desenvolvidos (Etapa 2: Gerados sob demanda pelo criador, permanentes)
CREATE TABLE IF NOT EXISTS public.roteiros_criador (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    condomino_id UUID NOT NULL REFERENCES public.condominos(id) ON DELETE CASCADE,
    pauta_origem_id UUID REFERENCES public.pautas_sugeridas(id) ON DELETE SET NULL,
    titulo TEXT NOT NULL,
    conteudo_blocos_markdown TEXT NOT NULL,          -- Roteiro completo estruturado nos 4 blocos
    texto_teleprompter TEXT,                         -- Versão em texto limpo / maiúsculas para teleprompter
    shorts_spin_off TEXT,                            -- Orientações de recortes para Shorts
    status VARCHAR(30) DEFAULT 'rascunho',           -- 'rascunho', 'finalizado'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_roteiros_condomino ON public.roteiros_criador(condomino_id);

-- 3. Habilitar RLS e Políticas de Acesso
ALTER TABLE public.pautas_sugeridas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roteiros_criador ENABLE ROW LEVEL SECURITY;

DO $$ 
BEGIN
    DROP POLICY IF EXISTS "Allow all public read pautas_sugeridas" ON public.pautas_sugeridas;
    DROP POLICY IF EXISTS "Allow all public insert pautas_sugeridas" ON public.pautas_sugeridas;
    DROP POLICY IF EXISTS "Allow all public update pautas_sugeridas" ON public.pautas_sugeridas;
    DROP POLICY IF EXISTS "Allow all public delete pautas_sugeridas" ON public.pautas_sugeridas;

    DROP POLICY IF EXISTS "Allow all public read roteiros_criador" ON public.roteiros_criador;
    DROP POLICY IF EXISTS "Allow all public insert roteiros_criador" ON public.roteiros_criador;
    DROP POLICY IF EXISTS "Allow all public update roteiros_criador" ON public.roteiros_criador;
    DROP POLICY IF EXISTS "Allow all public delete roteiros_criador" ON public.roteiros_criador;
END $$;

CREATE POLICY "Allow all public read pautas_sugeridas" ON public.pautas_sugeridas FOR SELECT USING (true);
CREATE POLICY "Allow all public insert pautas_sugeridas" ON public.pautas_sugeridas FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update pautas_sugeridas" ON public.pautas_sugeridas FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete pautas_sugeridas" ON public.pautas_sugeridas FOR DELETE USING (true);

CREATE POLICY "Allow all public read roteiros_criador" ON public.roteiros_criador FOR SELECT USING (true);
CREATE POLICY "Allow all public insert roteiros_criador" ON public.roteiros_criador FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow all public update roteiros_criador" ON public.roteiros_criador FOR UPDATE USING (true);
CREATE POLICY "Allow all public delete roteiros_criador" ON public.roteiros_criador FOR DELETE USING (true);
