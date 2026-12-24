import crypto from "crypto";
import { NextResponse } from "next/server";

/**
 * Autenticação fail-closed para endpoints chamados pelo container `video-worker`
 * (Google Cloud Run Jobs ou Oracle Cloud Always Free).
 */
export function requireVideoWorkerAuth(request: Request): { error: NextResponse | null } {
  const expected = (process.env.VIDEO_WORKER_SECRET || "").trim();
  if (!expected || expected.length < 24) {
    return {
      error: NextResponse.json(
        { detail: "VIDEO_WORKER_SECRET não configurado no servidor (modo fail-closed)." },
        { status: 503 }
      ),
    };
  }

  const authHeader = (request.headers.get("authorization") || "").trim();
  const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!provided) {
    return {
      error: NextResponse.json({ detail: "Token do worker ausente." }, { status: 401 }),
    };
  }

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return {
      error: NextResponse.json({ detail: "Token do worker inválido." }, { status: 401 }),
    };
  }

  return { error: null };
}
