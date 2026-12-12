import fs from "fs";
import path from "path";
import { CreatorDna, CreatorDnaSchema } from "./schemas";

interface ParsedMarkdownNote {
  filePath: string;
  relativePath: string;
  slug: string;
  frontmatter: Record<string, any>;
  body: string;
}

interface VaultCache {
  loadedAt: number;
  skills: Map<string, ParsedMarkdownNote>;
  creators: ParsedMarkdownNote[];
  notes: ParsedMarkdownNote[];
}

const VAULT_TTL_MS = 60_000; // 1 minuto de cache em memória
const MAX_MEETING_NOTES_CHARS = 3500; // Context budgeting para evitar excesso de tokens

declare global {
  var __egregoraVaultCache: VaultCache | undefined;
}

export function slugifyText(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function unquoteYamlValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return trimmed;
}

function parseSimpleYamlFrontmatter(yamlBlock: string): Record<string, any> {
  const result: Record<string, any> = {};
  const lines = yamlBlock.split(/\r?\n/);
  let currentListKey: string | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    // Item de lista YAML: "  - valor"
    if (trimmed.startsWith("- ") && currentListKey) {
      const itemVal = unquoteYamlValue(trimmed.slice(2));
      if (!Array.isArray(result[currentListKey])) {
        result[currentListKey] = [];
      }
      if (itemVal) result[currentListKey].push(itemVal);
      continue;
    }

    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    const rest = trimmed.slice(colonIdx + 1).trim();

    if (!rest) {
      result[key] = [];
      currentListKey = key;
      continue;
    }

    currentListKey = null;

    // Lista inline: ["a", "b"]
    if (rest.startsWith("[") && rest.endsWith("]")) {
      const inner = rest.slice(1, -1).trim();
      if (!inner) {
        result[key] = [];
      } else {
        result[key] = inner
          .split(",")
          .map((s) => unquoteYamlValue(s))
          .filter(Boolean);
      }
      continue;
    }

    if (rest === "true") {
      result[key] = true;
    } else if (rest === "false") {
      result[key] = false;
    } else {
      result[key] = unquoteYamlValue(rest);
    }
  }

  return result;
}

function parseMarkdownFile(filePath: string, vaultRoot: string): ParsedMarkdownNote {
  const raw = fs.readFileSync(filePath, "utf8");
  let frontmatter: Record<string, any> = {};
  let body = raw;

  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (fmMatch) {
    frontmatter = parseSimpleYamlFrontmatter(fmMatch[1]);
    body = fmMatch[2].trim();
  }

  const baseName = path.basename(filePath, path.extname(filePath));
  return {
    filePath,
    relativePath: path.relative(vaultRoot, filePath).replace(/\\/g, "/"),
    slug: slugifyText(frontmatter.slug || baseName),
    frontmatter,
    body,
  };
}

function readMarkdownDir(dirPath: string, vaultRoot: string): ParsedMarkdownNote[] {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results: ParsedMarkdownNote[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...readMarkdownDir(fullPath, vaultRoot));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md") && entry.name.toLowerCase() !== "readme.md") {
      try {
        results.push(parseMarkdownFile(fullPath, vaultRoot));
      } catch (err) {
        console.warn(`[VaultLoader] Falha ao ler ${fullPath}:`, (err as Error).message);
      }
    }
  }
  return results;
}

export function clearVaultCache(): void {
  globalThis.__egregoraVaultCache = undefined;
}

function loadVault(): VaultCache {
  const now = Date.now();
  if (globalThis.__egregoraVaultCache && now - globalThis.__egregoraVaultCache.loadedAt < VAULT_TTL_MS) {
    return globalThis.__egregoraVaultCache;
  }

  const vaultRoot = path.join(process.cwd(), "editorial-vault");
  const skills = new Map<string, ParsedMarkdownNote>();

  const skillNotes = readMarkdownDir(path.join(vaultRoot, "03-Skills"), vaultRoot);
  for (const note of skillNotes) {
    const key = String(note.frontmatter.skill_id || path.basename(note.filePath, ".md"));
    skills.set(key, note);
  }

  const creators = readMarkdownDir(path.join(vaultRoot, "01-Criadores"), vaultRoot);
  const notes = readMarkdownDir(path.join(vaultRoot, "02-Reunioes-e-Tendencias"), vaultRoot);

  const cache: VaultCache = { loadedAt: now, skills, creators, notes };
  globalThis.__egregoraVaultCache = cache;
  return cache;
}

/**
 * Carrega o prompt Markdown de uma Skill de editorial-vault/03-Skills/.
 */
export function loadSkillPrompt(skillId: string, fallbackPrompt = ""): string {
  const vault = loadVault();
  const note = vault.skills.get(skillId);
  if (note?.body) {
    return note.body;
  }
  return fallbackPrompt;
}

function normalizeStringArray(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((x) => String(x || "").trim()).filter(Boolean);
  }
  if (typeof val === "string") {
    return val
      .split(/;\s*|\r?\n+/)
      .map((x) => x.replace(/^[-•*]\s*/, "").trim())
      .filter(Boolean);
  }
  return [];
}

