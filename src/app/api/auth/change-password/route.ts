import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";
import { hashPassword, requireUser, verifyPassword } from "@/lib/auth";

export async function POST(request: Request) {
  const { user, error } = await requireUser(request);
  if (error || !user) return error!;

  try {
    const body = await request.json().catch(() => ({}));
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

    if (newPassword.length < 10) {
      return NextResponse.json(
        { detail: "A nova senha deve conter pelo menos 10 caracteres." },
        { status: 400 }
      );
    }

    const row = await queryOne<any>(`SELECT password_hash FROM auth_users WHERE id = ? LIMIT 1`, [user.id]);
    if (row?.password_hash && !verifyPassword(currentPassword, row.password_hash)) {
      return NextResponse.json({ detail: "Senha atual incorreta." }, { status: 400 });
    }

    const newHash = hashPassword(newPassword);
    await execute(`UPDATE auth_users SET password_hash = ? WHERE id = ?`, [newHash, user.id]);

    return NextResponse.json({ success: true, message: "Senha atualizada com sucesso." });
  } catch (err: any) {
    console.error("[Auth Change Password] Erro:", err);
    return NextResponse.json({ detail: "Erro interno ao alterar senha." }, { status: 500 });
  }
}
