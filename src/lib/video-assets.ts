import { z } from "zod";

export type OverlayPosition =
  | "top_left"
  | "top_right"
  | "top_center"
  | "bottom_left"
  | "bottom_center"
  | "bottom_right";

export const OverlayPositionSchema = z.enum([
  "top_left",
  "top_right",
  "top_center",
  "bottom_left",
  "bottom_center",
  "bottom_right",
]);

export function normalizeDriveFileId(raw: string | null | undefined): string {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (/^[a-zA-Z0-9_-]{15,80}$/.test(val)) return val;
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{15,80})/,
    /\/folders\/([a-zA-Z0-9_-]{15,80})/,
    /[?&]id=([a-zA-Z0-9_-]{15,80})/,
  ];
  for (const re of patterns) {
    const m = val.match(re);
    if (m?.[1]) return m[1];
  }
  return val;
}

const driveIdField = z
  .string()
  .max(1000)
  .optional()
  .default("")
  .transform((v) => normalizeDriveFileId(v));

export const DriveAssetRefSchema = z.object({
  enabled: z.boolean().default(false),
  drive_file_id: driveIdField,
  file_name: z.string().max(300).optional().default(""),
  url: z.string().max(1000).optional().default(""),
});

export const LogoOverlayConfigSchema = z.object({
  enabled: z.boolean().default(false),
  position: OverlayPositionSchema.default("top_right"),
  width_px: z.number().int().min(48).max(520).default(150),
  opacity: z.number().min(0.1).max(1).default(0.95),
  drive_file_id: driveIdField,
  file_name: z.string().max(300).optional().default(""),
  source_url: z.string().max(5_000_000).optional().default(""),
});

export const ChromakeyOverlaySchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  enabled: z.boolean().default(true),
  drive_file_id: driveIdField,
  file_name: z.string().max(300).optional().default(""),
  url: z.string().max(1000).optional().default(""),
  position: OverlayPositionSchema.default("bottom_right"),
  scale_pct: z.number().int().min(12).max(100).default(32),
  chroma_color: z
    .string()
    .regex(/^#?[0-9a-fA-F]{6}$/)
    .default("#00FF00"),
  similarity: z.number().min(0.05).max(0.6).default(0.28),
  blend: z.number().min(0.0).max(0.5).default(0.12),
  trigger: z.enum(["start", "cta_middle", "end", "custom_sec"]).default("cta_middle"),
  trigger_sec: z.number().min(0).max(14400).optional(),
  mute_audio: z.boolean().default(true),
});

export const BackgroundMusicConfigSchema = z.object({
  enabled: z.boolean().default(false),
  drive_file_id: driveIdField,
  file_name: z.string().max(300).optional().default(""),
  url: z.string().max(1000).optional().default(""),
  volume_db: z.number().min(-40).max(-6).default(-24),
});

export const VideoAssetsConfigSchema = z.object({
  cosmo_logo: LogoOverlayConfigSchema.default({
    enabled: true,
    position: "top_right",
    width_px: 150,
    opacity: 0.95,
    drive_file_id: "",
    file_name: "Logo Cosmo Alma TV",
    source_url: "/logo.png",
  }),
  creator_logo: LogoOverlayConfigSchema.default({
    enabled: true,
    position: "top_left",
    width_px: 260,
    opacity: 0.95,
    drive_file_id: "",
    file_name: "",
    source_url: "",
  }),
  intro_video: DriveAssetRefSchema.default({
    enabled: false,
    drive_file_id: "",
    file_name: "",
    url: "",
  }),
  outro_video: DriveAssetRefSchema.default({
    enabled: false,
    drive_file_id: "",
    file_name: "",
    url: "",
  }),
  chromakey_overlays: z.array(ChromakeyOverlaySchema).max(6).default([]),
  background_music: BackgroundMusicConfigSchema.default({
    enabled: false,
    drive_file_id: "",
    file_name: "",
    url: "",
    volume_db: -24,
  }),
});

export type VideoAssetsConfig = z.infer<typeof VideoAssetsConfigSchema>;
export type ChromakeyOverlay = z.infer<typeof ChromakeyOverlaySchema>;

export const SourceDriveFileItemSchema = z.object({
  id: z.string().min(1).max(1000).transform((v) => normalizeDriveFileId(v)),
  name: z.string().min(1).max(500).default("video_bruto.mp4"),
  size: z.number().nonnegative().optional().nullable(),
});

