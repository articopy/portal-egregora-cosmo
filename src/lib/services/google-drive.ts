import crypto from "crypto";

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
const CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";

export interface GoogleServiceAccountCreds {
  client_email: string;
  private_key: string;
  project_id?: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string | null;
  webViewLink: string | null;
  parents?: string[];
  folderLabel?: string;
}

declare global {
  var __egregoraGoogleSaTokens: Map<string, { token: string; expiresAt: number }> | undefined;
}

function getTokenCache(): Map<string, { token: string; expiresAt: number }> {
  if (!globalThis.__egregoraGoogleSaTokens) {
    globalThis.__egregoraGoogleSaTokens = new Map();
  }
  return globalThis.__egregoraGoogleSaTokens;
}

export function getGoogleServiceAccountCreds(): GoogleServiceAccountCreds | null {
  const b64 = (process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_B64 || "").trim();
  if (b64) {
    try {
      const decoded = Buffer.from(b64, "base64").toString("utf8");
      const parsed = JSON.parse(decoded);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          client_email: String(parsed.client_email).trim(),
          private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
          project_id: parsed.project_id ? String(parsed.project_id).trim() : undefined,
        };
      }
    } catch (err) {
      console.error("[GoogleSA] Erro ao decodificar GOOGLE_DRIVE_SERVICE_ACCOUNT_B64:", err);
    }
  }

  const rawJson = (process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON || "").trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          client_email: String(parsed.client_email).trim(),
          private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
          project_id: parsed.project_id ? String(parsed.project_id).trim() : undefined,
        };
      }
    } catch (err) {
      console.error("[GoogleSA] Erro ao parsear GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON:", err);
    }
  }

  const email = (process.env.GOOGLE_DRIVE_CLIENT_EMAIL || "").trim();
  const key = (process.env.GOOGLE_DRIVE_PRIVATE_KEY || "").trim();
  if (email && key) {
    return {
      client_email: email,
      private_key: key.replace(/\\n/g, "\n"),
      project_id: (process.env.GCP_PROJECT_ID || "").trim() || undefined,
    };
  }

  return null;
}

