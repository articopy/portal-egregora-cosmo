"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { fetchCurrentUser } from "@/lib/client-auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PortalSidebar } from "@/components/PortalSidebar";
import { HookLabModal, HookScoreBadge } from "@/components/pautas/HookLabModal";
import { OutlierDraftForSlot, OutlierRadarDrawer } from "@/components/pautas/OutlierRadarDrawer";

interface CreatorSummary {
  id: string;
  nome_comercial: string;
  nome_completo: string;
  email: string;
  telefone?: string | null;
  status: string;
  youtube_id?: string | null;
  catalog_count: number;
  catalog_longs_count: number;
  last_synced_at?: string | null;
}

interface PautaV2Admin {
  id: string;
  cycle_id: string;
  condomino_id: string;
  formato: "long_4_month" | "short_12_month";
  semana: number;
  titulo: string;
  titulos_alternativos: Array<{ tipo: string; titulo: string }>;
  sinopse: string;
  gancho_inicial?: string | null;
  justificativa_viral?: string | null;
  referenced_youtube_video_id?: string | null;
  referenced_video_title?: string | null;
  similarity_score: number;
  status: string;
  copilot_feedback?: any;
  roteiro_markdown?: string | null;
  demanda_edicao_id?: string | null;
  demanda_edicao_status?: string | null;
  editor_nome?: string | null;
}

interface CycleAdmin {
  id: string;
  condomino_id: string;
  nome_comercial: string;
  competencia: string;
  status: string;
  created_by?: string;
  approved_by?: string;
  pautas: PautaV2Admin[];
  stats: {
    total: number;
    longs: number;
    shorts: number;
    ai_draft: number;
    production_review: number;
    approved: number;
    recorded: number;
  };
}

interface MonthlyOverviewItem {
  competencia: string;
  cycles_count: number;
  published_count: number;
  total_pautas: number;
}

type KanbanStatus = "ai_draft" | "production_review" | "approved" | "recorded";

const KANBAN_COLUMNS: Array<{
  id: KanbanStatus;
  title: string;
  icon: string;
  subtitle: string;
  accentBorder: string;
  badgeClass: string;
}> = [
  {
    id: "ai_draft",
    title: "Rascunho IA",
    icon: "🤖",
    subtitle: "Gerado pelas Skills • invisível ao criador",
    accentBorder: "border-slate-600/60",
    badgeClass: "bg-slate-700/60 text-slate-200",
  },
  {
    id: "production_review",
    title: "Revisão Produção",
    icon: "🔍",
    subtitle: "Atenção anti-duplicidade ou pitch autoral",
    accentBorder: "border-[#E2B042]/60",
    badgeClass: "bg-[#E2B042]/20 text-[#E2B042]",
  },
  {
    id: "approved",
    title: "Liberada p/ Criador",
    icon: "✅",
    subtitle: "Pronta para roteiro e gravação",
    accentBorder: "border-[#38A169]/60",
    badgeClass: "bg-[#38A169]/20 text-[#38A169]",
  },
  {
    id: "recorded",
    title: "Gravada / Edição",
    icon: "🎬",
    subtitle: "Conectada à esteira /gestao-editores",
    accentBorder: "border-purple-500/60",
    badgeClass: "bg-purple-500/20 text-purple-300",
  },
];

