import fs from "fs";
import path from "path";
import crypto from "crypto";

const MAX_BROLL_BYTES = 18 * 1024 * 1024; // 18 MB

const IMAGE_MIME_MAP: Record<string, { ext: string; mime: string }> = {
  "image/png": { ext: "png", mime: "image/png" },
  "image/jpeg": { ext: "jpg", mime: "image/jpeg" },
  "image/jpg": { ext: "jpg", mime: "image/jpeg" },
  "image/webp": { ext: "webp", mime: "image/webp" },
};

const EXT_MIME_MAP: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

function sanitizeSegment(raw: string): string | null {
  const clean = path.basename(String(raw || "").trim());
  if (!clean || !/^[a-zA-Z0-9._-]{1,120}$/.test(clean)) return null;
  if (clean.includes("..")) return null;
  return clean;
}

export function getBrollStorageRoot(): string {
  const configured = (process.env.VIDEO_BROLL_STORAGE_DIR || "").trim();
  const baseDir = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), "storage", "video-brolls");
  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
  }
  return baseDir;
}

function validateImageMagicBytes(ext: string, buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  if (ext === "png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === "jpg" || ext === "jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === "webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export function saveBrollImageBuffer(params: {
  jobId: string;
  insertionId: string;
  buffer: Buffer;
  mimeType: string;
}): { filename: string; mimeType: string; sizeBytes: number } {
  const safeJobId = sanitizeSegment(params.jobId);
  if (!safeJobId) throw new Error("jobId inválido para armazenamento de B-Roll.");
  if (!params.buffer || params.buffer.length === 0) {
    throw new Error("Imagem gerada está vazia.");
  }
  if (params.buffer.length > MAX_BROLL_BYTES) {
    throw new Error("Imagem B-Roll excede o limite de 18 MB.");
  }

  const normalizedMime = String(params.mimeType || "image/png").toLowerCase().split(";")[0].trim();
  const meta = IMAGE_MIME_MAP[normalizedMime] || { ext: "png", mime: "image/png" };

  if (!validateImageMagicBytes(meta.ext, params.buffer)) {
    throw new Error(`Bytes da imagem não correspondem ao formato ${meta.ext}.`);
  }

  const safeIns = String(params.insertionId || "broll")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 48);
  const rand = crypto.randomBytes(4).toString("hex");
  const filename = `${safeIns}_${Date.now()}_${rand}.${meta.ext}`;

  const root = getBrollStorageRoot();
  const jobDir = path.resolve(root, safeJobId);
  if (!jobDir.startsWith(root + path.sep)) {
    throw new Error("Diretório de job inválido.");
  }
  if (!fs.existsSync(jobDir)) {
    fs.mkdirSync(jobDir, { recursive: true });
  }

  const destPath = path.resolve(jobDir, filename);
  if (!destPath.startsWith(jobDir + path.sep)) {
    throw new Error("Caminho de arquivo B-Roll inválido.");
  }

  fs.writeFileSync(destPath, params.buffer, { mode: 0o600 });

  return {
    filename,
    mimeType: meta.mime,
    sizeBytes: params.buffer.length,
  };
}

export function readBrollImage(
  jobId: string,
  rawFilename: string
): { buffer: Buffer; contentType: string; safeFilename: string } | null {
  const safeJobId = sanitizeSegment(jobId);
  const safeFilename = sanitizeSegment(rawFilename);
  if (!safeJobId || !safeFilename) return null;

  const ext = (safeFilename.split(".").pop() || "").toLowerCase();
  const contentType = EXT_MIME_MAP[ext];
  if (!contentType) return null;

  const root = getBrollStorageRoot();
  const fullPath = path.resolve(root, safeJobId, safeFilename);
  if (!fullPath.startsWith(root + path.sep)) return null;
  if (!fs.existsSync(fullPath)) return null;

  const stat = fs.statSync(fullPath);
  if (!stat.isFile()) return null;

  return {
    buffer: fs.readFileSync(fullPath),
    contentType,
    safeFilename,
  };
}
