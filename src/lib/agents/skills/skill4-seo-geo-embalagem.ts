import fs from "fs";
import path from "path";
import { queryOne } from "@/lib/db";
import { llmOrchestrator } from "../gemini-orchestrator";
import { Skill4SeoGeoOutput, Skill4SeoGeoOutputSchema } from "../schemas";
import { loadMergedCreatorDna, loadSkillPrompt } from "../vault-loader";

export interface Skill4ExecutionResult {
  pautaId: string;
  creatorName: string;
  output: Skill4SeoGeoOutput;
  runId: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

/**
 * Executa a Skill 4 (SEO/GEO & Embalagem YouTube — Uso Exclusivo Gestão)
 * conectando uma pauta/roteiro de `pautas_v2` OU uma demanda de `demandas_edicao`
 * + DNA Editorial + `cerebro_seo_geo.md` + transcrição opcional.
 */
export async function runSkill4SeoPackaging(params: {
  pautaId?: string | null;
  demandaId?: string | null;
  transcriptText?: string | null;
  extraLinksText?: string | null;
}): Promise<Skill4ExecutionResult> {
  let rawPautaId = (params.pautaId || "").trim();
  let rawDemandaId = (params.demandaId || "").trim();

  if (rawPautaId.startsWith("demanda:")) {
    rawDemandaId = rawPautaId.slice("demanda:".length);
    rawPautaId = "";
  }

  let pauta: any = null;
  if (rawPautaId) {
    pauta = await queryOne<any>(
      `SELECT p.*, c.nome_comercial, c.nome_completo, c.perfil_editorial,
              y.title AS referenced_video_title
       FROM pautas_v2 p
       JOIN condominos c ON c.id = p.condomino_id
       LEFT JOIN youtube_videos_catalog y
         ON y.condomino_id = p.condomino_id AND y.youtube_video_id = p.referenced_youtube_video_id
       WHERE p.id = ? LIMIT 1`,
      [rawPautaId]
    );
  }

  if (!pauta && rawDemandaId) {
    // Primeiro tenta achar uma pauta_v2 vinculada à demanda
    pauta = await queryOne<any>(
      `SELECT p.*, c.nome_comercial, c.nome_completo, c.perfil_editorial,
              y.title AS referenced_video_title
       FROM pautas_v2 p
       JOIN condominos c ON c.id = p.condomino_id
       LEFT JOIN youtube_videos_catalog y
         ON y.condomino_id = p.condomino_id AND y.youtube_video_id = p.referenced_youtube_video_id
       WHERE p.demanda_edicao_id = ? LIMIT 1`,
      [rawDemandaId]
    );

    if (!pauta) {
      const demanda = await queryOne<any>(
        `SELECT d.*, c.nome_comercial, c.nome_completo, c.perfil_editorial
         FROM demandas_edicao d
         LEFT JOIN condominos c ON c.id = d.condomino_id
         WHERE d.id = ? LIMIT 1`,
        [rawDemandaId]
      );
      if (demanda) {
        const isShort = String(demanda.titulo || "").toUpperCase().includes("[SHORT]");
        pauta = {
          id: `demanda:${demanda.id}`,
          cycle_id: null,
          condomino_id: demanda.condomino_id || null,
          formato: isShort ? "short_12_month" : "long_4_month",
          titulo: demanda.titulo,
          sinopse: demanda.instrucoes || "Vídeo finalizado na esteira de edição da Cosmo Alma TV.",
          gancho_inicial: null,
          roteiro_markdown: null,
          referenced_video_title: null,
          nome_comercial: demanda.nome_comercial || "Cosmo Alma TV",
          nome_completo: demanda.nome_completo || "Cosmo Alma TV",
          perfil_editorial: demanda.perfil_editorial || null,
        };
      }
    }
  }

  if (!pauta) {
    throw new Error("Pauta ou demanda de edição não encontrada.");
  }

  const dna = loadMergedCreatorDna({
    condominoId: pauta.condomino_id || "geral",
    nomeComercial: pauta.nome_comercial || "Cosmo Alma TV",
    nomeCompleto: pauta.nome_completo || pauta.nome_comercial || "Cosmo Alma TV",
    dbPerfilEditorial: pauta.perfil_editorial,
  });

  // Carrega o Cérebro SEO/GEO permanente do Otimizador
  let cerebroSeoGeo = "";
  try {
    const cerebroPath = path.join(process.cwd(), "src/app/otimizador-youtube/cerebro_seo_geo.md");
    if (fs.existsSync(cerebroPath)) {
      cerebroSeoGeo = fs.readFileSync(cerebroPath, "utf8").slice(0, 4000);
    }
  } catch {
    // non-fatal
  }

  const skillPrompt = loadSkillPrompt(
    "skill-4-seo-geo-embalagem",
    "Você é o Diretor de Embalagem, SEO e GEO da Cosmo Alma TV (uso exclusivo da gestão)."
  );
  const systemPrompt = `${skillPrompt}\n\n=== CÉREBRO DE REFERÊNCIA SEO/GEO COSMO ALMA TV ===\n${cerebroSeoGeo}`;

  const isShort = pauta.formato === "short_12_month";
  const contentContext = [
    `Formato: ${isShort ? "YouTube Short Inédito (<60s)" : "Vídeo Longo (Watch Time)"}`,
    `Título de Trabalho: ${pauta.titulo}`,
    `Sinopse: ${pauta.sinopse}`,
    pauta.gancho_inicial ? `Gancho Inicial: ${pauta.gancho_inicial}` : null,
    pauta.referenced_video_title ? `Vídeo Longo Referenciado: ${pauta.referenced_video_title}` : null,
    pauta.roteiro_markdown
      ? `\n=== ROTEIRO GRAVADO (EXCERTO) ===\n${String(pauta.roteiro_markdown).slice(0, 3500)}`
      : null,
    params.transcriptText
      ? `\n=== TRANSCRIÇÃO DESCRIPT ===\n${String(params.transcriptText).slice(0, 3500)}`
      : null,
    params.extraLinksText
      ? `\n=== LINKS / OFERTAS PARA INTEGRAR NA DESCRIÇÃO ===\n${String(params.extraLinksText).slice(0, 1000)}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = `Crie o pacote COMPLETO de embalagem SEO/GEO para publicação no YouTube da Cosmo Alma TV.

=== DNA EDITORIAL DO CRIADOR ===
- Programa: ${dna.nome_programa}
- Apresentador(a): ${dna.apresentador || pauta.nome_completo}
- Nicho: ${dna.nicho}
- Tom de Voz: ${dna.tom_de_voz}
- Público-Alvo: ${dna.publico_alvo}
- Linhas Vermelhas: ${dna.linhas_vermelhas.join(" | ")}

=== CONTEXTO DO EPISÓDIO ===
${contentContext}

=== CONTRATO JSON OBRIGATÓRIO ===
Retorne ESTRITAMENTE JSON válido com todos os campos abaixo:
{
  "titles": "5 opções numeradas de títulos (<70 chars, palavra-chave nos primeiros 50 chars) indicando o ângulo de cada um (SEO, Curiosidade, Busca Direta)",
  "description": "Descrição completa otimizada para GEO (primeiros 150 chars ultra-diretos respondendo busca real, mini-artigo de 200-300 palavras, sugestão de capítulos/timestamps e seção de links)",
  "tags": "5 keywords cauda curta + 5 a 8 cauda longa + linha final 'LISTA PRONTA:' separada estritamente por vírgulas",
  "thumbnail_concept": "Conceito visual completo (sujeito, expressão, iluminação dourada/roxa cósmica, composição mobile) + Prompt detalhado em inglês para Nano Banana 16:9. O texto da capa NÃO pode repetir o título!",
  "thumbnail_overlay_text": "2 a 4 PALAVRAS EM MAIÚSCULAS DE ALTO IMPACTO PARA A CAPA",
  "shopping": "3 a 4 sugestões de produtos de alta afinidade para YouTube Shopping (livros, baralhos, cursos, cristais) com justificativa curta",
  "comment": "Texto pronto do primeiro comentário fixado com pergunta emocional para estimular engajamento"
}`;

  const res = await llmOrchestrator.generateStructuredJSON({
    agentName: "skill-4-seo-geo-embalagem",
    systemPrompt,
    userPrompt,
    schema: Skill4SeoGeoOutputSchema,
    preferredTier: "flash",
    condominoId: pauta.condomino_id,
    editorialCycleId: pauta.cycle_id,
    inputSummary: `Skill4 SEO/GEO Embalagem: ${String(pauta.titulo).slice(0, 120)}`,
    forCreator: false, // Uso exclusivo Gestão (permite thumbnail_concept!)
    temperature: 0.7,
    maxOutputTokens: 8192,
  });

  return {
    pautaId: pauta.id,
    creatorName: pauta.nome_comercial || "Cosmo Alma TV",
    output: res.data,
    runId: res.runId,
    model: res.model,
    promptTokens: res.promptTokens,
    completionTokens: res.completionTokens,
  };
}