const KANBAN_ORDER: KanbanStatus[] = ["ai_draft", "production_review", "approved", "recorded"];
const MONTH_NAMES_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MONTH_NAMES_FULL = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function getCurrentCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function buildMonthRibbon(centerComp: string): string[] {
  const [yStr, mStr] = centerComp.split("-");
  const baseDate = new Date(parseInt(yStr || "2026", 10), parseInt(mStr || "1", 10) - 1, 1);
  const months: string[] = [];
  for (let offset = -1; offset <= 4; offset++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + offset, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

function formatMonthLabel(comp: string, full = false): string {
  const [y, m] = comp.split("-");
  const idx = parseInt(m || "1", 10) - 1;
  const arr = full ? MONTH_NAMES_FULL : MONTH_NAMES_SHORT;
  return `${arr[idx] || m}/${full ? y : y?.slice(-2)}`;
}

function formatEdicaoStatusLabel(status?: string | null): string {
  switch (status) {
    case "BRUTOS_DISPONIVEIS":
      return "Brutos Disponíveis";
    case "EM_EDICAO":
      return "Em Edição";
    case "AJUSTES_REVISAO":
      return "Ajustes / Revisão";
    case "PRONTO_PUBLICACAO":
      return "Pronto p/ Publicar";
    case "PUBLICADO":
      return "Publicado no YT";
    default:
      return status || "Aguardando Brutos";
  }
}

function getSimilarityIndicator(score: number, closestMatchTitle?: string | null) {
  const pct = Math.round((score || 0) * 100);
  const originality = Math.max(0, 100 - pct);
  const isHighRisk = (score || 0) >= 0.75;
  const isModerate = !isHighRisk && (score || 0) >= 0.55;

  const tooltip = closestMatchTitle
    ? `Anti-Duplicidade: ${pct}% similar a "${closestMatchTitle}" (${originality}% inédito). Trava de bloqueio: ≥ 75%.`
    : `Anti-Duplicidade: ${pct}% de similaridade com o catálogo (${originality}% inédito). Verde < 75% = tema inédito.`;

  if (isHighRisk) {
    return {
      label: `🔴 Repetição (${pct}%)`,
      shortLabel: `🔴 ${pct}% sim.`,
      badgeClass: "bg-[#E53E3E]/20 text-red-300 border border-[#E53E3E]/40",
      tooltip,
      isHighRisk: true,
    };
  }
  if (isModerate) {
    return {
      label: `🟡 Atenção (${pct}% sim.)`,
      shortLabel: `🟡 ${originality}% inéd.`,
      badgeClass: "bg-[#E2B042]/20 text-[#E2B042] border border-[#E2B042]/40",
      tooltip,
      isHighRisk: false,
    };
  }
  return {
    label: `🟢 Inédito (${originality}%)`,
    shortLabel: `🟢 ${originality}% inéd.`,
    badgeClass: "bg-[#38A169]/20 text-[#38A169] border border-[#38A169]/40",
    tooltip,
    isHighRisk: false,
  };
}

export default function GestaoPautasPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"ciclos" | "agentes" | "telemetria">("ciclos");
  const [viewMode, setViewMode] = useState<"calendario" | "kanban" | "lista">("calendario");
  const [competencia, setCompetencia] = useState<string>(getCurrentCompetencia());

  const [creators, setCreators] = useState<CreatorSummary[]>([]);
  const [cycles, setCycles] = useState<CycleAdmin[]>([]);
  const [monthlyOverview, setMonthlyOverview] = useState<MonthlyOverviewItem[]>([]);
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>("");
  const [filterMode, setFilterMode] = useState<"all" | "long" | "short" | "review">("all");
  const [weekFilter, setWeekFilter] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [busyCreatorId, setBusyCreatorId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string>("");
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Drag-and-drop Kanban state
  const [draggedPautaId, setDraggedPautaId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<KanbanStatus | null>(null);
  const [movingPautaId, setMovingPautaId] = useState<string | null>(null);

  // Edição inline de pauta
  const [editingPauta, setEditingPauta] = useState<PautaV2Admin | null>(null);
  const [editingCompetencia, setEditingCompetencia] = useState<string>(getCurrentCompetencia());
  const [savingEdit, setSavingEdit] = useState(false);
  const [hookLabPauta, setHookLabPauta] = useState<PautaV2Admin | null>(null);

  // Modal de criação manual em slot do Calendário
  const [slotModal, setSlotModal] = useState<{
    formato: "long_4_month" | "short_12_month";
    semana: number;
  } | null>(null);
  const [slotTitulo, setSlotTitulo] = useState("");
  const [slotSinopse, setSlotSinopse] = useState("");
  const [slotGancho, setSlotGancho] = useState("");
  const [slotRefVideo, setSlotRefVideo] = useState("");
  const [slotStatus, setSlotStatus] = useState<"ai_draft" | "approved">("approved");
  const [slotOutlierMeta, setSlotOutlierMeta] = useState<{ url: string; multiple: number } | null>(null);
  const [creatingSlot, setCreatingSlot] = useState(false);
  const [outlierRadarOpen, setOutlierRadarOpen] = useState(false);

  // Modal de Notificação (E-mail + WhatsApp)
  const [notifyModal, setNotifyModal] = useState<{
    cycleId: string;
    creatorName: string;
    creatorEmail: string;
    creatorPhone: string | null;
    approvedCount: number;
    whatsappText: string;
    whatsappUrl: string;
  } | null>(null);
  const [loadingNotifyModal, setLoadingNotifyModal] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [testEmailAddress, setTestEmailAddress] = useState("");
  const [notifyFeedback, setNotifyFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Telemetria agent_runs
  const [runsSummary, setRunsSummary] = useState<any>(null);
  const [runsList, setRunsList] = useState<any[]>([]);

  // Central de Agentes & OAuth (Bloco 6.3 + Skill 5)
  const [ytOAuth, setYtOAuth] = useState<{
    configured: boolean;
    redirectUri: string;
    connected: boolean;
    channelId: string | null;
    channelTitle: string | null;
    connectedBy: string | null;
    updatedAt: string | null;
    syncedVideosCount: number;
    lastAnalyticsSyncedAt: string | null;
  } | null>(null);
  const [syncingYtAnalytics, setSyncingYtAnalytics] = useState(false);
  const [disconnectingYt, setDisconnectingYt] = useState(false);

  const [execSnapshot, setExecSnapshot] = useState<any>(null);
  const [execBriefings, setExecBriefings] = useState<any[]>([]);
  const [selectedBriefingId, setSelectedBriefingId] = useState<string>("");
  const [generatingBriefing, setGeneratingBriefing] = useState(false);
  const [sendingBriefing, setSendingBriefing] = useState(false);
  const [briefingTestEmail, setBriefingTestEmail] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 6000);
  };

  useEffect(() => {
    (async () => {
      const user = await fetchCurrentUser();
      if (!user || (user.role !== "admin" && user.role !== "producao")) {
        router.replace("/login");
        return;
      }
      setAdminEmail(user.email || "");
      setTestEmailAddress(user.email || "");
      setAuthorized(true);
    })();
  }, [router]);

  const loadCycles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/pautas-v2/cycles?competencia=${encodeURIComponent(competencia)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao carregar ciclos.");
      setCreators(data.creators || []);
      setCycles(data.cycles || []);
      setMonthlyOverview(data.monthlyOverview || []);
      if (!selectedCreatorId && data.creators?.length > 0) {
        setSelectedCreatorId(data.creators[0].id);
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, [competencia, selectedCreatorId]);

  const loadTelemetry = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/pautas-v2/agent-runs?limit=50`);
      const data = await res.json();
      if (res.ok) {
        setRunsSummary(data.summary);
        setRunsList(data.runs || []);
      }
    } catch {
      // silent
    }
  }, []);

  const loadAgentsHub = useCallback(async () => {
    try {
      const [oauthRes, briefRes] = await Promise.all([
        fetch("/api/admin/youtube/oauth/status"),
        fetch(`/api/admin/agents/diretoria-briefing?competencia=${encodeURIComponent(competencia)}`),
      ]);
      if (oauthRes.ok) {
        const oauthData = await oauthRes.json();
        setYtOAuth(oauthData);
      }
      if (briefRes.ok) {
        const briefData = await briefRes.json();
        setExecSnapshot(briefData.snapshot || null);
        const list = briefData.briefings || [];
        setExecBriefings(list);
        if (list.length > 0) {
          setSelectedBriefingId((prev) =>
            prev && list.some((b: any) => b.id === prev) ? prev : list[0].id
          );
        }
      }
    } catch {
      // silent
    }
  }, [competencia]);

  useEffect(() => {
    if (!authorized) return;
    loadCycles();
    loadTelemetry();
    loadAgentsHub();
  }, [authorized, loadCycles, loadTelemetry, loadAgentsHub]);

  // Lê query params de retorno do OAuth 2.0 (?tab=agentes&yt_oauth=connected|error)
  useEffect(() => {
    if (!authorized || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const ytStatus = params.get("yt_oauth");
    const ytErr = params.get("yt_oauth_error");
    if (tabParam === "agentes" || ytStatus || ytErr) {
      setActiveTab("agentes");
      if (ytStatus === "connected") {
        showToast("🔗 Canal YouTube conectado via OAuth 2.0 com sucesso! Agora você pode sincronizar as métricas privadas.");
        loadAgentsHub();
      } else if (ytErr) {
        setErrorMsg(`YouTube OAuth: ${ytErr}`);
      }
      window.history.replaceState({}, "", "/gestao-pautas");
    }
  }, [authorized, loadAgentsHub]);

  const handleSyncYoutubeAnalytics = async () => {
    setSyncingYtAnalytics(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/youtube/oauth/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodDays: 90 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao sincronizar YouTube Analytics.");
      showToast(
        `📊 YouTube Analytics sincronizado (${data.periodDays}d): ${data.syncedVideos} vídeo(s) atualizados com retenção e watch time.`
      );
      await loadAgentsHub();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSyncingYtAnalytics(false);
    }
  };

  const handleDisconnectYoutube = async () => {
    if (!confirm("Desconectar o token OAuth 2.0 do YouTube Analytics?")) return;
    setDisconnectingYt(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/youtube/oauth/status", { method: "DELETE" });
      if (!res.ok) throw new Error("Falha ao desconectar.");
      showToast("🔌 YouTube Analytics desconectado.");
      await loadAgentsHub();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setDisconnectingYt(false);
    }
  };

  const handleGenerateBriefing = async () => {
    setGeneratingBriefing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/agents/diretoria-briefing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competencia }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao gerar Briefing Executivo.");
      showToast(`🧠 Briefing Executivo gerado com sucesso (${data.model})!`);
      await loadAgentsHub();
      if (data.id) setSelectedBriefingId(data.id);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setGeneratingBriefing(false);
    }
  };

  const handleSendBriefing = async (briefingId: string, isTest: boolean) => {
    setSendingBriefing(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/agents/diretoria-briefing/${briefingId}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isTest ? { testEmail: briefingTestEmail || adminEmail } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao enviar Briefing aos sócios.");
      showToast(
        `📧 Briefing enviado via SMTP para: ${(data.recipients || []).join(", ")}`
      );
      await loadAgentsHub();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSendingBriefing(false);
    }
  };

  const monthRibbon = useMemo(() => buildMonthRibbon(getCurrentCompetencia()), []);
  const overviewByMonth = useMemo(() => {
    const map = new Map<string, MonthlyOverviewItem>();
    for (const item of monthlyOverview) {
      map.set(item.competencia, item);
    }
    return map;
  }, [monthlyOverview]);

  const handleSyncCatalog = async (condominoId: string) => {
    setBusyCreatorId(condominoId);
    setBusyAction("sync");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/pautas-v2/sync-catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ condominoId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao sincronizar catálogo.");
      showToast(
        `🔄 Catálogo de ${data.nomeComercial} sincronizado: ${data.totalCatalogVideos} vídeos (${data.longVideosCount} longos, ${data.newlyEmbedded} novos embeddings).`
      );
      await loadCycles();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyCreatorId(null);
      setBusyAction("");
    }
  };

  const handleGenerateCycle = async (condominoId: string) => {
    setBusyCreatorId(condominoId);
    setBusyAction("generate");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/pautas-v2/generate-cycle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ condominoId, competencia }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao gerar ciclo mensal.");
      showToast(
        `🧠 Ciclo ${competencia} gerado: ${data.cycle.longCount} Longos + ${data.cycle.shortCount} Shorts (${data.cycle.flaggedForReviewCount} em atenção de similaridade).`
      );
      setSelectedCreatorId(condominoId);
      await loadCycles();
      await loadTelemetry();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyCreatorId(null);
      setBusyAction("");
    }
  };

  const handlePublishCycle = async (cycleId: string, nomeComercial: string) => {
    if (
      !window.confirm(
        `Publicar o ciclo ${formatMonthLabel(competencia, true)} de "${nomeComercial}" para o painel do criador e enviar o e-mail completo com a grade?`
      )
    ) {
      return;
    }
    setBusyCreatorId(cycleId);
    setBusyAction("publish");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/pautas-v2/cycles/${cycleId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifyCreator: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao publicar ciclo.");

      if (data.emailSent) {
        showToast(
          `🚀 Ciclo publicado (${data.totalApproved} pautas) e e-mail enviado com sucesso para ${data.creatorEmail}!`
        );
      } else {
        setErrorMsg(
          `Ciclo publicado (${data.totalApproved} pautas), mas o e-mail falhou: ${data.emailError || "verifique SMTP"}`
        );
      }

      // Abre o modal de notificação já com a mensagem do WhatsApp pronta para disparar também!
      setNotifyFeedback(
        data.emailSent
          ? { type: "ok", text: `✅ E-mail enviado para ${data.creatorEmail} (ID: ${data.messageId || "ok"}). Agora você pode enviar também no WhatsApp abaixo:` }
          : { type: "err", text: `⚠️ Falha no envio do e-mail: ${data.emailError || "verifique o cadastro"}` }
      );
      setNotifyModal({
        cycleId,
        creatorName: nomeComercial,
        creatorEmail: data.creatorEmail || "",
        creatorPhone: data.creatorPhone || null,
        approvedCount: data.totalApproved || 0,
        whatsappText: data.whatsappText || "",
        whatsappUrl: data.whatsappUrl || "",
      });

      await loadCycles();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyCreatorId(null);
      setBusyAction("");
    }
  };

  const openNotifyModal = async (cycleId: string) => {
    setLoadingNotifyModal(true);
    setNotifyFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/pautas-v2/cycles/${cycleId}/notify`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao preparar notificação.");
      setNotifyModal({
        cycleId,
        creatorName: data.creatorName,
        creatorEmail: data.creatorEmail || "",
        creatorPhone: data.creatorPhone || null,
        approvedCount: data.approvedCount || 0,
        whatsappText: data.whatsappText || "",
        whatsappUrl: data.whatsappUrl || "",
      });
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoadingNotifyModal(false);
    }
  };

  const handleSendCycleEmail = async (useTestRecipient = false) => {
    if (!notifyModal) return;
    setSendingEmail(true);
    setNotifyFeedback(null);
    try {
      const res = await fetch(`/api/admin/pautas-v2/cycles/${notifyModal.cycleId}/notify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          useTestRecipient && testEmailAddress ? { testRecipientEmail: testEmailAddress } : {}
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao enviar e-mail.");
      setNotifyFeedback({
        type: "ok",
        text: `✅ E-mail enviado com sucesso para ${data.recipient} (${data.pautasCount} pautas • ID: ${data.messageId || "ok"}).`,
      });
    } catch (err: any) {
      setNotifyFeedback({ type: "err", text: `⚠️ ${err.message}` });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleCopyWhatsapp = async () => {
    if (!notifyModal?.whatsappText) return;
    try {
      await navigator.clipboard.writeText(notifyModal.whatsappText);
      setNotifyFeedback({ type: "ok", text: "📋 Mensagem formatada para WhatsApp copiada!" });
    } catch {
      setNotifyFeedback({ type: "err", text: "Não foi possível copiar automaticamente — selecione o texto abaixo." });
    }
  };

  const handleCreateManualSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotModal || !selectedCreatorId) return;
    setCreatingSlot(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/pautas-v2/create-slot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          condominoId: selectedCreatorId,
          competencia,
          formato: slotModal.formato,
          semana: slotModal.semana,
          titulo: slotTitulo,
          sinopse: slotSinopse,
          gancho_inicial: slotGancho,
          referenced_youtube_video_id: slotModal.formato === "short_12_month" ? slotRefVideo || null : null,
          status: slotStatus,
          outlier_source_url: slotOutlierMeta?.url || undefined,
          outlier_multiple: slotOutlierMeta?.multiple || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao adicionar pauta manual.");
      setSlotModal(null);
      setSlotTitulo("");
      setSlotSinopse("");
      setSlotGancho("");
      setSlotRefVideo("");
      setSlotOutlierMeta(null);
      showToast(
        `✅ Pauta adicionada na Semana ${slotModal.semana}! Similaridade calculada: ${Math.round(
          (data.similarityScore || 0) * 100
        )}%.`
      );
      await loadCycles();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setCreatingSlot(false);
    }
  };

  const handleMoveStatus = async (pautaId: string, targetStatus: string) => {
    setMovingPautaId(pautaId);
    setErrorMsg(null);

    const previousCycles = cycles;
    setCycles((prev) =>
      prev.map((c) => {
        const hasPauta = c.pautas.some((p) => p.id === pautaId);
        if (!hasPauta) return c;
        const nextPautas =
          targetStatus === "archived"
            ? c.pautas.filter((p) => p.id !== pautaId)
            : c.pautas.map((p) => (p.id === pautaId ? { ...p, status: targetStatus } : p));
        return {
          ...c,
          pautas: nextPautas,
          stats: {
            total: nextPautas.length,
            longs: nextPautas.filter((p) => p.formato === "long_4_month").length,
            shorts: nextPautas.filter((p) => p.formato === "short_12_month").length,
            ai_draft: nextPautas.filter((p) => p.status === "ai_draft").length,
            production_review: nextPautas.filter(
              (p) => p.status === "production_review" || p.status === "creator_review"
            ).length,
            approved: nextPautas.filter((p) => p.status === "approved").length,
            recorded: nextPautas.filter((p) => p.status === "recorded").length,
          },
        };
      })
    );

    try {
      const res = await fetch(`/api/admin/pautas-v2/${pautaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: targetStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao mover pauta.");
      const colLabel =
        KANBAN_COLUMNS.find((col) => col.id === targetStatus)?.title || targetStatus;
      showToast(
        targetStatus === "archived"
          ? "🗑️ Pauta arquivada."
          : `✅ Pauta movida para "${colLabel}".`
      );
    } catch (err: any) {
      setCycles(previousCycles);
      setErrorMsg(err.message);
    } finally {
      setMovingPautaId(null);
    }
  };

  useEffect(() => {
    if (editingPauta) {
      setEditingCompetencia(competencia);
    }
  }, [editingPauta?.id, competencia]);

  const handleSavePautaEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPauta) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/pautas-v2/${editingPauta.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo: editingPauta.titulo,
          sinopse: editingPauta.sinopse,
          gancho_inicial: editingPauta.gancho_inicial || "",
          semana: editingPauta.semana,
          status: editingPauta.status,
          competencia: editingCompetencia,
          referenced_youtube_video_id: editingPauta.referenced_youtube_video_id || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao salvar pauta.");
      setEditingPauta(null);
      showToast(
        data.movedToCompetencia
          ? `📦 Pauta movida para ${formatMonthLabel(data.movedToCompetencia, true)} e atualizada!`
          : "💾 Pauta atualizada!"
      );
      await loadCycles();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#111622] text-gray-300 flex items-center justify-center text-sm">
        Validando sessão administrativa...
      </div>
    );
  }

  const activeCycle = cycles.find((c) => c.condomino_id === selectedCreatorId) || null;
  const activeCreator = creators.find((c) => c.id === selectedCreatorId) || null;

  const filteredPautas = (activeCycle?.pautas || []).filter((p) => {
    if (weekFilter > 0 && p.semana !== weekFilter) return false;
    if (filterMode === "long") return p.formato === "long_4_month";
    if (filterMode === "short") return p.formato === "short_12_month";
    if (filterMode === "review")
      return p.status === "production_review" || p.status === "ai_draft" || p.status === "creator_review";
    return true;
  });

  const getColumnBucket = (status: string): KanbanStatus => {
    if (status === "approved") return "approved";
    if (status === "recorded") return "recorded";
    if (status === "production_review" || status === "creator_review") return "production_review";
    return "ai_draft";
  };

  const statusPill = (status: string) => {
    switch (status) {
      case "approved":
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#38A169]/20 text-[#38A169]">✅ Liberada</span>;
      case "recorded":
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-purple-500/20 text-purple-300">🎬 Gravada</span>;
      case "production_review":
      case "creator_review":
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#E2B042]/20 text-[#E2B042]">🔍 Revisão</span>;
      default:
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-700/60 text-slate-200">🤖 Rascunho IA</span>;
    }
  };

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col md:flex-row">
      <PortalSidebar
        activeKey={activeTab === "agentes" ? "agentes" : "gestao-pautas"}
        userRole="admin"
        userEmail={adminEmail}
        onNavigate={(key) => {
          if (key === "gestao-pautas") {
            setActiveTab("ciclos");
            return true;
          }
          if (key === "agentes") {
            setActiveTab("agentes");
            loadAgentsHub();
            return true;
          }
          return false;
        }}
      />

      <div className="flex-1 min-w-0 bg-surface md:h-screen md:overflow-y-auto">
      <main className="max-w-[1240px] mx-auto p-5 sm:p-6 lg:p-8 space-y-6">
        {/* Stitch Page Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold text-on-surface tracking-tight">
              {activeTab === "agentes"
                ? "Central de IA e Briefing Executivo dos Sócios"
                : "Gestão de Pautas"}
            </h1>
            <p className="text-sm text-on-surface-variant">
              {activeTab === "agentes"
                ? "Briefing Executivo (Skill 5), YouTube Analytics OAuth 2.0 e mapa dos 6 Agentes IA."
                : "Calendário editorial mensal (4 Vídeos Longos + 12 Shorts) com verificação antiduplicidade."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => router.push("/gestao-editores")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface-card text-on-surface border border-outline-variant text-xs font-medium hover:bg-surface-low transition-colors duration-150 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">movie_edit</span>
              <span>Esteira de Editores</span>
            </button>
            {activeTab === "ciclos" && selectedCreatorId && (
              <button
                type="button"
                disabled={busyCreatorId === selectedCreatorId}
                onClick={() => handleGenerateCycle(selectedCreatorId)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cta hover:bg-cta-hover text-on-cta text-xs font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-50 shadow-2xs"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">auto_awesome</span>
                <span>
                  {busyCreatorId === selectedCreatorId && busyAction === "generate"
                    ? "Gerando 4+12..."
                    : "Gerar Grade 4+12 com IA"}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Stitch View Tabs + Compact Month Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Modos de gestão de pautas"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "ciclos"}
              onClick={() => setActiveTab("ciclos")}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                activeTab === "ciclos"
                  ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Calendário &amp; Grade
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "agentes"}
              onClick={() => {
                setActiveTab("agentes");
                loadAgentsHub();
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                activeTab === "agentes"
                  ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Central de IA &amp; Briefing
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "telemetria"}
              onClick={() => {
                setActiveTab("telemetria");
                loadTelemetry();
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                activeTab === "telemetria"
                  ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Telemetria IA
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 bg-surface-card border border-outline-variant rounded-lg p-1">
              {monthRibbon.slice(0, 4).map((mComp) => {
                const isActive = mComp === competencia;
                return (
                  <button
                    key={mComp}
                    type="button"
                    onClick={() => setCompetencia(mComp)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors duration-150 cursor-pointer ${
                      isActive
                        ? "bg-primary text-on-primary font-semibold"
                        : "text-on-surface-variant hover:bg-surface-low"
                    }`}
                  >
                    {formatMonthLabel(mComp)}
                  </button>
                );
              })}
            </div>
            <input
              type="month"
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
              className="bg-surface-card border border-outline-variant text-on-surface text-xs rounded-lg px-2.5 py-1.5"
            />
          </div>
        </div>
        {toast && (
          <div className="bg-[#38A169]/20 border border-[#38A169]/50 text-emerald-200 px-4 py-3 rounded-xl text-xs font-semibold">
            {toast}
          </div>
        )}
        {errorMsg && (
          <div className="bg-[#E53E3E]/20 border border-[#E53E3E]/50 text-red-200 px-4 py-3 rounded-xl text-xs">
            ⚠️ {errorMsg}
          </div>
        )}

        {activeTab === "ciclos" ? (
          <>
            {/* Faixa Interativa de Competências (Calendário de Meses: Gerados vs. A Gerar) */}
            <section className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#E2B042]">📆 Calendário Editorial — Competências</span>
                  <span className="text-[11px] text-gray-400">
                    Selecione um mês para planejar novas pautas ou acompanhar as já geradas
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                  <span className="px-2 py-0.5 rounded-full bg-[#38A169]/15 text-[#38A169] border border-[#38A169]/30">
                    🟢 Inédito (&lt; 75% similaridade)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/30">
                    🟡 Atenção (55–74% sim.)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E53E3E]/15 text-red-300 border border-[#E53E3E]/30">
                    🔴 Risco Repetição (≥ 75% sim.)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {monthRibbon.map((mComp) => {
                  const info = overviewByMonth.get(mComp);
                  const isActive = mComp === competencia;
                  const totalCreators = creators.length || 8;
                  const cyclesCount = Number(info?.cycles_count || 0);
                  const publishedCount = Number(info?.published_count || 0);
                  const totalPautas = Number(info?.total_pautas || 0);
                  const hasGenerated = cyclesCount > 0;

                  return (
                    <button
                      key={mComp}
                      onClick={() => setCompetencia(mComp)}
                      className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        isActive
                          ? "bg-[#111622] border-[#E2B042] ring-1 ring-[#E2B042]/40"
                          : hasGenerated
                          ? "bg-[#111622]/70 border-emerald-500/30 hover:border-[#E2B042]/50"
                          : "bg-[#111622]/40 border-dashed border-gray-700 hover:border-gray-500"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`text-xs font-bold ${isActive ? "text-[#E2B042]" : "text-white"}`}>
                          {formatMonthLabel(mComp)}
                        </span>
                        {hasGenerated ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[#38A169]/20 text-[#38A169] font-bold">
                            {cyclesCount}/{totalCreators}
                          </span>
                        ) : (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-gray-800 text-gray-400">
                            A GERAR
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 text-[10px] text-gray-400">
                        {hasGenerated ? (
                          <>
                            <span className="text-gray-200 font-semibold">{totalPautas} pautas</span>
                            {publishedCount > 0 && (
                              <span className="text-[#38A169]"> • {publishedCount} pub.</span>
                            )}
                          </>
                        ) : (
                          <span>Nenhum ciclo gerado</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Coluna Esquerda: Criadores (1 por requisição) */}
              <div className="xl:col-span-3 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    Criadores ({creators.length})
                  </h2>
                  <button
                    onClick={loadCycles}
                    className="text-[11px] text-[#E2B042] hover:underline cursor-pointer"
                  >
                    Atualizar
                  </button>
                </div>

                {loading ? (
                  <div className="bg-[#1A1D29] border border-gray-800 rounded-xl p-6 text-center text-xs text-gray-400">
                    Carregando criadores...
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[calc(100vh-260px)] overflow-y-auto pr-1">
                    {creators.map((creator) => {
                      const cCycle = cycles.find((c) => c.condomino_id === creator.id);
                      const isSelected = creator.id === selectedCreatorId;
                      const isBusy = busyCreatorId === creator.id;
                      const progressPct = cCycle ? Math.min(100, Math.round((cCycle.stats.total / 16) * 100)) : 0;

                      return (
                        <div
                          key={creator.id}
                          onClick={() => setSelectedCreatorId(creator.id)}
                          className={`rounded-xl p-3.5 border transition-all cursor-pointer space-y-2.5 ${
                            isSelected
                              ? "bg-[#1A1D29] border-[#E2B042] shadow-lg shadow-[#E2B042]/10"
                              : "bg-[#1A1D29]/60 border-gray-800 hover:border-gray-700"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-white truncate">{creator.nome_comercial}</div>
                              <div className="text-[10px] text-gray-400 truncate">{creator.email}</div>
                              <div className="text-[10px] text-gray-500 mt-0.5">
                                Catálogo: <strong className="text-gray-300">{creator.catalog_count}</strong> ({creator.catalog_longs_count} longos)
                              </div>
                            </div>
                            {cCycle ? (
                              <span
                                className={`px-2 py-0.5 text-[9px] font-bold rounded-full border shrink-0 ${
                                  cCycle.status === "published_to_creator"
                                    ? "bg-[#38A169]/20 text-[#38A169] border-[#38A169]/40"
                                    : "bg-[#E2B042]/20 text-[#E2B042] border-[#E2B042]/40"
                                }`}
                              >
                                {cCycle.status === "published_to_creator" ? "PUBLICADO" : "EM REVISÃO"}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-[9px] rounded-full bg-gray-800 text-gray-400 shrink-0">
                                A GERAR
                              </span>
                            )}
                          </div>

                          {/* Barra de preenchimento 0/16 -> 16/16 */}
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] text-gray-400">
                              <span>Grade {formatMonthLabel(competencia)}</span>
                              <span className={cCycle ? "text-[#E2B042] font-bold" : "text-gray-500"}>
                                {cCycle ? `${cCycle.stats.total}/16 (${cCycle.stats.longs}L+${cCycle.stats.shorts}S)` : "0/16"}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-[#111622] rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all ${
                                  cCycle?.status === "published_to_creator"
                                    ? "bg-[#38A169]"
                                    : "bg-[#E2B042]"
                                }`}
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              disabled={Boolean(busyCreatorId)}
                              onClick={() => handleSyncCatalog(creator.id)}
                              className="flex-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#111622] border border-gray-700 hover:border-[#E2B042] text-gray-200 cursor-pointer disabled:opacity-50"
                            >
                              {isBusy && busyAction === "sync" ? "⏳ Sync..." : "🔄 Sync YT"}
                            </button>
                            <button
                              disabled={Boolean(busyCreatorId)}
                              onClick={() => handleGenerateCycle(creator.id)}
                              className="flex-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                            >
                              {isBusy && busyAction === "generate" ? "⏳ IA..." : "🧠 Gerar 4+12"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Coluna Direita: Workspace Calendário / Kanban / Lista */}
              <div className="xl:col-span-9 space-y-4">
                {activeCreator && (
                  <div className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-bold text-[#E2B042]">
                        {activeCreator.nome_comercial} — {formatMonthLabel(competencia, true)}
                      </h2>
                      <p className="text-xs text-gray-400">
                        {activeCycle
                          ? `${activeCycle.stats.longs}/4 Longos • ${activeCycle.stats.shorts}/12 Shorts • ${activeCycle.stats.approved} liberadas • ${activeCycle.stats.recorded} gravadas`
                          : "Grade ainda não gerada para este mês — use os slots abaixo ou clique em '🧠 Gerar 4+12'."}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOutlierRadarOpen(true)}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-[#E2B042]/15 border border-[#E2B042]/45 hover:bg-[#E2B042]/25 text-[#E2B042] cursor-pointer"
                        title="Descobrir vídeos que furaram a bolha em canais de referência do nicho"
                      >
                        📡 Radar de Outliers
                      </button>
                      <button
                        onClick={() => router.push("/gestao-editores")}
                        className="px-3 py-2 rounded-lg text-xs font-semibold bg-[#111622] border border-gray-700 hover:border-purple-400 text-purple-200 cursor-pointer"
                      >
                        🎬 Esteira de Editores
                      </button>

                      {activeCycle && (
                        <>
                          <button
                            disabled={loadingNotifyModal}
                            onClick={() => openNotifyModal(activeCycle.id)}
                            className="px-3.5 py-2 rounded-lg text-xs font-bold bg-[#111622] border border-[#E2B042]/60 text-[#E2B042] hover:bg-[#E2B042] hover:text-[#111622] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {loadingNotifyModal ? "⏳ Preparando..." : "📨 Enviar E-mail & WhatsApp"}
                          </button>

                          <button
                            disabled={Boolean(busyCreatorId)}
                            onClick={() => handlePublishCycle(activeCycle.id, activeCreator.nome_comercial)}
                            className="px-4 py-2 rounded-lg text-xs font-bold bg-[#38A169] text-white hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
                          >
                            {busyCreatorId === activeCycle.id && busyAction === "publish"
                              ? "⏳ Publicando..."
                              : "🚀 Aprovar & Publicar"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Barra de Filtros + Alternador Calendário / Kanban / Lista */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex bg-[#1A1D29] border border-gray-800 rounded-lg p-1">
                      <button
                        onClick={() => setViewMode("calendario")}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                          viewMode === "calendario" ? "bg-[#E2B042] text-[#111622]" : "text-gray-300"
                        }`}
                      >
                        📅 Calendário Mensal
                      </button>
                      <button
                        onClick={() => setViewMode("kanban")}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                          viewMode === "kanban" ? "bg-[#E2B042] text-[#111622]" : "text-gray-300"
                        }`}
                      >
                        🗂️ Kanban
                      </button>
                      <button
                        onClick={() => setViewMode("lista")}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                          viewMode === "lista" ? "bg-[#E2B042] text-[#111622]" : "text-gray-300"
                        }`}
                      >
                        📋 Lista
                      </button>
                    </div>

                    {viewMode !== "calendario" && activeCycle && (
                      <>
                        {[
                          { id: "all", label: `Todas (${activeCycle.pautas.length})` },
                          { id: "long", label: `🎬 Longos (${activeCycle.stats.longs})` },
                          { id: "short", label: `⚡ Shorts (${activeCycle.stats.shorts})` },
                          {
                            id: "review",
                            label: `🔍 Pendentes (${activeCycle.stats.ai_draft + activeCycle.stats.production_review})`,
                          },
                        ].map((f) => (
                          <button
                            key={f.id}
                            onClick={() => setFilterMode(f.id as any)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                              filterMode === f.id
                                ? "bg-[#E2B042] text-[#111622] border-[#E2B042]"
                                : "bg-[#1A1D29] text-gray-300 border-gray-800 hover:border-gray-700"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}

                        <select
                          value={weekFilter}
                          onChange={(e) => setWeekFilter(Number(e.target.value))}
                          className="bg-[#1A1D29] border border-gray-800 text-gray-200 text-xs rounded-lg px-2.5 py-1.5"
                        >
                          <option value={0}>Todas Semanas</option>
                          <option value={1}>Semana 1</option>
                          <option value={2}>Semana 2</option>
                          <option value={3}>Semana 3</option>
                          <option value={4}>Semana 4</option>
                        </select>
                      </>
                    )}
                  </div>
                </div>

                {/* ========================================================= */}
                {/* VISÃO 1: CALENDÁRIO EDITORIAL MENSAL (4 SEMANAS × 4 SLOTS) */}
                {/* ========================================================= */}
                {viewMode === "calendario" && activeCreator && (
                  <div className="space-y-4">
                    {/* Banner explicativo quando ainda não há pautas geradas */}
                    {!activeCycle && (
                      <div className="bg-[#1A1D29] border border-dashed border-[#E2B042]/50 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-bold text-[#E2B042]">
                            🗓️ Grade de {formatMonthLabel(competencia, true)} ainda está em branco (0/16 slots preenchidos)
                          </div>
                          <p className="text-xs text-gray-400 mt-1">
                            Clique em <strong>🧠 Gerar 4+12 com IA</strong> para preencher automaticamente as 4 semanas abaixo, ou clique em qualquer slot tracejado para definir pautas manualmente.
                          </p>
                        </div>
                        <button
                          disabled={Boolean(busyCreatorId)}
                          onClick={() => handleGenerateCycle(activeCreator.id)}
                          className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                        >
                          {busyCreatorId === activeCreator.id && busyAction === "generate"
                            ? "⏳ Gerando Grade 4+12..."
                            : "🧠 Gerar Grade 4+12 com IA"}
                        </button>
                      </div>
                    )}

                    {/* Matriz das 4 Semanas */}
                    {[1, 2, 3, 4].map((week) => {
                      const weekLongs = (activeCycle?.pautas || []).filter(
                        (p) => p.formato === "long_4_month" && p.semana === week
                      );
                      const weekShorts = (activeCycle?.pautas || []).filter(
                        (p) => p.formato === "short_12_month" && p.semana === week
                      );
                      const missingLongs = Math.max(0, 1 - weekLongs.length);
                      const missingShorts = Math.max(0, 3 - weekShorts.length);

                      return (
                        <div
                          key={week}
                          className="bg-[#1A1D29] border border-gray-800 rounded-2xl overflow-hidden"
                        >
                          <div className="px-4 py-3 bg-[#111622] border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E2B042]/20 text-[#E2B042] border border-[#E2B042]/40">
                                SEMANA {week}
                              </span>
                              <span className="text-xs text-gray-300 font-semibold">
                                {formatMonthLabel(competencia, true)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              <span
                                className={
                                  weekLongs.length >= 1 ? "text-[#38A169] font-bold" : "text-gray-400"
                                }
                              >
                                🎬 Longos: {weekLongs.length}/1
                              </span>
                              <span className="text-gray-600">|</span>
                              <span
                                className={
                                  weekShorts.length >= 3 ? "text-[#38A169] font-bold" : "text-gray-400"
                                }
                              >
                                ⚡ Shorts: {weekShorts.length}/3
                              </span>
                            </div>
                          </div>

                          <div className="p-4 grid grid-cols-1 lg:grid-cols-4 gap-3">
                            {/* COLUNA 1: VÍDEO LONGO (DESTAQUE) */}
                            <div className="space-y-2">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#E2B042]">
                                🎬 Vídeo Longo Principal
                              </div>
                              {weekLongs.map((p) => {
                                const sim = getSimilarityIndicator(
                                  p.similarity_score,
                                  p.copilot_feedback?.closest_match?.title
                                );
                                return (
                                  <div
                                    key={p.id}
                                    onClick={() => setEditingPauta(p)}
                                    className={`rounded-xl bg-[#111622] border p-3 space-y-2 cursor-pointer hover:border-[#E2B042] transition-all ${
                                      sim.isHighRisk ? "border-[#E53E3E]/60" : "border-[#E2B042]/30"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 flex-wrap">
                                      {statusPill(p.status)}
                                      <span
                                        title={sim.tooltip}
                                        className={`px-1.5 py-0.5 text-[9px] font-bold rounded ${sim.badgeClass}`}
                                      >
                                        {sim.shortLabel}
                                      </span>
                                    </div>
                                    <div className="text-xs font-bold text-white leading-snug">
                                      {p.titulo}
                                    </div>
                                    <p className="text-[11px] text-gray-400 line-clamp-2">{p.sinopse}</p>
                                    {p.demanda_edicao_id && (
                                      <div className="text-[10px] text-purple-300 bg-purple-950/30 rounded px-2 py-0.5">
                                        🎞️ {formatEdicaoStatusLabel(p.demanda_edicao_status)}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}

                              {Array.from({ length: missingLongs }).map((_, idx) => (
                                <button
                                  key={`empty-long-${week}-${idx}`}
                                  onClick={() => {
                                    setSlotModal({ formato: "long_4_month", semana: week });
                                    setSlotTitulo("");
                                    setSlotSinopse("");
                                    setSlotGancho("");
                                  }}
                                  className="w-full min-h-[110px] rounded-xl border-2 border-dashed border-gray-700 hover:border-[#E2B042] bg-[#111622]/40 hover:bg-[#111622] p-3 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer"
                                >
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-400 font-bold">
                                    SLOT A DEFINIR
                                  </span>
                                  <span className="text-xs font-semibold text-gray-300">
                                    + Adicionar Vídeo Longo (S{week})
                                  </span>
                                </button>
                              ))}
                            </div>

                            {/* COLUNAS 2..4: 3 SHORTS INÉDITOS (SEG / QUA / SEX) */}
                            {[0, 1, 2].map((slotIdx) => {
                              const dayLabels = ["⚡ Short 1 (Seg)", "⚡ Short 2 (Qua)", "⚡ Short 3 (Sex)"];
                              const p = weekShorts[slotIdx];

                              return (
                                <div key={`short-col-${week}-${slotIdx}`} className="space-y-2">
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                                    {dayLabels[slotIdx]}
                                  </div>

                                  {p ? (
                                    (() => {
                                      const sim = getSimilarityIndicator(
                                        p.similarity_score,
                                        p.copilot_feedback?.closest_match?.title
                                      );
                                      return (
                                        <div
                                          onClick={() => setEditingPauta(p)}
                                          className={`rounded-xl bg-[#111622] border p-3 space-y-2 cursor-pointer hover:border-purple-400 transition-all ${
                                            sim.isHighRisk ? "border-[#E53E3E]/60" : "border-gray-800"
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-1 flex-wrap">
                                            {statusPill(p.status)}
                                            <span
                                              title={sim.tooltip}
                                              className={`px-1.5 py-0.5 text-[9px] font-bold rounded ${sim.badgeClass}`}
                                            >
                                              {sim.shortLabel}
                                            </span>
                                          </div>
                                          <div className="text-xs font-bold text-white leading-snug">
                                            {p.titulo}
                                          </div>
                                          {p.referenced_youtube_video_id && (
                                            <div className="text-[10px] text-purple-300 truncate">
                                              🔗 {p.referenced_video_title || p.referenced_youtube_video_id}
                                            </div>
                                          )}
                                          {p.demanda_edicao_id && (
                                            <div className="text-[10px] text-purple-200 bg-purple-950/40 rounded px-2 py-0.5">
                                              🎞️ {formatEdicaoStatusLabel(p.demanda_edicao_status)}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()
                                  ) : (
                                    <button
                                      onClick={() => {
                                        setSlotModal({ formato: "short_12_month", semana: week });
                                        setSlotTitulo("");
                                        setSlotSinopse("");
                                        setSlotGancho("");
                                      }}
                                      className="w-full min-h-[110px] rounded-xl border-2 border-dashed border-gray-800 hover:border-purple-400 bg-[#111622]/30 hover:bg-[#111622] p-3 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer"
                                    >
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-500 font-bold">
                                        A DEFINIR
                                      </span>
                                      <span className="text-[11px] font-semibold text-gray-400">
                                        + Short {slotIdx + 1} (S{week})
                                      </span>
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Extras se houver mais de 3 shorts ou >1 longo na semana (ex.: ideias autorais Via Rápida) */}
                          {(weekShorts.length > 3 || weekLongs.length > 1) && (
                            <div className="px-4 pb-3 flex flex-wrap gap-2">
                              {weekLongs.slice(1).map((p) => (
                                <button
                                  key={p.id}
                                  onClick={() => setEditingPauta(p)}
                                  className="px-2.5 py-1 rounded-lg bg-[#111622] border border-[#E2B042]/40 text-[11px] text-[#E2B042] cursor-pointer"
                                >
                                  + Longo Extra: {p.titulo}
                                </button>
                              ))}
                              {weekShorts.slice(3).map((p) => (
                                <button
                                  key={p.id}
                                  onClick={() => setEditingPauta(p)}
                                  className="px-2.5 py-1 rounded-lg bg-[#111622] border border-purple-500/40 text-[11px] text-purple-200 cursor-pointer"
                                >
                                  + Short Extra: {p.titulo}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ========================================================= */}
                {/* VISÃO 2: KANBAN (4 COLUNAS COM DRAG-AND-DROP)             */}
                {/* ========================================================= */}
                {viewMode === "kanban" && activeCycle && (
                  <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4 items-start">
                    {KANBAN_COLUMNS.map((col, colIdx) => {
                      const colItems = filteredPautas.filter(
                        (p) => getColumnBucket(p.status) === col.id
                      );
                      const isOver = dragOverColumn === col.id;
                      return (
                        <div
                          key={col.id}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverColumn !== col.id) setDragOverColumn(col.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverColumn === col.id) setDragOverColumn(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const pId = e.dataTransfer.getData("text/plain") || draggedPautaId;
                            setDragOverColumn(null);
                            setDraggedPautaId(null);
                            if (pId) {
                              const found = activeCycle.pautas.find((x) => x.id === pId);
                              if (found && getColumnBucket(found.status) !== col.id) {
                                handleMoveStatus(pId, col.id);
                              }
                            }
                          }}
                          className={`rounded-2xl bg-[#1A1D29]/80 border-t-4 border transition-all min-h-[380px] flex flex-col ${
                            col.accentBorder
                          } ${
                            isOver
                              ? "border-[#E2B042] ring-2 ring-[#E2B042]/40 bg-[#1A1D29]"
                              : "border-gray-800"
                          }`}
                        >
                          <div className="p-3.5 border-b border-gray-800/80">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 font-bold text-xs text-white">
                                <span>{col.icon}</span>
                                <span>{col.title}</span>
                              </div>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${col.badgeClass}`}
                              >
                                {colItems.length}
                              </span>
                            </div>
                            <p className="text-[10px] text-gray-400 mt-1">{col.subtitle}</p>
                          </div>

                          <div className="p-2.5 space-y-2.5 flex-1 max-h-[68vh] overflow-y-auto">
                            {colItems.length === 0 ? (
                              <div className="border border-dashed border-gray-800 rounded-xl p-6 text-center text-[11px] text-gray-500">
                                Arraste um card para cá
                              </div>
                            ) : (
                              colItems.map((p) => {
                                const sim = getSimilarityIndicator(
                                  p.similarity_score,
                                  p.copilot_feedback?.closest_match?.title
                                );
                                const prevCol = colIdx > 0 ? KANBAN_ORDER[colIdx - 1] : null;
                                const nextCol =
                                  colIdx < KANBAN_ORDER.length - 1 ? KANBAN_ORDER[colIdx + 1] : null;
                                const isMoving = movingPautaId === p.id;

                                return (
                                  <div
                                    key={p.id}
                                    draggable
                                    onDragStart={(e) => {
                                      setDraggedPautaId(p.id);
                                      e.dataTransfer.setData("text/plain", p.id);
                                      e.dataTransfer.effectAllowed = "move";
                                    }}
                                    onDragEnd={() => {
                                      setDraggedPautaId(null);
                                      setDragOverColumn(null);
                                    }}
                                    className={`rounded-xl bg-[#111622] border p-3 space-y-2 cursor-grab active:cursor-grabbing transition-all hover:border-[#E2B042]/50 ${
                                      sim.isHighRisk ? "border-[#E53E3E]/60" : "border-gray-800"
                                    } ${isMoving ? "opacity-60" : ""}`}
                                  >
                                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/30">
                                        {p.formato === "long_4_month" ? "🎬 LONGO" : "⚡ SHORT"} • S{p.semana}
                                      </span>
                                      <div className="flex items-center gap-1">
                                        <span
                                          title={sim.tooltip}
                                          className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${sim.badgeClass}`}
                                        >
                                          {sim.shortLabel}
                                        </span>
                                        {p.roteiro_markdown && (
                                          <span
                                            title="Roteiro já gerado"
                                            className="px-1.5 py-0.5 text-[10px] rounded bg-indigo-500/20 text-indigo-300"
                                          >
                                            📝
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <h3 className="text-xs font-bold text-white leading-snug">
                                      {p.titulo}
                                    </h3>
                                    <p className="text-[11px] text-gray-400 line-clamp-3 leading-relaxed">
                                      {p.sinopse}
                                    </p>

                                    {sim.isHighRisk && p.copilot_feedback?.closest_match?.title && (
                                      <div className="text-[10px] text-red-300 bg-[#E53E3E]/10 border border-[#E53E3E]/30 rounded px-2 py-1">
                                        ⚠️ Parecido com: &ldquo;{p.copilot_feedback.closest_match.title}&rdquo;
                                      </div>
                                    )}

                                    {p.referenced_youtube_video_id && (
                                      <div className="text-[10px] text-purple-300 bg-purple-950/30 border border-purple-500/20 rounded-lg px-2 py-1 truncate">
                                        🔗 {p.referenced_video_title || p.referenced_youtube_video_id}
                                      </div>
                                    )}

                                    {p.demanda_edicao_id && (
                                      <div
                                        onClick={() => router.push("/gestao-editores")}
                                        className="text-[10px] bg-purple-500/15 border border-purple-500/30 text-purple-200 rounded-lg px-2 py-1 flex items-center justify-between gap-1 cursor-pointer hover:bg-purple-500/25"
                                      >
                                        <span className="truncate">
                                          🎞️ <strong>{formatEdicaoStatusLabel(p.demanda_edicao_status)}</strong>
                                          {p.editor_nome ? ` • ${p.editor_nome}` : ""}
                                        </span>
                                        <span>↗</span>
                                      </div>
                                    )}

                                    <div className="pt-2 border-t border-gray-800/80 flex items-center justify-between gap-1">
                                      <div className="flex items-center gap-1">
                                        {prevCol && (
                                          <button
                                            title={`Mover para ${KANBAN_COLUMNS[colIdx - 1].title}`}
                                            disabled={isMoving}
                                            onClick={() => handleMoveStatus(p.id, prevCol)}
                                            className="px-2 py-1 rounded text-[10px] font-bold bg-[#1A1D29] text-gray-300 hover:text-white border border-gray-700 cursor-pointer"
                                          >
                                            ←
                                          </button>
                                        )}
                                        {nextCol && (
                                          <button
                                            title={`Avançar para ${KANBAN_COLUMNS[colIdx + 1].title}`}
                                            disabled={isMoving}
                                            onClick={() => handleMoveStatus(p.id, nextCol)}
                                            className="px-2 py-1 rounded text-[10px] font-bold bg-[#38A169]/20 text-[#38A169] hover:bg-[#38A169] hover:text-white border border-[#38A169]/30 cursor-pointer"
                                          >
                                            →
                                          </button>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-1">
                                        <button
                                          onClick={() => setEditingPauta(p)}
                                          className="px-2 py-1 rounded text-[10px] font-semibold bg-[#1A1D29] text-gray-200 hover:border-[#E2B042] border border-gray-700 cursor-pointer"
                                        >
                                          ✏️
                                        </button>
                                        <button
                                          title="Arquivar pauta"
                                          onClick={() => handleMoveStatus(p.id, "archived")}
                                          className="px-1.5 py-1 rounded text-[10px] text-red-400 hover:bg-red-950/50 cursor-pointer"
                                        >
                                          ✕
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ========================================================= */}
                {/* VISÃO 3: LISTA DETALHADA                                  */}
                {/* ========================================================= */}
                {viewMode === "lista" && activeCycle && (
                  <div className="space-y-3">
                    {filteredPautas.map((p) => {
                      const sim = getSimilarityIndicator(
                        p.similarity_score,
                        p.copilot_feedback?.closest_match?.title
                      );
                      return (
                        <div
                          key={p.id}
                          className={`bg-[#1A1D29] border rounded-xl p-4 space-y-2.5 ${
                            sim.isHighRisk ? "border-[#E53E3E]/60" : "border-gray-800"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#111622] text-[#E2B042] border border-[#E2B042]/30">
                                {p.formato === "long_4_month" ? "🎬 LONGO" : "⚡ SHORT"} • S{p.semana}
                              </span>
                              <span
                                title={sim.tooltip}
                                className={`px-2 py-0.5 text-[10px] font-bold rounded ${sim.badgeClass}`}
                              >
                                {sim.label}
                              </span>
                              {statusPill(p.status)}
                              {p.demanda_edicao_id && (
                                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-purple-500/20 text-purple-200">
                                  🎞️ {formatEdicaoStatusLabel(p.demanda_edicao_status)}
                                  {p.editor_nome ? ` (${p.editor_nome})` : ""}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {p.status !== "approved" && p.status !== "recorded" && (
                                <button
                                  onClick={() => handleMoveStatus(p.id, "approved")}
                                  className="px-2.5 py-1 rounded text-[11px] font-bold bg-[#38A169]/20 text-[#38A169] hover:bg-[#38A169] hover:text-white cursor-pointer"
                                >
                                  ✓ Aprovar
                                </button>
                              )}
                              <button
                                onClick={() => setEditingPauta(p)}
                                className="px-2.5 py-1 rounded text-[11px] font-semibold bg-[#111622] border border-gray-700 text-gray-200 hover:border-[#E2B042] cursor-pointer"
                              >
                                ✏️ Editar
                              </button>
                              <button
                                onClick={() => handleMoveStatus(p.id, "archived")}
                                className="px-2 py-1 rounded text-[11px] text-red-400 hover:bg-red-950/50 cursor-pointer"
                              >
                                Arquivar
                              </button>
                            </div>
                          </div>

                          <h3 className="text-sm font-bold text-white">{p.titulo}</h3>
                          <p className="text-xs text-gray-300 whitespace-pre-line">{p.sinopse}</p>

                          {p.copilot_feedback?.closest_match?.title && (
                            <div className="text-[11px] text-gray-400">
                              🔍 Vídeo/pauta mais próxima no histórico:{" "}
                              <strong className="text-gray-200">
                                &ldquo;{p.copilot_feedback.closest_match.title}&rdquo;
                              </strong>{" "}
                              ({Math.round((p.similarity_score || 0) * 100)}% similar)
                            </div>
                          )}

                          {p.gancho_inicial && (
                            <div className="text-[11px] text-gray-400 bg-[#111622] p-2.5 rounded-lg flex items-start justify-between gap-2 flex-wrap">
                              <div className="flex-1 min-w-0">
                                <strong className="text-[#E2B042]">Gancho:</strong> {p.gancho_inicial}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <HookScoreBadge hook={p.gancho_inicial} />
                                <button
                                  type="button"
                                  onClick={() => setHookLabPauta(p)}
                                  className="px-2 py-0.5 rounded bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/35 hover:bg-[#E2B042]/25 text-[10px] font-bold cursor-pointer"
                                  title="Abrir Laboratório de Ganchos (5 variações)"
                                >
                                  ✨ Lapidar
                                </button>
                              </div>
                            </div>
                          )}

                          {p.referenced_youtube_video_id && (
                            <div className="text-[11px] text-purple-300">
                              🔗 Ref. Vídeo Longo:{" "}
                              <strong>{p.referenced_video_title || p.referenced_youtube_video_id}</strong>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {viewMode !== "calendario" && !activeCycle && (
                  <div className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-10 text-center text-xs text-gray-400">
                    Nenhum ciclo gerado para {formatMonthLabel(competencia, true)}. Mude para{" "}
                    <strong>📅 Calendário Mensal</strong> ou clique em <strong>🧠 Gerar 4+12</strong>.
                  </div>
                )}
              </div>
            </div>
          </>
        ) : activeTab === "agentes" ? (
          /* ABA CENTRAL DE AGENTES & YOUTUBE ANALYTICS OAUTH 2.0 */
          <div className="space-y-6">
            {/* BLOCO 1: YOUTUBE ANALYTICS OAUTH 2.0 (BLOCO 6.3) */}
            <section className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-[#E2B042]">
                      📺 YouTube Analytics OAuth 2.0 (Métricas Privadas do Canal)
                    </h2>
                    {ytOAuth?.connected ? (
                      <span className="px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-[#38A169]/20 text-[#38A169] border border-[#38A169]/40">
                        🟢 Conectado: {ytOAuth.channelTitle || "Canal Cosmo Alma TV"}
                      </span>
                    ) : ytOAuth?.configured ? (
                      <span className="px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-[#E2B042]/20 text-[#E2B042] border border-[#E2B042]/40">
                        🟡 Pronto para Conectar
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-slate-700/60 text-slate-300 border border-slate-600/50">
                        ⚙️ Aguardando Credenciais OAuth no hPanel
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">
                    Alimenta a <strong>Skill 1 (Pesquisador de Métricas)</strong> e a aba{" "}
                    <strong>Evolução Cósmica</strong> dos criadores com Watch Time real, Retenção aos 30s e Retenção Média (criptografado AES-256-GCM no MySQL).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!ytOAuth?.connected ? (
                    <button
                      disabled={!ytOAuth?.configured}
                      onClick={() => {
                        window.location.href = "/api/admin/youtube/oauth/start";
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      🔗 Conectar Canal YouTube (OAuth 2.0)
                    </button>
                  ) : (
                    <>
                      <button
                        disabled={syncingYtAnalytics}
                        onClick={handleSyncYoutubeAnalytics}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-[#38A169] text-white hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
                      >
                        {syncingYtAnalytics
                          ? "⏳ Sincronizando Analytics..."
                          : "🔄 Sincronizar Métricas Privadas (90d)"}
                      </button>
                      <button
                        disabled={disconnectingYt}
                        onClick={handleDisconnectYoutube}
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#111622] border border-red-900/60 text-red-300 hover:bg-red-950/40 cursor-pointer disabled:opacity-50"
                      >
                        🔌 Desconectar
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5 space-y-1">
                  <div className="text-[10px] uppercase text-gray-400 font-semibold">
                    URI de Redirecionamento Autorizado (Google Cloud)
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="text-[11px] text-[#E2B042] break-all flex-1">
                      {ytOAuth?.redirectUri || "https://portal.cosmoalmatv.com.br/api/admin/youtube/oauth/callback"}
                    </code>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(
                          ytOAuth?.redirectUri ||
                            "https://portal.cosmoalmatv.com.br/api/admin/youtube/oauth/callback"
                        );
                        showToast("📋 URI de redirecionamento copiada!");
                      }}
                      className="px-2 py-1 rounded bg-[#1A1D29] border border-gray-700 text-[10px] text-gray-200 hover:border-[#E2B042] cursor-pointer shrink-0"
                    >
                      Copiar
                    </button>
                  </div>
                </div>

                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5 space-y-1">
                  <div className="text-[10px] uppercase text-gray-400 font-semibold">
                    Vídeos com Retenção Privada Sincronizada
                  </div>
                  <div className="text-lg font-bold text-white font-mono">
                    {ytOAuth?.syncedVideosCount ?? 0} vídeos
                  </div>
                  <div className="text-[10px] text-gray-500">
                    {ytOAuth?.lastAnalyticsSyncedAt
                      ? `Último sync: ${new Date(ytOAuth.lastAnalyticsSyncedAt).toLocaleString("pt-BR")}`
                      : "Nenhum sync executado ainda"}
                  </div>
                </div>

                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5 space-y-1">
                  <div className="text-[10px] uppercase text-gray-400 font-semibold">
                    Variáveis de Ambiente Requeridas
                  </div>
                  <div className="text-[11px] font-mono text-gray-300">
                    GOOGLE_OAUTH_CLIENT_ID
                    <br />
                    GOOGLE_OAUTH_CLIENT_SECRET
                  </div>
                  <div className="text-[10px] text-gray-500">
                    Escopos: <span className="text-gray-300">yt-analytics.readonly</span> +{" "}
                    <span className="text-gray-300">youtube.readonly</span>
                  </div>
                </div>
              </div>
            </section>

            {/* BLOCO 2: SKILL 5 — AGENTE DIRETORIA & BRIEFING EXECUTIVO DOS SÓCIOS */}
            <section className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-800 pb-4">
                <div>
                  <h2 className="text-base font-bold text-[#E2B042]">
                    🏛️ Skill 5 — Agente Diretoria & Briefing Executivo dos Sócios
                  </h2>
                  <p className="text-xs text-gray-400 mt-1">
                    Consolida adimplência, ciclos de Pautas V2, esteira de edição, fluxo de caixa e custos de IA para{" "}
                    <strong>{formatMonthLabel(competencia, true)}</strong> e dispara o relatório por e-mail aos sócios.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {execBriefings.length > 0 && (
                    <select
                      value={selectedBriefingId}
                      onChange={(e) => setSelectedBriefingId(e.target.value)}
                      className="bg-[#111622] border border-gray-700 text-gray-200 text-xs rounded-xl px-3 py-2"
                    >
                      {execBriefings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.competencia} — {b.titulo.slice(0, 42)} ({new Date(b.created_at).toLocaleDateString("pt-BR")})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    disabled={generatingBriefing}
                    onClick={handleGenerateBriefing}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                  >
                    {generatingBriefing
                      ? "🧠 Analisando KPIs com Gemini..."
                      : `🧠 Gerar Briefing (${formatMonthLabel(competencia)})`}
                  </button>
                </div>
              </div>

              {/* KPIs Ao Vivo do Snapshot */}
              {execSnapshot && (
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                    <div className="text-[10px] uppercase text-gray-400">Condôminos Ativos</div>
                    <div className="text-xl font-bold text-[#38A169] mt-0.5">
                      {execSnapshot.condominos?.ativos_adimplentes ?? 0}
                      <span className="text-xs text-gray-500 font-normal">
                        /{execSnapshot.condominos?.total ?? 0}
                      </span>
                    </div>
                    <div className="text-[10px] text-amber-300 mt-0.5">
                      {execSnapshot.condominos?.suspensos_inadimplencia ?? 0} inadimp. •{" "}
                      {execSnapshot.condominos?.pendente_pagamento ?? 0} pend.
                    </div>
                  </div>

                  <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                    <div className="text-[10px] uppercase text-gray-400">Pautas V2 ({competencia})</div>
                    <div className="text-xl font-bold text-white mt-0.5">
                      {execSnapshot.pautas_v2?.total_pautas ?? 0}
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {execSnapshot.pautas_v2?.aprovadas ?? 0} aprov. •{" "}
                      {execSnapshot.pautas_v2?.gravadas ?? 0} gravadas
                    </div>
                  </div>

                  <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                    <div className="text-[10px] uppercase text-gray-400">Esteira de Edição</div>
                    <div className="text-xl font-bold text-purple-300 mt-0.5">
                      {(execSnapshot.edicao?.brutos_disponiveis ?? 0) +
                        (execSnapshot.edicao?.em_edicao ?? 0) +
                        (execSnapshot.edicao?.ajustes_revisao ?? 0)}
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {execSnapshot.edicao?.pronto_publicacao ?? 0} prontos •{" "}
                      {execSnapshot.edicao?.publicados_mes ?? 0} publicados
                    </div>
                  </div>

                  <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                    <div className="text-[10px] uppercase text-gray-400">Saldo Caixa ({competencia})</div>
                    <div
                      className={`text-xl font-bold mt-0.5 ${
                        (execSnapshot.financeiro_mes?.saldo_mes ?? 0) >= 0
                          ? "text-[#38A169]"
                          : "text-red-400"
                      }`}
                    >
                      R${" "}
                      {Number(execSnapshot.financeiro_mes?.saldo_mes ?? 0).toLocaleString("pt-BR", {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      +R$ {Number(execSnapshot.financeiro_mes?.entradas_pagas ?? 0).toFixed(0)} / -R${" "}
                      {Number(execSnapshot.financeiro_mes?.saidas_pagas ?? 0).toFixed(0)}
                    </div>
                  </div>

                  <div className="bg-[#111622] border border-[#E2B042]/30 rounded-xl p-3.5">
                    <div className="text-[10px] uppercase text-[#E2B042]">Custos IA (30 dias)</div>
                    <div className="text-xl font-bold text-[#E2B042] mt-0.5">
                      $ {Number(execSnapshot.ia_custos_30d?.custo_usd ?? 0).toFixed(4)}
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {execSnapshot.ia_custos_30d?.execucoes ?? 0} execuções de agentes
                    </div>
                  </div>
                </div>
              )}

              {/* Visualização do Briefing Selecionado */}
              {(() => {
                const activeBriefing =
                  execBriefings.find((b) => b.id === selectedBriefingId) || execBriefings[0] || null;

                if (!activeBriefing) {
                  return (
                    <div className="bg-[#111622] border border-dashed border-gray-700 rounded-xl p-8 text-center text-xs text-gray-400">
                      Nenhum Briefing Executivo gerado ainda. Clique em{" "}
                      <strong className="text-[#E2B042]">🧠 Gerar Briefing</strong> acima para consolidar os números reais do portal.
                    </div>
                  );
                }

                const saude = activeBriefing.indicadores?.saude_geral || "Atenção";
                const saudeBadge =
                  saude === "Saudável"
                    ? "bg-[#38A169]/20 text-[#38A169] border-[#38A169]/40"
                    : saude === "Crítico"
                    ? "bg-[#E53E3E]/20 text-red-300 border-[#E53E3E]/40"
                    : "bg-[#E2B042]/20 text-[#E2B042] border-[#E2B042]/40";

                return (
                  <div className="bg-[#111622] border border-gray-800 rounded-xl p-5 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-white">{activeBriefing.titulo}</h3>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${saudeBadge}`}>
                            {saude}
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-400 mt-0.5">
                          Gerado em {new Date(activeBriefing.created_at).toLocaleString("pt-BR")} por{" "}
                          {activeBriefing.created_by || "sistema"}
                          {activeBriefing.enviado_socios_em && (
                            <span className="text-[#38A169] ml-2">
                              • 📧 Enviado aos sócios em{" "}
                              {new Date(activeBriefing.enviado_socios_em).toLocaleString("pt-BR")}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="email"
                          value={briefingTestEmail}
                          onChange={(e) => setBriefingTestEmail(e.target.value)}
                          placeholder={adminEmail || "teste@email.com"}
                          className="bg-[#1A1D29] border border-gray-700 text-white text-xs rounded-lg px-2.5 py-1.5 w-48"
                        />
                        <button
                          disabled={sendingBriefing}
                          onClick={() => handleSendBriefing(activeBriefing.id, true)}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[#1A1D29] border border-gray-700 text-gray-200 hover:border-[#E2B042] cursor-pointer disabled:opacity-50"
                        >
                          🧪 Enviar Teste
                        </button>
                        <button
                          disabled={sendingBriefing}
                          onClick={() => handleSendBriefing(activeBriefing.id, false)}
                          className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#38A169] text-white hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
                        >
                          {sendingBriefing ? "⏳ Enviando..." : "📧 Disparar para Todos os Sócios"}
                        </button>
                      </div>
                    </div>

                    <div className="whitespace-pre-line text-xs text-gray-200 leading-relaxed bg-[#1A1D29]/70 border border-gray-800/80 rounded-xl p-4">
                      {activeBriefing.resumo_markdown}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Alertas */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-red-300">
                          ⚠️ Alertas Prioritários ({(activeBriefing.alertas || []).length})
                        </h4>
                        {(activeBriefing.alertas || []).length === 0 ? (
                          <div className="text-xs text-gray-500 italic">Nenhum alerta crítico identificado.</div>
                        ) : (
                          <div className="space-y-2">
                            {(activeBriefing.alertas || []).map((a: any, idx: number) => (
                              <div
                                key={idx}
                                className={`p-3 rounded-xl border text-xs ${
                                  a.severidade === "alta"
                                    ? "bg-[#E53E3E]/10 border-[#E53E3E]/40 text-red-200"
                                    : a.severidade === "media"
                                    ? "bg-[#E2B042]/10 border-[#E2B042]/40 text-amber-200"
                                    : "bg-slate-800/50 border-gray-700 text-gray-300"
                                }`}
                              >
                                <div className="text-[10px] font-bold uppercase mb-0.5">
                                  {a.area} • Severidade {a.severidade}
                                </div>
                                <div>{a.descricao}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Plano de Ação */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#38A169]">
                          ✅ Plano de Ação ({(activeBriefing.acoes || []).length})
                        </h4>
                        <div className="space-y-2">
                          {(activeBriefing.acoes || []).map((ac: any, idx: number) => (
                            <div
                              key={idx}
                              className="p-3 rounded-xl bg-[#1A1D29] border border-gray-800 flex items-center justify-between gap-3 text-xs"
                            >
                              <div>
                                <span
                                  className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded mr-2 ${
                                    ac.prioridade === "Alta"
                                      ? "bg-red-950/60 text-red-300"
                                      : "bg-amber-950/60 text-[#E2B042]"
                                  }`}
                                >
                                  {ac.prioridade}
                                </span>
                                <span className="text-gray-200">{ac.acao}</span>
                              </div>
                              {ac.tela_portal && (
                                <button
                                  onClick={() => router.push(ac.tela_portal)}
                                  className="px-2.5 py-1 rounded-lg bg-[#111622] border border-gray-700 hover:border-[#E2B042] text-[10px] font-bold text-[#E2B042] shrink-0 cursor-pointer"
                                >
                                  Abrir ↗
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* BLOCO 3: MAPA DAS 6 SKILLS ATIVAS NO PORTAL */}
            <section className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-5">
              <div className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                🗺️ Ecossistema de Agentes IA Ativos (Cofre Obsidian → MySQL 8)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                  <div className="font-bold text-[#E2B042]">Skill 1 • Métricas & Anti-Duplicidade</div>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Sincroniza catálogo YouTube + Analytics OAuth e bloqueia repetições ≥75% via embeddings.
                  </p>
                </div>
                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                  <div className="font-bold text-[#E2B042]">Skill 2 • Estrategista 4 Longos + 12 Shorts</div>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Planeja a grade mensal completa respeitando o DNA editorial de cada criador.
                  </p>
                </div>
                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                  <div className="font-bold text-[#E2B042]">Skill 3 • Copiloto de Roteiro & Via Rápida</div>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Atua no Estúdio do Criador (`/creator/roteiros`) com Framework 3A e Teleprompter.
                  </p>
                </div>
                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5 flex flex-col justify-between gap-2">
                  <div>
                    <div className="font-bold text-purple-300">Skill 4 • SEO/GEO & Embalagem YouTube</div>
                    <p className="text-[11px] text-gray-400 mt-1">
                      Importa pautas gravadas direto no Otimizador e gera títulos, descrição GEO, tags e thumbnail (exclusivo gestão).
                    </p>
                  </div>
                  <button
                    onClick={() => router.push("/otimizador-youtube")}
                    className="self-start text-[11px] font-bold text-[#E2B042] hover:underline cursor-pointer"
                  >
                    Abrir Otimizador YouTube ↗
                  </button>
                </div>
                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5">
                  <div className="font-bold text-purple-300">Skill 5 • Diretoria & Sócios (Acima)</div>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Gera briefings executivos sob demanda cruzando financeiro, pautas e esteira de edição.
                  </p>
                </div>
                <div className="bg-[#111622] border border-gray-800 rounded-xl p-3.5 flex flex-col justify-between gap-2">
                  <div>
                    <div className="font-bold text-purple-300">Skill 6 • Mentor da Academia Cosmo</div>
                    <p className="text-[11px] text-gray-400 mt-1">
                      Cruza Evolução Cósmica com aulas pendentes e recomenda até 3 aulas prioritárias ao criador.
                    </p>
                  </div>
                  <button
                    onClick={() => router.push("/treinamentos")}
                    className="self-start text-[11px] font-bold text-[#E2B042] hover:underline cursor-pointer"
                  >
                    Abrir Academia Cosmo ↗
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* ABA TELEMETRIA DE AGENTES */
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#1A1D29] border border-gray-800 rounded-xl p-4">
                <div className="text-[11px] text-gray-400 uppercase">Total de Execuções</div>
                <div className="text-2xl font-bold text-white mt-1">{runsSummary?.total_runs ?? 0}</div>
                <div className="text-[11px] text-[#38A169] mt-1">
                  {runsSummary?.success_runs ?? 0} sucesso • {runsSummary?.error_runs ?? 0} erro
                </div>
              </div>
              <div className="bg-[#1A1D29] border border-gray-800 rounded-xl p-4">
                <div className="text-[11px] text-gray-400 uppercase">Tokens de Entrada</div>
                <div className="text-2xl font-bold text-white mt-1">
                  {(runsSummary?.total_prompt_tokens ?? 0).toLocaleString("pt-BR")}
                </div>
              </div>
              <div className="bg-[#1A1D29] border border-gray-800 rounded-xl p-4">
                <div className="text-[11px] text-gray-400 uppercase">Tokens de Saída</div>
                <div className="text-2xl font-bold text-white mt-1">
                  {(runsSummary?.total_completion_tokens ?? 0).toLocaleString("pt-BR")}
                </div>
              </div>
              <div className="bg-[#1A1D29] border border-[#E2B042]/40 rounded-xl p-4">
                <div className="text-[11px] text-[#E2B042] uppercase">Custo Estimado (USD)</div>
                <div className="text-2xl font-bold text-[#E2B042] mt-1">
                  $ {(runsSummary?.total_cost_usd ?? 0).toFixed(4)}
                </div>
              </div>
            </div>

            <div className="bg-[#1A1D29] border border-gray-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#111622] text-gray-400 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Agente / Skill</th>
                    <th className="px-4 py-3">Criador</th>
                    <th className="px-4 py-3">Modelo</th>
                    <th className="px-4 py-3">Tokens (In/Out)</th>
                    <th className="px-4 py-3">Latência</th>
                    <th className="px-4 py-3">Custo USD</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800">
                  {runsList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                        Nenhuma execução registrada ainda em agent_runs.
                      </td>
                    </tr>
                  ) : (
                    runsList.map((r) => (
                      <tr key={r.id} className="hover:bg-[#111622]/60">
                        <td className="px-4 py-3 font-semibold text-white">
                          <div>{r.agent_name}</div>
                          {r.error_message && (
                            <div className="text-[10px] text-red-400 max-w-xs truncate">{r.error_message}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-gray-300">{r.nome_comercial || "—"}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#E2B042]">{r.model}</td>
                        <td className="px-4 py-3 text-gray-300">
                          {r.prompt_tokens} / {r.completion_tokens}
                        </td>
                        <td className="px-4 py-3 text-gray-300">{(r.latency_ms / 1000).toFixed(1)}s</td>
                        <td className="px-4 py-3 text-gray-200">${Number(r.estimated_cost_usd || 0).toFixed(4)}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                              r.status === "success"
                                ? "bg-[#38A169]/20 text-[#38A169]"
                                : r.status === "error"
                                ? "bg-[#E53E3E]/20 text-red-300"
                                : "bg-[#E2B042]/20 text-[#E2B042]"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* ========================================================= */}
      {/* MODAL: ENVIO DE PAUTAS (E-MAIL + WHATSAPP)                */}
      {/* ========================================================= */}
      {notifyModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1A1D29] border border-[#E2B042]/40 rounded-2xl max-w-2xl w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#E2B042]">
                  📨 Enviar Pautas ao Criador — {notifyModal.creatorName}
                </h3>
                <p className="text-[11px] text-gray-400">
                  Competência {formatMonthLabel(competencia, true)} • {notifyModal.approvedCount} pauta(s) aprovada(s)
                </p>
              </div>
              <button
                onClick={() => setNotifyModal(null)}
                className="text-gray-400 hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {notifyFeedback && (
              <div
                className={`px-4 py-3 rounded-xl text-xs font-semibold border ${
                  notifyFeedback.type === "ok"
                    ? "bg-[#38A169]/20 border-[#38A169]/50 text-emerald-200"
                    : "bg-[#E53E3E]/20 border-[#E53E3E]/50 text-red-200"
                }`}
              >
                {notifyFeedback.text}
              </div>
            )}

            {/* BLOCO 1: E-MAIL EXECUTIVO */}
            <div className="bg-[#111622] border border-gray-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white">📧 1. E-mail Executivo Completo (HTML)</div>
                  <div className="text-[11px] text-gray-400">
                    Envia grade semanal completa (4 Longos com sinopse/gancho + 12 Shorts com vídeo referenciado) e acesso direto ao Estúdio para:{" "}
                    <strong className="text-[#E2B042]">{notifyModal.creatorEmail || "Sem e-mail"}</strong>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  disabled={sendingEmail || !notifyModal.creatorEmail}
                  onClick={() => handleSendCycleEmail(false)}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                >
                  {sendingEmail ? "⏳ Enviando via SMTP..." : `📧 Enviar E-mail para ${notifyModal.creatorEmail}`}
                </button>
              </div>

              <div className="pt-2 border-t border-gray-800 flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={testEmailAddress}
                  onChange={(e) => setTestEmailAddress(e.target.value)}
                  placeholder={adminEmail || "seu@email.com"}
                  className="flex-1 min-w-[200px] bg-[#1A1D29] border border-gray-700 text-white text-xs rounded-lg px-3 py-1.5"
                />
                <button
                  disabled={sendingEmail || !testEmailAddress}
                  onClick={() => handleSendCycleEmail(true)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[#1A1D29] border border-gray-700 text-gray-200 hover:border-[#E2B042] cursor-pointer disabled:opacity-50"
                >
                  🧪 Enviar Cópia de Teste
                </button>
              </div>
            </div>

            {/* BLOCO 2: WHATSAPP ENXUTO */}
            <div className="bg-[#111622] border border-gray-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white">💬 2. Mensagem Enxuta para WhatsApp</div>
                  <div className="text-[11px] text-gray-400">
                    Telefone cadastrado:{" "}
                    <strong className={notifyModal.creatorPhone ? "text-[#38A169]" : "text-amber-300"}>
                      {notifyModal.creatorPhone || "Não cadastrado (use Copiar ou escolha o contato no WhatsApp)"}
                    </strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopyWhatsapp}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-[#1A1D29] border border-gray-700 text-gray-200 hover:border-[#E2B042] cursor-pointer"
                  >
                    📋 Copiar Texto
                  </button>
                  <a
                    href={notifyModal.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#38A169] text-white hover:bg-emerald-600"
                  >
                    💬 Abrir no WhatsApp ↗
                  </a>
                </div>
              </div>

              <textarea
                rows={10}
                value={notifyModal.whatsappText}
                onChange={(e) => {
                  const nextText = e.target.value;
                  const digits = String(notifyModal.creatorPhone || "").replace(/\D/g, "");
                  const normalized = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
                  const nextUrl =
                    normalized.length >= 12
                      ? `https://wa.me/${normalized}?text=${encodeURIComponent(nextText)}`
                      : `https://wa.me/?text=${encodeURIComponent(nextText)}`;
                  setNotifyModal({ ...notifyModal, whatsappText: nextText, whatsappUrl: nextUrl });
                }}
                className="w-full bg-[#1A1D29] border border-gray-700 text-gray-100 text-xs rounded-xl p-3 font-sans leading-relaxed"
              />
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: ADICIONAR PAUTA MANUAL NO SLOT DO CALENDÁRIO       */}
      {/* ========================================================= */}
      {slotModal && activeCreator && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateManualSlot}
            className="bg-[#1A1D29] border border-[#E2B042]/40 rounded-2xl max-w-xl w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#E2B042]">
                ➕ Definir {slotModal.formato === "long_4_month" ? "Vídeo Longo" : "Short Inédito"} — Semana {slotModal.semana} ({formatMonthLabel(competencia)})
              </h3>
              <button
                type="button"
                onClick={() => setSlotModal(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 mb-1">Título da Pauta</label>
              <input
                type="text"
                required
                value={slotTitulo}
                onChange={(e) => setSlotTitulo(e.target.value)}
                placeholder="Ex: O despertar da intuição nos momentos de transição"
                className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 mb-1">Sinopse / Recorte</label>
              <textarea
                required
                rows={3}
                value={slotSinopse}
                onChange={(e) => setSlotSinopse(e.target.value)}
                className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
              />
            </div>

            {slotOutlierMeta && (
              <div className="px-3 py-2 rounded-lg bg-[#E2B042]/10 border border-[#E2B042]/35 text-[11px] text-[#E2B042] flex items-center justify-between gap-2">
                <span>📡 Origem: Radar de Outliers ({slotOutlierMeta.multiple.toFixed(1)}x)</span>
                <a href={slotOutlierMeta.url} target="_blank" rel="noreferrer" className="underline font-bold">
                  Ver referência
                </a>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] text-gray-400">Gancho Inicial (opcional)</label>
                <HookScoreBadge hook={slotGancho} compact />
              </div>
              <input
                type="text"
                value={slotGancho}
                onChange={(e) => setSlotGancho(e.target.value)}
                className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Semana</label>
                <select
                  value={slotModal.semana}
                  onChange={(e) => setSlotModal({ ...slotModal, semana: Number(e.target.value) })}
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                >
                  {[1, 2, 3, 4].map((w) => (
                    <option key={w} value={w}>
                      Semana {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Status Inicial</label>
                <select
                  value={slotStatus}
                  onChange={(e) => setSlotStatus(e.target.value as any)}
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                >
                  <option value="approved">✅ Já Liberada p/ Criador</option>
                  <option value="ai_draft">🤖 Salvar como Rascunho</option>
                </select>
              </div>
              {slotModal.formato === "short_12_month" && (
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">ID Vídeo Longo Ref. (opcional)</label>
                  <input
                    type="text"
                    value={slotRefVideo}
                    onChange={(e) => setSlotRefVideo(e.target.value)}
                    placeholder="Ex: dQw4w9WgXcQ"
                    className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setSlotModal(null);
                  setSlotOutlierMeta(null);
                }}
                className="px-4 py-2 rounded-lg text-xs text-gray-300 bg-[#111622] border border-gray-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creatingSlot}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
              >
                {creatingSlot ? "Salvando..." : "Salvar no Calendário"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: EDIÇÃO INLINE DA PAUTA                             */}
      {/* ========================================================= */}
      {editingPauta && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePautaEdit}
            className="bg-[#1A1D29] border border-[#E2B042]/40 rounded-2xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#E2B042]">✏️ Editar Pauta (Produção)</h3>
              <button
                type="button"
                onClick={() => setEditingPauta(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 mb-1">Título</label>
              <input
                type="text"
                required
                value={editingPauta.titulo}
                onChange={(e) => setEditingPauta({ ...editingPauta, titulo: e.target.value })}
                className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Competência (Mês)</label>
                <input
                  type="month"
                  value={editingCompetencia}
                  onChange={(e) => setEditingCompetencia(e.target.value)}
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Semana</label>
                <select
                  value={editingPauta.semana}
                  onChange={(e) => setEditingPauta({ ...editingPauta, semana: Number(e.target.value) })}
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                >
                  {[1, 2, 3, 4].map((w) => (
                    <option key={w} value={w}>
                      Semana {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Coluna / Status</label>
                <select
                  value={editingPauta.status}
                  onChange={(e) => setEditingPauta({ ...editingPauta, status: e.target.value })}
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                >
                  <option value="ai_draft">🤖 Rascunho IA (ai_draft)</option>
                  <option value="production_review">🔍 Revisão Produção</option>
                  <option value="approved">✅ Liberada p/ Criador</option>
                  <option value="recorded">🎬 Gravada / Edição</option>
                  <option value="archived">🗑️ Arquivada</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-gray-400 mb-1">Sinopse</label>
              <textarea
                rows={4}
                value={editingPauta.sinopse}
                onChange={(e) => setEditingPauta({ ...editingPauta, sinopse: e.target.value })}
                className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                <label className="block text-[11px] text-gray-400">Gancho Inicial</label>
                <div className="flex items-center gap-2">
                  <HookScoreBadge hook={editingPauta.gancho_inicial} />
                  <button
                    type="button"
                    onClick={() => setHookLabPauta(editingPauta)}
                    className="px-2 py-0.5 rounded bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/35 hover:bg-[#E2B042]/25 text-[10px] font-bold cursor-pointer"
                  >
                    🎯 Lapidar Gancho (5 variações)
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                value={editingPauta.gancho_inicial || ""}
                onChange={(e) => setEditingPauta({ ...editingPauta, gancho_inicial: e.target.value })}
                className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
              />
            </div>

            {editingPauta.formato === "short_12_month" && (
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">YouTube Video ID Referenciado</label>
                <input
                  type="text"
                  value={editingPauta.referenced_youtube_video_id || ""}
                  onChange={(e) =>
                    setEditingPauta({ ...editingPauta, referenced_youtube_video_id: e.target.value })
                  }
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPauta(null)}
                className="px-4 py-2 rounded-lg text-xs text-gray-300 bg-[#111622] border border-gray-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? "Salvando..." : "Salvar Alterações"}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* ========================================================= */}
      {/* GAVETA: RADAR DE OUTLIERS (CANAIS DE REFERÊNCIA)          */}
      {/* ========================================================= */}
      {outlierRadarOpen && activeCreator && (
        <OutlierRadarDrawer
          condominoId={activeCreator.id}
          creatorName={activeCreator.nome_comercial}
          onSendDraftToSlot={(draft: OutlierDraftForSlot) => {
            setSlotTitulo(draft.titulo);
            setSlotSinopse(draft.sinopse);
            setSlotGancho(draft.gancho_inicial);
            setSlotStatus("ai_draft");
            setSlotOutlierMeta({
              url: draft.outlier_source_url,
              multiple: draft.outlier_multiple,
            });
            setSlotModal({ formato: draft.formato, semana: 1 });
            showToast("📡 Outlier carregado no rascunho! Escolha a semana e confirme para validar anti-duplicidade.");
          }}
          onClose={() => setOutlierRadarOpen(false)}
        />
      )}

      {/* ========================================================= */}
      {/* MODAL: LABORATÓRIO DE GANCHOS (21 FÓRMULAS)               */}
      {/* ========================================================= */}
      {hookLabPauta && (
        <HookLabModal
          pautaId={hookLabPauta.id}
          pautaTitle={hookLabPauta.titulo}
          currentHook={hookLabPauta.gancho_inicial || ""}
          apiUrl={`/api/admin/pautas-v2/${hookLabPauta.id}/hook-variants`}
          onApplyHook={async (newHook) => {
            const res = await fetch(`/api/admin/pautas-v2/${hookLabPauta.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ gancho_inicial: newHook }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Falha ao atualizar gancho.");
            if (editingPauta && editingPauta.id === hookLabPauta.id) {
              setEditingPauta({ ...editingPauta, gancho_inicial: newHook });
            }
            showToast("🎯 Gancho atualizado com sucesso!");
            await loadCycles();
          }}
          onClose={() => setHookLabPauta(null)}
        />
      )}
      </div>
    </div>
  );
}
