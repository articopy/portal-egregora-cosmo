// Serviço de Inteligência Artificial: Laboratório de Conteúdo & Roteiros Virais
// Portal Egrégora (Cosmo Alma TV LTDA)
import { buildGeminiGenerateUrl, getServerGeminiApiKeys } from '@/lib/agents/gemini-orchestrator';

export interface PerfilEditorial {
  nome_programa?: string;
  nicho?: string;
  tom_de_voz?: string;
  pilares?: string[];
  publico_alvo?: string;
  linhas_vermelhas?: string;
}

export interface PitchData {
  titulo_principal: string;
  titulos_alternativos: Array<{
    tipo: 'SEO Semântico' | 'Hype / Curiosidade' | 'Busca Direta';
    titulo: string;
  }>;
  sinopse: string;
  justificativa_viral: string;
  gancho_30s: string;
  nicho_programa: string;
}

export interface FullScriptData {
  titulo: string;
  conteudo_blocos_markdown: string;
  texto_teleprompter: string;
  shorts_spin_off: string;
}

/**
 * ETAPA 1: Gera uma proposta de pauta semanal leve (Pitch) via IA calibrada com o DNA Editorial
 */
export async function generateWeeklyPitch(params: {
  condominoNome: string;
  playlistNome?: string;
  recentTitles?: string[];
  perfilEditorial?: PerfilEditorial | null;
}): Promise<PitchData> {
  const { condominoNome, playlistNome = '', recentTitles = [], perfilEditorial = null } = params;
  const geminiKeys = getServerGeminiApiKeys();
  const geminiKey = geminiKeys[0] || '';

  const nomePrograma = perfilEditorial?.nome_programa || playlistNome || condominoNome;
  const nicho = perfilEditorial?.nicho || playlistNome || 'Autoconhecimento e Espiritualidade Aplicada';
  const tomDeVoz = perfilEditorial?.tom_de_voz || 'Acolhedor, provocativo, empático e com autoridade prática';
  const pilares = perfilEditorial?.pilares || [];
  const publicoAlvo = perfilEditorial?.publico_alvo || 'Pessoas adultas em busca de clareza, evolução pessoal e alinhamento prático';
  const linhasVermelhas = perfilEditorial?.linhas_vermelhas || '';

  const nichoCurto = nicho.length > 80 ? (nicho.split('.')[0] || nicho.slice(0, 80)).trim() : nicho;
  const nichoProgramaRotulo = `${nomePrograma} • ${nichoCurto}`;

  if (!geminiKey) {
    console.warn('[Laboratório IA] GEMINI_API_KEY ausente. Usando fallback inteligente.');
    return getFallbackPitch(condominoNome, nomePrograma);
  }

  const prompt = `Você é o Diretor Criativo e Estrategista de Algoritmo do YouTube para a Cosmo Alma TV.
Nossa meta prioritária coletiva é atingir as 4.000 horas de exibição (Watch Time) e atrair inscritos altamente qualificados.
Gere 1 proposta de pauta viral semanal leve (Pitch) calibrada rigorosamente para o programa e criador abaixo:

=== DNA EDITORIAL DO PROGRAMA (DIRETRIZ INEGOCIÁVEL) ===
• Programa na Grade: "${nomePrograma}"
• Apresentador(a): "${condominoNome}"
• Nicho & Especialidade Central: "${nicho}"
• Tom de Voz & Estilo: "${tomDeVoz}"
• Público-Alvo: "${publicoAlvo}"
${pilares.length > 0 ? `• Pilares Temáticos Centrais (A pauta DEVE se conectar diretamente a pelo menos um destes eixos):\n  ${pilares.map((p, i) => `${i + 1}. ${p}`).join('\n  ')}` : ''}
${linhasVermelhas ? `• LINHAS VERMELHAS (O QUE NÃO ABORDAR DE FORMA ALGUMA): "${linhasVermelhas}"` : ''}
${recentTitles.length > 0 ? `• Vídeos já gravados recentemente (NÃO repetir exatamente o mesmo ângulo): ${recentTitles.join(', ')}` : ''}

=== DIRETRIZES DE RETENÇÃO DO YOUTUBE (Manual v4 Cosmo Alma TV) ===
1. A pauta deve respeitar o ecossistema e a linguagem autoral do criador. Não use fórmulas vazias de autoajuda se o nicho for arquetípico/terapêutico.
2. IMPORTANTE DE GOVERNANÇA: NÃO mencione, NÃO gere e NÃO sugira thumbnails. A confecção da thumbnail é prerrogativa exclusiva da Gestão do Condomínio.
3. Forneça 3 ângulos de títulos altamente magnéticos e coerentes com o nicho:
   - "SEO Semântico" (Equilíbrio entre palavras-chave buscadas e impacto)
   - "Hype / Curiosidade" (Alto CTR, quebra de padrão sem ser apelativo falso)
   - "Busca Direta" (Termo exato pesquisado na barra de buscas do YouTube/Google)

Responda ESTRITAMENTE em formato JSON com a seguinte estrutura (sem blocos de código adicionais):
{
  "titulo_principal": "Título principal recomendado",
  "titulos_alternativos": [
    { "tipo": "SEO Semântico", "titulo": "..." },
    { "tipo": "Hype / Curiosidade", "titulo": "..." },
    { "tipo": "Busca Direta", "titulo": "..." }
  ],
  "sinopse": "Resumo de 2 a 3 frases explicando o tema e a promessa central do vídeo",
  "justificativa_viral": "Explicação em 2 frases de por que este assunto prende o público do nicho por mais de 10 minutos (acelerador das 4.000 horas)",
  "gancho_30s": "Texto exato do gancho magnético dos primeiros 30 segundos usando o Framework 3A (Atenção, Autoridade, Agenda) no tom de voz do criador",
  "nicho_programa": "${nichoProgramaRotulo}"
}`;

  try {
    const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
    for (const model of models) {
      const url = buildGeminiGenerateUrl(model, geminiKey);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      });

      if (res.ok) {
        const data = await res.json();
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          return JSON.parse(cleanJsonText(raw));
        }
      }
    }
    console.warn('[Laboratório IA] Falha na resposta do Gemini para Pitch. Usando fallback.');
    return getFallbackPitch(condominoNome, nomePrograma);
  } catch (error) {
    console.error('[Laboratório IA] Erro ao chamar Gemini para Pitch:', error);
    return getFallbackPitch(condominoNome, nomePrograma);
  }
}

