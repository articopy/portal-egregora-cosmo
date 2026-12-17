import { z } from "zod";

export const TitleAngleEnum = z.enum([
  "SEO Semântico",
  "Hype / Curiosidade",
  "Busca Direta",
]);

export const TitleOptionSchema = z.object({
  tipo: TitleAngleEnum,
  titulo: z.string().min(4).max(160),
});

export const CreatorDnaSchema = z.object({
  condomino_id: z.string().optional(),
  slug: z.string().optional(),
  apresentador: z.string().optional(),
  nome_programa: z.string().default("Programa Cosmo Alma TV"),
  nicho: z.string().default("Autoconhecimento e Espiritualidade Aplicada"),
  tom_de_voz: z.string().default("Acolhedor, didático, autoral e profundo"),
  publico_alvo: z.string().default("Adultos em busca de clareza e evolução prática"),
  pilares: z.array(z.string()).default([]),
  linhas_vermelhas: z.array(z.string()).default([]),
  notas_reunioes: z.string().default(""),
  vault_sources: z.array(z.string()).default([]),
});

export type CreatorDna = z.infer<typeof CreatorDnaSchema>;

// ============================================================================
// SKILL 1 — Métricas YouTube & Anti-Duplicidade
// ============================================================================
export const CatalogVideoSummarySchema = z.object({
  youtube_video_id: z.string(),
  title: z.string(),
  published_at: z.string().nullable().optional(),
  duration_seconds: z.number().int().nonnegative(),
  is_short: z.boolean(),
  views: z.number().int().nonnegative(),
  likes: z.number().int().nonnegative(),
  comments: z.number().int().nonnegative(),
});

export const Skill1InputSchema = z.object({
  condomino_id: z.string().min(1),
  competencia: z.string().regex(/^\d{4}-\d{2}$/),
  dna: CreatorDnaSchema,
  catalog_videos: z.array(CatalogVideoSummarySchema),
  recent_pautas: z.array(
    z.object({
      id: z.string(),
      titulo: z.string(),
      formato: z.string(),
      status: z.string(),
    })
  ),
});

export const Skill1OutputSchema = z.object({
  blocked_topics_or_angles: z
    .array(
      z.object({
        topic: z.string().min(2),
        reason: z.string().min(2),
      })
    )
    .default([]),
  long_form_opportunities: z
    .array(
      z.object({
        theme_angle: z.string().min(4),
        metric_rationale: z.string().min(4),
        avoids_repetition_check: z.boolean().default(true),
      })
    )
    .min(4)
    .max(8),
  shorts_reference_candidates: z
    .array(
      z.object({
        referenced_youtube_video_id: z.string().min(1),
        referenced_video_title: z.string().min(1),
        fresh_angle_idea: z.string().min(4),
        target_week: z.number().int().min(1).max(4).default(1),
      })
    )
    .min(1)
    .max(20),
  channel_health_summary: z.string().min(4).default("Análise de catálogo concluída."),
});

export type Skill1Input = z.infer<typeof Skill1InputSchema>;
export type Skill1Output = z.infer<typeof Skill1OutputSchema>;

// ============================================================================
// SKILL 2 — Curadoria de Grade Mensal (4 Longos + 12 Shorts)
// ============================================================================
export const Skill2GenerateGridInputSchema = z.object({
  condomino_id: z.string().min(1),
  competencia: z.string().regex(/^\d{4}-\d{2}$/),
  dna: CreatorDnaSchema,
  skill1_report: Skill1OutputSchema,
  available_long_videos: z.array(
    z.object({
      youtube_video_id: z.string(),
      title: z.string(),
      views: z.number().int().nonnegative(),
    })
  ),
});

export const LongFormPautaDraftSchema = z.object({
  semana: z.number().int().min(1).max(4),
  titulo: z.string().min(5).max(180),
  titulos_alternativos: z.array(TitleOptionSchema).min(3).max(3),
  sinopse: z.string().min(15),
  gancho_inicial: z.string().min(10),
  justificativa_viral: z.string().min(10),
});

export const ShortPautaDraftSchema = z.object({
  semana: z.number().int().min(1).max(4),
  titulo: z.string().min(5).max(180),
  titulos_alternativos: z.array(TitleOptionSchema).min(2).max(3).default([]),
  sinopse: z.string().min(10),
  gancho_inicial: z.string().min(8),
  justificativa_viral: z.string().min(8),
  referenced_youtube_video_id: z.string().min(1),
  cta_para_video_longo: z.string().min(5),
});

export const Skill2GenerateGridOutputSchema = z.object({
  dna_compliance: z.object({
    passed: z.boolean(),
    notes: z.string(),
  }),
  long_form_pautas: z.array(LongFormPautaDraftSchema).length(4),
  shorts_pautas: z.array(ShortPautaDraftSchema).length(12),
});

export type Skill2GenerateGridInput = z.infer<typeof Skill2GenerateGridInputSchema>;
export type Skill2GenerateGridOutput = z.infer<typeof Skill2GenerateGridOutputSchema>;