export type SourceDriveFileItem = z.infer<typeof SourceDriveFileItemSchema>;

export type VisualInsertionsDensity = "off" | "subtle" | "balanced" | "dynamic";
export type BrollDisplayMode = "fullscreen" | "pip_gold";
export type CalloutStyle = "ouro_mistico" | "lower_third" | "citacao_card";
export type VisualInsertionType =
  | "image_ai_ken_burns"
  | "support_media"
  | "callout_text"
  | "zoom_emphasis";

export const VisualInsertionItemSchema = z.object({
  id: z.string().min(1).max(80),
  enabled: z.boolean().default(true),
  anchor_segment_id: z.number().int().optional().nullable(),
  start_sec: z.number().min(0).default(0),
  duration_sec: z.number().min(1.5).max(15).default(4.5),
  spoken_excerpt: z.string().max(400).optional().default(""),
  type: z
    .enum(["image_ai_ken_burns", "support_media", "callout_text", "zoom_emphasis"])
    .default("image_ai_ken_burns"),
  display_mode: z.enum(["fullscreen", "pip_gold"]).default("fullscreen"),
  description_pt: z.string().max(500).optional().default(""),
  visual_prompt_en: z.string().max(1200).optional().default(""),
  callout_text: z.string().max(140).optional().default(""),
  callout_style: z.enum(["ouro_mistico", "lower_third", "citacao_card"]).default("ouro_mistico"),
  drive_file_id: driveIdField,
  drive_file_name: z.string().max(300).optional().default(""),
  broll_asset_filename: z.string().max(260).optional().default(""),
  preview_url: z.string().max(600).optional().default(""),
  status: z.enum(["pending", "generated", "ready", "error"]).optional().default("pending"),
});

export type VisualInsertionItem = z.infer<typeof VisualInsertionItemSchema>;

export const VideoEditPresetSchema = z.object({
  profile: z.enum(["reflexivo", "dinamico", "didatico"]).default("dinamico"),
  max_silence_ms: z.number().int().min(300).max(2000).default(800),
  padding_ms: z.number().int().min(40).max(300).default(110),
  crossfade_ms: z.number().int().min(0).max(120).default(25),
  burn_subtitles: z.boolean().default(true),
  subtitle_style: z
    .enum(["cosmo_clean_gold", "cosmo_white_bold", "cosmo_minimal"])
    .default("cosmo_clean_gold"),
  crop_mode: z.enum(["auto", "center_9_16", "keep_original"]).default("auto"),
  target_lufs: z.number().min(-20).max(-10).default(-14),
  visual_insertions_density: z.enum(["off", "subtle", "balanced", "dynamic"]).default("subtle"),
  broll_display_mode: z.enum(["fullscreen", "pip_gold"]).default("fullscreen"),
  enable_callouts: z.boolean().default(true),
  enable_zoom_emphasis: z.boolean().default(true),
  editorial_notes: z.string().max(2500).optional().default(""),
});

export type VideoEditPreset = z.infer<typeof VideoEditPresetSchema>;

export const GLOBAL_VIDEO_ASSETS_CONFIG_KEY = "video_editing_global_assets";

export function getDefaultVideoAssets(): VideoAssetsConfig {
  return VideoAssetsConfigSchema.parse({});
}

export function getDefaultPresetForFormat(format: "short_9_16" | "long_16_9", programName?: string): VideoEditPreset {
  const lower = String(programName || "").toLowerCase();
  const isReflexive =
    lower.includes("pao") ||
    lower.includes("pão") ||
    lower.includes("cartas") ||
    lower.includes("sabedoria") ||
    lower.includes("vozes");

  if (format === "short_9_16") {
    return VideoEditPresetSchema.parse({
      profile: "dinamico",
      max_silence_ms: isReflexive ? 850 : 700,
      padding_ms: 100,
      crossfade_ms: 20,
      burn_subtitles: true,
      subtitle_style: "cosmo_clean_gold",
      crop_mode: "auto",
      target_lufs: -14,
      visual_insertions_density: "balanced",
      broll_display_mode: "fullscreen",
      enable_callouts: true,
      enable_zoom_emphasis: true,
      editorial_notes: "",
    });
  }

  return VideoEditPresetSchema.parse({
    profile: isReflexive ? "reflexivo" : "didatico",
    max_silence_ms: isReflexive ? 1050 : 850,
    padding_ms: 130,
    crossfade_ms: 30,
    burn_subtitles: false,
    subtitle_style: "cosmo_minimal",
    crop_mode: "keep_original",
    target_lufs: -14,
    visual_insertions_density: "subtle",
    broll_display_mode: "fullscreen",
    enable_callouts: true,
    enable_zoom_emphasis: true,
    editorial_notes: "",
  });
}

