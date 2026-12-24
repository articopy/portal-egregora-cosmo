'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { fetchCurrentUser, logoutCurrentUser } from '@/lib/client-auth';
import { useRouter } from 'next/navigation';
import styles from './otimizador.module.css';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PortalSidebar } from '@/components/PortalSidebar';
import { TitlesAuditPanel, ThumbInlineLint } from '@/components/otimizador/PackagingLintPanel';
import { SeoQueryCheckPanel } from '@/components/otimizador/SeoQueryCheckPanel';
import { ChaptersValidatorBar } from '@/components/otimizador/ChaptersValidatorBar';
import { extractCandidateTitles, parseTimedTranscript } from '@/lib/youtube-tools';

interface CreatorDna {
  nome_programa?: string;
  nicho?: string;
  tom_de_voz?: string;
  pilares?: string[];
  publico_alvo?: string;
  linhas_vermelhas?: string;
  logo_url?: string;
}

interface Condomino {
  id: string;
  nome_comercial: string;
  email?: string;
  perfil_editorial?: CreatorDna | null;
  youtube_id?: string;
}

interface TokenStats {
  prompt: number;
  completion: number;
  total: number;
}

interface Outputs {
  titles: string;
  description: string;
  tags: string;
  thumbnail_concept: string;
  shopping: string;
  comment: string;
  chapters: string;
  [key: string]: string;
}

interface NanoImage {
  id: string;
  title: string;
  dataUrl: string;
  rawUrl?: string;
  mimeType?: string;
}

type LogoPosition = 'top_left' | 'top_right' | 'top_center' | 'bottom_left' | 'bottom_center' | 'bottom_right';

// Helper de Coordenadas para posições em proporção 16:9 (1280x720)
function getLogoCoordinates(
  pos: LogoPosition,
  w: number,
  h: number,
  padX = 36,
  padY = 36
) {
  let x = padX;
  let y = padY;
  switch (pos) {
    case 'top_left':
      x = padX;
      y = padY;
      break;
    case 'top_right':
      x = 1280 - w - padX;
      y = padY;
      break;
    case 'top_center':
      x = (1280 - w) / 2;
      y = padY;
      break;
    case 'bottom_left':
      x = padX;
      y = 720 - h - padY;
      break;
    case 'bottom_center':
      x = (1280 - w) / 2;
      y = 720 - h - padY;
      break;
    case 'bottom_right':
      x = 1280 - w - padX;
      // Resguardo extra para não cobrir o marcador de tempo preto do YouTube (10:24)
      y = 720 - h - (padY + 45);
      break;
  }
  return { x, y };
}

// Helper: Compositor de Alta Definição (1280x720) com as 2 marcas (Cosmo Alma TV + Criador)
async function composeThumbnailWithBranding(
  baseImageUrl: string,
  cosmoLogoUrl: string,
  creatorLogoUrl?: string,
  config?: {
    applyCosmo?: boolean;
    applyCreator?: boolean;
    cosmoPos?: LogoPosition;
    creatorPos?: LogoPosition;
    cosmoWidth?: number;
    creatorWidth?: number;
  }
): Promise<string> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(baseImageUrl);

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return resolve(baseImageUrl);

    const baseImg = new Image();
    baseImg.crossOrigin = 'anonymous';

    baseImg.onload = async () => {
      // 1. Desenha a thumbnail da IA ocupando 1280x720
      ctx.drawImage(baseImg, 0, 0, 1280, 720);

      const loadImg = (src: string): Promise<HTMLImageElement | null> => {
        return new Promise((res) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => res(img);
          img.onerror = () => res(null);
          img.src = src;
        });
      };

      // 2. Marca 1: Chancela Institucional da Cosmo Alma TV
      if (config?.applyCosmo !== false && cosmoLogoUrl) {
        const cosmoImg = await loadImg(cosmoLogoUrl);
        if (cosmoImg && cosmoImg.width > 0) {
          const targetW = config?.cosmoWidth || 160;
          const targetH = (cosmoImg.height / cosmoImg.width) * targetW;
          const pos = config?.cosmoPos || 'top_right';
          const { x, y } = getLogoCoordinates(pos, targetW, targetH);

          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 2;
          ctx.drawImage(cosmoImg, x, y, targetW, targetH);
          ctx.restore();
        }
      }

      // 3. Marca 2: Selo Autoral do Programa / Criador (Pode ser o DOBRO da logo do canal)
      if (config?.applyCreator !== false && creatorLogoUrl) {
        const creatorImg = await loadImg(creatorLogoUrl);
        if (creatorImg && creatorImg.width > 0) {
          const targetW = config?.creatorWidth || 320; // Default: o dobro da logo da Cosmo Alma TV!
          const targetH = (creatorImg.height / creatorImg.width) * targetW;
          const pos = config?.creatorPos || 'top_left';
          const { x, y } = getLogoCoordinates(pos, targetW, targetH);

          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = 16;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 3;
          ctx.drawImage(creatorImg, x, y, targetW, targetH);
          ctx.restore();
        }
      }

      resolve(canvas.toDataURL('image/png'));
    };

    baseImg.onerror = () => resolve(baseImageUrl);
    baseImg.src = baseImageUrl;
  });
}

