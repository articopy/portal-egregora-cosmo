import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export async function GET(request: Request) {
  const { error } = await requireUser(request);
  if (error) return error;

  try {
    const fechamentos = await query<any>(
      `SELECT * FROM fechamentos_financeiros ORDER BY data_fechamento DESC`
    );
    return NextResponse.json(fechamentos);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
