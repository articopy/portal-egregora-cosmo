import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db";
import {
  GLOBAL_VIDEO_ASSETS_CONFIG_KEY,
  VideoAssetsConfigSchema,
  mergeVideoAssets,
} from "@/lib/video-assets";

/**
 * GET /api/admin/video-assets?condomino_id=...
 * Retorna os artefatos de edição (Logo Cosmo, Logo Criador, Abertura, Encerramento,
 * Avatares Chromakey fundo verde e Trilha) no padrão do Otimizador YouTube.
 */
export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const condominoId = (searchParams.get("condomino_id") || "").trim();

    const globalRow = await queryOne<any>(
      "SELECT `value` FROM portal_configs WHERE `key` = ? LIMIT 1",
      [GLOBAL_VIDEO_ASSETS_CONFIG_KEY]
    );

    let creatorRow: any = null;
    if (condominoId) {
      creatorRow = await queryOne<any>(
        "SELECT id, nome_comercial, perfil_editorial FROM condominos WHERE id = ? LIMIT 1",
        [condominoId]
      );
    }

    const merged = mergeVideoAssets({
      globalAssetsRaw: globalRow?.value,
      creatorPerfilEditorialRaw: creatorRow?.perfil_editorial,
    });

    return NextResponse.json({
      scope: condominoId ? "creator" : "global",
      condomino_id: condominoId || null,
      assets: merged,
    });
  } catch (err: any) {
    console.error("[GET /api/admin/video-assets]", err);
    return NextResponse.json({ detail: err.message || "Falha ao carregar artefatos." }, { status: 500 });
  }
}

/**
 * PUT /api/admin/video-assets
 * Fixa os artefatos configurados como padrão oficial do Criador (`scope: 'creator'`)
 * ou padrão institucional global da Cosmo Alma TV (`scope: 'global'`),
 * replicando o comportamento do Otimizador YouTube.
 */
export async function PUT(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const scope = body?.scope === "global" ? "global" : "creator";
    const condominoId = String(body?.condomino_id || "").trim();
    const parsed = VideoAssetsConfigSchema.safeParse(body?.assets);

    if (!parsed.success) {
      return NextResponse.json(
        { detail: "Configuração de artefatos inválida.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    if (scope === "global") {
      await execute(
        "INSERT INTO portal_configs (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)",
        [GLOBAL_VIDEO_ASSETS_CONFIG_KEY, JSON.stringify(parsed.data)]
      );
      return NextResponse.json({
        status: "ok",
        scope: "global",
        assets: parsed.data,
        message: "Artefatos padrão da Cosmo Alma TV salvos com sucesso!",
      });
    }

    if (!condominoId) {
      return NextResponse.json(
        { detail: "Informe condomino_id para salvar como padrão do criador." },
        { status: 400 }
      );
    }

    const creator = await queryOne<any>(
      "SELECT id, nome_comercial, perfil_editorial FROM condominos WHERE id = ? LIMIT 1",
      [condominoId]
    );
    if (!creator) {
      return NextResponse.json({ detail: "Criador não encontrado." }, { status: 404 });
    }

    let currentPerfil: Record<string, any> = {};
    if (creator.perfil_editorial) {
      if (typeof creator.perfil_editorial === "string") {
        try {
          currentPerfil = JSON.parse(creator.perfil_editorial) || {};
        } catch {
          currentPerfil = {};
        }
      } else if (typeof creator.perfil_editorial === "object") {
        currentPerfil = { ...creator.perfil_editorial };
      }
    }

    // Mantém sincronia de logo_url se o usuário atualizou a logo do criador aqui
    const nextLogoUrl = parsed.data.creator_logo?.source_url || currentPerfil.logo_url || "";
    const updatedPerfil = {
      ...currentPerfil,
      ...(nextLogoUrl ? { logo_url: nextLogoUrl } : {}),
      video_assets: parsed.data,
    };

    await execute("UPDATE condominos SET perfil_editorial = ? WHERE id = ?", [
      JSON.stringify(updatedPerfil),
      condominoId,
    ]);

    return NextResponse.json({
      status: "ok",
      scope: "creator",
      condomino_id: condominoId,
      assets: parsed.data,
      message: `Artefatos de edição fixados como padrão oficial de ${creator.nome_comercial}!`,
    });
  } catch (err: any) {
    console.error("[PUT /api/admin/video-assets]", err);
    return NextResponse.json({ detail: err.message || "Falha ao salvar artefatos." }, { status: 500 });
  }
}
