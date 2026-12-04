"use client";

import React, { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";

interface TituloAlternativo {
  tipo: string;
  titulo: string;
}

interface Pauta {
  id: string;
  condomino_id: string;
  nicho_programa: string;
  titulo_principal: string;
  titulos_alternativos: TituloAlternativo[];
  sinopse: string;
  justificativa_viral: string;
  gancho_30s?: string;
  status: "pendente" | "aceita" | "rejeitada" | "expirada";
  data_geracao: string;
  expira_em: string;
  created_at: string;
}

interface Roteiro {
  id: string;
  condomino_id: string;
  pauta_origem_id?: string;
  titulo: string;
  conteudo_blocos_markdown: string;
  texto_teleprompter?: string;
  shorts_spin_off?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface PerfilEditorial {
  nome_programa?: string;
  nicho?: string;
  tom_de_voz?: string;
  pilares?: string[];
  publico_alvo?: string;
  linhas_vermelhas?: string;
}

interface Props {
  creatorId: string;
  creatorName: string;
}

const ESTILOS_TOM_DE_VOZ = [
  { id: "acolhedor", label: "🧘 Acolhedor & Terapêutico", desc: "Acolhedor, sereno e empático" },
  { id: "didatico", label: "🎓 Didático & Mestre", desc: "Didático, estruturado e claro" },
  { id: "amigo", label: "☕ Conversa de Amigo", desc: "Intimista, autêntico e casual" },
  { id: "provocador", label: "🔥 Provocador & Direto", desc: "Direto ao ponto, enérgico e estimulante" },
  { id: "criterioso", label: "🔬 Fundamentado & Crítico", desc: "Fundamentado em tradições e símbolos, sem superficialidades" },
  { id: "poetico", label: "🌌 Poético & Inspiracional", desc: "Inspirador, poético e transcendental" },
];

const LENTES_TEMATICAS = [
  { id: "cotidiano", label: "🌿 Espiritualidade no Cotidiano", desc: "Espiritualidade prática aplicada aos desafios do dia a dia" },
  { id: "emocoes", label: "🧠 Consciência, Emoções & Sombra", desc: "Autoconhecimento, arquétipos e saúde emocional" },
  { id: "ancestral", label: "🔮 Saberes Ancestrais & Símbolos", desc: "Saberes ancestrais, astrologia, oráculos e simbologia" },
  { id: "filosofia", label: "⚖️ Filosofia & Visão de Mundo", desc: "Reflexão filosófica sem dogmas sobre a existência e a vida moderna" },
  { id: "energia", label: "⚡ Energia & Terapias Integrativas", desc: "Bioenergia, frequências vibracionais e cura integrativa" },
  { id: "proposito", label: "💼 Propósito & Vida Prática", desc: "Transição de vida, vocação e espiritualidade manifestada na matéria" },
];

export function LaboratorioRoteiros({ creatorId, creatorName }: Props) {
  const [loading, setLoading] = useState<boolean>(true);
  const [generatingPitch, setGeneratingPitch] = useState<boolean>(false);
  const [generatingScriptId, setGeneratingScriptId] = useState<string | null>(null);

  const [pautaAtual, setPautaAtual] = useState<Pauta | null>(null);
  const [pautasRecentes, setPautasRecentes] = useState<Pauta[]>([]);
  const [roteiros, setRoteiros] = useState<Roteiro[]>([]);
  
  // Estado do DNA Editorial
  const [perfilEditorial, setPerfilEditorial] = useState<PerfilEditorial | null>(null);
  const [playlistNome, setPlaylistNome] = useState<string>("");
  const [isDnaModalOpen, setIsDnaModalOpen] = useState<boolean>(false);
  const [savingDna, setSavingDna] = useState<boolean>(false);
  const [dnaForm, setDnaForm] = useState<{
    nome_programa: string;
    nicho: string;
    tom_de_voz: string;
    pilaresText: string;
    publico_alvo: string;
    linhas_vermelhas: string;
  }>({
    nome_programa: "",
    nicho: "",
    tom_de_voz: "",
    pilaresText: "",
    publico_alvo: "",
    linhas_vermelhas: ""
  });

  const [copiedTitle, setCopiedTitle] = useState<string | null>(null);
  const [copiedTeleprompter, setCopiedTeleprompter] = useState<string | null>(null);

  // Controle de expansão e edição de roteiros
  const [expandedScriptId, setExpandedScriptId] = useState<string | null>(null);
  const [activeScriptTab, setActiveScriptTab] = useState<Record<string, "blocos" | "teleprompter" | "shorts">>({});
  const [editingScriptId, setEditingScriptId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    titulo: string;
    conteudo_blocos_markdown: string;
    texto_teleprompter: string;
  }>({ titulo: "", conteudo_blocos_markdown: "", texto_teleprompter: "" });
  const [savingScript, setSavingScript] = useState<boolean>(false);

  // Expansão do histórico recente
  const [showHistory, setShowHistory] = useState<boolean>(false);

  // Carregar dados
  const loadData = async () => {
    if (!creatorId) return;
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const res = await fetch(`/api/condominos/${creatorId}/pautas`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.ok) {
        const data = await res.json();
        setPautaAtual(data.pautaAtual || null);
        setPautasRecentes(data.pautasRecentes || []);
        setRoteiros(data.roteiros || []);
        if (data.condomino?.playlist_nome) {
          setPlaylistNome(data.condomino.playlist_nome);
        } else if (data.condomino?.nome_comercial) {
          setPlaylistNome(data.condomino.nome_comercial);
        }
        if (data.condomino?.perfil_editorial) {
          setPerfilEditorial(data.condomino.perfil_editorial);
        }
        if (data.roteiros && data.roteiros.length > 0 && !expandedScriptId) {
          setExpandedScriptId(data.roteiros[0].id);
        }
      }
    } catch (err) {
      console.error("Erro ao carregar pautas e roteiros:", err);
    } finally {
      setLoading(false);
    }
  };

  const openDnaModal = () => {
    const nomePadrao = perfilEditorial?.nome_programa || playlistNome || creatorName || "";
    setDnaForm({
      nome_programa: nomePadrao,
      nicho: perfilEditorial?.nicho || "",
      tom_de_voz: perfilEditorial?.tom_de_voz || "",
      pilaresText: (perfilEditorial?.pilares || []).join("\n"),
      publico_alvo: perfilEditorial?.publico_alvo || "",
      linhas_vermelhas: perfilEditorial?.linhas_vermelhas || ""
    });
    setIsDnaModalOpen(true);
  };

  const toggleTomDeVozChip = (estiloDesc: string) => {
    const current = dnaForm.tom_de_voz.trim();
    if (!current) {
      setDnaForm(prev => ({ ...prev, tom_de_voz: estiloDesc }));
      return;
    }
    const parts = current.split(", ").map(p => p.trim()).filter(Boolean);
    if (parts.includes(estiloDesc)) {
      const updated = parts.filter(p => p !== estiloDesc).join(", ");
      setDnaForm(prev => ({ ...prev, tom_de_voz: updated }));
    } else {
      parts.push(estiloDesc);
      setDnaForm(prev => ({ ...prev, tom_de_voz: parts.join(", ") }));
    }
  };

  const toggleLenteTematica = (lenteDesc: string) => {
    const current = dnaForm.nicho.trim();
    if (!current) {
      setDnaForm(prev => ({ ...prev, nicho: lenteDesc }));
      return;
    }
    const parts = current.split(" • ").map(p => p.trim()).filter(Boolean);
    if (parts.includes(lenteDesc)) {
      const updated = parts.filter(p => p !== lenteDesc).join(" • ");
      setDnaForm(prev => ({ ...prev, nicho: updated }));
    } else {
      parts.push(lenteDesc);
      setDnaForm(prev => ({ ...prev, nicho: parts.join(" • ") }));
    }
  };

  const handleSaveDna = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDna(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const pilaresArray = dnaForm.pilaresText
        .split("\n")
        .map(p => p.trim())
        .filter(Boolean);

      const payload = {
        nome_programa: dnaForm.nome_programa,
        nicho: dnaForm.nicho,
        tom_de_voz: dnaForm.tom_de_voz,
        pilares: pilaresArray,
        publico_alvo: dnaForm.publico_alvo,
        linhas_vermelhas: dnaForm.linhas_vermelhas
      };

      const res = await fetch(`/api/condominos/${creatorId}/perfil-editorial`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const data = await res.json();
        setPerfilEditorial(data.perfil_editorial);
        setIsDnaModalOpen(false);
      } else {
        alert("Erro ao salvar DNA Editorial.");
      }
    } catch (err) {
      console.error("Erro ao salvar DNA editorial:", err);
      alert("Erro ao conectar ao servidor.");
    } finally {
      setSavingDna(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [creatorId]);

  // Ação: Gerar novo Pitch semanal
  const handleGenerateWeeklyPitch = async () => {
    setGeneratingPitch(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const res = await fetch(`/api/condominos/${creatorId}/pautas`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.ok) {
        await loadData();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || "Não foi possível gerar a pauta no momento. Tente novamente.");
      }
    } catch (err) {
      console.error("Erro ao solicitar nova pauta:", err);
      alert("Erro de conexão ao solicitar nova pauta. Tente novamente.");
    } finally {
      setGeneratingPitch(false);
    }
  };

  // Ação: Dispensar pauta
  const handleDismissPauta = async (pautaId: string) => {
    if (!confirm("Deseja realmente dispensar esta pauta? Ela será removida da sua visão ativa.")) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const res = await fetch(`/api/condominos/${creatorId}/pautas`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ acao: "dispensar", pautaId })
      });

      if (res.ok) {
        await loadData();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || "Não foi possível dispensar a pauta.");
      }
    } catch (err) {
      console.error("Erro ao dispensar pauta:", err);
    }
  };

  // Ação: Aceitar pauta e gerar roteiro completo (Etapa 2)
  const handleAcceptAndGenerateScript = async (pautaId: string) => {
    setGeneratingScriptId(pautaId);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const res = await fetch(`/api/condominos/${creatorId}/pautas`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ acao: "gerar_roteiro", pautaId })
      });

      if (res.ok) {
        const data = await res.json();
        await loadData();
        if (data.roteiro?.id) {
          setExpandedScriptId(data.roteiro.id);
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || "Erro ao expandir roteiro com a IA. Tente novamente.");
      }
    } catch (err) {
      console.error("Erro ao gerar roteiro completo:", err);
      alert("Erro ao conectar ao servidor. Verifique sua conexão e tente novamente.");
    } finally {
      setGeneratingScriptId(null);
    }
  };

  // Copiar título
  const copyTitleToClipboard = (title: string, idStr: string) => {
    navigator.clipboard.writeText(title);
    setCopiedTitle(idStr);
    setTimeout(() => setCopiedTitle(null), 2500);
  };

  // Copiar teleprompter
  const copyTeleprompterToClipboard = (text: string, idStr: string) => {
    navigator.clipboard.writeText(text);
    setCopiedTeleprompter(idStr);
    setTimeout(() => setCopiedTeleprompter(null), 2500);
  };

  // Iniciar edição
  const startEditScript = (rot: Roteiro) => {
    setEditingScriptId(rot.id);
    setEditForm({
      titulo: rot.titulo,
      conteudo_blocos_markdown: rot.conteudo_blocos_markdown,
      texto_teleprompter: rot.texto_teleprompter || ""
    });
  };

  // Salvar edição
  const saveEditScript = async () => {
    if (!editingScriptId) return;
    setSavingScript(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const res = await fetch(`/api/condominos/${creatorId}/roteiros/${editingScriptId}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(editForm)
      });

      if (res.ok) {
        setEditingScriptId(null);
        await loadData();
      } else {
        alert("Erro ao salvar alterações no roteiro.");
      }
    } catch (err) {
      console.error("Erro ao salvar roteiro:", err);
    } finally {
      setSavingScript(false);
    }
  };

  // Excluir roteiro
  const handleDeleteScript = async (roteiroId: string) => {
    if (!confirm("Tem certeza que deseja excluir este roteiro salvo?")) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const res = await fetch(`/api/condominos/${creatorId}/roteiros/${roteiroId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.ok) {
        if (expandedScriptId === roteiroId) setExpandedScriptId(null);
        await loadData();
      }
    } catch (err) {
      console.error("Erro ao deletar roteiro:", err);
    }
  };

  // Baixar arquivo exportado
  const handleDownloadExport = async (roteiroId: string, format: "txt" | "md" | "docx") => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;

      const res = await fetch(`/api/condominos/${creatorId}/roteiros/${roteiroId}/export?format=${format}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) {
        alert("Erro ao gerar download do arquivo.");
        return;
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const ext = format === "txt" ? "txt" : format === "docx" ? "docx" : "md";
      a.download = `roteiro_${format}.${ext}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error("Erro ao baixar arquivo:", err);
    }
  };

  // Calcular dias restantes da pauta
  const getDaysLeft = (expiraEmStr: string) => {
    const today = new Date();
    const expDate = new Date(expiraEmStr);
    const diffTime = expDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 0;
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 rounded-xl p-12 text-center space-y-4 shadow-sm">
        <div className="w-10 h-10 border-4 border-[#E2B042] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-slate-600 dark:text-gray-400 text-xs font-mono font-medium">
          Sintonizando o Laboratório de Roteiros com a Inteligência Cosmo...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* 1. BANNER INSTITUCIONAL DE ACOLHIMENTO E EMPODERAMENTO */}
      <div className="relative overflow-hidden bg-white dark:bg-gradient-to-r dark:from-slate-900 dark:via-[#171c2c] dark:to-[#121624] border border-amber-300 dark:border-[#E2B042]/30 rounded-2xl p-6 md:p-8 shadow-sm dark:shadow-md">
        <div className="absolute -right-8 -top-8 w-40 h-40 bg-[#E2B042]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-0.5 bg-amber-50 dark:bg-[#E2B042]/20 text-amber-900 dark:text-[#E2B042] text-[10px] font-bold uppercase tracking-wider rounded-md border border-amber-300 dark:border-[#E2B042]/40">
                ✨ Módulo Laboratório de Roteiros
              </span>
              <span className="text-slate-500 dark:text-gray-300 text-xs font-medium">• Meta Coletiva 4.000 Horas</span>
            </div>
            <h3 className="text-lg md:text-xl font-bold text-slate-900 dark:text-white tracking-wide font-[family-name:var(--font-josefin-sans)]">
              Alavanca Criativa Semanal para Gravação
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-gray-200 leading-relaxed font-normal">
              Este espaço gera temas de alto impacto e retenção contínua calibrados pelo algoritmo do YouTube. 
              Use estas sugestões como alavanca contra o bloqueio criativo: você tem total liberdade para falar com suas próprias palavras. 
              <span className="text-amber-800 dark:text-[#E2B042] font-semibold"> A sua voz autoral é o que constrói a egrégora do canal!</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={openDnaModal}
              className="px-4 py-3 rounded-xl border border-slate-300 dark:border-gray-700 hover:border-amber-400 dark:hover:border-amber-500 bg-white/80 dark:bg-gray-800/80 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 text-slate-800 dark:text-gray-200 font-semibold text-xs transition-all flex items-center gap-2 cursor-pointer shadow-sm"
              title="Configurar nicho, tom de voz e pilares editoriais deste criador"
            >
              <span>⚙️</span>
              <span>DNA Editorial</span>
            </button>

            <button
              onClick={handleGenerateWeeklyPitch}
              disabled={generatingPitch}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#E2B042] to-[#c79832] hover:brightness-110 text-black font-bold text-xs uppercase tracking-wider shadow-[0_4px_16px_rgba(226,176,66,0.3)] transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {generatingPitch ? (
                <>
                  <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  <span>Consultando IA...</span>
                </>
              ) : (
                <>
                  <span>💡</span>
                  <span>Sugerir Nova Pauta</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Nota de Governança Estrita (Manual v4) */}
        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-gray-800 flex items-center gap-2 text-[11px] text-slate-600 dark:text-gray-300">
          <span>🔒</span>
          <span>
            <strong className="text-slate-900 dark:text-white">Diretriz Operacional do Condomínio:</strong> As fotos de identidade visual são preservadas, mas a confecção e estratégia final da thumbnail são prerrogativas exclusivas da Gestão da Cosmo Alma TV na esteira de upload.
          </span>
        </div>

        {/* Resumo do DNA Editorial Ativo */}
        {perfilEditorial && (
          <div className="mt-3 pt-3 border-t border-slate-200/60 dark:border-gray-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900 dark:text-amber-200">
                🧬 DNA Ativo:
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 font-medium">
                {perfilEditorial.nome_programa || "Programa sem título"}
              </span>
              <span className="text-slate-500 dark:text-gray-400">•</span>
              <span className="text-slate-700 dark:text-gray-300">
                {perfilEditorial.nicho || "Nicho não configurado"}
              </span>
              {perfilEditorial.pilares && perfilEditorial.pilares.length > 0 && (
                <>
                  <span className="text-slate-500 dark:text-gray-400">•</span>
                  <span className="text-slate-600 dark:text-gray-400">
                    {perfilEditorial.pilares.length} pilares de conteúdo
                  </span>
                </>
              )}
            </div>
            <button
              onClick={openDnaModal}
              className="text-amber-700 dark:text-amber-400 hover:underline font-medium cursor-pointer text-[11px]"
            >
              Editar Diretrizes Editoriais →
            </button>
          </div>
        )}
      </div>

      {/* 2. ETAPA 1: PAUTA SEMANAL SUGERIDA (PITCH) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-lg">🎯</span>
            <h4 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              Pauta da Semana em Destaque
            </h4>
          </div>
          {pautaAtual && (
            <span className="text-[11px] font-mono px-2.5 py-1 bg-amber-100 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800/40 rounded-lg font-semibold">
              ⏱️ Disponível por mais {getDaysLeft(pautaAtual.expira_em)} dias
            </span>
          )}
        </div>

        {pautaAtual ? (
          <div className="bg-white dark:bg-[#1A1D29] border-2 border-amber-400/50 dark:border-[#E2B042]/40 rounded-2xl p-6 md:p-8 space-y-6 shadow-sm dark:shadow-xl">
            {/* Topo do Card */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-gray-800 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-900 dark:text-[#E2B042] bg-amber-100 dark:bg-[#E2B042]/10 px-2.5 py-1 rounded border border-amber-300 dark:border-[#E2B042]/20">
                  {pautaAtual.nicho_programa || creatorName}
                </span>
                <span className="text-slate-500 dark:text-gray-400 text-xs ml-3 font-mono">
                  Sugerida em {new Date(pautaAtual.data_geracao).toLocaleDateString("pt-BR")}
                </span>
              </div>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/40 px-3 py-1 rounded-full font-bold">
                ✓ Calibrada para 12 a 15 minutos
              </span>
            </div>

            {/* Título Principal */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-600 dark:text-gray-400 uppercase tracking-wider">
                Título Viral Recomendado:
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 dark:bg-[#111622] p-4 rounded-xl border border-slate-200 dark:border-gray-800">
                <h5 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight leading-snug">
                  {pautaAtual.titulo_principal}
                </h5>
                <button
                  onClick={() => copyTitleToClipboard(pautaAtual.titulo_principal, `main-${pautaAtual.id}`)}
                  className="shrink-0 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-[#1F2433] dark:hover:bg-[#2A3144] text-xs font-semibold text-slate-800 dark:text-gray-200 hover:text-slate-950 dark:hover:text-white rounded-lg border border-slate-300 dark:border-gray-700 transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span>{copiedTitle === `main-${pautaAtual.id}` ? "✓ Copiado!" : "📋 Copiar"}</span>
                </button>
              </div>
            </div>

            {/* Opções de Títulos Alternativos */}
            {pautaAtual.titulos_alternativos && pautaAtual.titulos_alternativos.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-600 dark:text-gray-400 uppercase tracking-wider">
                  Ângulos Alternativos de Título (Copiar com 1 Clique):
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {pautaAtual.titulos_alternativos.map((alt, idx) => (
                    <div
                      key={idx}
                      onClick={() => copyTitleToClipboard(alt.titulo, `alt-${idx}`)}
                      className="p-3.5 bg-slate-50/80 hover:bg-slate-100 dark:bg-[#111622] dark:hover:bg-[#151b2a] border border-slate-200 dark:border-gray-800/80 hover:border-amber-400 dark:hover:border-[#E2B042]/40 rounded-xl transition cursor-pointer flex flex-col justify-between group shadow-xs"
                    >
                      <div className="space-y-1.5">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-amber-800 dark:text-[#E2B042] group-hover:underline">
                          {alt.tipo}
                        </span>
                        <p className="text-xs text-slate-900 dark:text-gray-200 leading-relaxed font-semibold">
                          {alt.titulo}
                        </p>
                      </div>
                      <div className="mt-2 text-right">
                        <span className="text-[10px] text-slate-500 dark:text-gray-400 group-hover:text-slate-800 dark:group-hover:text-gray-200 font-medium">
                          {copiedTitle === `alt-${idx}` ? "✓ Copiado!" : "Clique para copiar"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sinopse e Justificativa */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-4 bg-slate-50 dark:bg-[#111622] rounded-xl border border-slate-200 dark:border-gray-800 space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-slate-700 dark:text-gray-400 flex items-center gap-1.5">
                  <span>📖</span> Sinopse & Linha Argumentativa
                </span>
                <p className="text-xs text-slate-800 dark:text-gray-300 leading-relaxed font-medium">
                  {pautaAtual.sinopse}
                </p>
              </div>

              {/* Racional de Retenção - Altamente Visível em Ambos os Temas */}
              <div className="p-4 bg-amber-50/80 dark:bg-[#111622] rounded-xl border border-amber-300 dark:border-amber-500/20 space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-amber-900 dark:text-[#E2B042] flex items-center gap-1.5">
                  <span>📈</span> Racional de Retenção (Meta 4.000 Horas)
                </span>
                <p className="text-xs text-amber-950 dark:text-amber-200/90 leading-relaxed font-normal">
                  {pautaAtual.justificativa_viral}
                </p>
              </div>
            </div>

            {/* Gancho dos primeiros 30 segundos */}
            {pautaAtual.gancho_30s && (
              <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-amber-900/10 border border-amber-300 dark:border-amber-600/30 rounded-xl space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-[#E2B042] flex items-center gap-1.5">
                  <span>⚡</span> Gancho Magnético dos Primeiros 30s (Anti-Abandono):
                </span>
                <p className="text-xs italic text-slate-900 dark:text-gray-200 leading-relaxed font-semibold">
                  "{pautaAtual.gancho_30s}"
                </p>
              </div>
            )}

            {/* BARRA DE AÇÃO DO CRIADOR */}
            <div className="pt-4 border-t border-slate-200 dark:border-gray-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              <button
                onClick={() => handleDismissPauta(pautaAtual.id)}
                className="px-4 py-2.5 rounded-xl bg-transparent hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 border border-slate-300 dark:border-gray-800 hover:border-red-300 dark:hover:border-red-900/50 text-xs font-semibold transition cursor-pointer"
              >
                ✕ Dispensar Pauta
              </button>

              <button
                onClick={() => handleAcceptAndGenerateScript(pautaAtual.id)}
                disabled={generatingScriptId === pautaAtual.id}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#E2B042] to-[#c79832] hover:brightness-110 text-black font-bold text-xs uppercase tracking-wider shadow-[0_4px_16px_rgba(226,176,66,0.3)] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {generatingScriptId === pautaAtual.id ? (
                  <>
                    <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    <span>Desenvolvendo Roteiro em 4 Blocos com IA...</span>
                  </>
                ) : (
                  <>
                    <span>🎬</span>
                    <span>Quero Gravar (Gerar Roteiro Completo)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 rounded-2xl p-10 text-center space-y-4 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-500/10 border border-amber-300 dark:border-[#E2B042]/30 flex items-center justify-center text-3xl mx-auto">
              💡
            </div>
            <div className="space-y-1">
              <h5 className="text-base font-bold text-slate-900 dark:text-white">Nenhuma pauta pendente no momento</h5>
              <p className="text-xs text-slate-600 dark:text-gray-400 max-w-md mx-auto">
                Você já utilizou ou dispensou as pautas recentes. Clique abaixo para que a IA gere uma nova proposta de pauta viral semanal para o seu nicho.
              </p>
            </div>
            <button
              onClick={handleGenerateWeeklyPitch}
              disabled={generatingPitch}
              className="px-6 py-3 rounded-xl bg-[#E2B042] hover:bg-[#cfa038] text-black font-bold text-xs uppercase tracking-wider shadow transition cursor-pointer"
            >
              {generatingPitch ? "Consultando IA..." : "✨ Gerar Pauta Semanal Agora"}
            </button>
          </div>
        )}
      </div>

      {/* 3. HISTÓRICO RECENTE DE PAUTAS (EXPANSÍVEL) */}
      {pautasRecentes.length > 0 && (
        <div className="border border-slate-200 dark:border-gray-800 rounded-xl bg-slate-50 dark:bg-[#141722] overflow-hidden">
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <span>🗄️</span>
              <span>Histórico de Sugestões Recentes ({pautasRecentes.length} pautas ainda disponíveis)</span>
            </div>
            <span>{showHistory ? "▲ Recolher" : "▼ Expandir"}</span>
          </button>

          {showHistory && (
            <div className="p-5 border-t border-slate-200 dark:border-gray-800 space-y-3">
              {pautasRecentes.map((p) => (
                <div
                  key={p.id}
                  className="p-4 bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-[#E2B042]">
                        {p.nicho_programa}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-gray-400 font-mono">
                        • {getDaysLeft(p.expira_em)} dias restantes
                      </span>
                    </div>
                    <h6 className="text-sm font-semibold text-slate-900 dark:text-white">{p.titulo_principal}</h6>
                    <p className="text-xs text-slate-600 dark:text-gray-400 line-clamp-1 font-medium">{p.sinopse}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleDismissPauta(p.id)}
                      className="px-3 py-1.5 text-xs text-slate-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 transition"
                    >
                      ✕ Dispensar
                    </button>
                    <button
                      onClick={() => handleAcceptAndGenerateScript(p.id)}
                      disabled={generatingScriptId === p.id}
                      className="px-3.5 py-1.5 bg-[#E2B042] hover:bg-[#d6a537] text-black font-bold text-xs rounded-lg transition"
                    >
                      {generatingScriptId === p.id ? "Gerando..." : "Gerar Roteiro"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. ETAPA 2: MEUS ROTEIROS SALVOS (ACERVO PERMANENTE) */}
      <div className="space-y-4 pt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-lg">📚</span>
            <h4 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              Meus Roteiros Salvos ({roteiros.length})
            </h4>
          </div>
          <span className="text-xs text-slate-500 dark:text-gray-400 font-medium">Acervo permanente para suas gravações</span>
        </div>

        {roteiros.length === 0 ? (
          <div className="bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 rounded-2xl p-8 text-center text-slate-600 dark:text-gray-400 text-xs shadow-xs">
            Você ainda não gerou roteiros completos. Quando aprovar uma pauta acima clicando em <strong>"Quero Gravar"</strong>, o roteiro detalhado ficará arquivado aqui permanentemente.
          </div>
        ) : (
          <div className="space-y-4">
            {roteiros.map((rot) => {
              const isExpanded = expandedScriptId === rot.id;
              const isEditing = editingScriptId === rot.id;
              const currentTab = activeScriptTab[rot.id] || "blocos";

              return (
                <div
                  key={rot.id}
                  className="bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 hover:border-slate-300 dark:hover:border-gray-700 rounded-2xl overflow-hidden transition-all shadow-sm"
                >
                  {/* Cabeçalho do Roteiro */}
                  <div
                    onClick={() => !isEditing && setExpandedScriptId(isExpanded ? null : rot.id)}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer bg-slate-50/70 dark:bg-[#151926] border-b border-slate-200 dark:border-gray-800/80"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-800/40">
                          ✓ Roteiro Pronto
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-gray-400 font-mono">
                          Criado em {new Date(rot.created_at).toLocaleDateString("pt-BR")}
                        </span>
                      </div>
                      <h5 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        {rot.titulo}
                      </h5>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-amber-800 dark:text-[#E2B042] font-bold">
                        {isExpanded ? "▲ Fechar" : "▼ Abrir Roteiro"}
                      </span>
                    </div>
                  </div>

                  {/* Conteúdo Expandido */}
                  {isExpanded && (
                    <div className="p-5 md:p-6 space-y-6">
                      {isEditing ? (
                        /* MODO DE EDIÇÃO */
                        <div className="space-y-4">
                          <div>
                            <label className="text-xs font-bold text-slate-700 dark:text-gray-300 block mb-1">Título do Roteiro:</label>
                            <input
                              type="text"
                              value={editForm.titulo}
                              onChange={(e) => setEditForm({ ...editForm, titulo: e.target.value })}
                              className="w-full bg-slate-50 dark:bg-[#111622] border border-slate-300 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#E2B042]"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-bold text-slate-700 dark:text-gray-300 block mb-1">
                              Estrutura em Blocos (Markdown):
                            </label>
                            <textarea
                              rows={10}
                              value={editForm.conteudo_blocos_markdown}
                              onChange={(e) => setEditForm({ ...editForm, conteudo_blocos_markdown: e.target.value })}
                              className="w-full bg-slate-50 dark:bg-[#111622] border border-slate-300 dark:border-gray-700 rounded-lg p-3 text-xs font-mono text-slate-900 dark:text-gray-200 focus:outline-none focus:border-[#E2B042]"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-bold text-slate-700 dark:text-gray-300 block mb-1">
                              Texto para Teleprompter (Letras Maiúsculas):
                            </label>
                            <textarea
                              rows={6}
                              value={editForm.texto_teleprompter}
                              onChange={(e) => setEditForm({ ...editForm, texto_teleprompter: e.target.value })}
                              className="w-full bg-slate-50 dark:bg-[#111622] border border-slate-300 dark:border-gray-700 rounded-lg p-3 text-xs font-mono text-slate-900 dark:text-gray-200 focus:outline-none focus:border-[#E2B042]"
                            />
                          </div>

                          <div className="flex items-center gap-3 justify-end">
                            <button
                              onClick={() => setEditingScriptId(null)}
                              className="px-4 py-2 rounded-lg text-xs text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white font-medium"
                            >
                              Cancelar
                            </button>
                            <button
                              onClick={saveEditScript}
                              disabled={savingScript}
                              className="px-5 py-2 bg-[#E2B042] text-black font-bold text-xs rounded-lg hover:brightness-110"
                            >
                              {savingScript ? "Salvando..." : "Salvar Alterações"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* MODO DE VISUALIZAÇÃO */
                        <div className="space-y-5">
                          {/* Sub-abas do Roteiro */}
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-gray-800 pb-3">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setActiveScriptTab({ ...activeScriptTab, [rot.id]: "blocos" })}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                                  currentTab === "blocos"
                                    ? "bg-[#E2B042] text-black"
                                    : "bg-slate-100 dark:bg-[#111622] text-slate-700 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-gray-800"
                                }`}
                              >
                                🎬 4 Blocos com Minutagem
                              </button>
                              <button
                                onClick={() => setActiveScriptTab({ ...activeScriptTab, [rot.id]: "teleprompter" })}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                                  currentTab === "teleprompter"
                                    ? "bg-[#E2B042] text-black"
                                    : "bg-slate-100 dark:bg-[#111622] text-slate-700 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-gray-800"
                                }`}
                              >
                                📺 Teleprompter Limpo
                              </button>
                              <button
                                onClick={() => setActiveScriptTab({ ...activeScriptTab, [rot.id]: "shorts" })}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                                  currentTab === "shorts"
                                    ? "bg-[#E2B042] text-black"
                                    : "bg-slate-100 dark:bg-[#111622] text-slate-700 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-gray-800"
                                }`}
                              >
                                📱 Cortes para Shorts
                              </button>
                            </div>

                            {/* Toolbar de Ações & Download */}
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => startEditScript(rot)}
                                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-[#111622] dark:hover:bg-[#1f2537] text-slate-800 dark:text-gray-300 text-xs font-medium rounded-lg border border-slate-300 dark:border-gray-700 transition"
                              >
                                ✏️ Editar
                              </button>

                              {/* Dropdown de Exportação */}
                              <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#111622] p-1 rounded-lg border border-slate-300 dark:border-gray-700">
                                <span className="text-[10px] text-slate-600 dark:text-gray-400 px-1 font-bold">Exportar:</span>
                                <button
                                  onClick={() => handleDownloadExport(rot.id, "txt")}
                                  className="px-2 py-1 text-[11px] font-mono bg-white hover:bg-slate-200 dark:bg-[#1c2234] dark:hover:bg-[#273049] text-slate-800 dark:text-gray-200 font-bold rounded transition shadow-xs"
                                  title="Baixar em texto limpo para teleprompter"
                                >
                                  .TXT
                                </button>
                                <button
                                  onClick={() => handleDownloadExport(rot.id, "md")}
                                  className="px-2 py-1 text-[11px] font-mono bg-white hover:bg-slate-200 dark:bg-[#1c2234] dark:hover:bg-[#273049] text-slate-800 dark:text-gray-200 font-bold rounded transition shadow-xs"
                                  title="Baixar em Markdown para Notion/Obsidian"
                                >
                                  .MD
                                </button>
                                <button
                                  onClick={() => handleDownloadExport(rot.id, "docx")}
                                  className="px-2 py-1 text-[11px] font-mono bg-white hover:bg-slate-200 dark:bg-[#1c2234] dark:hover:bg-[#273049] text-slate-800 dark:text-gray-200 font-bold rounded transition shadow-xs"
                                  title="Baixar documento Word formatado"
                                >
                                  .DOCX
                                </button>
                              </div>

                              <button
                                onClick={() => handleDeleteScript(rot.id)}
                                className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20 transition cursor-pointer"
                                title="Excluir roteiro"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>

                          {/* Visualização da Aba Selecionada */}
                          {currentTab === "blocos" && (
                            <div className="bg-slate-50 dark:bg-[#111622] p-5 rounded-xl border border-slate-200 dark:border-gray-800 text-xs sm:text-sm text-slate-800 dark:text-gray-300 font-sans leading-relaxed whitespace-pre-line font-medium">
                              {rot.conteudo_blocos_markdown}
                            </div>
                          )}

                          {currentTab === "teleprompter" && (
                            <div className="space-y-3">
                              <div className="flex justify-between items-center">
                                <span className="text-[11px] text-slate-600 dark:text-gray-400 font-medium">
                                  Texto corrido em letras maiúsculas para leitura fluida no teleprompter:
                                </span>
                                <button
                                  onClick={() => copyTeleprompterToClipboard(rot.texto_teleprompter || "", rot.id)}
                                  className="px-3 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-[#1A1D29] dark:hover:bg-[#272c3d] text-xs font-bold text-amber-900 dark:text-[#E2B042] border border-amber-300 dark:border-[#E2B042]/30 rounded-lg transition cursor-pointer shadow-xs"
                                >
                                  {copiedTeleprompter === rot.id ? "✓ Copiado!" : "📋 Copiar Tudo"}
                                </button>
                              </div>
                              <div className="bg-slate-950 p-6 rounded-xl border border-slate-800 text-sm md:text-base font-mono font-bold text-amber-300 leading-loose whitespace-pre-line select-all max-h-96 overflow-y-auto shadow-inner">
                                {rot.texto_teleprompter || "Nenhum texto de teleprompter gerado."}
                              </div>
                            </div>
                          )}

                          {currentTab === "shorts" && (
                            <div className="bg-slate-50 dark:bg-[#111622] p-5 rounded-xl border border-slate-200 dark:border-gray-800 space-y-3">
                              <span className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-[#E2B042]">
                                Estratégia de Recorte para Shorts (Topo de Funil):
                              </span>
                              <p className="text-xs sm:text-sm text-slate-800 dark:text-gray-300 whitespace-pre-line leading-relaxed font-medium">
                                {rot.shorts_spin_off || "Nenhuma sugestão de shorts cadastrada."}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. MODAL DE CONFIGURAÇÃO DO DNA EDITORIAL */}
      {isDnaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#151926] border border-amber-300 dark:border-amber-500/30 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 md:p-8 space-y-6">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-gray-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xl">🧬</span>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    DNA Editorial do Criador
                  </h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-gray-400 mt-1">
                  Calibre a inteligência artificial para que todas as pautas e roteiros reflitam perfeitamente a identidade, nicho e tom deste programa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDnaModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDna} className="space-y-4">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-300">
                    Nome do Programa / Linha Editorial
                  </label>
                  <span className="text-[11px] text-amber-700 dark:text-[#E2B042] font-medium flex items-center gap-1">
                    <span>📺</span>
                    <span>Sincronizado com a sua Playlist oficial</span>
                  </span>
                </div>
                <input
                  type="text"
                  required
                  value={dnaForm.nome_programa}
                  onChange={(e) => setDnaForm({ ...dnaForm, nome_programa: e.target.value })}
                  placeholder="Nome do seu programa/playlist na Cosmo Alma TV"
                  className="w-full bg-slate-50 dark:bg-gray-900 border border-slate-300 dark:border-gray-700 rounded-lg px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 font-semibold"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-300">
                    Proposta Temática & Ponto de Vista (Nicho Central)
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-gray-400 italic">
                    Sobre o que é o seu canal e sob qual ponto de vista você olha o mundo?
                  </span>
                </div>

                {/* Chips de Lentes Temáticas para Escolha Rápida */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {LENTES_TEMATICAS.map((lente) => {
                    const isSelected = dnaForm.nicho.includes(lente.desc);
                    return (
                      <button
                        key={lente.id}
                        type="button"
                        onClick={() => toggleLenteTematica(lente.desc)}
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                          isSelected
                            ? "bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border-amber-400 dark:border-amber-600 shadow-xs font-bold"
                            : "bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-300 border-slate-200 dark:border-gray-700 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-slate-200/50"
                        }`}
                        title={`Clique para ${isSelected ? "remover" : "adicionar"} esta abordagem`}
                      >
                        {lente.label} {isSelected ? "✓" : "+"}
                      </button>
                    );
                  })}
                </div>

                <textarea
                  rows={3}
                  required
                  value={dnaForm.nicho}
                  onChange={(e) => setDnaForm({ ...dnaForm, nicho: e.target.value })}
                  placeholder="Descreva livremente sua proposta ou combine as lentes acima. Ex: Abordo o autoconhecimento e a espiritualidade prática sem dogmas, unindo saberes ancestrais a desafios modernos como ansiedade, relacionamentos e realização pessoal."
                  className="w-full bg-slate-50 dark:bg-gray-900 border border-slate-300 dark:border-gray-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 leading-relaxed"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-300">
                    Tom de Voz & Estilo do Apresentador
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-gray-400 italic">
                    Como você quer que o público se sinta ao ouvir você?
                  </span>
                </div>

                {/* Chips de Escolha Rápida dos Arquétipos */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {ESTILOS_TOM_DE_VOZ.map((estilo) => {
                    const isSelected = dnaForm.tom_de_voz.includes(estilo.desc);
                    return (
                      <button
                        key={estilo.id}
                        type="button"
                        onClick={() => toggleTomDeVozChip(estilo.desc)}
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                          isSelected
                            ? "bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border-amber-400 dark:border-amber-600 shadow-xs font-bold"
                            : "bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-300 border-slate-200 dark:border-gray-700 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-slate-200/50"
                        }`}
                        title={`Clique para ${isSelected ? "remover" : "adicionar"} este estilo`}
                      >
                        {estilo.label} {isSelected ? "✓" : "+"}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  value={dnaForm.tom_de_voz}
                  onChange={(e) => setDnaForm({ ...dnaForm, tom_de_voz: e.target.value })}
                  placeholder="Clique nos estilos acima ou digite com suas palavras..."
                  className="w-full bg-slate-50 dark:bg-gray-900 border border-slate-300 dark:border-gray-700 rounded-lg px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-300">
                  Pilares de Conteúdo <span className="font-normal text-slate-500 dark:text-gray-400">(1 por linha • 3 a 5 temas mestres)</span>
                </label>

                {/* Caixa Didática Explicativa para o Criador */}
                <div className="p-3 bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-lg text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-300 font-bold">
                    <span>🏛️</span>
                    <span>O que é um Pilar de Conteúdo?</span>
                  </div>
                  <p className="text-slate-700 dark:text-gray-300 text-[11px] leading-relaxed">
                    São as <strong>3 a 5 colunas mestras</strong> que sustentam o seu programa (pense nos pés de uma mesa). Eles eliminam o bloqueio criativo — você nunca precisa inventar assuntos do zero — e treinam o algoritmo do YouTube a entregar seus vídeos para a audiência certa.
                  </p>
                  <p className="text-slate-600 dark:text-gray-400 text-[10px] italic">
                    💡 Exemplo de Programa: 1. Previsões e Trânsitos • 2. Relacionamentos e Afetos • 3. Autoconhecimento e Sombra • 4. Rituais e Práticas Cotidianas
                  </p>
                </div>

                <textarea
                  rows={4}
                  value={dnaForm.pilaresText}
                  onChange={(e) => setDnaForm({ ...dnaForm, pilaresText: e.target.value })}
                  placeholder={"Ex:\nPrevisões astrológicas semanais\nTransições planetárias e impacto emocional\nArquétipos dos signos e relacionamentos\nRituais e limpezas energéticas cotidianas"}
                  className="w-full bg-slate-50 dark:bg-gray-900 border border-slate-300 dark:border-gray-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-300 mb-1.5">
                    Público-Alvo & Dores
                  </label>
                  <textarea
                    rows={3}
                    value={dnaForm.publico_alvo}
                    onChange={(e) => setDnaForm({ ...dnaForm, publico_alvo: e.target.value })}
                    placeholder="Ex: Pessoas de 25-55 anos buscando autoconhecimento, clareza em momentos de ansiedade e transição profissional..."
                    className="w-full bg-slate-50 dark:bg-gray-900 border border-slate-300 dark:border-gray-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 mb-1.5">
                    Linhas Vermelhas <span className="font-normal text-slate-500 dark:text-gray-400">(O que evitar)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={dnaForm.linhas_vermelhas}
                    onChange={(e) => setDnaForm({ ...dnaForm, linhas_vermelhas: e.target.value })}
                    placeholder="Ex: Nada de apelos apocalípticos, promessas infundadas de cura, jargões excessivamente esotéricos ou tom agressivo..."
                    className="w-full bg-slate-50 dark:bg-gray-900 border border-slate-300 dark:border-gray-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setIsDnaModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingDna}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#E2B042] to-[#c79832] text-black font-bold text-xs uppercase tracking-wider hover:brightness-110 cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {savingDna ? "Salvando..." : "Salvar DNA Editorial"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