function safeParseJsonObject(raw: any): Record<string, any> | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function mergeDriveRefLayer(
  baseRef: VideoAssetsConfig["intro_video"],
  globalRef: any,
  creatorRef: any,
  overrideRef: any
) {
  let acc: Record<string, any> = { ...baseRef };
  if (globalRef && typeof globalRef === "object" && (globalRef.drive_file_id || globalRef.enabled)) {
    acc = { ...acc, ...globalRef };
  }
  // Um perfil do criador salvo sem vinheta (`enabled: false` + `drive_file_id: ""`) NÃO apaga a vinheta Global
  if (creatorRef && typeof creatorRef === "object") {
    const creatorHasId = Boolean(String(creatorRef.drive_file_id || "").trim());
    if (creatorHasId) {
      acc = { ...acc, ...creatorRef };
    }
  }
  // Override explícito enviado pelo modal no disparo do job sempre prevalece
  if (overrideRef && typeof overrideRef === "object") {
    acc = { ...acc, ...overrideRef };
  }
  const parsed = DriveAssetRefSchema.safeParse(acc);
  return parsed.success ? parsed.data : baseRef;
}

/**
 * Mescla artefatos na seguinte ordem de prioridade (igual ao Otimizador YouTube):
 * 1. Padrão Global da Cosmo Alma TV (`portal_configs.video_editing_global_assets`)
 * 2. Padrão do Criador (`condominos.perfil_editorial.video_assets` + `perfil_editorial.logo_url`)
 * 3. Overrides pontuais escolhidos no job atual
 *
 * Cada bloco é validado isoladamente para que um problema em 1 artefato (ex.: logo grande)
 * NUNCA zere vinhetas de abertura/encerramento ou avatares.
 */
export function mergeVideoAssets(params: {
  globalAssetsRaw?: any;
  creatorPerfilEditorialRaw?: any;
  overrideAssetsRaw?: any;
}): VideoAssetsConfig {
  const base = getDefaultVideoAssets();
  const globalObj = safeParseJsonObject(params.globalAssetsRaw) || {};
  const perfilObj = safeParseJsonObject(params.creatorPerfilEditorialRaw) || {};
  const creatorAssetsObj = safeParseJsonObject(perfilObj.video_assets) || {};
  const overrideObj = safeParseJsonObject(params.overrideAssetsRaw) || {};

  const creatorOtimizadorLogo =
    typeof perfilObj.logo_url === "string" && perfilObj.logo_url.trim()
      ? perfilObj.logo_url.trim()
      : "";

  const cosmoLogoParsed = LogoOverlayConfigSchema.safeParse({
    ...base.cosmo_logo,
    ...(globalObj.cosmo_logo || {}),
    ...(creatorAssetsObj.cosmo_logo || {}),
    ...(overrideObj.cosmo_logo || {}),
  });

  const creatorLogoParsed = LogoOverlayConfigSchema.safeParse({
    ...base.creator_logo,
    ...(globalObj.creator_logo || {}),
    ...(creatorOtimizadorLogo ? { source_url: creatorOtimizadorLogo, enabled: true } : {}),
    ...(creatorAssetsObj.creator_logo || {}),
    ...(overrideObj.creator_logo || {}),
  });

  const introVideo = mergeDriveRefLayer(
    base.intro_video,
    globalObj.intro_video,
    creatorAssetsObj.intro_video,
    overrideObj.intro_video
  );

  const outroVideo = mergeDriveRefLayer(
    base.outro_video,
    globalObj.outro_video,
    creatorAssetsObj.outro_video,
    overrideObj.outro_video
  );

  const rawChromakey = Array.isArray(overrideObj.chromakey_overlays)
    ? overrideObj.chromakey_overlays
    : Array.isArray(creatorAssetsObj.chromakey_overlays) && creatorAssetsObj.chromakey_overlays.length > 0
      ? creatorAssetsObj.chromakey_overlays
      : Array.isArray(globalObj.chromakey_overlays)
        ? globalObj.chromakey_overlays
        : base.chromakey_overlays;

  const chromakeyParsed = z.array(ChromakeyOverlaySchema).max(6).safeParse(rawChromakey);

  let bgAcc: Record<string, any> = { ...base.background_music };
  if (globalObj.background_music?.drive_file_id) {
    bgAcc = { ...bgAcc, ...globalObj.background_music };
  }
  if (creatorAssetsObj.background_music?.drive_file_id) {
    bgAcc = { ...bgAcc, ...creatorAssetsObj.background_music };
  }
  if (overrideObj.background_music && typeof overrideObj.background_music === "object") {
    bgAcc = { ...bgAcc, ...overrideObj.background_music };
  }
  const bgParsed = BackgroundMusicConfigSchema.safeParse(bgAcc);

  return {
    cosmo_logo: cosmoLogoParsed.success ? cosmoLogoParsed.data : base.cosmo_logo,
    creator_logo: creatorLogoParsed.success ? creatorLogoParsed.data : base.creator_logo,
    intro_video: introVideo,
    outro_video: outroVideo,
    chromakey_overlays: chromakeyParsed.success ? chromakeyParsed.data : base.chromakey_overlays,
    background_music: bgParsed.success ? bgParsed.data : base.background_music,
  };
}

