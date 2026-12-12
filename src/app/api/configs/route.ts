import { NextResponse } from "next/server";
import { execute, query } from "@/lib/db";
import { getAuthenticatedUser, requireAdmin } from "@/lib/auth";

const DEFAULT_CONFIGS = {
  whatsapp_link: "https://chat.whatsapp.com/C7nExemploGrupo",
  onboarding_video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  production_guidelines:
    "1. Frequência: Publique entre 1 a 3 vídeos por semana para manter o engajamento algorítmico.\n2. Qualidade: Vídeos em formato 16:9, resolução mínima 1080p, áudio limpo e sem ruídos.\n3. Identidade Visual: Utilize as vinhetas oficiais fornecidas na biblioteca do canal.",
  support_contact: "Contato direto: suporte@cosmoalmatv.com.br ou pelo Telegram @SuporteCosmo",
  youtube_channel_id: "UCEI3LDmVQceZpC0zagt398Q",
};

export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    let finalConfigs: Record<string, string> = { ...DEFAULT_CONFIGS };

    try {
      const rows = await query<{ key: string; value: string }>(
        `SELECT \`key\`, \`value\` FROM portal_configs`
      );
      for (const item of rows) {
        finalConfigs[item.key] = item.value;
      }
    } catch (dbErr) {
      console.warn("[Configs API] Usando padrões (tabela indisponível):", dbErr);
    }

    // Não expor o link privado do grupo WhatsApp para visitantes não autenticados
    if (!user) {
      return NextResponse.json({
        onboarding_video_url: finalConfigs.onboarding_video_url,
        production_guidelines: finalConfigs.production_guidelines,
        support_contact: finalConfigs.support_contact,
        youtube_channel_id: finalConfigs.youtube_channel_id,
        whatsapp_link: "",
      });
    }

    return NextResponse.json(finalConfigs);
  } catch (err: any) {
    console.error("[Configs API] GET crash:", err);
    return NextResponse.json(DEFAULT_CONFIGS);
  }
}

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const keys = [
      "whatsapp_link",
      "onboarding_video_url",
      "production_guidelines",
      "support_contact",
      "youtube_channel_id",
    ];

    for (const key of keys) {
      if (body[key] !== undefined) {
        await execute(
          `INSERT INTO portal_configs (\`key\`, \`value\`) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
          [key, String(body[key])]
        );
      }
    }

    return NextResponse.json({ success: true, message: "Configurações atualizadas com sucesso." });
  } catch (err: any) {
    console.error("[Configs API] POST crash:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
