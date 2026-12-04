import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET() {
  try {
    const { data, error } = await supabase
      .from("editores")
      .select("*")
      .order("nome", { ascending: true });

    if (error) {
      console.error("[API Editores] Erro ao listar editores:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data || []);
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { nome, email, telefone, chave_pix, valor_padrao, status, observacoes } = body;

    if (!nome || !email) {
      return NextResponse.json({ error: "Nome e e-mail são obrigatórios." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("editores")
      .insert([
        {
          nome,
          email,
          telefone: telefone || null,
          chave_pix: chave_pix || null,
          valor_padrao: valor_padrao !== undefined ? Number(valor_padrao) : 80,
          status: status || "ativo",
          observacoes: observacoes || null,
        },
      ])
      .select()
      .single();

    if (error) {
      console.error("[API Editores] Erro ao cadastrar editor:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const { id, nome, email, telefone, chave_pix, valor_padrao, status, observacoes } = body;

    if (!id) {
      return NextResponse.json({ error: "ID do editor é obrigatório." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("editores")
      .update({
        nome,
        email,
        telefone: telefone || null,
        chave_pix: chave_pix || null,
        valor_padrao: valor_padrao !== undefined ? Number(valor_padrao) : 80,
        status: status || "ativo",
        observacoes: observacoes || null,
      })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("[API Editores] Erro ao atualizar editor:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