/**
 * ETAPA 2: Desenvolve o roteiro estruturado completo sob demanda (4 Blocos + Teleprompter + Shorts)
 */
export async function generateFullScript(params: {
  pitch: PitchData;
  condominoNome: string;
  perfilEditorial?: PerfilEditorial | null;
}): Promise<FullScriptData> {
  const { pitch, condominoNome, perfilEditorial = null } = params;
  const geminiKeys = getServerGeminiApiKeys();
  const geminiKey = geminiKeys[0] || '';

  const tomDeVoz = perfilEditorial?.tom_de_voz || 'Acolhedor, provocativo, empático e com autoridade prática';
  const linhasVermelhas = perfilEditorial?.linhas_vermelhas || '';

  if (!geminiKey) {
    console.warn('[Laboratório IA] GEMINI_API_KEY ausente. Usando fallback de roteiro completo.');
    return getFallbackScript(pitch, condominoNome);
  }

  const prompt = `Você é o Roteirista Master da Cosmo Alma TV. O criador aprovou a pauta e solicitou o desenvolvimento completo do roteiro para gravação.
CRIADOR: "${condominoNome}"
PROGRAMA: "${pitch.nicho_programa}"
TOM DE VOZ DO APRESENTADOR: "${tomDeVoz}"
${linhasVermelhas ? `LINHAS VERMELHAS (O QUE EVITAR): "${linhasVermelhas}"` : ''}

TÍTULO ESCOLHIDO: "${pitch.titulo_principal}"
SINOPSE: "${pitch.sinopse}"
GANCHO INICIAL: "${pitch.gancho_30s}"

ESTRUTURA OBRIGATÓRIA DE 4 BLOCOS (Vídeo de 12 a 15 minutos calibrado para as 4.000 horas):
• Bloco 1 (00:00 - 00:45) • Gancho Anti-Abandono:
  Abertura magnética no tom de voz exato do criador, sem saudações mornas ou enrolações. Quebra de padrão e promessa inegociável.
• Bloco 2 (00:45 - 02:15) • Autoridade & Fundamentação:
  Apresentação rápida do conceito e por que o criador tem a chave desse mistério/conhecimento prático.
• Bloco 3 (02:15 - 11:30) • Desenvolvimento por Capítulos Escaneáveis:
  3 a 5 pontos centrais profundos, envolventes e escaneáveis que mantêm o espectador assistindo até o final.
• Bloco 4 (11:30 - 13:00) • Fechamento, Satisfação & CTA:
  Pergunta reflexiva de alto engajamento nos comentários e chamada para se inscrever no canal Cosmo Alma TV.

TELEPROMPTER:
- Crie uma versão completa em texto corrido, formatada em LETRAS MAIÚSCULAS para leitura fluida no teleprompter/tablet.
- SEM marcações de markdown (sem hashtags, sem asteriscos). Use quebras de linha duplas para pausas naturais de respiração.

SHORTS SPIN-OFF:
- 2 sugestões de cortes verticais de 30 a 50 segundos com indicação do ponto exato para reaproveitar como 'Vídeo Relacionado'.

Responda ESTRITAMENTE em formato JSON com a seguinte estrutura:
{
  "titulo": "${pitch.titulo_principal}",
  "conteudo_blocos_markdown": "Texto em Markdown estruturado com os 4 blocos e minutagens",
  "texto_teleprompter": "TEXTO LIMPO EM MAIÚSCULAS PARA O TELEPROMPTER...",
  "shorts_spin_off": "Orientações práticas de 2 cortes para Shorts..."
}`;

  try {
    const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
    for (const model of models) {
      const url = buildGeminiGenerateUrl(model, geminiKey);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      });

      if (res.ok) {
        const data = await res.json();
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          return JSON.parse(cleanJsonText(raw));
        }
      }
    }
    console.warn('[Laboratório IA] Falha na resposta do Gemini para Roteiro Completo. Usando fallback.');
    return getFallbackScript(pitch, condominoNome);
  } catch (error) {
    console.error('[Laboratório IA] Erro ao chamar Gemini para Roteiro Completo:', error);
    return getFallbackScript(pitch, condominoNome);
  }
}