function extractWikilinkTargets(textOrList: unknown): string[] {
  const raw = Array.isArray(textOrList) ? textOrList.join(" ") : String(textOrList || "");
  const matches = raw.match(/\[\[([^\]]+)\]\]/g) || [];
  return matches.map((m) => slugifyText(m.slice(2, -2).split("|")[0]));
}

/**
 * Faz merge seguro do DNA do criador vindo do MySQL (`condominos.perfil_editorial`)
 * com os arquivos do cofre Obsidian (`01-Criadores/` e notas conectadas em `02-Reunioes-e-Tendencias/`).
 * Remove campos pesados/irrelavantes como `logo_url` base64 e aplica context budgeting.
 */
export function loadMergedCreatorDna(params: {
  condominoId: string;
  nomeComercial: string;
  nomeCompleto?: string | null;
  dbPerfilEditorial?: Record<string, any> | string | null;
}): CreatorDna {
  const vault = loadVault();
  let dbProfile: Record<string, any> = {};
  if (typeof params.dbPerfilEditorial === "string") {
    try {
      dbProfile = JSON.parse(params.dbPerfilEditorial);
    } catch {
      dbProfile = {};
    }
  } else if (params.dbPerfilEditorial && typeof params.dbPerfilEditorial === "object") {
    dbProfile = { ...params.dbPerfilEditorial };
  }
  delete dbProfile.logo_url; // Nunca enviar base64 de logo para o LLM

  const targetSlug = slugifyText(params.nomeComercial);
  const creatorNote = vault.creators.find((n) => {
    const fmId = String(n.frontmatter.condomino_id || "").trim();
    if (fmId && fmId === params.condominoId) return true;
    return n.slug === targetSlug;
  });

  const fm = creatorNote?.frontmatter || {};
  const vaultSources: string[] = [];
  if (creatorNote) vaultSources.push(creatorNote.relativePath);

  // Coleta notas de reuniões/tendências vinculadas via frontmatter `criadores: ["[[slug]]"]` ou wikilinks no corpo
  const linkedNoteChunks: string[] = [];
  const creatorIdentifiers = new Set([
    targetSlug,
    slugifyText(params.nomeCompleto || ""),
    slugifyText(fm.nome_programa || dbProfile.nome_programa || ""),
  ].filter(Boolean));

  for (const note of vault.notes) {
    const fmCreators = extractWikilinkTargets(note.frontmatter.criadores);
    const bodyLinks = extractWikilinkTargets(note.body);
    const allRefs = new Set([...fmCreators, ...bodyLinks]);
    const isGlobal = Array.isArray(note.frontmatter.criadores) && note.frontmatter.criadores.includes("todos");
    const matchesCreator = isGlobal || Array.from(creatorIdentifiers).some((id) => allRefs.has(id));

    if (matchesCreator && note.body) {
      vaultSources.push(note.relativePath);
      const header = `[${note.relativePath}${note.frontmatter.data ? ` (${note.frontmatter.data})` : ""}]`;
      linkedNoteChunks.push(`${header}\n${note.body}`);
    }
  }

  // Também inclui corpo da nota do próprio criador (além do frontmatter) se houver texto relevante
  if (creatorNote?.body) {
    const cleanBody = creatorNote.body
      .replace(/Adicione aqui orientações extras[\s\S]*$/i, "")
      .trim();
    if (cleanBody.length > 40) {
      linkedNoteChunks.unshift(`[Notas do DNA ${creatorNote.relativePath}]\n${cleanBody}`);
    }
  }

  let combinedNotes = linkedNoteChunks.join("\n\n---\n\n");
  if (combinedNotes.length > MAX_MEETING_NOTES_CHARS) {
    combinedNotes = combinedNotes.slice(0, MAX_MEETING_NOTES_CHARS) + "\n...[truncado por limite de contexto]";
  }

  const pilares = Array.from(
    new Set([
      ...normalizeStringArray(fm.pilares),
      ...normalizeStringArray(dbProfile.pilares),
    ])
  );

  const linhasVermelhas = Array.from(
    new Set([
      ...normalizeStringArray(fm.linhas_vermelhas),
      ...normalizeStringArray(dbProfile.linhas_vermelhas),
    ])
  );

  return CreatorDnaSchema.parse({
    condomino_id: params.condominoId,
    slug: creatorNote?.slug || targetSlug,
    apresentador: String(fm.apresentador || params.nomeCompleto || params.nomeComercial),
    nome_programa: String(fm.nome_programa || dbProfile.nome_programa || params.nomeComercial),
    nicho: String(fm.nicho || dbProfile.nicho || "Autoconhecimento e Espiritualidade Aplicada"),
    tom_de_voz: String(fm.tom_de_voz || dbProfile.tom_de_voz || "Acolhedor, didático, autoral e profundo"),
    publico_alvo: String(fm.publico_alvo || dbProfile.publico_alvo || "Adultos em busca de clareza e evolução prática"),
    pilares: pilares.length > 0 ? pilares : ["Autoconhecimento e espiritualidade aplicada"],
    linhas_vermelhas:
      linhasVermelhas.length > 0
        ? linhasVermelhas
        : ["Sem proselitismo, sem promessas milagrosas, sem agressividade"],
    notas_reunioes: combinedNotes,
    vault_sources: vaultSources,
  });
}
