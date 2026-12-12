import { NextResponse } from 'next/server';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';
import { buildGeminiGenerateUrl } from '@/lib/agents/gemini-orchestrator';

export async function POST(request: Request) {
  // 1. Validar autenticação e autorização
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Acesso não autorizado. Sessão inválida ou expirada.' }, { status: 401 });
  }

  const isAdmin = isUserAdmin(user);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Acesso proibido. Apenas administradores.' }, { status: 403 });
  }

  // 2. Obter chave do Gemini / Google AI Studio
  const clientKey = request.headers.get('x-gemini-api-key');
  const geminiKey = clientKey || process.env.GEMINI_API_KEY;

  if (!geminiKey) {
    return NextResponse.json({ error: 'Chave de API do Gemini não configurada.' }, { status: 400 });
  }

  try {
    const { 
      thumbnailTitle = '', 
      thumbnailStyle = 'talking_head', 
      contentPrompt = '', 
      creatorName = '',
      referenceImages = []
    } = await request.json();

    // Mapeamento de estilos estéticos para o Nano Banana
    const styleDescriptions: Record<string, string> = {
      talking_head: "Dynamic YouTube thumbnail style: close-up of a charismatic creator/presenter with an intense, expressive, curious facial expression, rim light contour, cosmic golden and deep purple aura background, high contrast, cinematic photography, sharp focus, 8k resolution.",
      cinematic: "Cinematic sci-fi and mystical style: cosmic nebula, starry space backdrop, sacred glowing artifacts, dramatic volumetrics, atmospheric fog, IMAX film quality, hyper-realistic, vivid colors.",
      mystery_archive: "Investigative documentary archive style: vintage yellowed confidential documents, retro 1950s mysterious letter, antique desk, magnifying glass, dramatic noir side-lighting, secrets unveiled aesthetic.",
      minimalist: "High-contrast minimalist thumbnail: clean uncluttered composition, single striking central focal object with ultra-sharp silhouette, dark cosmic background with single neon accent glow, designed for extreme readability on mobile screens.",
      spiritual: "Sacred geometry and quantum consciousness style: glowing ethereal fractal patterns, golden ratio mandala, transcendent light rays, deep meditative atmosphere, celestial energy."
    };

    const selectedStylePrompt = styleDescriptions[thumbnailStyle] || styleDescriptions.talking_head;

    const textInstruction = thumbnailTitle 
      ? `Prominent bold 3D typographic text overlay reading "${thumbnailTitle.toUpperCase()}" with golden yellow and bright white relief glow, high readability for mobile screen size.` 
      : "";

    // Criar 3 variações de prompt para gerar 3 thumbnails distintas
    const variations = [
      "Variation 1: High-impact hero composition, intense dramatic lighting, golden ratio framing.",
      "Variation 2: Cinematic angle, deep cosmic contrast, volumetric rim lights and atmospheric depth.",
      "Variation 3: Expressive close-up focus, vibrant saturation, bold foreground focal element."
    ];

    // Função auxiliar para chamar o modelo Nano Banana do Google
    const generateSingleThumbnail = async (variationText: string, index: number) => {
      const fullPrompt = [
        selectedStylePrompt,
        variationText,
        contentPrompt ? `Scene details: ${contentPrompt}.` : "",
        creatorName ? `Channel host aesthetic: ${creatorName}.` : "",
        textInstruction,
        "Professional widescreen 16:9 YouTube video thumbnail composition, masterwork, vivid saturation, eye-catching click-worthy visual hierarchy."
      ].filter(Boolean).join(" ");

      const parts: any[] = [{ text: fullPrompt }];

      // Se houver imagens de referência enviadas em base64, anexa como contexto multimodal
      if (referenceImages && referenceImages.length > 0) {
        referenceImages.slice(0, 2).forEach((imgBase64: string) => {
          const cleanBase64 = imgBase64.replace(/^data:image\/\w+;base64,/, '');
          const mimeMatch = imgBase64.match(/^data:(image\/\w+);base64,/);
          const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
          parts.push({
            inlineData: {
              mimeType,
              data: cleanBase64
            }
          });
        });
      }

      // Pequeno escalonamento para evitar pico simultâneo (503/429) nos 3 disparos
      if (index > 0) {
        await new Promise(resolve => setTimeout(resolve, index * 350));
      }

      const imageModels = ['gemini-3.1-flash-image', 'gemini-nano-banana-3', 'gemini-2.5-flash-image'];
      let lastError = 'Falha ao gerar imagem.';

      for (const imgModel of imageModels) {
        const nanoBananaUrl = buildGeminiGenerateUrl(imgModel, geminiKey);

        for (let attempt = 1; attempt <= 2; attempt++) {
          const res = await fetch(nanoBananaUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              ...(imgModel.includes('exp-image-generation')
                ? { generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }
                : {})
            })
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            lastError = errData?.error?.message || `Falha ao gerar imagem (${res.status}).`;
            console.warn(`[Nano Banana] Erro na variação ${index + 1} (${imgModel}, tentativa ${attempt}):`, errData);
            if ((res.status === 503 || res.status === 429) && attempt < 2) {
              await new Promise(resolve => setTimeout(resolve, 1200 * attempt));
              continue;
            }
            break;
          }

          const data = await res.json();
          const candidateParts = data?.candidates?.[0]?.content?.parts || [];

          // Procura a parte que contém a imagem (inlineData)
          for (const part of candidateParts) {
            if (part?.inlineData?.data) {
              const mime = part.inlineData.mimeType || 'image/png';
              return {
                id: `nano-thumb-${Date.now()}-${index + 1}`,
                title: thumbnailTitle || `Opção ${index + 1}`,
                dataUrl: `data:${mime};base64,${part.inlineData.data}`,
                mimeType: mime
              };
            }
          }
        }
      }

      throw new Error(lastError || `Nenhuma imagem retornada para a opção ${index + 1}.`);
    };

    // Disparar a geração das 3 thumbnails em paralelo
    console.log(`[Nano Banana] Disparando geração paralela de 3 thumbnails...`);
    const results = await Promise.allSettled(
      variations.map((v, i) => generateSingleThumbnail(v, i))
    );

    const successfulImages = results
      .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
      .map(r => r.value);

    if (successfulImages.length === 0) {
      const firstRejection = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
      return NextResponse.json({
        error: firstRejection?.reason?.message || 'Não foi possível gerar as thumbnails com o Nano Banana.',
      }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      images: successfulImages,
      count: successfulImages.length
    });

  } catch (error: any) {
    console.error('[Nano Banana API] Erro interno:', error);
    return NextResponse.json({
      error: 'Erro interno ao processar thumbnails com Nano Banana.',
      details: error.message
    }, { status: 500 });
  }
}