export default function OtimizadorPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [sessionToken, setSessionToken] = useState<string>('');
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Chaves de API
  const [geminiKey, setGeminiKey] = useState<string>('');
  const [serverHasGeminiKey, setServerHasGeminiKey] = useState<boolean>(false);
  const [keysStatusLoaded, setKeysStatusLoaded] = useState<boolean>(false);
  const [showConfig, setShowConfig] = useState<boolean>(false);

  // Criadores (DNA Editorial)
  const [creators, setCreators] = useState<Condomino[]>([]);
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>('');
  const [isLoadingCreators, setIsLoadingCreators] = useState<boolean>(false);

  // Skill 4: Pautas V2 & Edição prontas para Embalagem SEO/GEO
  const [readyPautas, setReadyPautas] = useState<any[]>([]);
  const [readyPautasFilter, setReadyPautasFilter] = useState<'all' | 'pronto' | 'edicao'>('all');
  const [selectedPautaId, setSelectedPautaId] = useState<string>('');
  const [loadingReadyPautas, setLoadingReadyPautas] = useState<boolean>(false);
  const [runningSkill4, setRunningSkill4] = useState<boolean>(false);
  const initialQueryAppliedRef = useRef<boolean>(false);

  // Entradas de Conteúdo (Substituindo o Descript)
  const [transcript, setTranscript] = useState<string>('');
  const [rawTimedTranscript, setRawTimedTranscript] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [promoContent, setPromoContent] = useState<string>('');
  const [referenceUrls, setReferenceUrls] = useState<string>('');
  const [selectedAuditTitle, setSelectedAuditTitle] = useState<string>('');
  const [targetQueriesText, setTargetQueriesText] = useState<string>('');
  const [isGeneratingChapters, setIsGeneratingChapters] = useState<boolean>(false);

  // Modelo PNG de Thumbnail da Playlist
  const [thumbnailRefUrl, setThumbnailRefUrl] = useState<string>('');
  const [thumbnailRefName, setThumbnailRefName] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);
  const extraRefInputRef = useRef<HTMLInputElement>(null);
  const creatorLogoInputRef = useRef<HTMLInputElement>(null);

  // Co-Branding: As 2 Marcas com Controle de Tamanho e Múltiplos Posicionamentos
  const [applyCosmoLogo, setApplyCosmoLogo] = useState<boolean>(true);
  const [cosmoLogoPos, setCosmoLogoPos] = useState<LogoPosition>('top_right');
  const [cosmoLogoWidth, setCosmoLogoWidth] = useState<number>(160);

  const [applyCreatorLogo, setApplyCreatorLogo] = useState<boolean>(true);
  const [creatorLogoPos, setCreatorLogoPos] = useState<LogoPosition>('top_left');
  const [creatorLogoWidth, setCreatorLogoWidth] = useState<number>(320); // O DOBRO do canal por padrão (320px vs 160px)
  const [creatorLogoUrl, setCreatorLogoUrl] = useState<string>('');
  const [creatorLogoName, setCreatorLogoName] = useState<string>('');

  // Opções de Processamento & Geração
  const [stripTimecodes, setStripTimecodes] = useState<boolean>(true);
  const [selectedModel, setSelectedModel] = useState<string>('gemini-flash-latest');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<string>('titles');

  // Outputs do Criador de Parâmetros
  const [outputs, setOutputs] = useState<Outputs>({
    titles: '',
    description: '',
    tags: '',
    thumbnail_concept: '',
    shopping: '',
    comment: '',
    chapters: ''
  });

  // Estados do Gerador Nano Banana (Imagen 3)
  const [nanoTitle, setNanoTitle] = useState<string>('UMA CARTA DE 1959 GANHOU VIDA...');
  const [nanoStyle, setNanoStyle] = useState<string>('talking_head');
  const [nanoPrompt, setNanoPrompt] = useState<string>(
    'Dramatic YouTube thumbnail, presenter with intense curious expression holding an antique yellowed 1959 letter, glowing mystical cosmic artifacts, dark dramatic lighting with golden highlights, 8k resolution, cinematic atmosphere.'
  );
  const [extraRefImages, setExtraRefImages] = useState<string[]>([]);
  const [isGeneratingNano, setIsGeneratingNano] = useState<boolean>(false);
  const [rawNanoImages, setRawNanoImages] = useState<NanoImage[]>([]);
  const [nanoImages, setNanoImages] = useState<NanoImage[]>([]);
  const [showNanoBanana, setShowNanoBanana] = useState<boolean>(true);

  // Métricas de Tokens
  const [sessionTokens, setSessionTokens] = useState<TokenStats>({
    prompt: 0,
    completion: 0,
    total: 0
  });

  // Notificações
  const [toastMsg, setToastMsg] = useState<string>('');

  // 1. Validar autenticação de Administrador e buscar chaves
  useEffect(() => {
    async function checkAuth() {
      const user = await fetchCurrentUser();
      if (!user) {
        router.push('/login');
        return;
      }

      setCurrentUser(user);
      setSessionToken('cookie-session');

      if (!user.isAdmin) {
        setIsAdmin(false);
        showToast('Acesso negado. Apenas administradores podem acessar esta ferramenta.');
        setTimeout(() => router.push('/'), 2500);
      } else {
        setIsAdmin(true);
        try {
          const res = await fetch('/api/configs/keys-status', {
            credentials: 'include'
          });
          if (res.ok) {
            const keysStatus = await res.json();
            setServerHasGeminiKey(!!keysStatus.hasGeminiKey);
          }
        } catch (err) {
          console.error('Erro ao verificar status das chaves:', err);
        } finally {
          setKeysStatusLoaded(true);
        }

        fetchCreators();
        fetchReadyPautas();
      }
    }
    checkAuth();
  }, [router]);

  // 2. Carregar chaves locais do Gemini (aguarda keys-status para evitar abrir modal à toa)
  useEffect(() => {
    if (isAdmin === true && typeof window !== 'undefined') {
      const savedGemini = (localStorage.getItem('cosmoalma_gemini_key') || '').trim();
      setGeminiKey(savedGemini);

      if (keysStatusLoaded && !savedGemini && !serverHasGeminiKey) {
        setShowConfig(true);
      }
    }
  }, [isAdmin, serverHasGeminiKey, keysStatusLoaded]);

  // 3. Buscar Condôminos / Criadores via API autenticada (MySQL)
  const fetchCreators = async () => {
    setIsLoadingCreators(true);
    try {
      const res = await fetch('/api/condominos', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          data.sort((a: any, b: any) => (a.nome_comercial || '').localeCompare(b.nome_comercial || ''));
          setCreators(data);
        }
      }
    } catch (err) {
      console.error('Erro ao carregar criadores:', err);
    } finally {
      setIsLoadingCreators(false);
    }
  };

  const formatPackagingBadge = (p: any): string => {
    switch (p.demanda_edicao_status) {
      case 'PRONTO_PUBLICACAO':
        return '✅ EDIÇÃO FINALIZADA';
      case 'AJUSTES_REVISAO':
        return '🎬 EDIÇÃO • REVISÃO';
      case 'EM_EDICAO':
        return '🎬 EM EDIÇÃO';
      case 'BRUTOS_DISPONIVEIS':
        return '🎬 ENVIADA P/ EDIÇÃO';
      case 'PUBLICADO':
        return '🚀 PUBLICADO';
      default:
        return p.status === 'recorded' ? '🎬 GRAVADA' : '📋 APROVADA';
    }
  };

  const applyReadyPautaSelection = useCallback((found: any) => {
    if (!found) return;
    setSelectedPautaId(found.id);
    if (found.condomino_id) {
      setSelectedCreatorId(found.condomino_id);
    }
    const statusLabel = formatPackagingBadge(found);
    const pautaBrief = [
      `TÍTULO DE TRABALHO: ${found.titulo}`,
      `FORMATO: ${found.formato === 'short_12_month' ? 'YouTube Short (<60s)' : 'Vídeo Longo'}`,
      `STATUS NA ESTEIRA: ${statusLabel}`,
      found.video_editado_drive_url ? `VÍDEO EDITADO IA: ${found.video_editado_drive_url}` : '',
      found.demanda_drive_url ? `PASTA DRIVE: ${found.demanda_drive_url}` : '',
      found.sinopse ? `SINOPSE / INSTRUÇÕES: ${found.sinopse}` : '',
      found.gancho_inicial ? `GANCHO INICIAL: ${found.gancho_inicial}` : '',
      found.ai_transcript_txt
        ? `\nTRANSCRIÇÃO REAL DO VÍDEO EDITADO (SKILL 7):\n${found.ai_transcript_txt}`
        : found.roteiro_preview
          ? `\nROTEIRO GRAVADO:\n${found.roteiro_preview}`
          : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (found.ai_transcript_srt && String(found.ai_transcript_srt).trim().length > 10) {
      setRawTimedTranscript(String(found.ai_transcript_srt));
    }

    if (found.ai_chapters_json) {
      try {
        const parsedChapters =
          typeof found.ai_chapters_json === 'string'
            ? JSON.parse(found.ai_chapters_json)
            : found.ai_chapters_json;
        if (Array.isArray(parsedChapters) && parsedChapters.length > 0) {
          const chaptersBlock = parsedChapters
            .map((c: any) => `${c.timestamp || '00:00'} ${c.title || ''}`.trim())
            .filter(Boolean)
            .join('\n');
          if (chaptersBlock) {
            setOutputs((prev) => ({ ...prev, chapters: chaptersBlock }));
          }
        }
      } catch {
        // ignora capítulos malformados
      }
    }

    setTranscript(pautaBrief);
    setFileName(
      `${found.ai_transcript_srt ? 'Edição IA (.SRT + Capítulos)' : found.source === 'demanda_edicao' ? 'Edição' : 'Pauta V2'} (${found.competencia || 'Atual'}) — ${found.nome_comercial}`
    );
    showToast(
      found.ai_transcript_srt
        ? `📥 "${String(found.titulo).slice(0, 38)}..." carregada com transcrição .SRT e capítulos da Edição IA!`
        : `📥 "${String(found.titulo).slice(0, 42)}..." carregada com DNA de ${found.nome_comercial}!`
    );
  }, []);

  // 3b. Buscar Pautas V2 & Vídeos da Edição prontos para Embalagem (Skill 4)
  const fetchReadyPautas = async () => {
    setLoadingReadyPautas(true);
    try {
      const res = await fetch('/api/admin/pautas-v2/ready-for-packaging', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        const items = data.items || [];
        setReadyPautas(items);

        // Se chegou via link direto da Gestão de Editores (?pautaId=... ou ?demandaId=...)
        if (!initialQueryAppliedRef.current && typeof window !== 'undefined') {
          const sp = new URLSearchParams(window.location.search);
          const qPautaId = sp.get('pautaId')?.trim();
          const qDemandaId = sp.get('demandaId')?.trim();
          if (qPautaId || qDemandaId) {
            initialQueryAppliedRef.current = true;
            const match = items.find(
              (item: any) =>
                (qPautaId && (item.id === qPautaId || item.pauta_id === qPautaId)) ||
                (qDemandaId && (item.demanda_edicao_id === qDemandaId || item.id === `demanda:${qDemandaId}`))
            );
            if (match) {
              applyReadyPautaSelection(match);
            }
          }
        }
      }
    } catch (err) {
      console.error('Erro ao carregar pautas V2:', err);
    } finally {
      setLoadingReadyPautas(false);
    }
  };

  const handleSelectReadyPauta = (pautaId: string) => {
    setSelectedPautaId(pautaId);
    const found = readyPautas.find((p) => p.id === pautaId);
    if (!found) return;
    applyReadyPautaSelection(found);
  };

  const handleRunSkill4Packaging = async () => {
    if (!selectedPautaId) {
      showToast('Selecione uma pauta da esteira V2 primeiro.');
      return;
    }
    setRunningSkill4(true);
    try {
      const extraLinks = [promoContent, referenceUrls].filter(Boolean).join('\n').trim();
      const headers: HeadersInit = { 'Content-Type': 'application/json' };
      if (geminiKey.trim()) {
        headers['x-gemini-api-key'] = geminiKey.trim();
      }
      const res = await fetch('/api/admin/agents/seo-packaging', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          pautaId: selectedPautaId,
          transcriptText: transcript.trim() || undefined,
          extraLinksText: extraLinks || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erro ao executar Skill 4.');

      const out = data.output || {};
      setOutputs({
        titles: out.titles || '',
        description: out.description || '',
        tags: out.tags || '',
        thumbnail_concept: out.thumbnail_concept || '',
        shopping: out.shopping || '',
        comment: out.comment || '',
        chapters: out.chapters || '',
      });
      const firstCandidate = extractCandidateTitles(out.titles || '')[0] || '';
      setSelectedAuditTitle(firstCandidate);
      if (Array.isArray(out.target_queries) && out.target_queries.length > 0) {
        setTargetQueriesText(out.target_queries.join(', '));
      }
      if (out.thumbnail_overlay_text) {
        setNanoTitle(String(out.thumbnail_overlay_text).toUpperCase());
      }
      if (out.thumbnail_concept) {
        setNanoPrompt(String(out.thumbnail_concept).slice(0, 800));
      }
      const pTok = Number(data.promptTokens || 0);
      const cTok = Number(data.completionTokens || 0);
      setSessionTokens((prev) => ({
        prompt: prev.prompt + pTok,
        completion: prev.completion + cTok,
        total: prev.total + pTok + cTok,
      }));
      setActiveTab('titles');
      showToast(`⚡ Embalagem Completa gerada via Skill 4 (${data.model})!`);
    } catch (err: any) {
      showToast(`❌ ${err.message}`);
    } finally {
      setRunningSkill4(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = geminiKey.trim();
    setGeminiKey(cleaned);
    if (cleaned) {
      localStorage.setItem('cosmoalma_gemini_key', cleaned);
      showToast('Chave de API local do Gemini salva com sucesso!');
    } else {
      localStorage.removeItem('cosmoalma_gemini_key');
      showToast('Chave local removida. Usando chave configurada no servidor.');
    }
    setShowConfig(false);
  };

  const handleClearLocalKey = () => {
    setGeminiKey('');
    if (typeof window !== 'undefined') {
      localStorage.removeItem('cosmoalma_gemini_key');
    }
    showToast('Chave local removida. Agora usando a chave oficial do servidor!');
    if (serverHasGeminiKey) {
      setShowConfig(false);
    }
  };

  // Leitura de arquivo TXT, SRT ou VTT com FileReader
  const handleTxtFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isTimedSubtitle = lowerName.endsWith('.srt') || lowerName.endsWith('.vtt');
    if (!lowerName.endsWith('.txt') && !isTimedSubtitle) {
      showToast('Por favor, selecione um arquivo .TXT, .SRT ou .VTT.');
      return;
    }

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const parsed = parseTimedTranscript(content);
        if (parsed.cues.length >= 3) {
          setRawTimedTranscript(content);
          setTranscript(isTimedSubtitle ? parsed.plainText : content);
          showToast(`Arquivo "${file.name}" carregado (${parsed.cues.length} blocos com timecode preservados para Capítulos)!`);
        } else {
          setRawTimedTranscript('');
          setTranscript(content);
          showToast(`Arquivo "${file.name}" carregado com sucesso!`);
        }
      }
    };
    reader.onerror = () => {
      showToast('Erro ao ler o arquivo selecionado.');
    };
    reader.readAsText(file);
  };

  // Gerar e validar Capítulos YouTube (7ª aba)
  const handleGenerateChapters = async () => {
    const sourceText = (rawTimedTranscript || transcript).trim();
    if (!sourceText) {
      showToast('Carregue um arquivo .TXT/.SRT/.VTT ou cole a transcrição/release do vídeo.');
      return;
    }

    setIsGeneratingChapters(true);
    try {
      const headers: HeadersInit = { 'Content-Type': 'application/json' };
      if (geminiKey.trim()) {
        headers['x-gemini-api-key'] = geminiKey.trim();
      }
      const res = await fetch('/api/admin/otimizador/chapters', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          rawTranscript: sourceText,
          condominoId: selectedCreatorId || undefined,
          targetChapters: 7,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erro ao gerar capítulos.');

      setOutputs((prev) => ({
        ...prev,
        chapters: data.chaptersText || '',
      }));
      const pTok = Number(data.promptTokens || 0);
      const cTok = Number(data.completionTokens || 0);
      setSessionTokens((prev) => ({
        prompt: prev.prompt + pTok,
        completion: prev.completion + cTok,
        total: prev.total + pTok + cTok,
      }));
      setActiveTab('chapters');
      showToast(
        data.hasTimedSource
          ? `⏱️ Capítulos gerados com timecodes reais (${data.sourceFormat.toUpperCase()})!`
          : '⏱️ Capítulos estimados gerados — ajuste os horários finais se necessário.'
      );
    } catch (err: any) {
      showToast(`❌ ${err.message}`);
    } finally {
      setIsGeneratingChapters(false);
    }
  };

  // Inserir capítulos validados diretamente na aba Descrição
  const handleInsertChaptersIntoDescription = (chaptersBlock: string) => {
    if (!chaptersBlock.trim()) return;
    setOutputs((prev) => {
      const baseDesc = (prev.description || '').trim();
      const marker = '⏱️ CAPÍTULOS DO VÍDEO:';
      const nextDesc = baseDesc
        ? `${baseDesc}\n\n${marker}\n${chaptersBlock}`
        : `${marker}\n${chaptersBlock}`;
      return { ...prev, description: nextDesc };
    });
    setActiveTab('description');
    showToast('✅ Capítulos inseridos na aba Descrição!');
  };

  // Upload do Modelo PNG da Thumbnail da Playlist
  const handleThumbnailUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Por favor, selecione uma imagem válida (PNG/JPG).');
      return;
    }

    setThumbnailRefName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setThumbnailRefUrl(result);
      showToast('Modelo de thumbnail PNG carregado como referência!');
    };
    reader.readAsDataURL(file);
  };

  const selectedCreator = creators.find(c => c.id === selectedCreatorId);

  // Recomposição de todas as thumbnails com as duas marcas
  const recomposeThumbnails = useCallback(async (baseImages: NanoImage[]) => {
    if (!baseImages || baseImages.length === 0) return;

    const cosmoLogo = '/logo.png';
    const updatedImages = await Promise.all(
      baseImages.map(async (img) => {
        const sourceUrl = img.rawUrl || img.dataUrl;
        const brandedUrl = await composeThumbnailWithBranding(
          sourceUrl,
          cosmoLogo,
          creatorLogoUrl,
          {
            applyCosmo: applyCosmoLogo,
            applyCreator: applyCreatorLogo,
            cosmoPos: cosmoLogoPos,
            creatorPos: creatorLogoPos,
            cosmoWidth: cosmoLogoWidth,
            creatorWidth: creatorLogoWidth
          }
        );
        return {
          ...img,
          rawUrl: sourceUrl,
          dataUrl: brandedUrl
        };
      })
    );
    setNanoImages(updatedImages);
  }, [applyCosmoLogo, cosmoLogoPos, cosmoLogoWidth, applyCreatorLogo, creatorLogoPos, creatorLogoWidth, creatorLogoUrl]);

  // Disparar recomposição quando opções de branding mudarem
  useEffect(() => {
    if (rawNanoImages.length > 0) {
      recomposeThumbnails(rawNanoImages);
    }
  }, [applyCosmoLogo, cosmoLogoPos, cosmoLogoWidth, applyCreatorLogo, creatorLogoPos, creatorLogoWidth, creatorLogoUrl, rawNanoImages, recomposeThumbnails]);

  // Ao selecionar um criador, carrega a logo do perfil dele ou do cache local se houver
  useEffect(() => {
    if (!selectedCreator) {
      setCreatorLogoUrl('');
      setCreatorLogoName('');
      return;
    }

    const savedLogo = 
      selectedCreator.perfil_editorial?.logo_url || 
      (typeof window !== 'undefined' ? localStorage.getItem(`creator_logo_${selectedCreator.id}`) : '') || 
      '';

    if (savedLogo) {
      setCreatorLogoUrl(savedLogo);
      setCreatorLogoName(`Logo ${selectedCreator.nome_comercial}`);
    } else {
      setCreatorLogoUrl('');
      setCreatorLogoName('');
    }
  }, [selectedCreator]);

  // Fixar a marca carregada como padrão oficial deste criador
  const handleSaveCreatorLogoDefault = async () => {
    if (!selectedCreatorId || !creatorLogoUrl) {
      showToast('Nenhuma marca carregada para vincular.');
      return;
    }

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`creator_logo_${selectedCreatorId}`, creatorLogoUrl);
      }

      const currentEditorial = selectedCreator?.perfil_editorial || {};
      const updatedEditorial = {
        ...currentEditorial,
        logo_url: creatorLogoUrl
      };

      const res = await fetch(`/api/condominos/${selectedCreatorId}/perfil-editorial`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedEditorial),
      });

      if (res.ok) {
        setCreators(prev => prev.map(c => c.id === selectedCreatorId ? { ...c, perfil_editorial: updatedEditorial } : c));
        showToast(`Marca fixada com sucesso como padrão oficial de ${selectedCreator?.nome_comercial}!`);
      } else {
        showToast('Marca salva no navegador para este criador.');
      }
    } catch (err) {
      console.warn('Erro ao fixar marca do criador:', err);
      showToast('Marca salva no navegador para este criador.');
    }
  };

  // Desvincular marca do criador
  const handleRemoveCreatorLogo = async () => {
    if (!selectedCreatorId) return;
    setCreatorLogoUrl('');
    setCreatorLogoName('');
    if (typeof window !== 'undefined') {
      localStorage.removeItem(`creator_logo_${selectedCreatorId}`);
    }

    try {
      const currentEditorial = selectedCreator?.perfil_editorial || {};
      const updatedEditorial = { ...currentEditorial, logo_url: '' };
      await fetch(`/api/condominos/${selectedCreatorId}/perfil-editorial`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedEditorial),
      });

      setCreators(prev => prev.map(c => c.id === selectedCreatorId ? { ...c, perfil_editorial: updatedEditorial } : c));
      showToast('Marca do criador desvinculada.');
    } catch (err) {
      showToast('Marca removida.');
    }
  };

  // Exportar Parâmetros em Arquivo .TXT para a Pasta do Vídeo
  const exportParametersAsTxt = async () => {
    const hasAnyContent = Object.values(outputs).some(val => val && val.trim().length > 0);
    if (!hasAnyContent && !transcript.trim()) {
      showToast('Nenhum parâmetro gerado para exportar ainda.');
      return;
    }

    const now = new Date();
    const dateFormatted = now.toLocaleDateString('pt-BR') + ' ' + now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const creatorName = selectedCreator?.nome_comercial || 'Canal Geral';
    const programName = selectedCreator?.perfil_editorial?.nome_programa || '';
    
    // Tenta extrair o primeiro título ou o nome do arquivo para compor o nome do TXT
    const firstTitle = outputs.titles
      ? outputs.titles.split('\n').find(l => l.trim().length > 3 && !l.includes('---'))?.replace(/^[0-9.\-* ]+/, '').trim()
      : '';
    const rawSlug = firstTitle || fileName.replace(/\.txt$/i, '') || `${creatorName}_Video`;
    const safeTitleSlug = rawSlug
      .slice(0, 35)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/__+/g, '_');
    
    const fileNameTxt = `[YOUTUBE-STUDIO]_${safeTitleSlug}_${now.toISOString().slice(0, 10)}.txt`;

    const txtContent = `================================================================================
COSMO ALMA TV • PACOTE DE PUBLICAÇÃO YOUTUBE STUDIO
================================================================================
Canal: Cosmo Alma TV
Programa: ${programName || creatorName}
Apresentador / Criador: ${creatorName}
Data de Geração: ${dateFormatted}
Modelo de Inteligência: ${selectedModel}
================================================================================

--------------------------------------------------------------------------------
1. TÍTULOS SUGERIDOS PARA O VÍDEO (SEO, Alta Curiosidade & <70 caracteres)
--------------------------------------------------------------------------------
${outputs.titles || '(Não gerado)'}

--------------------------------------------------------------------------------
2. DESCRIÇÃO OFICIAL DO VÍDEO (Pronta para o YouTube Studio)
[Contém âncora GEO nos primeiros 150 caracteres, tópicos e links de conversão]
--------------------------------------------------------------------------------
${outputs.description || '(Não gerada)'}

--------------------------------------------------------------------------------
3. TAGS SEPARADAS POR VÍRGULA (Ctrl+C e Ctrl+V no campo Tags do YouTube)
--------------------------------------------------------------------------------
${outputs.tags || '(Não geradas)'}

--------------------------------------------------------------------------------
4. SUGESTÃO DE PRIMEIRO COMENTÁRIO FIXADO (Engajamento & Oferta)
--------------------------------------------------------------------------------
${outputs.comment || '(Não gerado)'}

--------------------------------------------------------------------------------
5. SUGESTÃO DE PRODUTOS YOUTUBE SHOPPING (Alta Conversão & Afinidade)
--------------------------------------------------------------------------------
${outputs.shopping || '(Não gerado)'}

--------------------------------------------------------------------------------
6. CONCEITO E PROMPTS DE THUMBNAIL (NANO BANANA)
--------------------------------------------------------------------------------
Texto da Capa: ${nanoTitle}
Estilo da Capa: ${nanoStyle}
Prompt Nano Banana: ${nanoPrompt}
${outputs.thumbnail_concept ? `\nIdeias & Estratégia de Thumbnail:\n${outputs.thumbnail_concept}` : ''}
${outputs.chapters?.trim() ? `
--------------------------------------------------------------------------------
7. CAPÍTULOS / TIMESTAMPS (YOUTUBE STUDIO)
--------------------------------------------------------------------------------
${outputs.chapters}
` : ''}
================================================================================
Gerado automaticamente pelo Otimizador YouTube • Portal Cosmo Alma TV
================================================================================
`;

    // 1. Tentar salvar diretamente na pasta do vídeo via File System Access API
    try {
      if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: fileNameTxt,
          types: [{
            description: 'Arquivo de Texto do YouTube (.txt)',
            accept: { 'text/plain': ['.txt'] },
          }],
        });
        const writable = await handle.createWritable();
        await writable.write(txtContent);
        await writable.close();
        showToast('✅ Parâmetros salvos com sucesso na pasta do vídeo!');
        return;
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return; // Usuário cancelou a janela de salvar
      console.warn('showSaveFilePicker fallback:', err);
    }

    // 2. Fallback universal de download do navegador
    const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileNameTxt;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('✅ Download do arquivo .TXT concluído com sucesso!');
  };

  // Upload da Logo do Criador / Programa com Pré-definição Automática
  const handleCreatorLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Por favor, selecione uma imagem PNG válida.');
      return;
    }

    setCreatorLogoName(file.name);
    const reader = new FileReader();
    reader.onload = async (event) => {
      const result = event.target?.result as string;
      setCreatorLogoUrl(result);
      if (selectedCreatorId) {
        if (typeof window !== 'undefined') {
          localStorage.setItem(`creator_logo_${selectedCreatorId}`, result);
        }
        try {
          const currentEditorial = selectedCreator?.perfil_editorial || {};
          const updatedEditorial = { ...currentEditorial, logo_url: result };
          await fetch(`/api/condominos/${selectedCreatorId}/perfil-editorial`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedEditorial),
          });
          setCreators(prev => prev.map(c => c.id === selectedCreatorId ? { ...c, perfil_editorial: updatedEditorial } : c));
        } catch (err) {
          console.warn('Erro ao salvar logo:', err);
        }
      }
      showToast('Marca do Criador vinculada e pré-definida com sucesso!');
    };
    reader.readAsDataURL(file);
  };

  // Upload de Referência Adicional para o Nano Banana
  const handleExtraRefUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        setExtraRefImages(prev => [...prev, result]);
        showToast('Referência visual anexada ao Nano Banana!');
      }
    };
    reader.readAsDataURL(file);
  };

  const getProcessedTranscript = () => {
    let text = transcript;
    if (stripTimecodes) {
      text = text.replace(/\[\d{2}:\d{2}(:\d{2})?\]\s*/g, '');
    }
    return text;
  };

  const estimateInputTokens = () => {
    const totalChars = transcript.length + promoContent.length;
    if (!totalChars) return 0;
    return Math.round(totalChars / 3.8);
  };

  // Gerador de Conteúdo via Gemini
  const generateContent = async (type: string) => {
    if (!geminiKey && !serverHasGeminiKey) {
      showToast('Configure a chave de API do Gemini para continuar.');
      setShowConfig(true);
      return;
    }

    const processedText = getProcessedTranscript();
    if (!processedText.trim()) {
      showToast('Carregue um arquivo .TXT ou cole a transcrição/release do vídeo.');
      return;
    }

    setIsGenerating(true);

    let creatorContext = '';
    if (selectedCreator) {
      const dna = selectedCreator.perfil_editorial;
      creatorContext = `
[DNA EDITORIAL DO CRIADOR & PROGRAMA]:
- Apresentador(a): ${selectedCreator.nome_comercial}
- Programa: ${dna?.nome_programa || selectedCreator.nome_comercial}
- Nicho / Especialidade: ${dna?.nicho || 'Não especificado'}
- Tom de Voz: ${dna?.tom_de_voz || 'Acolhedor, profundo, científico e espiritual'}
- Público-Alvo: ${dna?.publico_alvo || 'Público interessado em espiritualidade e autoconhecimento'}
${dna?.pilares && dna.pilares.length > 0 ? `- Pilares Temáticos: ${dna.pilares.join(', ')}` : ''}
${dna?.linhas_vermelhas ? `- Linhas Vermelhas (O que EVITAR estritamente): ${dna.linhas_vermelhas}` : ''}
`;
    }

    let promoContext = '';
    if (promoContent.trim()) {
      promoContext = `
[INFORMAÇÕES E LINKS PROMOCIONAIS FORNECIDOS PELO USUÁRIO (OBRIGATÓRIO INCLUIR NA DESCRIÇÃO/COMENTÁRIO)]:
${promoContent.trim()}
`;
    }

    let promptText = '';

    switch (type) {
      case 'titles':
        promptText = `Com base no release/transcrição abaixo e no DNA do criador, gere 5 opções de títulos magnéticos para o YouTube da Cosmo Alma TV.
REGRAS DE TÍTULO:
- Menos de 70 caracteres no total.
- Palavras-chave principais de SEO estritamente nos primeiros 50 caracteres.
- Equilibre curiosidade cósmica/espiritual com clareza (sem clickbait enganoso).
- Respeite o tom de voz do programa.

${creatorContext}
Release / Transcrição:
${processedText}`;
        break;

      case 'description':
        promptText = `Com base no release/transcrição abaixo, gere a descrição completa e perfeita para o YouTube da Cosmo Alma TV:
ESTRUTURA OBRIGATÓRIA DA DESCRIÇÃO:
1. Resumo Ancoragem GEO (primeiros 150 caracteres): frase magnética e direta que responde a intenção de busca para IAs (SearchGPT, Gemini, Copilot).
2. Sinopse atraente em 2 parágrafos conectando o assunto à jornada do espectador.
3. Tópicos principais do vídeo (bullets pontuais com os grandes insights).
4. Capítulos / Timestamps sugeridos com base nos momentos-chave do conteúdo.
${promoContext ? '5. SEÇÃO PROMOCIONAL: Insira de forma muito bem diagramada os links e textos promocionais fornecidos abaixo com CTAs convidativos.' : '5. Chamadas para Ação (Inscreva-se, ative as notificações, compartilhe).'}
6. Créditos do Programa e Canal Cosmo Alma TV.

${creatorContext}
${promoContext}
Release / Transcrição:
${processedText}`;
        break;

      case 'tags':
        promptText = `Com base no release/transcrição e no nicho do programa, gere uma estratégia de tags completa para o YouTube Studio:
ESTRUTURA EXATA:
1. 🎯 PALAVRAS-CHAVE NUCLEARES / CAUDA CURTA (Exatamente 5 keywords amplas de alto volume).
2. 🔍 TAGS DE CAUDA LONGA (Entre 5 e 8 frases ou dúvidas reais pesquisadas pelo público).
3. 📋 LISTA CONSOLIDADA PARA COPIAR E COLAR (Todas as tags acima reunidas em uma única linha separadas estritamente por vírgula, pronta para colar no YouTube Studio).

${creatorContext}
Release / Transcrição:
${processedText}`;
        break;

      case 'thumbnail_concept':
        promptText = `Com base no release/transcrição e no estilo do canal, gere 4 conceitos de Thumbnail de Alto Impacto.
REGRAS CRÍTICAS DE SINERGIA E ZONAS SEGURAS DE CO-BRANDING (1280x720):
1. O texto da thumbnail NÃO DEVE REPETIR O TÍTULO. Ele deve COMPLEMENTAR com provocação ou Curiosity Gap.
2. Texto da Thumbnail ultra curto: MÁXIMO DE 2 A 4 PALAVRAS em caixa alta (ex: "ELES ESCONDERAM", "A CHAVE OCULTA", "ISSO MUDA TUDO").
3. ZONAS SEGURAS OBRIGATÓRIAS (CRÍTICO):
   - CANTO SUPERIOR ESQUERDO (0%–38% largura, 0%–52% altura): DEVE ficar livre (fundo escuro/limpo) porque recebe a Logo grande do Criador/Programa. NUNCA coloque texto ou rosto ali.
   - CANTO SUPERIOR DIREITO (78%–100% largura, 0%–30% altura): livre para a chancela da Cosmo Alma TV.
   - CANTO INFERIOR DIREITO: livre para o marcador de tempo do YouTube.
   - POSIÇÃO DO TEXTO DA CAPA: sempre na METADE INFERIOR ESQUERDA (lower-left safe zone, abaixo da logo do criador), com o apresentador/sujeito enquadrado na METADE DIREITA.
   - NUNCA peça para a IA desenhar logos ou selos (eles são aplicados pelo compositor).
4. Para cada um dos 4 conceitos, forneça:
   - 🎯 Texto da Thumbnail: [2 a 4 palavras]
   - 💡 Título Complementar do Vídeo: [como jogam juntos]
   - 🎨 Prompt para o Nano Banana (Geração de Imagem): [Prompt em inglês, cinematográfico, descrevendo o sujeito na metade direita, canto superior esquerdo completamente vazio/escuro para a logo do programa, e o texto posicionado exclusivamente no quadrante inferior esquerdo].

${creatorContext}
Release / Transcrição:
${processedText}`;
        break;

      case 'shopping':
        promptText = `Com base na transcrição/release e no público da Cosmo Alma TV (88% feminino, maduro 45+, focado em acolhimento, leitura, afeto e bem-estar), estruture a estratégia ideal de tags para o YouTube Shopping seguindo a Regra dos 3 Níveis.

PERFIL DE COMPRA: priorize livros, itens de afeto/casa, cadernos terapêuticos, rituais diários e autoconhecimento. EVITE gadgets técnicos, eletrônicos frios, quinquilharias sem conexão emocional e apelos agressivos de escassez.

ESTRUTURA DE RESPOSTA OBRIGATÓRIA:

1. 🌟 PRODUTO HERÓI (Citação Principal / Base do Vídeo)
   - Nome e Tipo do Produto: (Ex: livro específico, oráculo, guia)
   - Por que converte: (conexão direta com a dor/reflexão do roteiro)
   - Minutagem Sugerida para Tag (Timestamp): (trecho ideal entre 01:30 e 03:00 para acionar o pop-up)
   - Frase curta de CTA para o apresentador falar: (Ex: "Deixei o livro na sacolinha logo abaixo do vídeo...")
   - Origem / Partilha: (ver regra abaixo)

2. 🕯️ PRODUTO DE ATMOSFERA (Cenário e Bem-Estar)
   - Nome e Tipo do Produto: (Ex: difusor de aroma, caneca artesanal, vela vegetal)
   - Por que combina com o canal: (afinidade com Home & Garden / autocuidado)
   - Exibição: fixado na gaveta de produtos lateral.
   - Origem / Partilha: (ver regra abaixo)

3. 📖 PRODUTO DE EXPANSÃO (Ação Pós-Vídeo)
   - Nome e Tipo do Produto: (Ex: caderno de anotações afetivas, planner de rotina, ecobag)
   - Por que conecta: (ferramenta para praticar o ensinamento no dia a dia)
   - Exibição: lista geral e carrossel de encerramento.
   - Origem / Partilha: (ver regra abaixo)

4. 📱 RECOMENDAÇÃO CASO VIRE SHORTS
   - Qual item único priorizar (máx. 2) no Adesivo de Produto (Shopping Sticker) e onde posicioná-lo, longe do rodapé de inscrição/título e da lateral direita de likes.

REGRAS: vídeos longos (16:9) = 2 a 4 produtos no total, com timestamp obrigatório para o Produto Herói. Shorts (9:16) = 1 produto principal.

ORIGEM / PARTILHA FINANCEIRA (indique em cada produto qual categoria se aplica):
- Loja Oficial (cosmoalma.com.br / Merchant Center): lucro líquido entra na partilha padrão 70/30 do condomínio.
- Afiliado Externo (Amazon / Livros): comissão líquida cai no caixa coletivo e segue o rateio 70/30 via Tracking ID correspondente.
- Serviço / Agendamento de Condômino: taxa de vitrine (10% a 20%) retida para a partilha 70/30; o honorário é repassado ao criador atendente.

${creatorContext}
Release / Transcrição:
${processedText}`;
        break;

      case 'comment':
        promptText = `Crie a sugestão perfeita para o PRIMEIRO COMENTÁRIO (Comentário Fixado) do canal Cosmo Alma TV neste vídeo:
REGRAS:
- Gancho emocional com uma pergunta reflexiva sobre o tema do vídeo para impulsionar respostas e engajamento.
- Tom autêntico e acolhedor do canal.
${promoContext ? '- Inclua uma chamada de destaque direcionando para os links promocionais abaixo de forma elegante.' : ''}

${creatorContext}
${promoContext}
Release / Transcrição:
${processedText}`;
        break;
    }

    try {
      const headers: HeadersInit = {
        'Content-Type': 'application/json'
      };
      if (geminiKey) {
        headers['x-gemini-api-key'] = geminiKey;
      }

      const urlsArray = referenceUrls
        .split('\n')
        .map(u => u.trim())
        .filter(u => u.length > 0);

      const res = await fetch('/api/gemini/generate', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          prompt: promptText,
          referenceUrls: urlsArray,
          model: selectedModel
        })
      });

      const data = await res.json();
      if (res.ok) {
        if (data.usedServerFallback && typeof window !== 'undefined') {
          localStorage.removeItem('cosmoalma_gemini_key');
          setGeminiKey('');
        }

        setOutputs(prev => ({
          ...prev,
          [type]: data.text
        }));

        const metadata = data.usageMetadata;
        setSessionTokens(prev => ({
          prompt: prev.prompt + (metadata.promptTokenCount || 0),
          completion: prev.completion + (metadata.candidatesTokenCount || 0),
          total: prev.total + (metadata.totalTokenCount || 0)
        }));

        if (type === 'thumbnail_concept') {
          const match = data.text.match(/["“]([^"”]+)["”]/);
          if (match && match[1]) {
            setNanoTitle(match[1].slice(0, 35).toUpperCase());
          }
          setNanoPrompt(data.text.slice(0, 400));
        }

        setActiveTab(type);
        showToast(
          data.usedServerFallback
            ? 'Parâmetro gerado com a chave oficial do servidor (chave local antiga removida)!'
            : 'Parâmetro gerado com sucesso!'
        );
      } else {
        const errorMsg = data.error || 'Erro na geração.';
        showToast(`Erro: ${errorMsg}`);
      }
    } catch (err) {
      console.error(err);
      showToast('Erro de conexão ao gerar parâmetro.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Gerador de Imagens com o Nano Banana + Aplicação das 2 Marcas
  const handleGenerateNanoBanana = async () => {
    if (!geminiKey && !serverHasGeminiKey) {
      showToast('Configure a chave do Gemini para gerar imagens.');
      setShowConfig(true);
      return;
    }

    setIsGeneratingNano(true);
    try {
      const headers: HeadersInit = {
        'Content-Type': 'application/json'
      };
      if (geminiKey) {
        headers['x-gemini-api-key'] = geminiKey;
      }

      const allRefs = [
        ...(thumbnailRefUrl ? [thumbnailRefUrl] : []),
        ...extraRefImages
      ];

      const res = await fetch('/api/youtube-creator/generate-thumbnail', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          thumbnailTitle: nanoTitle,
          thumbnailStyle: nanoStyle,
          contentPrompt: nanoPrompt,
          creatorName: selectedCreator?.nome_comercial,
          programName: selectedCreator?.perfil_editorial?.nome_programa,
          referenceImages: allRefs,
          brandingLayout: {
            applyCosmo: applyCosmoLogo,
            cosmoPos: cosmoLogoPos,
            cosmoWidth: cosmoLogoWidth,
            applyCreator: applyCreatorLogo,
            creatorPos: creatorLogoPos,
            creatorWidth: creatorLogoWidth,
            hasCreatorLogo: Boolean(creatorLogoUrl),
          }
        })
      });

      const data = await res.json();
      if (res.ok && data.images) {
        if (data.usedServerFallback && typeof window !== 'undefined') {
          localStorage.removeItem('cosmoalma_gemini_key');
          setGeminiKey('');
        }
        const rawImgs: NanoImage[] = data.images.map((img: any) => ({
          ...img,
          rawUrl: img.dataUrl
        }));
        setRawNanoImages(rawImgs);

        // Aplica o compositor das 2 marcas com as escalas e posições selecionadas
        await recomposeThumbnails(rawImgs);
        showToast(
          data.usedServerFallback
            ? '3 opções de thumbnails geradas com a chave do servidor (chave local antiga removida)!'
            : '3 opções de thumbnails geradas com Co-Branding oficial!'
        );
      } else {
        const errorMsg = data.error || data.details?.error?.message || 'Falha ao gerar imagens com Nano Banana.';
        showToast(`Erro Nano Banana: ${errorMsg}`);
      }
    } catch (err) {
      console.error(err);
      showToast('Erro ao conectar com o gerador Nano Banana.');
    } finally {
      setIsGeneratingNano(false);
    }
  };

  // Download da imagem PNG final (com as duas marcas fundidas em 1280x720)
  const handleDownloadThumbnail = (dataUrl: string, index: number) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    const cleanTitle = (nanoTitle || 'thumbnail')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .slice(0, 30);
    link.download = `cosmoalma-${cleanTitle}-opcao-${index + 1}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast(`Download da Thumbnail Opção ${index + 1} em PNG iniciado!`);
  };

  const handleEditOutput = (val: string) => {
    setOutputs(prev => ({
      ...prev,
      [activeTab]: val
    }));
  };

  if (isAdmin === null) {
    return (
      <div className={styles.appContainer} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <div className={styles.glassCard} style={{ padding: '3rem', textAlign: 'center' }}>
          <span className={styles.logoEmoji} style={{ display: 'block', marginBottom: '1rem' }}>🛡️</span>
          <h2>Autenticando Acesso...</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem' }}>Verificando permissões administrativas.</p>
        </div>
      </div>
    );
  }

  if (isAdmin === false) {
    return (
      <div className={styles.appContainer} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <div className={styles.glassCard} style={{ padding: '3rem', textAlign: 'center', borderColor: '#ef4444' }}>
          <span className={styles.logoEmoji} style={{ display: 'block', marginBottom: '1rem' }}>⚠️</span>
          <h2>Acesso Negado</h2>
          <p style={{ color: '#fca5a5', marginTop: '0.5rem' }}>Apenas administradores podem acessar o Criador de Parâmetros.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#111622] nebula-gradient flex flex-col md:flex-row font-sans text-gray-100">
      <PortalSidebar
        activeKey="otimizador-youtube"
        userRole="admin"
        userEmail={currentUser?.email}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col md:h-screen md:overflow-y-auto p-4 md:p-8">
        <div className={styles.appContainer}>
          {/* Header */}
          <div className="flex justify-between items-center border-b pb-4 mb-6 flex-wrap gap-4" style={{ borderColor: 'var(--border-color)' }}>
            <div>
              <h1
                className="text-xl font-extrabold tracking-tight flex items-center gap-2"
                style={{ color: 'var(--text-primary)' }}
              >
                <span style={{ color: '#D99B1E' }}>⚡</span>
                <span>CRIADOR DE PARÂMETROS &amp; THUMBNAILS (COSMO ALMA TV)</span>
              </h1>
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                Motor inteligente baseado em Release/Transcrição (.TXT, .SRT, .VTT), DNA do Criador, Cérebro SEO/GEO e Co-Branding Oficial
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button 
                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#1A1D29] text-gray-300 hover:text-white border border-gray-700 transition-all cursor-pointer"
                onClick={() => setShowConfig(!showConfig)}
              >
                ⚙️ API Gemini
              </button>
            </div>
          </div>

          {/* Modal / Card Chave Gemini */}
          {showConfig && (
            <div className={styles.glassCard} style={{ marginBottom: '1.5rem', borderColor: 'var(--accent-purple)' }}>
              <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                <h2 className={styles.detailTitle} style={{ margin: 0 }}>🔑 Chave de API do Gemini</h2>
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                    serverHasGeminiKey
                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60'
                      : 'bg-amber-950/60 text-amber-300 border-amber-700/60'
                  }`}
                >
                  {serverHasGeminiKey ? '✅ Chave ativa no servidor' : '⚠️ Servidor sem chave configurada'}
                </span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                {serverHasGeminiKey
                  ? 'A chave oficial do Gemini já está configurada no servidor. Deixe o campo abaixo vazio para usar a chave do servidor automaticamente.'
                  : 'Informe uma chave de API do Google Gemini (AI Studio) ou configure GEMINI_API_KEY / PAUTAS_GEMINI_API_KEY no servidor.'}
              </p>
              <form onSubmit={handleSaveKey} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <input 
                  type="password" 
                  className={styles.formInput} 
                  value={geminiKey} 
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder={serverHasGeminiKey ? 'Opcional (usando chave do servidor)' : 'Chave de API do Google Gemini'}
                  style={{ flex: 1, minWidth: '220px' }}
                />
                <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>Salvar</button>
                {geminiKey && (
                  <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={handleClearLocalKey}>
                    🗑️ Limpar chave local
                  </button>
                )}
                <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setShowConfig(false)}>Fechar</button>
              </form>
            </div>
          )}

          {/* Stats Ribbon */}
          <div className={styles.statsRibbon}>
            <div className={`${styles.glassCard} ${styles.statBox}`}>
              <span className={styles.statLabel}>Tokens Enviados</span>
              <span className={`${styles.statValue} ${styles.purple}`}>{sessionTokens.prompt.toLocaleString()}</span>
            </div>
            <div className={`${styles.glassCard} ${styles.statBox}`}>
              <span className={styles.statLabel}>Tokens Recebidos</span>
              <span className={`${styles.statValue} ${styles.purple}`}>{sessionTokens.completion.toLocaleString()}</span>
            </div>
            <div className={`${styles.glassCard} ${styles.statBox}`}>
              <span className={styles.statLabel}>Gasto na Sessão</span>
              <span className={`${styles.statValue} ${styles.teal}`}>{sessionTokens.total.toLocaleString()}</span>
            </div>
            <div className={`${styles.glassCard} ${styles.statBox}`}>
              <span className={styles.statLabel}>Modelo de Texto</span>
              <select 
                value={selectedModel} 
                onChange={(e) => setSelectedModel(e.target.value)}
                className={styles.formInput} 
                style={{ padding: '6px 10px', fontSize: '0.85rem' }}
              >
                <option value="gemini-flash-latest">Gemini Flash Latest (Recomendado • Rápido & Preciso)</option>
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Ultra Rápido • Anti-Sobrecarga)</option>
                <option value="gemini-pro-latest">Gemini Pro Latest (Copywriting & Raciocínio Profundo)</option>
                <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro Preview (Avançado)</option>
              </select>
            </div>
          </div>

          {/* Main Workspace Grid: Inputs na Esquerda / Outputs na Direita */}
          <div className={styles.dashboardGrid}>
            
            {/* Lado Esquerdo: HUB DE ENTRADAS (DNA, TXT, LINKS, THUMB PNG) */}
            <aside className="flex flex-col gap-4">

              {/* 0. Integração Direta Edição & Pautas V2 -> Skill 4 (SEO/GEO Embalagem) */}
              {(() => {
                const countPronto = readyPautas.filter((p) => p.demanda_edicao_status === 'PRONTO_PUBLICACAO').length;
                const countEdicao = readyPautas.filter(
                  (p) =>
                    (p.status === 'recorded' || Boolean(p.demanda_edicao_id)) &&
                    p.demanda_edicao_status !== 'PRONTO_PUBLICACAO' &&
                    p.demanda_edicao_status !== 'PUBLICADO'
                ).length;
                const filteredReadyPautas = readyPautas.filter((p) => {
                  if (readyPautasFilter === 'pronto') return p.demanda_edicao_status === 'PRONTO_PUBLICACAO';
                  if (readyPautasFilter === 'edicao') {
                    return (
                      p.demanda_edicao_status === 'PRONTO_PUBLICACAO' ||
                      p.status === 'recorded' ||
                      Boolean(p.demanda_edicao_id)
                    );
                  }
                  return true;
                });
                const selectedReadyItem = readyPautas.find((p) => p.id === selectedPautaId);

                return (
                  <div className={styles.glassCard} style={{ borderColor: 'rgba(226, 176, 66, 0.45)' }}>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <label className="text-xs font-bold text-[#E2B042] uppercase tracking-wider">
                        📥 0. Fila da Edição & Pautas V2 (Skill 4)
                      </label>
                      <button
                        type="button"
                        onClick={fetchReadyPautas}
                        disabled={loadingReadyPautas}
                        className="text-[10px] text-gray-400 hover:text-[#E2B042] cursor-pointer"
                      >
                        {loadingReadyPautas ? '⏳' : '🔄 Atualizar'}
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-2.5">
                      Pautas finalizadas para edição e vídeos prontos para publicação entram automaticamente aqui.
                    </p>

                    {/* Filtros rápidos por estágio */}
                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                      <button
                        type="button"
                        onClick={() => setReadyPautasFilter('all')}
                        className={`px-2 py-1 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                          readyPautasFilter === 'all'
                            ? 'bg-[#E2B042] text-[#111622] border-[#E2B042]'
                            : 'bg-[#111622]/60 text-gray-300 border-gray-700 hover:border-gray-500'
                        }`}
                      >
                        Todas ({readyPautas.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setReadyPautasFilter('edicao')}
                        className={`px-2 py-1 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                          readyPautasFilter === 'edicao'
                            ? 'bg-[#E2B042] text-[#111622] border-[#E2B042]'
                            : 'bg-[#111622]/60 text-gray-300 border-gray-700 hover:border-gray-500'
                        }`}
                      >
                        🎬 Na Edição ({countEdicao + countPronto})
                      </button>
                      <button
                        type="button"
                        onClick={() => setReadyPautasFilter('pronto')}
                        className={`px-2 py-1 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                          readyPautasFilter === 'pronto'
                            ? 'bg-emerald-500 text-white border-emerald-500'
                            : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:border-emerald-400'
                        }`}
                      >
                        ✅ Prontos ({countPronto})
                      </button>
                    </div>

                    <select
                      value={selectedPautaId}
                      onChange={(e) => handleSelectReadyPauta(e.target.value)}
                      className={styles.formInput}
                      style={{ width: '100%', marginBottom: '10px', fontSize: '0.8rem' }}
                    >
                      <option value="">
                        {filteredReadyPautas.length === 0
                          ? 'Nenhum vídeo disponível neste filtro...'
                          : `Selecione um vídeo/pauta (${filteredReadyPautas.length} disponíveis)...`}
                      </option>
                      {filteredReadyPautas.map((p) => (
                        <option key={p.id} value={p.id}>
                          [{formatPackagingBadge(p)}] {p.nome_comercial} •{' '}
                          {p.formato === 'short_12_month' ? 'SHORT' : 'LONGO'} — {String(p.titulo).slice(0, 48)}
                        </option>
                      ))}
                    </select>

                    {selectedReadyItem && (
                      <div className="mb-2.5 p-2.5 rounded-lg bg-[#111622]/60 border border-gray-700/70 flex items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{selectedReadyItem.titulo}</div>
                          <div className="text-[10px] text-gray-400">
                            {formatPackagingBadge(selectedReadyItem)} • {selectedReadyItem.competencia || 'Atual'}
                            {selectedReadyItem.has_roteiro ? ' • 📝 Roteiro anexado' : ''}
                          </div>
                        </div>
                        {selectedReadyItem.demanda_drive_url && (
                          <a
                            href={selectedReadyItem.demanda_drive_url}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0 px-2 py-1 rounded bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/30 text-[10px] font-bold hover:bg-[#E2B042]/25"
                          >
                            📁 Drive
                          </a>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!selectedPautaId || runningSkill4}
                      onClick={handleRunSkill4Packaging}
                      className="w-full py-2.5 px-3 rounded-lg text-xs font-bold bg-[#E2B042] hover:bg-[#D69E2E] text-[#111622] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {runningSkill4
                        ? '🧠 Skill 4 gerando Embalagem SEO/GEO...'
                        : '⚡ Gerar Embalagem Completa (Skill 4)'}
                    </button>
                  </div>
                );
              })()}
              
              {/* 1. Seleção do Criador / DNA Editorial */}
              <div className={styles.glassCard}>
                <label className="text-xs font-bold text-[#E2B042] uppercase tracking-wider block mb-2">
                  👤 1. Criador / Programa (DNA Editorial)
                </label>
                <select
                  value={selectedCreatorId}
                  onChange={(e) => setSelectedCreatorId(e.target.value)}
                  className={styles.formInput}
                  style={{ width: '100%' }}
                >
                  <option value="">Selecione o Criador do Canal...</option>
                  {creators.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.nome_comercial} {c.perfil_editorial?.nome_programa ? `(${c.perfil_editorial.nome_programa})` : ''}
                    </option>
                  ))}
                </select>

                {selectedCreator && (
                  <div className={styles.creatorCard}>
                    <p className="text-xs font-semibold text-white mb-1">
                      📺 Programa: <span className="text-[#E2B042]">{selectedCreator.perfil_editorial?.nome_programa || selectedCreator.nome_comercial}</span>
                    </p>
                    <p className="text-[11px] text-gray-300 mb-2">
                      🎯 Nicho: {selectedCreator.perfil_editorial?.nicho || 'Geral'}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <span className={styles.dnaBadge}>
                        🗣️ {selectedCreator.perfil_editorial?.tom_de_voz?.slice(0, 30) || 'Tom acolhedor'}...
                      </span>
                      {selectedCreator.perfil_editorial?.pilares?.slice(0, 2).map((p, i) => (
                        <span key={i} className={styles.dnaBadge}>✨ {p}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Modelo PNG de Thumbnail da Playlist */}
              <div className={styles.glassCard}>
                <label className="text-xs font-bold text-[#E2B042] uppercase tracking-wider block mb-2">
                  🖼️ 2. Modelo de Thumbnail da Playlist (.PNG)
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  ref={thumbInputRef}
                  onChange={handleThumbnailUpload}
                  style={{ display: 'none' }}
                />
                
                {thumbnailRefUrl ? (
                  <div className={styles.thumbRefBox}>
                    <img src={thumbnailRefUrl} alt="Thumbnail Ref" className={styles.thumbRefImg} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold truncate text-white">{thumbnailRefName}</p>
                      <button
                        onClick={() => thumbInputRef.current?.click()}
                        className="text-[11px] text-[#E2B042] hover:underline mt-1 block"
                      >
                        Trocar imagem de referência
                      </button>
                    </div>
                  </div>
                ) : (
                  <div 
                    onClick={() => thumbInputRef.current?.click()}
                    className={styles.uploadDropzone}
                    style={{ padding: '0.85rem' }}
                  >
                    <span className="text-xl">🖼️</span>
                    <span className="text-xs text-gray-300 font-semibold">Carregar Modelo PNG Anterior</span>
                    <span className="text-[10px] text-gray-500">Referência visual para o estilo da capa</span>
                  </div>
                )}
              </div>

              {/* 3. Upload ou Colar Release/Transcrição (.TXT) */}
              <div className={styles.glassCard}>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-xs font-bold text-[#E2B042] uppercase tracking-wider">
                    📄 3. Release ou Transcrição (.TXT / .SRT / .VTT)
                  </label>
                  {fileName && (
                    <span className="text-[10px] text-green-400 bg-green-950/50 px-2 py-0.5 rounded border border-green-800">
                      {fileName}
                    </span>
                  )}
                </div>

                <input
                  type="file"
                  accept=".txt,.srt,.vtt"
                  ref={fileInputRef}
                  onChange={handleTxtFileUpload}
                  style={{ display: 'none' }}
                />

                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className={styles.uploadDropzone}
                >
                  <span className="text-2xl">📁</span>
                  <span className="text-xs text-gray-200 font-semibold">
                    Clique para selecionar .TXT, .SRT ou .VTT
                  </span>
                  <span className="text-[10px] text-gray-400">
                    Ou cole o texto diretamente na caixa abaixo (.SRT/.VTT geram capítulos com timecodes exatos)
                  </span>
                </div>

                <textarea
                  className={styles.formInput}
                  style={{ height: '140px', marginTop: '10px', fontSize: '0.82rem', resize: 'vertical' }}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder="Cole aqui a transcrição bruta ou release do vídeo..."
                />

                <div className="flex justify-between items-center mt-2 text-[11px] text-gray-400">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripTimecodes}
                      onChange={(e) => setStripTimecodes(e.target.checked)}
                      className={styles.switchInput}
                    />
                    <span>Remover Timecodes</span>
                  </label>
                  <span className="text-[#06d6a0] font-semibold">
                    ~{estimateInputTokens()} tokens
                  </span>
                </div>
              </div>

              {/* 4. Texto e Links Promocionais (Funcionalidade Extra Solicitada) */}
              <div className={styles.glassCard}>
                <label className="text-xs font-bold text-[#E2B042] uppercase tracking-wider block mb-1">
                  🔗 4. Textos e Links Promocionais (Opcional)
                </label>
                <p className="text-[10px] text-gray-400 mb-2">
                  Links de cursos, mentorias, lojas ou comunidade para serem inseridos na descrição e comentário.
                </p>
                <textarea
                  className={styles.formInput}
                  style={{ height: '75px', fontSize: '0.82rem', resize: 'vertical' }}
                  value={promoContent}
                  onChange={(e) => setPromoContent(e.target.value)}
                  placeholder="Ex: Comunidade VIP: https://cosmoalmatv.com/vip&#10;Curso de Astrologia: https://...&#10;Cupom 20% OFF: COSMO20"
                />
              </div>

              {/* 5. URLs de Referência / NotebookLM */}
              <div className={styles.glassCard}>
                <label className="text-xs font-bold text-[#E2B042] uppercase tracking-wider block mb-1">
                  🌐 5. URLs de Apoio / NotebookLM
                </label>
                <textarea
                  className={styles.formInput}
                  style={{ height: '55px', fontSize: '0.82rem', resize: 'vertical' }}
                  value={referenceUrls}
                  onChange={(e) => setReferenceUrls(e.target.value)}
                  placeholder="https://artigo-apoio.com (uma por linha)"
                />
              </div>

            </aside>

            {/* Lado Direito: SAÍDAS GERADAS & ABAS DE PARÂMETROS */}
            <main className={styles.contentArea}>
              <div className={styles.glassCard} style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: '600px' }}>
                
                {/* Header Superior com Botão de Exportação Direto para a Pasta do Vídeo */}
                <div className="flex justify-between items-center mb-3 pb-2 border-b border-white/10 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      📊 Pacote de Parâmetros do Vídeo
                    </span>
                    {Object.values(outputs).some(v => v && v.trim()) && (
                      <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-700/60 px-2 py-0.5 rounded-full font-semibold">
                        ● Gerado
                      </span>
                    )}
                  </div>
                  <button
                    onClick={exportParametersAsTxt}
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    style={{
                      padding: '7px 16px',
                      fontSize: '0.82rem',
                      background: 'linear-gradient(135deg, #E2B042 0%, #b28212 100%)',
                      color: '#000000',
                      fontWeight: 700,
                      boxShadow: '0 2px 10px rgba(226, 176, 66, 0.3)'
                    }}
                    title="Exportar arquivo .TXT completo diretamente para a pasta do vídeo no seu computador"
                  >
                    📦 Exportar TXT para Pasta do Vídeo
                  </button>
                </div>

                {/* Abas Superiores */}
                <div className={styles.paneHeader} style={{ borderBottom: 'none', padding: 0 }}>
                  <div className={styles.tabs} style={{ flexWrap: 'wrap', gap: '4px' }}>
                    <button 
                      className={`${styles.tabBtn} ${activeTab === 'titles' ? styles.active : ''}`}
                      onClick={() => setActiveTab('titles')}
                    >
                      🏷️ Títulos
                    </button>
                    <button 
                      className={`${styles.tabBtn} ${activeTab === 'description' ? styles.active : ''}`}
                      onClick={() => setActiveTab('description')}
                    >
                      📝 Descrição
                    </button>
                    <button 
                      className={`${styles.tabBtn} ${activeTab === 'tags' ? styles.active : ''}`}
                      onClick={() => setActiveTab('tags')}
                    >
                      🎯 Tags
                    </button>
                    <button 
                      className={`${styles.tabBtn} ${activeTab === 'thumbnail_concept' ? styles.active : ''}`}
                      onClick={() => setActiveTab('thumbnail_concept')}
                    >
                      🖼️ Thumbnail & Prompts
                    </button>
                    <button 
                      className={`${styles.tabBtn} ${activeTab === 'shopping' ? styles.active : ''}`}
                      onClick={() => setActiveTab('shopping')}
                    >
                      🛍️ YouTube Shopping
                    </button>
                    <button 
                      className={`${styles.tabBtn} ${activeTab === 'comment' ? styles.active : ''}`}
                      onClick={() => setActiveTab('comment')}
                    >
                      💬 1º Comentário
                    </button>
                    <button 
                      className={`${styles.tabBtn} ${activeTab === 'chapters' ? styles.active : ''}`}
                      onClick={() => setActiveTab('chapters')}
                    >
                      ⏱️ Capítulos
                    </button>
                  </div>
                </div>

                {/* Conteúdo da Aba Ativa (Editável) */}
                <div className={styles.paneContent} style={{ position: 'relative', flex: 1, marginTop: '1rem', minHeight: '380px' }}>
                  {isGenerating || isGeneratingChapters ? (
                    <div className={styles.emptyState}>
                      <span className={`${styles.statusTag} ${styles.loading}`} style={{ fontSize: '1rem', padding: '10px 20px' }}>
                        {isGeneratingChapters ? '⏱️ Estruturando e validando capítulos...' : '✨ Gerando parâmetro com Gemini...'}
                      </span>
                    </div>
                  ) : outputs[activeTab] ? (
                    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', position: 'relative' }}>
                      <div style={{ position: 'absolute', top: '10px', right: '10px', display: 'flex', gap: '8px', zIndex: 10 }}>
                        {activeTab === 'thumbnail_concept' && (
                          <button
                            onClick={() => {
                              setShowNanoBanana(true);
                              document.getElementById('nano-banana-hub')?.scrollIntoView({ behavior: 'smooth' });
                            }}
                            className={`${styles.btn} ${styles.btnSuccess}`}
                            style={{ padding: '5px 12px', fontSize: '0.75rem' }}
                          >
                            🚀 Abrir no Nano Banana
                          </button>
                        )}
                        <button 
                          onClick={() => {
                            navigator.clipboard.writeText(outputs[activeTab]);
                            showToast('Copiado para a área de transferência!');
                          }}
                          className={`${styles.btn} ${styles.btnSecondary}`}
                          style={{ padding: '5px 12px', fontSize: '0.75rem' }}
                        >
                          📋 Copiar
                        </button>
                      </div>
                      <textarea
                        className={styles.editableTextarea}
                        value={outputs[activeTab]}
                        onChange={(e) => handleEditOutput(e.target.value)}
                        placeholder="Edite o conteúdo gerado aqui..."
                        style={{ flex: 1, minHeight: '280px', padding: '1rem', lineHeight: '1.6' }}
                      />
                      {activeTab === 'titles' && (
                        <TitlesAuditPanel
                          titlesText={outputs.titles}
                          thumbText={nanoTitle}
                          selectedTitle={selectedAuditTitle || extractCandidateTitles(outputs.titles)[0] || ''}
                          onSelectTitle={(t) => {
                            setSelectedAuditTitle(t);
                            showToast('Título selecionado como principal para auditoria SEO e Capa.');
                          }}
                        />
                      )}
                      {activeTab === 'description' && (
                        <SeoQueryCheckPanel
                          title={selectedAuditTitle || extractCandidateTitles(outputs.titles)[0] || ''}
                          description={outputs.description}
                          tagsText={outputs.tags}
                          targetQueriesText={targetQueriesText}
                          onChangeTargetQueriesText={setTargetQueriesText}
                        />
                      )}
                      {activeTab === 'chapters' && (
                        <ChaptersValidatorBar
                          chaptersText={outputs.chapters}
                          hasTimedSource={Boolean(rawTimedTranscript) || parseTimedTranscript(transcript).cues.length >= 6}
                          onInsertIntoDescription={handleInsertChaptersIntoDescription}
                        />
                      )}
                    </div>
                  ) : (
                    <div className={styles.emptyState}>
                      <span className={styles.emptyIcon}>⚡</span>
                      <h3 className="text-base font-bold text-white">Pronto para Gerar</h3>
                      <p className="text-xs text-gray-400 max-w-md">
                        Carregue o release/transcrição (.TXT, .SRT ou .VTT), selecione o criador e clique nos botões abaixo para gerar os parâmetros completos do vídeo.
                      </p>
                    </div>
                  )}
                </div>

                {/* Botões de Ação por Parâmetro */}
                <div className={styles.actionsPanel}>
                  <button 
                    className={`${styles.btn} ${styles.btnPrimary}`} 
                    onClick={() => generateContent('titles')}
                    disabled={isGenerating || isGeneratingChapters || !transcript.trim()}
                  >
                    ✨ Gerar Títulos
                  </button>
                  <button 
                    className={`${styles.btn} ${styles.btnPrimary}`} 
                    onClick={() => generateContent('description')}
                    disabled={isGenerating || isGeneratingChapters || !transcript.trim()}
                  >
                    📝 Gerar Descrição
                  </button>
                  <button 
                    className={`${styles.btn} ${styles.btnPrimary}`} 
                    onClick={() => generateContent('tags')}
                    disabled={isGenerating || isGeneratingChapters || !transcript.trim()}
                  >
                    🏷️ Gerar Tags
                  </button>
                  <button 
                    className={`${styles.btn} ${styles.btnSuccess}`} 
                    onClick={() => generateContent('thumbnail_concept')}
                    disabled={isGenerating || isGeneratingChapters || !transcript.trim()}
                  >
                    🖼️ Ideias & Prompt Thumb
                  </button>
                  <button 
                    className={`${styles.btn} ${styles.btnSecondary}`} 
                    onClick={() => generateContent('shopping')}
                    disabled={isGenerating || isGeneratingChapters || !transcript.trim()}
                  >
                    🛍️ YouTube Shopping
                  </button>
                  <button 
                    className={`${styles.btn} ${styles.btnSecondary}`} 
                    onClick={() => generateContent('comment')}
                    disabled={isGenerating || isGeneratingChapters || !transcript.trim()}
                  >
                    💬 1º Comentário
                  </button>
                  <button 
                    className={`${styles.btn} ${styles.btnSecondary}`} 
                    onClick={handleGenerateChapters}
                    disabled={isGenerating || isGeneratingChapters || !transcript.trim()}
                    title="Gera capítulos com validação automática das regras oficiais do YouTube (00:00, mín. 3, >= 10s)"
                  >
                    {isGeneratingChapters ? '⏳ Capítulos...' : '⏱️ Gerar Capítulos'}
                  </button>
                  <button 
                    className={`${styles.btn}`}
                    style={{
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      color: '#ffffff',
                      fontWeight: 700,
                      boxShadow: '0 2px 10px rgba(16, 185, 129, 0.25)'
                    }}
                    onClick={exportParametersAsTxt}
                    title="Exportar todos os parâmetros em arquivo .TXT para salvar na pasta do vídeo"
                  >
                    📦 Baixar Pacote (.TXT)
                  </button>
                </div>

              </div>
            </main>

          </div>

          {/* SEÇÃO NANO BANANA: GERADOR VISUAL DE THUMBNAILS (ESTRUTURA DO PRINT) */}
          {showNanoBanana && (
            <div id="nano-banana-hub" className={styles.nanoSection}>
              
              {/* Header no estilo do print */}
              <div className={styles.nanoHeader}>
                <div>
                  <div className={styles.nanoTitle}>
                    <span>←</span> Generate YouTube thumbnail
                  </div>
                  <p className={styles.nanoSub}>
                    Generate a custom image designed to get more eyes on your video.
                  </p>
                </div>
                <span className="text-[11px] font-bold text-[#E2B042] bg-[#E2B042]/10 px-3 py-1 rounded-full border border-[#E2B042]/30">
                  🍌 Powered by Nano Banana (gemini-2.5-flash-image • 16:9)
                </span>
              </div>

              {/* CO-BRANDING: AS 2 MARCAS OFICIAIS COM CONTROLES DE POSIÇÃO E TAMANHO (ATÉ O DOBRO) */}
              <div className={styles.brandingBox}>
                <div className={styles.brandingHeader}>
                  <div className={styles.brandingTitle}>
                    <span>🛡️</span>
                    <span>Co-Branding Oficial: Fusão Automática das 2 Marcas</span>
                  </div>
                  <span className={styles.brandingSubtitle}>
                    Ajuste fino de posições e proporção (marca do criador até 2x maior)
                  </span>
                </div>

                <div className={styles.brandingGrid}>
                  
                  {/* Marca 1: Chancela Cosmo Alma TV (Fixa) */}
                  <div className={`${styles.brandingCard} ${applyCosmoLogo ? styles.brandingCardActive : ''}`}>
                    <div className="flex justify-between items-center">
                      <label className={styles.brandingCheckboxLabel}>
                        <input
                          type="checkbox"
                          checked={applyCosmoLogo}
                          onChange={(e) => setApplyCosmoLogo(e.target.checked)}
                          className={styles.switchInput}
                        />
                        <span>1. Marca Cosmo Alma TV</span>
                      </label>
                      <span className={styles.brandingBadgeFixed}>
                        Em 100% dos Vídeos
                      </span>
                    </div>

                    <div className={styles.brandingPreviewRow}>
                      <img src="/logo.png" alt="Cosmo Alma TV" className={styles.brandingLogoImg} />
                      <div className="flex-1 space-y-2">
                        <div>
                          <label className={styles.brandingFieldLabel}>Posicionamento:</label>
                          <select
                            value={cosmoLogoPos}
                            onChange={(e) => setCosmoLogoPos(e.target.value as LogoPosition)}
                            className={styles.nanoSelect}
                            style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                          >
                            <option value="top_right">Canto Superior Direito (Padrão)</option>
                            <option value="top_left">Canto Superior Esquerdo</option>
                            <option value="top_center">Topo Centralizado</option>
                            <option value="bottom_left">Canto Inferior Esquerdo</option>
                            <option value="bottom_center">Rodapé Centralizado</option>
                            <option value="bottom_right">Canto Inferior Direito (Recuo Seguro)</option>
                          </select>
                        </div>
                        <div>
                          <label className={styles.brandingFieldLabel}>Tamanho:</label>
                          <select
                            value={cosmoLogoWidth}
                            onChange={(e) => setCosmoLogoWidth(Number(e.target.value))}
                            className={styles.nanoSelect}
                            style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                          >
                            <option value={125}>Compacta (125px)</option>
                            <option value={160}>Padrão Oficial (160px)</option>
                            <option value={200}>Destacada (200px)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Marca 2: Selo do Programa / Criador (Dinâmica - Pode ser o Dobro) */}
                  <div className={`${styles.brandingCard} ${applyCreatorLogo ? styles.brandingCardActive : ''}`}>
                    <div className="flex justify-between items-center">
                      <label className={styles.brandingCheckboxLabel}>
                        <input
                          type="checkbox"
                          checked={applyCreatorLogo}
                          onChange={(e) => setApplyCreatorLogo(e.target.checked)}
                          className={styles.switchInput}
                        />
                        <span>2. Marca do Criador / Programa</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {creatorLogoUrl && (
                          <span className="text-[10px] text-emerald-400 font-bold bg-emerald-950/80 border border-emerald-600/50 px-2 py-0.5 rounded">
                            ⭐ Pré-definida
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => creatorLogoInputRef.current?.click()}
                          className={styles.brandingUploadBtn}
                        >
                          {creatorLogoUrl ? 'Trocar Logo' : '+ Carregar PNG'}
                        </button>
                      </div>
                    </div>

                    <input
                      type="file"
                      accept="image/png,image/webp"
                      ref={creatorLogoInputRef}
                      onChange={handleCreatorLogoUpload}
                      style={{ display: 'none' }}
                    />

                    <div className={styles.brandingPreviewRow}>
                      {creatorLogoUrl ? (
                        <img src={creatorLogoUrl} alt="Creator Logo" className={styles.brandingLogoImg} />
                      ) : (
                        <div 
                          onClick={() => creatorLogoInputRef.current?.click()}
                          className={styles.brandingLogoPlaceholder}
                        >
                          Clique p/ subir PNG
                        </div>
                      )}
                      <div className="flex-1 space-y-2">
                        <div>
                          <label className={styles.brandingFieldLabel}>Posicionamento:</label>
                          <select
                            value={creatorLogoPos}
                            onChange={(e) => setCreatorLogoPos(e.target.value as LogoPosition)}
                            className={styles.nanoSelect}
                            style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                          >
                            <option value="top_left">Canto Superior Esquerdo (Padrão)</option>
                            <option value="bottom_left">Canto Inferior Esquerdo</option>
                            <option value="top_center">Topo Centralizado</option>
                            <option value="bottom_center">Rodapé Centralizado</option>
                            <option value="top_right">Canto Superior Direito</option>
                            <option value="bottom_right">Canto Inferior Direito (Recuo Seguro)</option>
                          </select>
                        </div>
                        <div>
                          <label className={styles.brandingFieldLabel}>Tamanho da Marca:</label>
                          <select
                            value={creatorLogoWidth}
                            onChange={(e) => setCreatorLogoWidth(Number(e.target.value))}
                            className={styles.nanoSelect}
                            style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                          >
                            <option value={320}>⭐ O Dobro do Canal (320px • Recomendado)</option>
                            <option value={260}>Grande (260px • 1.6x)</option>
                            <option value={380}>Gigante / Destaque Total (380px • 2.4x)</option>
                            <option value={160}>Mesmo Tamanho do Canal (160px • 1.0x)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Barra de Ações Rápidas de Pré-definição */}
                    {creatorLogoUrl && selectedCreator && (
                      <div className="flex justify-between items-center text-[11px] pt-2 border-t border-white/10 mt-1">
                        <span className="text-gray-300 truncate max-w-[170px]">
                          Vínculo: <strong className="text-[#E2B042]">{selectedCreator.nome_comercial}</strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSaveCreatorLogoDefault}
                            className="text-[#E2B042] hover:underline font-bold text-[10px] bg-[#E2B042]/10 px-2 py-0.5 rounded border border-[#E2B042]/30 cursor-pointer"
                            title="Salvar esta marca como padrão oficial deste criador em todos os vídeos"
                          >
                            💾 Fixar Padrão
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveCreatorLogo}
                            className="text-red-400 hover:underline text-[10px] cursor-pointer"
                            title="Desvincular marca"
                          >
                            Remover
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                </div>
              </div>

              {/* 1. Thumbnail Title */}
              <div className={styles.nanoFormField}>
                <label className={styles.nanoLabel}>
                  Thumbnail title <span className={styles.nanoInfoIcon} title="Texto curto de alto contraste para estampar na capa">i</span>
                </label>
                <input
                  type="text"
                  className={styles.nanoInput}
                  value={nanoTitle}
                  onChange={(e) => setNanoTitle(e.target.value)}
                  placeholder="Ex: UMA CARTA DE 1959 GANHOU VIDA..."
                  style={{ fontSize: '0.95rem', fontWeight: 600 }}
                />
                <ThumbInlineLint
                  thumbText={nanoTitle}
                  referenceTitle={selectedAuditTitle || extractCandidateTitles(outputs.titles)[0] || ''}
                />
              </div>

              {/* 2. Thumbnail Style (Dropdown com estilos) */}
              <div className={styles.nanoFormField}>
                <label className={styles.nanoLabel}>
                  Thumbnail style <span className={styles.nanoInfoIcon} title="Estilo estético da composição">i</span>
                </label>
                <select
                  value={nanoStyle}
                  onChange={(e) => setNanoStyle(e.target.value)}
                  className={styles.nanoSelect}
                  style={{ fontSize: '0.9rem' }}
                >
                  <option value="talking_head">👤 Talking head (Apresentador com expressão marcante e iluminação de contorno)</option>
                  <option value="mystery_archive">📜 Mystery Archive (Documentos antigos, cartas históricas e iluminação dramática)</option>
                  <option value="cinematic">🌌 Cinematic Mystical (Cosmos, nebulosas cósmicas e artefatos sagrados)</option>
                  <option value="minimalist">⚡ Minimalist High-Contrast (Foco limpo em elemento central e legibilidade mobile)</option>
                  <option value="spiritual">✨ Sacred Geometry (Mandalas quânticas, fractais e aura luminosa)</option>
                </select>
              </div>

              {/* 3. Content (Prompt e Anexos de Referência) */}
              <div className={styles.nanoFormField}>
                <label className={styles.nanoLabel}>
                  Content <span className={styles.nanoFieldHelp}>Descreva detalhes ou anexe referências</span>
                </label>
                <textarea
                  className={styles.nanoTextarea}
                  style={{ height: '95px', fontSize: '0.88rem', resize: 'vertical' }}
                  value={nanoPrompt}
                  onChange={(e) => setNanoPrompt(e.target.value)}
                  placeholder="Descreva detalhes específicos da cena, iluminação, objetos e atmosfera..."
                />

                <input
                  type="file"
                  accept="image/*"
                  ref={extraRefInputRef}
                  onChange={handleExtraRefUpload}
                  style={{ display: 'none' }}
                />

                <div className={styles.nanoRefsRow}>
                  <button
                    type="button"
                    onClick={() => extraRefInputRef.current?.click()}
                    className={styles.nanoBtnAttach}
                    title="Anexar mais referências visuais"
                  >
                    <span>📎</span>
                    <span>Anexar Ref</span>
                  </button>

                  {thumbnailRefUrl && (
                    <img 
                      src={thumbnailRefUrl} 
                      alt="Playlist Ref" 
                      className={styles.nanoRefThumb} 
                      title="Modelo da Playlist" 
                    />
                  )}

                  {creatorLogoUrl && (
                    <img 
                      src={creatorLogoUrl} 
                      alt="Logo Criador" 
                      className={styles.nanoRefThumb} 
                      title="Marca do Criador" 
                    />
                  )}

                  {extraRefImages.map((refImg, i) => (
                    <img 
                      key={i} 
                      src={refImg} 
                      alt={`Ref ${i + 1}`} 
                      className={styles.nanoRefThumb} 
                      title={`Ref Anexa ${i + 1}`} 
                    />
                  ))}
                </div>
              </div>

              {/* Botão Generate */}
              <button
                type="button"
                onClick={handleGenerateNanoBanana}
                disabled={isGeneratingNano}
                className={styles.nanoBtnGenerate}
              >
                {isGeneratingNano ? (
                  <>
                    <span className="animate-spin text-xl">⏳</span>
                    <span>Gerando 3 opções com Nano Banana (gemini-2.5-flash-image)...</span>
                  </>
                ) : (
                  <>
                    <span>⚡</span>
                    <span>Generate</span>
                  </>
                )}
              </button>

              {/* Grid com as opções geradas de Thumbnail com Co-Branding */}
              {nanoImages.length > 0 && (
                <div className="mt-6 pt-6 border-t border-gray-800">
                  <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
                    <h3
                      className="text-sm font-bold uppercase tracking-wider flex items-center gap-2"
                      style={{ color: '#f8fafc' }}
                    >
                      <span>🖼️</span> Thumbnails com Co-Branding ({nanoTitle})
                    </h3>
                    <span className="text-xs text-green-400 font-semibold">
                      Com Logo Cosmo Alma TV + Marca do Criador (1280x720 PNG)
                    </span>
                  </div>

                  <div className={styles.nanoGalleryGrid}>
                    {nanoImages.map((img, idx) => (
                      <div key={img.id} className={styles.nanoThumbCard}>
                        <img 
                          src={img.dataUrl} 
                          alt={`Thumbnail ${idx + 1}`} 
                          className={styles.nanoThumbImg} 
                        />
                        <div className={styles.nanoThumbCardBody}>
                          <div>
                            <span className="text-xs font-bold" style={{ color: '#f8fafc' }}>Opção {idx + 1}</span>
                            <span className="text-[10px] block" style={{ color: '#94a3b8' }}>Formato PNG • 1280x720</span>
                          </div>
                          <button
                            onClick={() => handleDownloadThumbnail(img.dataUrl, idx)}
                            className={styles.btnDownloadThumb}
                          >
                            <span>⬇️</span> Baixar PNG
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>
          )}

        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className={styles.toast}>
          {toastMsg}
        </div>
      )}
    </div>
  );
}
