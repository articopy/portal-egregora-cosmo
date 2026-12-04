import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET() {
  try {
    const { data, error } = await supabase
      .from("condominos")
      .select("id, nome_comercial, nome_completo, email, drive_folder_url")
      .order("nome_comercial", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data || []);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const { condomino_id, drive_folder_url } = body;

    if (!condomino_id) {
      return NextResponse.json({ error: "condomino_id é obrigatório." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("condominos")
      .update({ drive_folder_url: drive_folder_url || null })
      .eq("id", condomino_id)
      .select("id, nome_comercial, drive_folder_url")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
