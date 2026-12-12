"use client";

export interface ClientAuthUser {
  id: string;
  email: string;
  nome: string | null;
  role: "admin" | "producao" | "creator";
  condomino_id: string | null;
  isAdmin: boolean;
}

/**
 * Consulta o usuário autenticado atual via cookie HttpOnly (MySQL session).
 */
export async function fetchCurrentUser(): Promise<ClientAuthUser | null> {
  try {
    const res = await fetch("/api/auth/me", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.user || null;
  } catch {
    return null;
  }
}

export async function logoutCurrentUser(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // ignore
  }
}
