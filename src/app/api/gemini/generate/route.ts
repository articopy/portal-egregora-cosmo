import { NextResponse } from 'next/server';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';
import fs from 'fs';
import path from 'path';

async function extractTextFromUrl(url: string): Promise<string> {
  if (!url) return '';
  try {
    const formattedUrl = url.trim().startsWith('http') ? url.trim() : `https://${url.trim()}`;
    const response = await fetch(formattedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      next: { revalidate: 3600 } // Cache de 1 hora
    });

    if (!response.ok) {
      console.warn(`[URL Scraper] Falha ao acessar URL ${formattedUrl}: ${response.statusText}`);
      return '';
    }

    const html = await response.text();
    // Limpeza básica do HTML para extrair apenas conteúdo legível
    let text = html
      .replace(/<head\b[^<]*(?:(?!<\/head>)<[^<]*)*<\/head>/gi, '')
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();

    return `--- Conteúdo de ${formattedUrl} ---\n${text.substring(0, 4000)}\n`;
  } catch (error) {
    console.error(`[URL Scraper] Erro ao extrair texto da URL ${url}:`, error);
    return '';
  }
}

export async function POST(request: Request) {
  // Valida autenticação e autorização contra o Supabase (somente admin)
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Acesso não autorizado. Sessão inválida ou expirada.' }, { status: 401 });
  }

  const isAdmin = isUserAdmin(user);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Acesso proibido. Apenas administradores.' }, { status: 403 });
  }

  // Obtém a chave de API do header customizado ou do arquivo .env.local
  const clientKey = request.headers.get('x-gemini-api-key');
  const geminiKey = clientKey || process.env.GEMINI_API_KEY;

  if (!geminiKey) {
    return NextResponse.json({ error: 'Chave de API do Gemini não fornecida.' }, { status: 400 });
  }

  console.log(`[Gemini API] Usando chave fornecida via: ${clientKey ? 'Client Header (localStorage)' : 'Server Env Variable'}. Início da chave: ${geminiKey.substring(0, 7)}...`);

  try {
    const { prompt, systemInstruction, referenceUrls = [], model = 'gemini-2.5-flash' } = await request.json();

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt é obrigatório.' }, { status: 400 });
    }

    // Mapeia nomes legados/fictícios para modelos reais da API Google Gemini e define cadeia de fallback anti-503
    const normalizeModel = (m: string): string => {
      if (!m || m === 'gemini-3.6-flash' || m === 'gemini-3.5-flash') return 'gemini-2.5-flash';
      if (m === 'gemini-3.5-flash-lite') return 'gemini-2.5-flash-lite';
      return m;
    };

    const primaryModel = normalizeModel(model);

    // Cadeia de fallback ordenada: se o modelo principal estiver com alta demanda (503/429) ou indisponível (404),
    // tenta automaticamente os modelos seguintes sem interromper o trabalho do usuário.
    const fallbackChain = Array.from(
      new Set(
        primaryModel.includes('pro')
          ? [primaryModel, 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']
          : [primaryModel, 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-flash-latest']
      )
    );

    // Buscar e extrair texto das URLs de referência em paralelo
    let referenceTexts = '';
    if (referenceUrls && referenceUrls.length > 0) {
      const fetchPromises = referenceUrls.map((url: string) => extractTextFromUrl(url));
      const results = await Promise.all(fetchPromises);
      referenceTexts = results.filter(text => text !== '').join('\n');
    }

    // Combinar o prompt do usuário com os textos de referência
    let finalPrompt = prompt;
    if (referenceTexts) {
      finalPrompt = `[FONTES DE REFERÊNCIA E REGRAS DE SEO EXTRAS]\n${referenceTexts}\n\n[INSTRUÇÃO DE CRIAÇÃO]\n${prompt}`;
    }

    // Tentar carregar o "Cérebro SEO/GEO" (conhecimento permanente local)
    let brainText = '';
    try {
      const brainPath = path.join(process.cwd(), 'src/app/otimizador-youtube/cerebro_seo_geo.md');
      if (fs.existsSync(brainPath)) {
        brainText = fs.readFileSync(brainPath, 'utf-8');
      }
    } catch (err) {
      console.warn('[Gemini API] Cérebro SEO/GEO não pôde ser carregado:', err);
    }

    // Construir instrução de sistema focada em SEO & GEO de 2026 e parâmetros completos de vídeo
    const baseSystemInstruction = 
      "Você é o Diretor Estratégico de Conteúdo, especialista sênior em SEO (Search Engine Optimization) e GEO (Generative Engine Optimization) de YouTube do canal Cosmo Alma TV (2026).\n" +
      "Seu objetivo é gerar a embalagem completa e magnética de vídeos para o canal Cosmo Alma TV, respeitando rigorosamente o DNA do criador/programa, as diretrizes de SEO/GEO e as instruções promocionais.\n\n" +
      (brainText ? `[CÉREBRO DE CONHECIMENTO DE REFERÊNCIA PERMANENTE - NOTEBOOKLM / SEO 2026]\n${brainText}\n\n` : "") +
      "DIRETRIZES DE EMBALAGEM E PARÂMETROS 2026:\n" +
      "1. Títulos Magnéticos: Devem misturar curiosidade cósmica/espiritual com clareza e termos de alto volume. Palavras-chave essenciais sempre nos primeiros 50 caracteres. Máximo 70 caracteres.\n" +
      "2. Texto para Thumbnail: O texto da capa NUNCA deve repetir o título. Deve COMPLEMENTAR a promessa do título com 2 a 4 palavras provocativas de alto contraste para mobile.\n" +
      "3. Prompt para Nano Banana (Criação de Thumbnail): Quando solicitado conceito de thumbnail, forneça também um prompt hiperdetalhado em inglês/português contendo sujeito, expressão, iluminação contrastante, cores e elementos místicos/quânticos de fundo.\n" +
      "4. Ancoragem de Descrição (GEO): Os primeiros 150 caracteres da descrição devem ser um resumo extremamente magnético do tema, respondendo de forma direta a buscas de usuários para indexação em IAs (GEO). Se houver links e textos promocionais fornecidos pelo usuário, integre-os em uma seção elegante de 'LINKS E RECURSOS MENCIONADOS' ou 'OFERTAS ESPECIAIS'.\n" +
      "5. Tags: Divididas em 5 keywords principais de cauda curta + 5 a 8 de cauda longa + uma lista consolidada separada estritamente por vírgulas pronta para colar no YouTube Studio.\n" +
      "6. YouTube Shopping: Sugira 3 a 4 produtos de alta afinidade e atração (livros, cursos, baralhos, cristais, mentorias) condizentes com o tema do vídeo.\n" +
      "7. Primeiro Comentário (Fixado): Crie um comentário instigante com uma pergunta de conexão emocional + chamada para ação suave direcionando para os links promocionais.\n\n" +
      "REGRA DE FORMATO:\n" +
      "Gere de forma primorosa o conteúdo específico solicitado no prompt do usuário (em '[INSTRUÇÃO DE CRIAÇÃO]').\n\n" +
      (systemInstruction ? `Instruções adicionais específicas e DNA do Criador:\n${systemInstruction}` : "");

    const requestPayload: any = {
      contents: [{
        parts: [{ text: finalPrompt }]
      }],
      systemInstruction: {
        parts: [{ text: baseSystemInstruction }]
      }
    };

    let response: any = null;
    let data: any = null;
    let modelUsed = primaryModel;

    for (let mIdx = 0; mIdx < fallbackChain.length; mIdx++) {
      const candidateModel = fallbackChain[mIdx];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${geminiKey}`;
      const maxAttemptsForModel = mIdx === 0 ? 2 : 1;
      let delayMs = 1200;
      let succeeded = false;

      for (let attempt = 1; attempt <= maxAttemptsForModel; attempt++) {
        try {
          response = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestPayload)
          });

          data = await response.json();

          if (response.ok) {
            modelUsed = candidateModel;
            succeeded = true;
            break;
          }

          const status = response.status;
          const errMsg = (data?.error?.message || '').toLowerCase();
          const isTransientOrModelError =
            status === 503 ||
            status === 429 ||
            status === 404 ||
            status === 500 ||
            errMsg.includes('high demand') ||
            errMsg.includes('overloaded') ||
            errMsg.includes('not found') ||
            errMsg.includes('quota');

          if (isTransientOrModelError) {
            if (attempt < maxAttemptsForModel && (status === 503 || status === 429)) {
              console.warn(`[Gemini API] Modelo ${candidateModel} ocupado (status ${status}, tentativa ${attempt}). Aguardando ${delayMs}ms...`);
              await new Promise(resolve => setTimeout(resolve, delayMs));
              delayMs *= 2;
              continue;
            }
            console.warn(`[Gemini API] Modelo ${candidateModel} indisponível (status ${status}: ${data?.error?.message}). Alternando para próximo modelo de fallback...`);
            break;
          } else {
            // Erro de autenticação/chave inválida (400/403) não deve ciclar todos os modelos
            break;
          }
        } catch (err: any) {
          console.warn(`[Gemini API] Erro de rede no modelo ${candidateModel} (tentativa ${attempt}): ${err.message}`);
          if (attempt < maxAttemptsForModel) {
            await new Promise(resolve => setTimeout(resolve, delayMs));
            delayMs *= 2;
          }
        }
      }

      if (succeeded) {
        break;
      }

      // Se for erro de chave de API inválida, interrompe o fallback imediatamente
      const errStatus = response?.status;
      const rawErrMsg = (data?.error?.message || '').toLowerCase();
      if ((errStatus === 400 || errStatus === 403) && (rawErrMsg.includes('api key') || rawErrMsg.includes('key not valid'))) {
        break;
      }
    }

    if (!response || !response.ok) {
      console.error('[Gemini API] Erro retornado pela API do Gemini após cadeia de fallback:', JSON.stringify(data, null, 2));
      const rawErrorMessage = data?.error?.message || 'Erro ao gerar conteúdo no Gemini no servidor externo.';
      const friendlyError = rawErrorMessage.toLowerCase().includes('high demand')
        ? 'Os servidores do Google Gemini estão com pico de demanda neste instante. Tente novamente em alguns segundos ou selecione o modelo Gemini 2.5 Flash-Lite.'
        : rawErrorMessage;
      return NextResponse.json({
        error: friendlyError,
        details: data
      }, { status: response?.status || 503 });
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const usageMetadata = data.usageMetadata || {
      promptTokenCount: 0,
      candidatesTokenCount: 0,
      totalTokenCount: 0
    };

    return NextResponse.json({
      text,
      usageMetadata,
      modelUsed
    });
  } catch (error: any) {
    return NextResponse.json({
      error: 'Erro de comunicação com a API do Gemini.',
      details: error.message
    }, { status: 500 });
  }
}