function cleanJsonText(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  }
  return cleaned.trim();
}

// Fallbacks de Alta Fidelidade (para quando a chave não estiver configurada)
function getFallbackPitch(condominoNome: string, nicho: string): PitchData {
  return {
    titulo_principal: `A Verdade Oculta que Transforma o Seu Caminho: O Poder Oculto de ${nicho}`,
    titulos_alternativos: [
      {
        tipo: 'SEO Semântico',
        titulo: `Como Despertar Sua Força Interior: O Guia Definitivo com ${condominoNome}`
      },
      {
        tipo: 'Hype / Curiosidade',
        titulo: `Por Que 90% das Pessoas Bloqueiam a Própria Energia Sem Saber? (O Segredo)`
      },
      {
        tipo: 'Busca Direta',
        titulo: `${nicho}: Significado, Práticas e Alinhamento Espiritual na Prática`
      }
    ],
    sinopse: `Uma exploração profunda sobre como padrões inconscientes e energéticos afetam as decisões do dia a dia, trazendo ferramentas práticas de libertação e clareza autoral.`,
    justificativa_viral: `Vídeos com abordagem de causa oculta geram alta taxa de retenção contínua (Watch Time), pois o espectador assiste cada exemplo aguardando a revelação da solução prática nos minutos finais.`,
    gancho_30s: `Você já sentiu que, por mais que se esforce, parece existir uma barreira invisível travando seus próximos passos? Nos próximos minutos, eu vou te mostrar exatamente o que está operando nos bastidores da sua mente e como virar essa chave hoje.`,
    nicho_programa: nicho
  };
}