// ============================================================================
// SKILL 2 (MODO COPILOTO) — Triagem de Ideia Original / Edição do Criador
// ============================================================================
export const Skill2ReviewPitchInputSchema = z.object({
  condomino_id: z.string().min(1),
  formato: z.enum(["long_4_month", "short_12_month"]),
  titulo_proposto: z.string().min(3).max(240),
  ideia_ou_sinopse: z.string().min(5).max(3000),
  referenced_youtube_video_id: z.string().nullable().optional(),
  dna: CreatorDnaSchema,
  available_long_videos: z.array(
    z.object({
      youtube_video_id: z.string(),
      title: z.string(),
      views: z.number().int().nonnegative(),
    })
  ),
  dedup_summary: z.object({
    max_similarity: z.number().min(0).max(1),
    is_duplicate: z.boolean(),
    closest_title: z.string().nullable(),
  }),
});

export const Skill2ReviewPitchOutputSchema = z.object({
  violates_red_lines: z.boolean(),
  red_line_reason: z.string().nullable().default(null),
  dna_compliance: z.object({
    passed: z.boolean(),
    notes: z.string(),
  }),
  titulo_recomendado: z.string().min(5).max(180),
  titulos_alternativos: z.array(TitleOptionSchema).min(3).max(3),
  sinopse_aprimorada: z.string().min(15),
  gancho_inicial: z.string().min(10),
  justificativa_viral: z.string().min(10),
  referenced_youtube_video_id: z.string().nullable().default(null),
  sugestoes_melhoria: z
    .array(
      z.object({
        campo: z.string(),
        sugestao: z.string(),
        motivo: z.string(),
      })
    )
    .default([]),
});

export type Skill2ReviewPitchInput = z.infer<typeof Skill2ReviewPitchInputSchema>;
export type Skill2ReviewPitchOutput = z.infer<typeof Skill2ReviewPitchOutputSchema>;

// ============================================================================
// SKILL 3 — Roteiro Completo & Referência Cruzada
// ============================================================================
export const Skill3InputSchema = z.object({
  condomino_id: z.string().min(1),
  formato: z.enum(["long_4_month", "short_12_month"]),
  titulo: z.string().min(4),
  sinopse: z.string().min(5),
  gancho_inicial: z.string().nullable().optional(),
  justificativa_viral: z.string().nullable().optional(),
  referenced_video: z
    .object({
      youtube_video_id: z.string(),
      title: z.string(),
    })
    .nullable()
    .optional(),
  dna: CreatorDnaSchema,
});

export const Skill3OutputSchema = z.object({
  titulo: z.string().min(4),
  duracao_estimada: z.string().min(2),
  referenced_youtube_video_id: z.string().nullable().default(null),
  roteiro_markdown: z.string().min(80),
  teleprompter_text: z.string().min(60),
  nota_liberdade_criativa: z.string().min(10),
});

export type Skill3Input = z.infer<typeof Skill3InputSchema>;
export type Skill3Output = z.infer<typeof Skill3OutputSchema>;

// ============================================================================
// SKILL 4 — SEO/GEO & Embalagem YouTube (Uso Exclusivo Gestão / Otimizador)
// ============================================================================
export const Skill4SeoGeoOutputSchema = z.object({
  titles: z.string().min(20),
  description: z.string().min(40),
  tags: z.string().min(20),
  thumbnail_concept: z.string().min(20),
  thumbnail_overlay_text: z.string().min(2).max(60).default("A CHAVE OCULTA"),
  shopping: z.string().min(10),
  comment: z.string().min(10),
  chapters: z.string().optional().default(""),
  target_queries: z.array(z.string().min(2).max(120)).max(5).optional().default([]),
});

export type Skill4SeoGeoOutput = z.infer<typeof Skill4SeoGeoOutputSchema>;

// ============================================================================
// SKILL 5 — Diretoria & Operação (Síntese Executiva para Sócios)
// ============================================================================
export const Skill5DiretoriaOutputSchema = z.object({
  titulo: z.string().min(5).max(200),
  resumo_executivo_markdown: z.string().min(60),
  saude_geral: z.enum(["Saudável", "Atenção", "Crítico"]).default("Atenção"),
  alertas_criticos: z
    .array(
      z.object({
        area: z.string(),
        severidade: z.enum(["alta", "media", "baixa"]),
        descricao: z.string(),
      })
    )
    .default([]),
  plano_acao: z
    .array(
      z.object({
        prioridade: z.enum(["Alta", "Média", "Baixa"]),
        acao: z.string(),
        tela_portal: z.string(),
      })
    )
    .min(1)
    .max(8),
});

export type Skill5DiretoriaOutput = z.infer<typeof Skill5DiretoriaOutputSchema>;

// ============================================================================
// SKILL 6 — Academia & Onboarding Personalizado (Mentor do Criador)
// ============================================================================
export const Skill6AcademiaOutputSchema = z.object({
  mensagem_mentor: z.string().min(15),
  recomendacoes: z
    .array(
      z.object({
        aula_id: z.string().min(1),
        aula_titulo: z.string().min(2),
        modulo_titulo: z.string().default("Academia Cosmo"),
        motivo_personalizado: z.string().min(10),
        prioridade: z.enum(["Essencial", "Recomendada", "Complementar"]).default("Recomendada"),
      })
    )
    .max(3),
});

export type Skill6AcademiaOutput = z.infer<typeof Skill6AcademiaOutputSchema>;
