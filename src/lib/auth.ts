export function getAdminEmails(): string[] {
  const envAdmins = process.env.ADMIN_EMAILS
    ? process.env.ADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [];
  const defaultAdmins = [
    "admin@portal.cosmoalmatv.com.br",
    "alexandre.p@portal.cosmoalmatv.com.br",
    "marcos.caram@portal.cosmoalmatv.com.br",
    "carlos.falcon@portal.cosmoalmatv.com.br",
    "articopyagencia@gmail.com",
    "marcos.caram@gmail.com",
    "alexandre.tjk@gmail.com"
  ];
  return Array.from(new Set([...defaultAdmins, ...envAdmins]));
}

export const adminEmails = getAdminEmails();

/**
 * Checks if a given email is in the administrator list.
 */
export function isEmailAdmin(email?: string): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.toLowerCase());
}

/**
 * Checks if an authenticated user object represents an administrator,
 * either by their email address, user_metadata role, or app_metadata role.
 */
export function isUserAdmin(user: any): boolean {
  if (!user) return false;
  const email = user.email || "";
  return (
    isEmailAdmin(email) ||
    user.user_metadata?.role === "admin" ||
    user.app_metadata?.role === "admin"
  );
}

/**
 * Validates the Authorization header token directly against Supabase auth.
 * Returns the user object if valid, or null otherwise.
 */
export async function getAuthenticatedUser(request: Request) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.replace("Bearer ", "");
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

  if (!supabaseUrl || !supabaseKey) {
    console.warn("Supabase credentials missing during token validation.");
    return null;
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        "apikey": supabaseKey,
        "Authorization": `Bearer ${token}`
      }
    });

    if (!response.ok) {
      return null;
    }

    const user = await response.json();
    return user;
  } catch (err) {
    console.error("Token verification failed in getAuthenticatedUser:", err);
    return null;
  }
}

/**
 * Exige um usuário autenticado. Retorna `{ user }` ou `{ error }` (resposta 401 pronta).
 */
export async function requireUser(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return { user: null, error: Response.json({ detail: "Não autenticado." }, { status: 401 }) };
  }
  return { user, error: null };
}

/**
 * Exige um administrador autenticado. Retorna `{ user }` ou `{ error }` (401/403 pronto).
 */
export async function requireAdmin(request: Request) {
  const { user, error } = await requireUser(request);
  if (error) return { user: null, error };
  if (!isUserAdmin(user)) {
    return { user: null, error: Response.json({ detail: "Acesso restrito a administradores." }, { status: 403 }) };
  }
  return { user, error: null };
}