function getFallbackScript(pitch: PitchData, condominoNome: string): FullScriptData {
  const blocks = `### 🎬 Roteiro Estruturado: ${pitch.titulo_principal}
**Programa:** ${pitch.nicho_programa}  
**Apresentador(a):** ${condominoNome}  
**Meta:** 12 a 15 minutos (Foco em Retenção Contínua para as 4.000 Horas)

---

#### Bloco 1 (00:00 - 00:45) • Gancho Anti-Abandono
${pitch.gancho_30s}

*Diretriz de Gravação:* Olhe fixamente para a lente, sem saudações mornas. Estabeleça autoridade e firmeza imediata nos primeiros 5 segundos.

---

#### Bloco 2 (00:45 - 02:15) • Fundamentação Temática & Espelho Cósmico
- Apresentação breve: Quem sou eu e por que este tema mudou a minha percepção e a de centenas de consulentes/seguidores.
- O mito comum: Por que as pessoas tentam resolver o problema no lugar errado?
- A virada de chave: Apresentar o conceito central que será desdobrado a seguir.

---

#### Bloco 3 (02:15 - 11:30) • Desenvolvimento Dividido em 3 Pilares
1. **Pilar 1: O Ponto Cego Inconsciente (02:15 - 05:00)**  
   Exemplo prático do cotidiano onde esse bloqueio se manifesta. O espectador precisa se enxergar na história.
   
2. **Pilar 2: O Ponto de Transmutação (05:00 - 08:30)**  
   A explicação filosófica/arquetípica profunda. Como a tradição e os mestres ensinam a lidar com esse desafio.
   
3. **Pilar 3: O Exercício Prático do Dia a Dia (08:30 - 11:30)**  
   Passo a passo tangível que qualquer pessoa pode executar ao desligar o vídeo.

---

#### Bloco 4 (11:30 - 13:00) • Fechamento, Satisfação & CTA
- Recapitulação relâmpago em 30 segundos dos principais aprendizados.
- **Pergunta provocativa para os comentários:** *"Quero saber de você: qual desses 3 pilares mais ressoou com o seu momento atual? Deixe aqui embaixo nos comentários."*
- Chamada: Inscreva-se no canal Cosmo Alma TV e compartilhe com alguém que precisa dessa mensagem.`;

  const teleprompter = `VOCÊ JÁ SENTIU QUE POR MAIS QUE SE ESFORCE PARECE EXISTIR UMA BARREIRA INVISÍVEL TRAVANDO OS SEUS PRÓXIMOS PASSOS?

NOS PRÓXIMOS MINUTOS EU VOU TE MOSTRAR EXATAMENTE O QUE ESTÁ OPERANDO NOS BASTIDORES DA SUA ENERGIA E COMO VIRAR ESSA CHAVE HOJE.

MUITAS VEZES PROCURAMOS A RESPOSTA NO LUGAR ERRADO.
ACREDITAMOS QUE FALTA APENAS DISCIPLINA OU FORÇA DE VONTADE QUANDO NA VERDADE EXISTE UM PADRÃO OCULTO QUE PRECISA SER INTEGRADO.

HOJE NÓS VAMOS PASSAR POR TRÊS ETAPAS FUNDAMENTAIS.

A PRIMEIRA ETAPA É IDENTIFICAR O PONTO CEGO.
OBSERVE COMO VOCÊ REAGE QUANDO AS COISAS NÃO SAEM COMO O PLANEJADO.
NESSE MOMENTO A SUA MENTE ACIONA UMA DEFESA AUTOMÁTICA QUE DRENA A SUA PAZ.

A SEGUNDA ETAPA É A TRANSMUTAÇÃO.
NÃO SE TRATA DE LUTAR CONTRA O QUE VOCÊ SENTE MAS SIM DE DIRECIONAR ESSA FORÇA COM SABEDORIA E CONSCIÊNCIA.

E A TERCEIRA ETAPA É O EXERCÍCIO PRÁTICO.
A PARTIR DE HOJE ANTES DE TOMAR QUALQUER DECISÃO IMPORTANTE FAÇA UMA PAUSA CONSCIENTE E PERGUNTE A SI MESMO QUAL É A VERDADEIRA INTENÇÃO POR TRÁS DA SUA ESCOLHA.

QUAL DESSES PONTOS MAIS FEZ SENTIDO PARA VOCÊ HOJE?
ESCREVA AQUI NOS COMENTÁRIOS.
NÃO SE ESQUEÇA DE DEIXAR O SEU GOSTEI E SE INSCREVER NA COSMO ALMA TV.
ATÉ O NOSSO PRÓXIMO ENCONTRO.`;

  const shorts = `• CORTE 1 (Gancho Inicial): Extrair do 00:00 ao 00:45 o momento em que a pergunta provocativa é feita e a quebra de padrão acontece. Vincular ao vídeo oficial como 'Vídeo Relacionado'.
• CORTE 2 (Momento Revelação): Extrair do 08:30 ao 09:15 onde o exercício prático é revelado de forma impactante. Finalizar com 'Veja a explicação completa no vídeo principal'.`;

  return {
    titulo: pitch.titulo_principal,
    conteudo_blocos_markdown: blocks,
    texto_teleprompter: teleprompter,
    shorts_spin_off: shorts
  };
}

