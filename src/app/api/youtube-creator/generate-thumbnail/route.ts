import { NextResponse } from 'next/server';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';
import { buildGeminiGenerateUrl, resolveGeminiApiKeys } from '@/lib/agents/gemini-orchestrator';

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

  // 2. Obter chaves candidatas do Gemini (header customizado + servidor com fallback automático)
  const { keys: apiKeys, clientKey, serverKeys } = resolveGeminiApiKeys(
    request.headers.get('x-gemini-api-key')
  );

  if (apiKeys.length === 0) {
    return NextResponse.json({ error: 'Chave de API do Gemini não configurada.' }, { status: 400 });
  }

  try {
    const { 
      thumbnailTitle = '', 
      thumbnailStyle = 'talking_head', 
      contentPrompt = '', 
      creatorName = '',
      referenceImages = [],
      brandingLayout = null,
    } = await request.json();

    // Calcula zonas proibidas (ocupadas pelas logos no compositor 1280x720) e zona segura exata do texto
    const applyCosmo = brandingLayout?.applyCosmo !== false;
    const cosmoPos: string = brandingLayout?.cosmoPos || 'top_right';
    const applyCreator = brandingLayout?.applyCreator !== false && brandingLayout?.hasCreatorLogo !== false;
    const creatorPos: string = brandingLayout?.creatorPos || 'top_left';
    const creatorWidth: number = Number(brandingLayout?.creatorWidth) || 320;

    const occupiedPositions = new Set<string>(['bottom_right']); // bottom_right sempre reservado ao relógio do YouTube
    if (applyCosmo) occupiedPositions.add(cosmoPos);
    if (applyCreator) occupiedPositions.add(creatorPos);

    const forbiddenZones: string[] = [];
    const describeZone = (pos: string, isLargeLogo: boolean) => {
      const sizeHint = isLargeLogo ? 'large ~38% width x 52% height' : '~22% width x 30% height';
      switch (pos) {
        case 'top_left':
          return `TOP-LEFT CORNER (${sizeHint}, x:0%-38%, y:0%-52%)`;
        case 'top_right':
          return `TOP-RIGHT CORNER (${sizeHint}, x:76%-100%, y:0%-32%)`;
        case 'top_center':
          return `TOP-CENTER EDGE (${sizeHint}, x:30%-70%, y:0%-34%)`;
        case 'bottom_left':
          return `BOTTOM-LEFT CORNER (${sizeHint}, x:0%-38%, y:52%-100%)`;
        case 'bottom_center':
          return `BOTTOM-CENTER EDGE (${sizeHint}, x:30%-70%, y:66%-100%)`;
        case 'bottom_right':
          return `BOTTOM-RIGHT CORNER (x:78%-100%, y:76%-100%, reserved for YouTube duration timestamp)`;
        default:
          return pos;
      }
    };

    if (applyCreator) {
      forbiddenZones.push(describeZone(creatorPos, creatorWidth >= 240));
    }
    if (applyCosmo && cosmoPos !== creatorPos) {
      forbiddenZones.push(describeZone(cosmoPos, false));
    }
    if (!forbiddenZones.some((z) => z.includes('BOTTOM-RIGHT'))) {
      forbiddenZones.push(describeZone('bottom_right', false));
    }

    // Escolhe a zona segura do texto exatamente oposta às logos ativas
    let textSafeZoneDirective = '';
    if (!occupiedPositions.has('bottom_left')) {
      textSafeZoneDirective =
        'EXACT TEXT PLACEMENT: Place the ENTIRE headline text exclusively in the LOWER-LEFT SAFE ZONE (bottom half on the left side: x:5%-56%, y:56%-92%), stacked cleanly in 2 compact lines if 3+ words, over a dark subtle vignette for maximum legibility. Position the presenter/main subject on the RIGHT HALF (x:56%-95%), leaving the upper-left corner 100% empty dark atmospheric background with ZERO letters and ZERO face overlap.';
    } else if (!occupiedPositions.has('top_left')) {
      textSafeZoneDirective =
        'EXACT TEXT PLACEMENT: Place the ENTIRE headline text exclusively in the UPPER-LEFT SAFE ZONE (top half on the left side: x:5%-56%, y:10%-48%), stacked cleanly in 2 compact lines if 3+ words. Position the presenter/main subject on the RIGHT HALF (x:56%-95%), leaving the bottom-left corner 100% empty dark background with ZERO letters.';
    } else if (!occupiedPositions.has('bottom_center')) {
      textSafeZoneDirective =
        'EXACT TEXT PLACEMENT: Place the ENTIRE headline text exclusively in the LOWER-CENTER SAFE ZONE (x:22%-76%, y:64%-92%), well clear of all left and right corners.';
    } else {
      textSafeZoneDirective =
        'EXACT TEXT PLACEMENT: Place the ENTIRE headline text strictly in the CENTER-LEFT MIDDLE BAND (x:10%-58%, y:38%-66%), with wide empty margins from all four corners.';
    }

    const safeZoneConstraint = [
      `CRITICAL CO-BRANDING SAFE ZONES (16:9 / 1280x720):`,
      `Keep these zones 100% FREE of any text, letters, faces, or key objects (clean dark atmospheric backdrop only, because official PNG logos will be overlaid there afterwards): ${forbiddenZones.join('; ')}.`,
      `NEVER draw, invent, or embed any logos, channel badges, seals, emblems, or watermarks in the image.`,
      textSafeZoneDirective,
    ].join(' ');

    // Mapeamento de estilos estéticos para o Nano Banana
    const styleDescriptions: Record<string, string> = {
      talking_head: "Dynamic YouTube thumbnail style: expressive portrait of the presenter framed on the RIGHT half of the 16:9 frame (from mid-chest up, clear of top corners), rim light contour, cosmic golden and deep purple aura background, high contrast, cinematic photography, sharp focus, 8k resolution.",
      cinematic: "Cinematic sci-fi and mystical style: cosmic nebula, starry space backdrop, sacred glowing artifacts framed on the right/center, dramatic volumetrics, atmospheric fog, IMAX film quality, hyper-realistic, vivid colors.",
      mystery_archive: "Investigative documentary archive style: vintage yellowed confidential documents, retro 1950s mysterious letter, antique desk, magnifying glass framed on the right half, dramatic noir side-lighting, secrets unveiled aesthetic.",
      minimalist: "High-contrast minimalist thumbnail: clean uncluttered composition, single striking focal object on the right half with ultra-sharp silhouette, dark cosmic background with clean negative space on the left for text and logo safe zones.",
      spiritual: "Sacred geometry and quantum consciousness style: glowing ethereal fractal patterns, golden ratio mandala on the right/center, transcendent light rays, deep meditative atmosphere, celestial energy."
    };

    const selectedStylePrompt = styleDescriptions[thumbnailStyle] || styleDescriptions.talking_head;

    const textInstruction = thumbnailTitle 
      ? `Prominent bold 3D typographic text overlay reading EXACTLY "${thumbnailTitle.toUpperCase()}" in bright golden yellow and crisp white with dark drop shadow for instant mobile readability. Every single word and letter of "${thumbnailTitle.toUpperCase()}" MUST stay 100% inside the designated TEXT SAFE ZONE and NEVER enter any forbidden logo corner or touch the top 50% of the left side.` 
      : "Do NOT render any text or letters in the image.";

    // Criar 3 variações de prompt para gerar 3 thumbnails distintas mantendo rigorosamente as zonas seguras
    const variations = [
      "Variation 1: High-impact hero composition, intense dramatic lighting, presenter/focal point cleanly framed on the right half while keeping logo corners completely clear.",
      "Variation 2: Cinematic angle, deep cosmic contrast, volumetric rim lights and atmospheric depth, strict respect for empty logo safe zones.",
      "Variation 3: Expressive close-up focus on the right side, vibrant saturation, dark vignette behind the headline text safe zone for maximum contrast."
    ];

    // Função auxiliar para chamar o modelo Nano Banana do Google
    const generateSingleThumbnail = async (variationText: string, index: number) => {
      const fullPrompt = [
        safeZoneConstraint,
        textInstruction,
        selectedStylePrompt,
        variationText,
        contentPrompt ? `Scene details (always respecting the safe zones and text placement above): ${contentPrompt}.` : "",
        creatorName ? `Channel host aesthetic: ${creatorName}.` : "",
        "Professional widescreen 16:9 YouTube video thumbnail composition, masterwork, vivid saturation, eye-catching click-worthy visual hierarchy, zero clipped text, zero text behind logos."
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
      let clientKeyFailedAuth = false;

      const isKeyAuthErr = (status: number, msgLower: string) =>
        (status === 400 || status === 401 || status === 403) &&
        (msgLower.includes('api key') ||
          msgLower.includes('key not valid') ||
          msgLower.includes('api_key') ||
          msgLower.includes('expired') ||
          msgLower.includes('permission') ||
          msgLower.includes('blocked'));

      for (const activeKey of apiKeys) {
        const isClientAttempt = Boolean(clientKey) && activeKey === clientKey && !serverKeys.includes(activeKey);
        let keyRejected = false;

        for (const imgModel of imageModels) {
          const nanoBananaUrl = buildGeminiGenerateUrl(imgModel, activeKey);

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
              const errLower = lastError.toLowerCase();
              console.warn(`[Nano Banana] Erro na variação ${index + 1} (${imgModel}, tentativa ${attempt}):`, errData);
              if (isKeyAuthErr(res.status, errLower)) {
                if (isClientAttempt) clientKeyFailedAuth = true;
                keyRejected = true;
                break;
              }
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
                  mimeType: mime,
                  usedServerFallback: clientKeyFailedAuth && !isClientAttempt,
                };
              }
            }
          }

          if (keyRejected) break;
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
      count: successfulImages.length,
      usedServerFallback: successfulImages.some((img: any) => img.usedServerFallback),
    });

  } catch (error: any) {
    console.error('[Nano Banana API] Erro interno:', error);
    return NextResponse.json({
      error: 'Erro interno ao processar thumbnails com Nano Banana.',
      details: error.message
    }, { status: 500 });
  }
}
