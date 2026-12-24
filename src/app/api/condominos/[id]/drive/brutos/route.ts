import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { isGoogleDriveConfigured, listCreatorDriveMedia } from "@/lib/services/google-drive";

/**
 * GET /api/condominos/[id]/drive/brutos
 * Permite ao criador (ou gestão) listar os vídeos da sua própria pasta `VIDEOS` no Drive
 * ao clicar em "Enviar p/ Edição" no Estúdio de Pautas V2.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ detail: "Sessão inválida ou expirada." }, { status: 401 });
  }

  try {
    const { id } = await params;
    const condomino = await queryOne<any>(
      `SELECT id, nome_comercial, email, drive_folder_url FROM condominos WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwner =
      user.condomino_id === condomino.id ||
      String(condomino.email || "").toLowerCase() === String(user.email || "").toLowerCase();
    if (!isAdmin && !isOwner) {
      return NextResponse.json({ detail: "Acesso proibido." }, { status: 403 });
    }

    if (!isGoogleDriveConfigured() || !condomino.drive_folder_url) {
      return NextResponse.json({
        drive_configured: isGoogleDriveConfigured(),
        videos_folder_name: "VIDEOS",
        raw_videos: [],
      });
    }

    const media = await listCreatorDriveMedia(condomino.drive_folder_url);
    return NextResponse.json({
      drive_configured: true,
      videos_folder_name: media.videosFolderName,
      raw_videos: media.rawVideos.map((f) => ({
        id: f.id,
        name: f.name,
        size: f.size,
        modifiedTime: f.modifiedTime,
      })),
    });
  } catch (err: any) {
    console.error("[GET /api/condominos/[id]/drive/brutos]", err);
    return NextResponse.json({ detail: err.message || "Falha ao listar vídeos." }, { status: 500 });
  }
}
