import fs from "fs";
import path from "path";
import crypto from "crypto";

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_EXTENSIONS: Record<string, { mime: string; tipo: "pdf" | "outro" }> = {
  pdf: { mime: "application/pdf", tipo: "pdf" },
  zip: { mime: "application/zip", tipo: "outro" },
  doc: { mime: "application/msword", tipo: "outro" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", tipo: "outro" },
  png: { mime: "image/png", tipo: "outro" },
  jpg: { mime: "image/jpeg", tipo: "outro" },
  jpeg: { mime: "image/jpeg", tipo: "outro" },
  webp: { mime: "image/webp", tipo: "outro" },
  txt: { mime: "text/plain; charset=utf-8", tipo: "outro" },
};

/**
 * Pasta protegida fora de `public/` para armazenamento seguro na Hostinger.
 */
export function getStorageDir(): string {
  const configured = (process.env.STORAGE_DIR || "").trim();
  const baseDir = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), "storage", "treinamentos");

  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
  }
  return baseDir;
}

function matchesMagicBytes(ext: string, buffer: Buffer): boolean {
  if (buffer.length < 4) return ext === "txt";
  switch (ext) {
    case "pdf":
      return buffer.subarray(0, 4).toString("ascii") === "%PDF";
    case "zip":
    case "docx":
      return buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
    case "doc":
      return buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
    case "png":
      return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    case "jpg":
    case "jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "txt":
      // Rejeita arquivos binários (byte nulo) ou HTML/script disfarçado
      if (buffer.includes(0x00)) return false;
      return true;
    default:
      return false;
  }
}

export async function saveTrainingMaterial(file: File): Promise<{
  storedName: string;
  originalName: string;
  url: string;
  tipo: "pdf" | "outro";
  size: number;
}> {
  if (file.size <= 0) {
    throw new Error("Arquivo vazio.");
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(`Arquivo excede o limite máximo de ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB.`);
  }

  const originalName = path.basename(file.name || "material.pdf");
  const ext = (originalName.split(".").pop() || "").toLowerCase();

  const meta = ALLOWED_EXTENSIONS[ext];
  if (!meta) {
    throw new Error(
      `Extensão '.${ext}' não permitida. Permitidos: ${Object.keys(ALLOWED_EXTENSIONS).join(", ")}.`
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new Error("Arquivo excede o limite máximo permitido.");
  }

  if (!matchesMagicBytes(ext, buffer)) {
    throw new Error(`Conteúdo do arquivo não corresponde ao formato '.${ext}' declarado.`);
  }

  const sanitizedBase = originalName
    .replace(/\.[^/.]+$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);

  const randomSuffix = crypto.randomBytes(6).toString("hex");
  const storedName = `${Date.now()}_${randomSuffix}_${sanitizedBase || "anexo"}.${ext}`;

  const dir = getStorageDir();
  const destPath = path.resolve(dir, storedName);
  if (!destPath.startsWith(dir + path.sep)) {
    throw new Error("Caminho de destino inválido.");
  }

  fs.writeFileSync(destPath, buffer, { mode: 0o600 });

  return {
    storedName,
    originalName,
    url: `/api/treinamentos/arquivos/${encodeURIComponent(storedName)}`,
    tipo: meta.tipo,
    size: buffer.length,
  };
}

export function readTrainingMaterial(rawFilename: string): {
  buffer: Buffer;
  contentType: string;
  safeFilename: string;
} | null {
  const safeFilename = path.basename(rawFilename);
  if (!/^[a-zA-Z0-9._-]+$/.test(safeFilename)) {
    return null;
  }

  const ext = (safeFilename.split(".").pop() || "").toLowerCase();
  const meta = ALLOWED_EXTENSIONS[ext];
  if (!meta) {
    return null;
  }

  const dir = getStorageDir();
  const fullPath = path.resolve(dir, safeFilename);
  let resolvedFile: string | null = null;

  if (fullPath.startsWith(dir + path.sep) && fs.existsSync(fullPath)) {
    resolvedFile = fullPath;
  } else {
    const bundledDir = path.resolve(process.cwd(), "database", "treinamentos-assets");
    const bundledPath = path.resolve(bundledDir, safeFilename);
    if (bundledPath.startsWith(bundledDir + path.sep) && fs.existsSync(bundledPath)) {
      resolvedFile = bundledPath;
    }
  }

  if (!resolvedFile) {
    return null;
  }

  const stat = fs.statSync(resolvedFile);
  if (!stat.isFile()) return null;

  return {
    buffer: fs.readFileSync(resolvedFile),
    contentType: meta.mime,
    safeFilename,
  };
}