export function isGoogleDriveConfigured(): boolean {
  return getGoogleServiceAccountCreds() !== null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

/**
 * Obtém um OAuth2 Access Token da Service Account usando JWT RS256 nativo (`node:crypto`),
 * sem depender do pacote pesado `googleapis`.
 */
export async function getGoogleAccessToken(scope: string = DRIVE_SCOPE): Promise<string> {
  const creds = getGoogleServiceAccountCreds();
  if (!creds) {
    throw new Error(
      "Service Account do Google não configurada. Defina GOOGLE_DRIVE_SERVICE_ACCOUNT_B64 no ambiente."
    );
  }

  const cacheKey = `${creds.client_email}:${scope}`;
  const cached = getTokenCache().get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope,
      aud: GOOGLE_TOKEN_URI,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${signingInput}.${signature}`;

  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(
      `Falha ao autenticar Service Account Google (${res.status}): ${data?.error_description || data?.error || "sem detalhes"}`
    );
  }

  const ttlSec = Math.max(300, Number(data.expires_in || 3600));
  getTokenCache().set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + ttlSec * 1000,
  });

  return data.access_token;
}

export async function getGoogleCloudPlatformAccessToken(): Promise<string> {
  return getGoogleAccessToken(CLOUD_PLATFORM_SCOPE);
}

/**
 * Extrai o ID de uma pasta ou arquivo a partir de uma URL do Google Drive ou ID direto.
 */
export function extractDriveId(urlOrId: string | null | undefined): string | null {
  const raw = String(urlOrId || "").trim();
  if (!raw) return null;

  // Já é um ID puro do Drive (letras, números, _ e -, 15 a 80 chars)
  if (/^[a-zA-Z0-9_-]{15,80}$/.test(raw)) {
    return raw;
  }

  const patterns = [
    /\/folders\/([a-zA-Z0-9_-]{15,80})/,
    /\/file\/d\/([a-zA-Z0-9_-]{15,80})/,
    /[?&]id=([a-zA-Z0-9_-]{15,80})/,
  ];

  for (const re of patterns) {
    const m = raw.match(re);
    if (m?.[1]) return m[1];
  }

  return null;
}

function escapeDriveQueryLiteral(value: string): string {
  return String(value || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function driveFetchJson(pathAndQuery: string, init?: RequestInit): Promise<any> {
  const token = await getGoogleAccessToken(DRIVE_SCOPE);
  const res = await fetch(`${DRIVE_API_BASE}${pathAndQuery}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Google Drive API erro: ${msg}`);
  }
  return data;
}

export async function listSubfolders(parentFolderId: string): Promise<Array<{ id: string; name: string }>> {
  const q = `'${escapeDriveQueryLiteral(parentFolderId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: "files(id,name)",
    pageSize: "100",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  const data = await driveFetchJson(`/files?${params.toString()}`);
  return Array.isArray(data.files) ? data.files : [];
}

function normalizeFolderName(name: string): string {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

/**
 * Resolve a pasta oficial de vídeos do criador seguindo o novo padrão:
 * 1º prioridade: `VIDEOS` (padrão oficial daqui pra frente: VIDEOS > EDITADOS IA)
 * 2º fallback de leitura: `01. Vídeos Brutos` ou `BRUTOS` (pastas legadas)
 * 3º fallback: própria pasta raiz do criador
 */
export async function resolveCreatorVideosFolder(creatorRootFolderId: string): Promise<{
  folderId: string;
  folderName: string;
  isStandardVideosFolder: boolean;
  allSubfolders: Array<{ id: string; name: string }>;
}> {
  const subs = await listSubfolders(creatorRootFolderId);

  const exactVideos = subs.find((f) => normalizeFolderName(f.name) === "VIDEOS");
  if (exactVideos) {
    return {
      folderId: exactVideos.id,
      folderName: exactVideos.name,
      isStandardVideosFolder: true,
      allSubfolders: subs,
    };
  }

  const legacyBrutos = subs.find((f) => {
    const n = normalizeFolderName(f.name);
    return n === "BRUTOS" || n === "01. VIDEOS BRUTOS" || n.includes("BRUTOS");
  });
  if (legacyBrutos) {
    return {
      folderId: legacyBrutos.id,
      folderName: legacyBrutos.name,
      isStandardVideosFolder: false,
      allSubfolders: subs,
    };
  }

  return {
    folderId: creatorRootFolderId,
    folderName: "Pasta Raiz do Criador",
    isStandardVideosFolder: false,
    allSubfolders: subs,
  };
}

async function listFilesInFolder(folderId: string, folderLabel: string): Promise<DriveFileItem[]> {
  const q = `'${escapeDriveQueryLiteral(folderId)}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: "files(id,name,mimeType,size,modifiedTime,webViewLink,parents)",
    orderBy: "modifiedTime desc",
    pageSize: "60",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  const data = await driveFetchJson(`/files?${params.toString()}`);
  const rawFiles = Array.isArray(data.files) ? data.files : [];

  return rawFiles.map((f: any) => ({
    id: String(f.id),
    name: String(f.name || "arquivo"),
    mimeType: String(f.mimeType || "application/octet-stream"),
    size: Number(f.size || 0),
    modifiedTime: f.modifiedTime || null,
    webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
    parents: Array.isArray(f.parents) ? f.parents : [],
    folderLabel,
  }));
}

const VIDEO_EXT_RE = /\.(mp4|mov|mkv|webm|m4v)$/i;
const ASSET_EXT_RE = /\.(mp4|mov|mkv|webm|png|jpg|jpeg|webp|mp3|wav|m4a)$/i;

/**
 * Lista vídeos brutos disponíveis na pasta `VIDEOS` do criador (com fallback para pastas antigas)
 * e também arquivos de arte/vinhetas/avatares disponíveis nas subpastas de mídia.
 */
export async function listCreatorDriveMedia(creatorFolderUrl: string): Promise<{
  rootFolderId: string;
  videosFolderId: string;
  videosFolderName: string;
  isStandardVideosFolder: boolean;
  rawVideos: DriveFileItem[];
  artifactFiles: DriveFileItem[];
}> {
  const rootFolderId = extractDriveId(creatorFolderUrl);
  if (!rootFolderId) {
    throw new Error("URL da pasta do Google Drive do criador é inválida ou não está cadastrada.");
  }

  const resolved = await resolveCreatorVideosFolder(rootFolderId);
  const videosRaw = await listFilesInFolder(resolved.folderId, resolved.folderName);
  const rawVideos = videosRaw.filter(
    (f) => f.mimeType.startsWith("video/") || VIDEO_EXT_RE.test(f.name)
  );

  // Busca artefatos (vinhetas, aberturas, encerramentos, avatares fundo verde, logos, trilhas)
  // nas subpastas de apoio do criador e também na pasta global (se configurada)
  const artifactFolders: Array<{ id: string; label: string }> = [];
  for (const sf of resolved.allSubfolders) {
    const norm = normalizeFolderName(sf.name);
    if (
      norm.includes("ARTE") ||
      norm.includes("VINHETA") ||
      norm.includes("LOGO") ||
      norm.includes("AVATAR") ||
      norm.includes("APOIO") ||
      norm.includes("MATERIA") ||
      norm.includes("CHROMA") ||
      norm.includes("ASSET")
    ) {
      artifactFolders.push({ id: sf.id, label: sf.name });
    }
  }

  const globalAssetsFolderId = extractDriveId(process.env.GOOGLE_DRIVE_GLOBAL_ASSETS_FOLDER_ID || "");
  if (globalAssetsFolderId) {
    artifactFolders.push({ id: globalAssetsFolderId, label: "Artefatos Globais Cosmo Alma TV" });
  }

  // Também inclui arquivos soltos da raiz (exceto se já listou a raiz como vídeos)
  if (resolved.folderId !== rootFolderId) {
    artifactFolders.push({ id: rootFolderId, label: "Pasta Raiz do Criador" });
  }

  const artifactLists = await Promise.all(
    artifactFolders.slice(0, 6).map((af) =>
      listFilesInFolder(af.id, af.label).catch(() => [] as DriveFileItem[])
    )
  );

  const seen = new Set<string>();
  const artifactFiles: DriveFileItem[] = [];
  for (const list of [...artifactLists, videosRaw]) {
    for (const f of list) {
      if (seen.has(f.id)) continue;
      if (
        f.mimeType.startsWith("video/") ||
        f.mimeType.startsWith("image/") ||
        f.mimeType.startsWith("audio/") ||
        ASSET_EXT_RE.test(f.name)
      ) {
        seen.add(f.id);
        artifactFiles.push(f);
      }
    }
  }

  return {
    rootFolderId,
    videosFolderId: resolved.folderId,
    videosFolderName: resolved.folderName,
    isStandardVideosFolder: resolved.isStandardVideosFolder,
    rawVideos,
    artifactFiles,
  };
}

export async function getDriveFileMetadata(fileId: string): Promise<DriveFileItem> {
  const cleanId = extractDriveId(fileId);
  if (!cleanId) {
    throw new Error("ID de arquivo do Google Drive inválido.");
  }
  const params = new URLSearchParams({
    fields: "id,name,mimeType,size,modifiedTime,webViewLink,parents,trashed",
    supportsAllDrives: "true",
  });
  const data = await driveFetchJson(`/files/${encodeURIComponent(cleanId)}?${params.toString()}`);
  if (data.trashed) {
    throw new Error("Arquivo selecionado está na lixeira do Google Drive.");
  }
  return {
    id: String(data.id),
    name: String(data.name || "video.mp4"),
    mimeType: String(data.mimeType || "application/octet-stream"),
    size: Number(data.size || 0),
    modifiedTime: data.modifiedTime || null,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    parents: Array.isArray(data.parents) ? data.parents : [],
  };
}

/**
 * Proteção Anti-IDOR: verifica se `fileId` pertence à árvore de pastas do criador
 * (ou à pasta global de artefatos Cosmo Alma TV), subindo até 4 níveis de parents.
 */
export async function assertFileBelongsToAllowedFolders(
  fileId: string,
  allowedRootFolderIds: string[]
): Promise<DriveFileItem> {
  const allowedSet = new Set(
    allowedRootFolderIds.map((id) => extractDriveId(id)).filter(Boolean) as string[]
  );
  if (allowedSet.size === 0) {
    throw new Error("Nenhuma pasta raiz do Google Drive cadastrada para validação de segurança.");
  }

  const meta = await getDriveFileMetadata(fileId);
  let currentParents = meta.parents || [];

  for (let depth = 0; depth < 4; depth++) {
    if (currentParents.some((p) => allowedSet.has(p))) {
      return meta;
    }
    if (currentParents.length === 0) break;

    const nextParents: string[] = [];
    for (const parentId of currentParents.slice(0, 3)) {
      try {
        const parentMeta = await driveFetchJson(
          `/files/${encodeURIComponent(parentId)}?fields=id,parents&supportsAllDrives=true`
        );
        if (Array.isArray(parentMeta.parents)) {
          nextParents.push(...parentMeta.parents);
        }
      } catch {
        // Sem permissão acima da pasta compartilhada — encerra busca nesse ramo
      }
    }
    currentParents = nextParents;
  }

  throw new Error(
    "Acesso bloqueado (anti-IDOR): o arquivo selecionado não pertence à pasta do Google Drive deste criador."
  );
}
