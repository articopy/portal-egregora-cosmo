/**
 * Catálogo das 21 Fórmulas de Gancho para YouTube adaptadas para PT-BR
 * e para o ecossistema editorial da Cosmo Alma TV (autoconhecimento, espiritualidade,
 * astrologia, ciência da consciência e desenvolvimento humano).
 *
 * Os padrões regex rodam sobre texto normalizado com `foldAccents()` (sem acento, minúsculas).
 */

export interface HookFormula {
  id: string;
  name: string;
  shape: string;
  example: string;
  failsWhen: string;
  /** Padrões regex executados em texto normalizado sem acento (`foldAccents`). */
  patterns: RegExp[];
}

export const HOOK_RULES_PTBR: string[] = [
  "Confirme a promessa do título logo na primeira frase — ignorar o título derruba a retenção aos 8 segundos.",
  "Uma única ideia central. Um gancho com duas promessas não fecha nenhuma.",
  "Específico vence genérico: um número, signo, casa astrológica ou situação real prende muito mais que adjetivos vagos.",
  "Nunca abra com apresentação longa ou pedido de inscrição antes de entregar valor.",
];

export const HOOK_FORMULAS_PTBR: HookFormula[] = [
  {
    id: "a-estatistica",
    name: "A Estatística",
    shape: "Um dado concreto pouco conhecido, seguido da consequência prática.",
    example: "90% das pessoas repetem o mesmo padrão afetivo sem perceber o gatilho oculto nos primeiros 7 anos de vida.",
    failsWhen: "Evite inventar números — só use dados reais ou observáveis.",
    patterns: [/\b\d+(?:[.,]\d+)?\s?%/, /\b\d+\s+(?:em cada|de cada|out of)\s+\d+\b/, /\b\d{1,3}(?:\.\d{3})+\b/],
  },
  {
    id: "o-resultado-alheio",
    name: "O Resultado Real",
    shape: "A transformação concreta de alguém ou de um caso, seguida do mecanismo.",
    example: "Esse mapa mostrou em 10 minutos por que um ciclo de 8 anos de bloqueio finalmente destravou.",
    failsWhen: "Não invente casos — baseie-se em histórias reais ou arquétipos identificáveis.",
    patterns: [/\bsaiu de\b.*\bpara\b/, /\bem\s+(?:apenas\s+)?\d+\s+(?:dias|semanas|meses|anos)\b/, /\bwent from\b.*\bto\b/],
  },
  {
    id: "o-erro-silencioso",
    name: "O Erro Silencioso",
    shape: "Nomeia o equívoco que o espectador provavelmente está cometendo agora.",
    example: "O motivo pelo qual suas afirmações não funcionam não é falta de fé — é um erro nos primeiros 5 minutos do dia.",
    failsWhen: "Só funciona se o espectador conseguir checar na própria vida em segundos.",
    patterns: [
      /\bvoce\s+(?:provavelmente\s+|ainda\s+)?esta\s+(?:fazendo|cometendo|repetindo)\b/,
      /\bo\s+(?:erro|motivo)\s+(?:que\s+)?(?:quase\s+todo\s+mundo|a\s+maioria|ninguem)\b/,
      /\bpare\s+de\b/,
      /\bstop\s+doing\b/,
    ],
  },
  {
    id: "inversao-contrariana",
    name: "Inversão Contrariana",
    shape: "Apresenta o conselho comum e o inverte com um olhar mais profundo.",
    example: "Todo mundo diz que você precisa pensar positivo o tempo todo. Mas tentar forçar positividade pode estar travando sua cura.",
    failsWhen: "Precisa trazer justificativa lógica/acolhedora nos próximos 15 segundos.",
    patterns: [
      /\btodo\s+mundo\s+(?:diz|fala|pensa|acha)\b/,
      /\besta\s+(?:totalmente\s+)?errad[oa]\b/,
      /\bninguem\s+(?:te\s+)?(?:conta|fala|explica)\b/,
      /\beveryone\s+(?:says|thinks)\b/,
    ],
  },
  {
    id: "a-revelacao",
    name: "A Revelação",
    shape: "Promete mostrar algo específico e entrega cedo.",
    example: "Eu vou te mostrar exatamente o ponto do seu mapa que revela sua maior força — e como ativá-lo hoje.",
    failsWhen: "Entregue o primeiro indício cedo; segurar demais gera abandono no 1º minuto.",
    patterns: [
      /\b(?:eu\s+)?vou\s+te\s+mostrar\b/,
      /\baqui\s+esta\s+(?:o|a|exatamente)\b/,
      /\bna\s+tela\b/,
      /\bgoing\s+to\s+show\s+you\b/,
    ],
  },
  {
    id: "o-superlativo",
    name: "O Superlativo",
    shape: "Aponta o caminho mais direto, profundo ou raro dentro de uma categoria.",
    example: "Essa é a prática mais simples para silenciar a mente ansiosa antes de dormir sem precisar meditar por uma hora.",
    failsWhen: "Só funciona quando você explica rapidamente por que ela supera as alternativas.",
    patterns: [
      /\b(?:o|a)\s+(?:mais\s+(?:simples|rapido|rapida|profundo|profunda|poderos[oa])|unico|unica|maior|pior)\b/,
      /\bnumero\s+um\b/,
      /\bthe\s+(?:best|worst|fastest|only)\b/,
    ],
  },
  {
    id: "o-relogio",
    name: "O Relógio",
    shape: "Delimita o benefício em um tempo claro e honesto.",
    example: "Nos próximos 8 minutos você vai entender por que certos ciclos se repetem e como encerrar esse padrão com leveza.",
    failsWhen: "Cumpra o tempo prometido — quebrar o combinado derruba a confiança.",
    patterns: [
      /\bnos\s+proximos\s+\d+\s+(?:segundos|minutos|horas)\b/,
      /\bem\s+menos\s+de\s+\d+\s+(?:segundos|minutos)\b/,
      /\bate\s+o\s+final\s+deste\s+video\b/,
      /\bin\s+(?:the\s+next\s+)?\d+\s+(?:seconds|minutes)\b/,
    ],
  },
  {
    id: "eu-testei",
    name: "Experiência Vivida",
    shape: "Relato em primeira pessoa com tempo ou vivência concreta.",
    example: "Eu apliquei essa prática de escrita terapêutica por 21 noites seguidas e o que mudou na minha clareza mental me surpreendeu.",
    failsWhen: "Precisa de um custo ou compromisso real (tempo, disciplina, vivência).",
    patterns: [
      /\beu\s+(?:testei|apliquei|pratiquei|vivi|passei|fiquei)\b/,
      /\bpor\s+\d+\s+(?:dias|noites|semanas|meses|anos)\b/,
      /\bpara\s+voce\s+nao\s+precisar\b/,
    ],
  },
  {
    id: "a-pergunta",
    name: "A Pergunta",
    shape: "Faz exatamente a pergunta que o espectador carrega na mente ou digitou na busca.",
    example: "Por que você atrai sempre o mesmo tipo de relacionamento mesmo depois de jurar que mudou?",
    failsWhen: "Precisa ser uma dor/dúvida real do espectador, não uma pergunta genérica.",
    patterns: [/^(?:por\s+que|como|o\s+que|qual|quando|sera\s+que|voce\s+ja)\b/, /\?\s*$/],
  },
  {
    id: "antes-e-depois",
    name: "Antes e Depois",
    shape: "Contrasta dois estados claros (antes da consciência vs. depois da mudança).",
    example: "Antes eu sentia culpa toda vez que dizia não. Depois de entender essa lei emocional, meus limites viraram paz.",
    failsWhen: "Precisa deixar o contraste nítido em poucas palavras.",
    patterns: [/\bantes\b.*\bdepois\b/, /\bantigamente\b.*\bhoje\b/, /\bbefore\b.*\bafter\b/],
  },
  {
    id: "a-dissecacao",
    name: "A Decodificação",
    shape: "Analisa um livro, carta, símbolo, trânsito ou fenômeno em público.",
    example: "Eu analisei os 3 capítulos mais citados de O Livro dos Espíritos sobre propósito e encontrei um padrão que quase passa despercebido.",
    failsWhen: "Nomeie exatamente o que está sendo analisado.",
    patterns: [
      /\b(?:analisei|estudei|decodifiquei|destrinchei|mapeei)\b/,
      /\bvamos\s+(?:decodificar|destrinchar|analisar)\b/,
      /\bbreak(?:ing)?\s+(?:it\s+)?down\b/,
    ],
  },
  {
    id: "a-combinacao",
    name: "A Combinação",
    shape: "Une dois conceitos ou ferramentas para gerar um resultado novo.",
    example: "Quando você une a física quântica à prática da respiração consciente, a forma como seu cérebro reage ao medo muda.",
    failsWhen: "Ambos os elementos precisam fazer sentido real juntos.",
    patterns: [/\bquando\s+voce\s+(?:une|combina|junta)\b/, /\bcombinando\b/, /\bjuntos?\b.*\bmuda/],
  },
  {
    id: "o-alerta",
    name: "O Alerta",
    shape: "Mostra o custo emocional ou prático de ignorar um sinal agora.",
    example: "Não tome nenhuma decisão definitiva neste trânsito sem antes observar esse único aspecto no seu mapa.",
    failsWhen: "Use com parcimônia e ética — nunca com medo vazio ou terrorismo espiritual.",
    patterns: [
      /\bnao\s+(?:faca|tome|ignore|cometa|deixe|entre)\b/,
      /\bantes\s+de\s+(?:tomar|fazer|comecar|decidir|dormir)\b/,
      /\bcuidado\s+com\b/,
    ],
  },
  {
    id: "a-lista",
    name: "A Lista",
    shape: "Um conjunto contado logo na primeira frase.",
    example: "Três sinais claros de que sua intuição está tentando te avisar antes de uma virada de ciclo.",
    failsWhen: "O número precisa ser exato e cada item deve ser distinto.",
    patterns: [
      /^(?:\d+|dois|duas|tres|quatro|cinco|seis|sete)\s+[a-z]+/,
      /\b(?:aqui\s+estao|existem|conheca|veja)\s+(?:\d+|tres|quatro|cinco|sete)\s+(?:sinais|chaves|passos|erros|leis|motivos)\b/,
    ],
  },
  {
    id: "a-prova",
    name: "O Artefato / Evidência",
    shape: "Mostra primeiro o objeto, passagem de livro, carta ou gráfico; explica depois.",
    example: "Essa passagem exata na página 42 muda completamente a forma como lemos o perdão — olha o que está escrito aqui.",
    failsWhen: "Funciona melhor quando o apresentador realmente lê/mostra o trecho ou objeto.",
    patterns: [
      /\b(?:essa|esta)\s+(?:passagem|carta|frase|pagina|imagem|pesquisa)\b/,
      /\bolha\s+o\s+que\b/,
      /\bprova\s+(?:real|concreta|cientifica)\b/,
    ],
  },
  {
    id: "o-bastidor",
    name: "O Olhar Oculto",
    shape: "Traz uma camada sutil que quase ninguém percebe dentro de um tema conhecido.",
    example: "Quase ninguém percebe o que acontece nos bastidores emocionais da Casa 12 quando Saturno ativa esse ponto.",
    failsWhen: "Evite promessas conspiratórias; entregue profundidade genuína.",
    patterns: [
      /\b(?:quase\s+ninguem|pouca\s+gente|a\s+maioria\s+nao)\s+(?:percebe|sabe|ve|nota|entende)\b/,
      /\b(?:ocult[oa]|escondid[oa]|invisivel|silencios[oa])\b/,
    ],
  },
  {
    id: "a-promessa-impossivel",
    name: "A Virada Improvável",
    shape: "Afirma algo que parece difícil de acreditar e começa a demonstrar imediatamente.",
    example: "Você pode transformar um padrão emocional de décadas sem precisar reviver cada trauma do passado.",
    failsWhen: "A explicação precisa começar nos primeiros 20 segundos para não soar como clickbait.",
    patterns: [/\bsem\s+(?:precisar|ter\s+que)\b/, /\bmesmo\s+(?:sem|que\s+voce)\b/, /\bzero\s+\w+\b/],
  },
  {
    id: "a-comparacao",
    name: "A Comparação",
    shape: "Coloca dois caminhos ou estados lado a lado e mostra qual liberta.",
    example: "Existe uma diferença enorme entre intuição verdadeira e ansiedade disfarçada — e confundir as duas custa caro.",
    failsWhen: "Deixe claro o contraste entre os dois lados.",
    patterns: [
      /\bdiferenca\s+entre\b/,
      /\bvs\.?\b/,
      /\bversus\b/,
      /\bou\s+e\s+\w+\s+ou\b/,
      /\bqual\s+(?:dos\s+dois|e\s+a\s+diferenca)\b/,
    ],
  },
  {
    id: "a-origem",
    name: "A Origem",
    shape: "Revela onde um padrão ou resultado realmente começa.",
    example: "A verdadeira raiz do cansaço espiritual quase nunca começa no excesso de tarefas — ela nasce aqui.",
    failsWhen: "Vá direto à causa real sem rodeios longos.",
    patterns: [
      /\ba\s+(?:verdadeira\s+)?(?:raiz|origem|causa)\b/,
      /\btudo\s+comeca\s+(?:quando|no|na|com)\b/,
      /\bo\s+verdadeiro\s+motivo\b/,
    ],
  },
  {
    id: "o-marco-temporal",
    name: "O Marco Temporal",
    shape: "Ancora o tema em um momento real (eclipse, mês, estação, virada de ciclo).",
    example: "Neste mês, o eclipse ativa um ponto raro de encerramento de ciclos — e quem entender esse movimento vai sentir alívio.",
    failsWhen: "Só use com datas, trânsitos ou marcos reais e verificáveis.",
    patterns: [
      /\b(?:nesta|neste|na\s+proxima|no\s+proximo)\s+(?:semana|mes|ano|eclipse|lua|ciclo)\b/,
      /\besta\s+mudando\s+agora\b/,
      /\ba\s+partir\s+de\b/,
    ],
  },
  {
    id: "enderecamento-direto",
    name: "Endereçamento Direto",
    shape: "Nomeia exatamente com quem está falando nas primeiras 6 palavras.",
    example: "Se você acorda cansado mesmo dormindo 8 horas, este vídeo foi feito exatamente para o momento que você está vivendo.",
    failsWhen: "Quanto mais específico o perfil/momento do espectador, mais forte o vínculo.",
    patterns: [
      /^se\s+voce\b/,
      /\bpara\s+(?:voce\s+que|quem\s+(?:sente|esta|ja|vive))\b/,
      /\bse\s+o\s+seu\b/,
    ],
  },
];

/** Classifica um título ou gancho contra as 21 fórmulas PT-BR. */
export function classifyHookFormula(text: string): {
  formulaId: string | null;
  formulaName: string;
  matchedPatterns: number;
} {
  const folded = String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  if (!folded) {
    return { formulaId: null, formulaName: "Não classificada", matchedPatterns: 0 };
  }

  let best: HookFormula | null = null;
  let bestHits = 0;

  for (const formula of HOOK_FORMULAS_PTBR) {
    let hits = 0;
    for (const re of formula.patterns) {
      if (re.test(folded)) hits++;
    }
    if (hits > bestHits) {
      best = formula;
      bestHits = hits;
    }
  }

  if (!best) {
    return { formulaId: null, formulaName: "Sem fórmula clara", matchedPatterns: 0 };
  }

  return {
    formulaId: best.id,
    formulaName: best.name,
    matchedPatterns: bestHits,
  };
}