/**
 * Gera um buffer DOCX nativo do Word para o roteiro
 */
export function generateScriptDocxBuffer(script: {
  titulo: string;
  conteudo_blocos_markdown: string;
  texto_teleprompter?: string;
  shorts_spin_off?: string;
  criadorNome?: string;
}): Buffer {
  const PizZip = require('pizzip');
  const zip = new PizZip();

  const escapeXml = (unsafe: string) => {
    return unsafe
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  };

  const lines = script.conteudo_blocos_markdown.split('\n');
  let paragraphsXml = '';

  // Cabeçalho institucional do documento
  paragraphsXml += `
    <w:p>
      <w:pPr>
        <w:pStyle w:val="Title"/>
        <w:jc w:val="center"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:b/>
          <w:color w:val="B8860B"/>
          <w:sz w:val="36"/>
        </w:rPr>
        <w:t>COSMO ALMA TV • LABORATÓRIO DE CONTEÚDO</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr>
        <w:jc w:val="center"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:i/>
          <w:color w:val="666666"/>
          <w:sz w:val="22"/>
        </w:rPr>
        <w:t>Roteiro Estruturado de Alta Retenção (Meta 4.000 Horas)</w:t>
      </w:r>
    </w:p>
    <w:p/>
  `;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      paragraphsXml += '<w:p/>';
      continue;
    }

    if (line.startsWith('### ') || line.startsWith('#### ') || line.startsWith('## ') || line.startsWith('# ')) {
      const headingText = line.replace(/^#+\s*/, '');
      paragraphsXml += `
        <w:p>
          <w:pPr>
            <w:spacing w:before="240" w:after="120"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:b/>
              <w:color w:val="111622"/>
              <w:sz w:val="28"/>
            </w:rPr>
            <w:t>${escapeXml(headingText)}</w:t>
          </w:r>
        </w:p>
      `;
    } else if (line.startsWith('---')) {
      paragraphsXml += '<w:p><w:r><w:t>__________________________________________________________________</w:t></w:r></w:p>';
    } else {
      paragraphsXml += `
        <w:p>
          <w:pPr>
            <w:spacing w:after="100"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:sz w:val="24"/>
            </w:rPr>
            <w:t>${escapeXml(line)}</w:t>
          </w:r>
        </w:p>
      `;
    }
  }

  // Seção do Teleprompter
  if (script.texto_teleprompter) {
    paragraphsXml += `
      <w:p/>
      <w:p>
        <w:pPr>
          <w:spacing w:before="360" w:after="120"/>
        </w:pPr>
        <w:r>
          <w:rPr>
            <w:b/>
            <w:color w:val="B8860B"/>
            <w:sz w:val="28"/>
          </w:rPr>
          <w:t>VERSÃO TELEPROMPTER (LEITURA CONTÍNUA)</w:t>
        </w:r>
      </w:p>
    `;

    const tpLines = script.texto_teleprompter.split('\n');
    for (const tpl of tpLines) {
      const trimmed = tpl.trim();
      if (!trimmed) {
        paragraphsXml += '<w:p/>';
      } else {
        paragraphsXml += `
          <w:p>
            <w:pPr>
              <w:spacing w:after="140"/>
            </w:pPr>
            <w:r>
              <w:rPr>
                <w:sz w:val="26"/>
              </w:rPr>
              <w:t>${escapeXml(trimmed)}</w:t>
            </w:r>
          </w:p>
        `;
      }
    }
  }

  // XMLs do OpenXML
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
  </w:body>
</w:document>`;

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);

  return zip.generate({ type: 'nodebuffer' });
}