export function formatVideoJobRow(r: any) {
  const parseJson = (raw: any) => {
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const asBool = (v: any) => v === true || v === 1 || v === "1";

  const parsedSourceFiles = parseJson(r.source_drive_files_json);
  const sourceDriveFiles: SourceDriveFileItem[] =
    Array.isArray(parsedSourceFiles) && parsedSourceFiles.length > 0
      ? parsedSourceFiles
      : r.source_drive_file_id
        ? [
            {
              id: r.source_drive_file_id,
              name: r.source_drive_file_name || "video_bruto.mp4",
              size: r.source_size_bytes ? Number(r.source_size_bytes) : null,
            },
          ]
        : [];

  return {
    id: r.id,
    demanda_edicao_id: r.demanda_edicao_id,
    pauta_v2_id: r.pauta_v2_id || null,
    condomino_id: r.condomino_id,
    mode: r.mode,
    format: r.format,
    require_plan_approval: asBool(r.require_plan_approval),
    source_drive_file_id: r.source_drive_file_id,
    source_drive_file_name: r.source_drive_file_name,
    source_drive_files: sourceDriveFiles,
    source_size_bytes: r.source_size_bytes ? Number(r.source_size_bytes) : null,
    output_drive_folder_id: r.output_drive_folder_id || null,
    output_drive_folder_url: r.output_drive_folder_url || null,
    output_video_file_id: r.output_video_file_id || null,
    output_video_url: r.output_video_url || null,
    preview_embed_url: r.output_video_file_id
      ? `https://drive.google.com/file/d/${r.output_video_file_id}/preview`
      : null,
    status: r.status,
    progress_pct: Number(r.progress_pct || 0),
    progress_label: r.progress_label || null,
    preset: parseJson(r.preset_json),
    assets: parseJson(r.assets_json),
    edit_plan: parseJson(r.edit_plan_json),
    has_transcript_txt: Boolean(r.transcript_txt && String(r.transcript_txt).length > 0),
    has_transcript_srt: Boolean(r.transcript_srt && String(r.transcript_srt).length > 0),
    chapters: parseJson(r.chapters_json) || [],
    duration_original_sec:
      r.duration_original_sec !== null && r.duration_original_sec !== undefined
        ? Number(r.duration_original_sec)
        : null,
    duration_final_sec:
      r.duration_final_sec !== null && r.duration_final_sec !== undefined
        ? Number(r.duration_final_sec)
        : null,
    retakes_removed_count: Number(r.retakes_removed_count || 0),
    worker_execution_id: r.worker_execution_id || null,
    error_message: r.error_message || null,
    created_by: r.created_by || null,
    approved_by: r.approved_by || null,
    approved_at: r.approved_at || null,
    started_at: r.started_at || null,
    finished_at: r.finished_at || null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}
