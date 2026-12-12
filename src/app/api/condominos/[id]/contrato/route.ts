import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { generateContractDocxBuffer } from "@/lib/services/contract";
import { getAuthenticatedUser, isUserAdmin, verifyContractDownloadToken } from "@/lib/auth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const downloadToken = searchParams.get("token");

    const condomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);
    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    // Segurança PII: exige sessão autenticada (Admin ou titular) OU token HMAC temporário de onboarding
    const hasValidOnboardingToken = verifyContractDownloadToken(id, downloadToken);

    if (!hasValidOnboardingToken) {
      const user = await getAuthenticatedUser(request);
      if (!user) {
        return NextResponse.json(
          { detail: "Acesso não autorizado. Faça login ou utilize o link seguro gerado no cadastro." },
          { status: 401 }
        );
      }

      const isAdmin = isUserAdmin(user);
      const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();

      if (!isAdmin && !isOwnRecord) {
        return NextResponse.json(
          { detail: "Acesso proibido. Você não tem permissão para baixar este contrato." },
          { status: 403 }
        );
      }
    }

    const buffer = generateContractDocxBuffer({
      nomeCompleto: condomino.nome_completo,
      nomeComercial: condomino.nome_comercial,
      razaoSocial: condomino.razao_social,
      cnpjCpf: condomino.cnpj_cpf,
      email: condomino.email,
      chavePix: condomino.chave_pix,
      youtubeId: condomino.youtube_id,
      genero: condomino.genero,
      estadoCivil: condomino.estado_civil,
      cep: condomino.cep,
      endereco: condomino.endereco,
      cidade: condomino.cidade,
      uf: condomino.uf,
      pais: condomino.pais,
    });

    const safeName = (condomino.contrato_path || `contrato_${condomino.nome_comercial}.docx`)
      .replace(/[^a-zA-Z0-9._-]/g, "_");

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    console.error("Error downloading contract:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
