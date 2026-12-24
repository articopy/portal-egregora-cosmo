import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { isGoogleDriveConfigured, listCreatorDriveMedia } from "@/lib/services/google-drive";
import {
  GLOBAL_VIDEO_ASSETS_CONFIG_KEY,
  mergeVideoAssets,
} from "@/lib/video-assets";

/**
 * GET /api/admin/drive/brutos?condomino_id=...
 * Lista os vídeos disponíveis na pasta `VIDEOS` (com fallback para pastas legadas)
 * e os artefatos de mídia do criador/canal no Google Drive, retornando também
 * os artefatos padrão mesclados (Global + Criador + Logo do Otimizador YouTube).
 */
export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const condominoId = (searchParams.get("condomino_id") || "").trim();
    if (!condominoId) {
      return NextResponse.json({ detail: "Parâmetro condomino_id é obrigatório." }, { status: 400 });
    }

    const condomino = await queryOne<any>(
      `SELECT id, nome_comercial, nome_completo, drive_folder_url, perfil_editorial
       FROM condominos WHERE id = ? LIMIT 1`,
      [condominoId]
    );
    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    const globalCfgRow = await queryOne<any>(
      "SELECT `value` FROM portal_configs WHERE `key` = ? LIMIT 1",
      [GLOBAL_VIDEO_ASSETS_CONFIG_KEY]
    );

    const mergedAssets = mergeVideoAssets({
      globalAssetsRaw: globalCfgRow?.value,
      creatorPerfilEditorialRaw: condomino.perfil_editorial,
    });

    const driveConfigured = isGoogleDriveConfigured();
    if (!driveConfigured) {
      return NextResponse.json({
        drive_configured: false,
        condomino_id: condomino.id,
        nome_comercial: condomino.nome_comercial,
        drive_folder_url: condomino.drive_folder_url || null,
        videos_folder_name: "VIDEOS",
        output_folder_pattern: "VIDEOS > EDITADOS IA",
        raw_videos: [],
        artifact_files: [],
        default_assets: mergedAssets,
        warning:
          "Google Drive API (Service Account) ainda não configurada no servidor. Defina GOOGLE_DRIVE_SERVICE_ACCOUNT_B64 nas variáveis de ambiente.",
      });
    }

    if (!condomino.drive_folder_url) {
      return NextResponse.json({
        drive_configured: true,
        condomino_id: condomino.id,
        nome_comercial: condomino.nome_comercial,
        drive_folder_url: null,
        videos_folder_name: "VIDEOS",
        output_folder_pattern: "VIDEOS > EDITADOS IA",
        raw_videos: [],
        artifact_files: [],
        default_assets: mergedAssets,
        warning:
          "Este criador ainda não possui uma pasta do Google Drive cadastrada (aba Pastas Drive).",
      });
    }

    const media = await listCreatorDriveMedia(condomino.drive_folder_url);

    // Consulta quais arquivos brutos deste criador já foram usados em jobs recentes (para aviso visual no modal)
    let usedFileMap: Record<string, { status: string; updated_at: string }> = {};
    try {
      const { query } = await import("@/lib/db");
      const recentJobs = await query<any>(
        `SELECT source_drive_file_id, source_drive_files_json, status, updated_at
         FROM video_edit_jobs
         WHERE condomino_id = ? AND status NOT IN ('FAILED', 'REJECTED')
         ORDER BY updated_at DESC LIMIT 40`,
        [condomino.id]
      );
      for (const rj of recentJobs) {
        const meta = { status: String(rj.status || ""), updated_at: String(rj.updated_at || "") };
        if (rj.source_drive_file_id && !usedFileMap[rj.source_drive_file_id]) {
          usedFileMap[rj.source_drive_file_id] = meta;
        }
        try {
          const arr =
            typeof rj.source_drive_files_json === "string"
              ? JSON.parse(rj.source_drive_files_json)
              : rj.source_drive_files_json;
          if (Array.isArray(arr)) {
            for (const f of arr) {
              if (f?.id && !usedFileMap[f.id]) usedFileMap[f.id] = meta;
            }
          }
        } catch {
          // ignora JSON legado
        }
      }
    } catch {
      // não bloqueia listagem
    }

    return NextResponse.json({
      drive_configured: true,
      condomino_id: condomino.id,
      nome_comercial: condomino.nome_comercial,
      drive_folder_url: condomino.drive_folder_url,
      root_folder_id: media.rootFolderId,
      videos_folder_id: media.videosFolderId,
      videos_folder_name: media.videosFolderName,
      is_standard_videos_folder: media.isStandardVideosFolder,
      output_folder_pattern: "VIDEOS > EDITADOS IA",
      raw_videos: media.rawVideos.map((rv) => ({
        ...rv,
        previous_job: usedFileMap[rv.id] || null,
      })),
      artifact_files: media.artifactFiles,
      default_assets: mergedAssets,
    });
  } catch (err: any) {
    console.error("[GET /api/admin/drive/brutos]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao listar vídeos no Google Drive." },
      { status: 500 }
    );
  }
}
