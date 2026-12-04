import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import crypto from "crypto";

export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user || !isUserAdmin(user)) {
      return NextResponse.json({ detail: "Acesso não autorizado. Apenas administradores." }, { status: 403 });
    }

    const { data: convites, error } = await supabase
      .from("convites_onboarding")
      .select(`
        *,
        condomino:condomino_id (
          id,
          nome_comercial,
          email,
          status
        )
      `)
      .order("criado_em", { ascending: false });

    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 500 });
    }

    return NextResponse.json(convites);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user || !isUserAdmin(user)) {
      return NextResponse.json({ detail: "Acesso não autorizado. Apenas administradores." }, { status: 403 });
    }

    const body = await request.json();
    const { email, nome_destinatario, dias_validade = 7 } = body;

    // Gerar token criptográfico único e seguro
    const token = crypto.randomBytes(24).toString("hex");

    const validadeDias = Math.max(1, Math.min(30, Number(dias_validade) || 7));
    const expiraEm = new Date();
    expiraEm.setDate(expiraEm.getDate() + validadeDias);

    const { data: novoConvite, error } = await supabase
      .from("convites_onboarding")
      .insert({
        token,
        email: email ? email.trim().toLowerCase() : null,
        nome_destinatario: nome_destinatario ? nome_destinatario.trim() : null,
        criado_por: user.email || "admin",
        usado: false,
        expira_em: expiraEm.toISOString()
      })
      .select()
      .single();

    if (error) {
      console.error("Erro ao criar convite:", error);
      return NextResponse.json({ detail: error.message }, { status: 500 });
    }

    return NextResponse.json(novoConvite, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user || !isUserAdmin(user)) {
      return NextResponse.json({ detail: "Acesso não autorizado. Apenas administradores." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ detail: "ID do convite não informado." }, { status: 400 });
    }

    const { error } = await supabase
      .from("convites_onboarding")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 500 });
    }

    return NextResponse.json({ status: "success", message: "Convite removido com sucesso." });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
