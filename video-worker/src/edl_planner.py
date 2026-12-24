import json
import os
import time
from typing import Any, Dict, List, Tuple

from google import genai
from google.genai import types


def _format_mmss(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    h = total // 3600
    m = (total % 3600) // 60
    s = total % 60
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _snap_interval_to_speech_blocks(
    seg_start: float,
    seg_end: float,
    speech_blocks: List[Dict[str, float]],
    duration_sec: float,
    pre_pad_sec: float,
    post_pad_sec: float,
) -> Tuple[float, float]:
    """
    Ancora o intervalo [seg_start, seg_end] (estimado pelo LLM) às fronteiras reais
    de energia de voz detectadas pelo FFmpeg `silencedetect`.
    Garante que NENHUM corte comece ou termine no meio de uma palavra/frase.
    """
    if not speech_blocks:
        return (
            max(0.0, seg_start - pre_pad_sec),
            min(duration_sec, seg_end + post_pad_sec),
        )

    # Tolera até 0.35s de drift do LLM para encontrar os blocos reais de voz que pertencem a essa frase
    drift_tol = 0.35
    overlapping = [
        b
        for b in speech_blocks
        if b["end_sec"] >= (seg_start - drift_tol) and b["start_sec"] <= (seg_end + drift_tol)
    ]

    if overlapping:
        # Expande até o início real do primeiro bloco tocado e o FIM REAL do último bloco tocado
        snapped_start = min(seg_start, overlapping[0]["start_sec"]) - pre_pad_sec
        snapped_end = max(seg_end, overlapping[-1]["end_sec"]) + post_pad_sec
    else:
        # Fallback seguro caso não haja sobreposição direta
        snapped_start = seg_start - pre_pad_sec
        snapped_end = seg_end + post_pad_sec

    return (
        round(max(0.0, snapped_start), 3),
        round(min(duration_sec, snapped_end), 3),
    )


def build_edit_plan_with_skill7(
    job: Dict[str, Any],
    segments: List[Dict[str, Any]],
    duration_sec: float,
    speech_blocks: List[Dict[str, float]] = None,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]], Dict[str, Any]]:
    """
    Executa a Skill 7 (Agente Montador) via Gemini:
    - O LLM escolhe `kept_segment_ids` com regra Fail-Safe (na dúvida, mantém).
    - O código determinístico ancora cada corte nos blocos reais de fala (`silencedetect`),
      aplica respiro natural generoso (pre_pad ~220ms, post_pad ~350ms), evita picotar
      pausas naturais e remapeia legendas/capítulos para o tempo final pós-corte.
    """
    api_key = (
        os.environ.get("PAUTAS_GEMINI_API_KEY")
        or os.environ.get("GEMINI_API_KEY")
        or ""
    ).strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY / PAUTAS_GEMINI_API_KEY não configurada no worker.")

    env_primary = (os.environ.get("GEMINI_MODEL_EDIT_PLAN") or os.environ.get("GEMINI_MODEL_FLASH") or "").strip()
    env_fallback = (os.environ.get("GEMINI_MODEL_FALLBACK") or "").strip()
    model_chain: List[str] = []
    for candidate in [env_primary, "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-latest", env_fallback]:
        if candidate and candidate not in model_chain:
            model_chain.append(candidate)
    preset = job.get("preset") or {}
    max_silence_sec = max(0.55, float(preset.get("max_silence_ms", 850)) / 1000.0)
    base_pad = float(preset.get("padding_ms", 150)) / 1000.0
    pre_pad_sec = max(0.20, base_pad + 0.08)
    post_pad_sec = max(0.32, base_pad + 0.20)
    speech_blocks = speech_blocks or []

    skill_prompt = job.get("skill_7_prompt") or (
        "Você é o Agente Montador da Cosmo Alma TV. Retorne JSON estrito com kept_segment_ids."
    )
    dna = job.get("dna_editorial") or {}
    script_text = str(job.get("script_text") or "").strip()[:8000]
    editorial_notes = str(job.get("editorial_notes") or preset.get("editorial_notes") or "").strip()[:2500]
    visual_density = str(preset.get("visual_insertions_density") or "subtle").strip().lower()
    default_display_mode = str(preset.get("broll_display_mode") or "fullscreen").strip().lower()
    enable_callouts = bool(preset.get("enable_callouts", True))
    enable_zoom = bool(preset.get("enable_zoom_emphasis", True))

    density_guidance = {
        "off": "NÃO gere visual_insertions (retorne array vazio []).",
        "subtle": "Gere inserções sutis e acolhedoras (público 45+): cerca de 1 inserção a cada 60-90s (máx. 6 em vídeos longos, 1-2 em Shorts).",
        "balanced": "Gere inserções equilibradas: cerca de 1 inserção a cada 30-45s (máx. 10 em vídeos longos, 2-3 em Shorts).",
        "dynamic": "Gere inserções dinâmicas (pattern interrupt): cerca de 1 inserção a cada 15-25s (máx. 14 em vídeos longos, 3-5 em Shorts).",
    }.get(visual_density, "Gere inserções sutis e relevantes (máx. 6).")

    seg_lines = "\n".join(
        f"[{s['segment_id']}] ({s['start_sec']:.2f}s - {s['end_sec']:.2f}s): {s['text']}"
        for s in segments
    )

    user_prompt = f"""
PROGRAMA: {job.get('program_name')}
CRIADOR: {job.get('creator_name')}
TÍTULO: {job.get('title')}
FORMATO: {job.get('format')}
MODO: {job.get('mode')}
DURAÇÃO ORIGINAL: {duration_sec:.2f}s
PRESET DE RITMO: max_silence_ms={preset.get('max_silence_ms', 800)}, profile={preset.get('profile', 'dinamico')}
CONFIGURAÇÃO DE INSERÇÕES VISUAIS:
- densidade: {visual_density} ({density_guidance})
- modo padrão de B-Roll: {default_display_mode} ("fullscreen" ou "pip_gold")
- letreiros de destaque (callout_text): {'ATIVADO' if enable_callouts else 'DESATIVADO'}
- zoom de ênfase (zoom_emphasis): {'ATIVADO' if enable_zoom else 'DESATIVADO'}

DNA DO CRIADOR:
{json.dumps(dna, ensure_ascii=False)}

OBSERVAÇÕES / PEDIDOS ESPECÍFICOS DE INSERÇÕES (PRIORIDADE MÁXIMA):
{editorial_notes or '(nenhuma observação específica — sugira conforme o DNA e a fala)'}

ROTEIRO / REFERÊNCIA DA PAUTA:
{script_text or '(sem roteiro prévio — guie-se pela clareza e remoção de retakes na fala)'}

TRANSCRIÇÃO SEGMENTADA (USE EXATAMENTE OS segment_id ABAIXO):
{seg_lines}

REGRA CRÍTICA ANTI-CORTE DE PALAVRA (FAIL-SAFE):
- NA DÚVIDA se um segmento é erro/retake ou continuação de pensamento, SEMPRE INCLUA o segment_id em `kept_segment_ids`.
- Só descarte um segmento quando houver CERTEZA absoluta de erro de fala seguido de repetição limpa da mesma frase, ou ruído/teste sem conteúdo.
- Nunca descarte finais de frase, conclusões ou respirações naturais do apresentador.

Retorne ESTRITAMENTE JSON com as chaves:
- kept_segment_ids: array ordenado de inteiros (segment_ids a manter)
- discarded_segments: array de objetos {{ "segment_id": int, "reason": "retake"|"silence"|"off_script"|"technical", "note": string }}
- chapters: array de {{ "start_segment_id": int, "title": string }} (o primeiro capítulo começa no primeiro segmento mantido)
- cta_segment_id: inteiro opcional (melhor segmento para entrada de avatar/CTA)
- shopping_or_qr_markers: array de {{ "timestamp_sec": number, "label": string }}
- visual_insertions: array ordenado de objetos {{ "anchor_segment_id": int, "duration_sec": number (3.0 a 6.5), "type": "image_ai_ken_burns"|"support_media"|"callout_text"|"zoom_emphasis", "display_mode": "fullscreen"|"pip_gold", "description_pt": string (descrição curta e amigável em português), "visual_prompt_en": string (prompt cinematográfico em inglês sem texto/logos), "callout_text": string (2 a 6 palavras para letreiro quando type=callout_text), "callout_style": "ouro_mistico"|"lower_third"|"citacao_card" }}
- editorial_summary: string curta (2 a 3 linhas) resumindo os cortes e inserções sugeridas para aprovação da Gestão.
""".strip()

    client = genai.Client(api_key=api_key)
    started = time.time()
    response = None
    used_model = model_chain[0]
    last_err = None
    for candidate in model_chain:
        try:
            response = client.models.generate_content(
                model=candidate,
                contents=[skill_prompt, user_prompt],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.15,
                ),
            )
            used_model = candidate
            break
        except Exception as exc:
            last_err = exc
            print(f"[EDLPlanner] Modelo {candidate} indisponível ({exc}); tentando próximo fallback...", flush=True)

    if response is None:
        raise RuntimeError(f"Todos os modelos Gemini falharam no planejamento EDL: {last_err}")

    parsed = json.loads((response.text or "{}").strip())
    seg_by_id = {int(s["segment_id"]): s for s in segments}

    raw_kept = parsed.get("kept_segment_ids") or []
    kept_ids = sorted({int(sid) for sid in raw_kept if int(sid) in seg_by_id})
    if not kept_ids:
        # Fallback seguro: mantém todos os segmentos se o LLM retornar vazio
        kept_ids = [int(s["segment_id"]) for s in segments]

    # Agrupa segmentos mantidos em intervalos contínuos (`cuts_to_keep`)
    # ancorados nos blocos REAIS de voz (`silencedetect`), preservando pausas naturais
    # e impedindo matematicamente qualquer corte de final de frase ou sílaba.
    cuts_to_keep: List[Dict[str, Any]] = []
    for sid in kept_ids:
        seg = seg_by_id[sid]
        seg_start, seg_end = _snap_interval_to_speech_blocks(
            float(seg["start_sec"]),
            float(seg["end_sec"]),
            speech_blocks,
            duration_sec,
            pre_pad_sec=pre_pad_sec,
            post_pad_sec=post_pad_sec,
        )

        if not cuts_to_keep:
            cuts_to_keep.append(
                {
                    "cut_id": 1,
                    "start_sec": round(seg_start, 3),
                    "end_sec": round(seg_end, 3),
                    "segment_ids": [sid],
                }
            )
            continue

        prev = cuts_to_keep[-1]
        gap = seg_start - float(prev["end_sec"])
        # Se a pausa real entre o fim do bloco anterior e o início do próximo for menor que max_silence_sec,
        # mantém contínuo (sem corte seco!) para preservar fluidez acolhedora
        if gap <= max_silence_sec:
            prev["end_sec"] = round(max(float(prev["end_sec"]), seg_end), 3)
            prev["segment_ids"].append(sid)
        else:
            cuts_to_keep.append(
                {
                    "cut_id": len(cuts_to_keep) + 1,
                    "start_sec": round(seg_start, 3),
                    "end_sec": round(seg_end, 3),
                    "segment_ids": [sid],
                }
            )

    # Remapeamento determinístico: calcula os timestamps exatos na linha do tempo PÓS-CORTE
    post_cut_segments: List[Dict[str, Any]] = []
    seg_new_start_map: Dict[int, float] = {}
    cursor_sec = 0.0

    for cut in cuts_to_keep:
        c_start = float(cut["start_sec"])
        c_end = float(cut["end_sec"])
        c_dur = max(0.2, c_end - c_start)
        cut["output_start_sec"] = round(cursor_sec, 3)
        cut["output_end_sec"] = round(cursor_sec + c_dur, 3)

        for sid in cut["segment_ids"]:
            orig = seg_by_id[sid]
            rel_start = max(0.0, float(orig["start_sec"]) - c_start)
            rel_end = max(rel_start + 0.25, min(c_dur, float(orig["end_sec"]) - c_start))
            new_start = cursor_sec + rel_start
            new_end = cursor_sec + rel_end
            seg_new_start_map[sid] = new_start
            post_cut_segments.append(
                {
                    "segment_id": sid,
                    "start_sec": round(new_start, 3),
                    "end_sec": round(new_end, 3),
                    "text": orig["text"],
                }
            )

        cursor_sec += c_dur

    total_final_sec = round(cursor_sec, 3)

    # Capítulos recalculados para o tempo final pós-corte (sempre iniciando em 00:00)
    raw_chapters = parsed.get("chapters") or []
    chapters: List[Dict[str, Any]] = []
    for ch in raw_chapters:
        ch_title = str(ch.get("title") or "").strip()
        if not ch_title:
            continue
        sid = ch.get("start_segment_id")
        ts_sec = seg_new_start_map.get(int(sid), 0.0) if sid is not None and str(sid).isdigit() else 0.0
        if not chapters:
            ts_sec = 0.0
        elif ts_sec - chapters[-1]["timestamp_sec"] < 10.0:
            continue
        chapters.append(
            {
                "timestamp": _format_mmss(ts_sec),
                "timestamp_sec": round(ts_sec, 2),
                "title": ch_title[:80],
            }
        )

    if not chapters:
        chapters = [{"timestamp": "00:00", "timestamp_sec": 0.0, "title": str(job.get("title") or "Início")[:80]}]
    elif chapters[0]["timestamp"] != "00:00":
        chapters[0]["timestamp"] = "00:00"
        chapters[0]["timestamp_sec"] = 0.0

    cta_seg_id = parsed.get("cta_segment_id")
    cta_timestamp_sec = (
        round(seg_new_start_map[int(cta_seg_id)], 2)
        if cta_seg_id is not None and str(cta_seg_id).isdigit() and int(cta_seg_id) in seg_new_start_map
        else round(total_final_sec * 0.65, 2)
    )

    discarded = parsed.get("discarded_segments") or []
    retakes_count = sum(1 for d in discarded if str(d.get("reason", "")).lower() == "retake")

    # Remapeamento determinístico de `visual_insertions` (e fallback legado `b_rolls`)
    # ancorando cada inserção no `anchor_segment_id` real da linha do tempo PÓS-CORTE
    raw_insertions = parsed.get("visual_insertions") or parsed.get("b_rolls") or []
    visual_insertions: List[Dict[str, Any]] = []
    if visual_density != "off" and isinstance(raw_insertions, list) and total_final_sec >= 5.0:
        min_any_gap = 1.5 if visual_density == "dynamic" else 2.5
        min_broll_gap = 5.0 if visual_density == "dynamic" else 9.0
        allowed_types = {"image_ai_ken_burns", "support_media", "callout_text", "zoom_emphasis"}
        post_seg_by_id = {int(s["segment_id"]): s for s in post_cut_segments}
        candidates: List[Dict[str, Any]] = []

        for idx, raw_item in enumerate(raw_insertions, start=1):
            if not isinstance(raw_item, dict):
                continue
            raw_type = str(raw_item.get("type") or "image_ai_ken_burns").strip().lower()
            if raw_type in ("image_ken_burns", "video_ai", "b_roll", "broll"):
                ins_type = "image_ai_ken_burns"
            elif raw_type in allowed_types:
                ins_type = raw_type
            else:
                ins_type = "image_ai_ken_burns"

            if ins_type == "callout_text" and not enable_callouts:
                continue
            if ins_type == "zoom_emphasis" and not enable_zoom:
                continue

            anchor_sid = raw_item.get("anchor_segment_id")
            start_sec: float
            spoken_excerpt = ""
            if anchor_sid is not None and str(anchor_sid).isdigit() and int(anchor_sid) in post_seg_by_id:
                matched_seg = post_seg_by_id[int(anchor_sid)]
                start_sec = float(matched_seg["start_sec"])
                spoken_excerpt = str(matched_seg.get("text") or "").strip()[:240]
                anchor_sid_int = int(anchor_sid)
            else:
                start_sec = float(raw_item.get("start_sec") or 0.0)
                anchor_sid_int = None
                # Localiza o segmento pós-corte mais próximo para exibir o trecho falado no Storyboard
                nearest = min(
                    post_cut_segments,
                    key=lambda s: abs(float(s["start_sec"]) - start_sec),
                    default=None,
                )
                if nearest:
                    spoken_excerpt = str(nearest.get("text") or "").strip()[:240]
                    anchor_sid_int = int(nearest["segment_id"])

            start_sec = max(1.0, min(max(1.0, total_final_sec - 2.5), start_sec))
            dur_default = 3.5 if ins_type in ("callout_text", "zoom_emphasis") else 4.8
            duration_ins = max(2.0, min(9.0, float(raw_item.get("duration_sec") or dur_default)))
            if start_sec + duration_ins > total_final_sec - 0.4:
                duration_ins = max(2.0, total_final_sec - 0.4 - start_sec)

            callout_style = str(raw_item.get("callout_style") or "ouro_mistico").strip().lower()
            if callout_style not in ("ouro_mistico", "lower_third", "citacao_card"):
                callout_style = "ouro_mistico"

            display_mode = str(raw_item.get("display_mode") or default_display_mode).strip().lower()
            if display_mode not in ("fullscreen", "pip_gold"):
                display_mode = default_display_mode if default_display_mode in ("fullscreen", "pip_gold") else "fullscreen"

            desc_pt = str(raw_item.get("description_pt") or raw_item.get("visual_prompt") or "").strip()[:400]
            prompt_en = str(raw_item.get("visual_prompt_en") or raw_item.get("visual_prompt") or desc_pt).strip()[:1000]
            callout_txt = str(raw_item.get("callout_text") or "").strip()[:120]
            if ins_type == "callout_text" and not callout_txt:
                callout_txt = desc_pt[:60]
            if ins_type == "callout_text" and not callout_txt:
                continue

            candidates.append(
                {
                    "id": f"ins_{idx:02d}",
                    "enabled": True,
                    "anchor_segment_id": anchor_sid_int,
                    "start_sec": round(start_sec, 2),
                    "duration_sec": round(duration_ins, 2),
                    "spoken_excerpt": spoken_excerpt,
                    "type": ins_type,
                    "display_mode": display_mode,
                    "description_pt": desc_pt or (callout_txt if ins_type == "callout_text" else "Zoom leve de ênfase na fala"),
                    "visual_prompt_en": prompt_en,
                    "callout_text": callout_txt,
                    "callout_style": callout_style,
                    "drive_file_id": "",
                    "drive_file_name": "",
                    "broll_asset_filename": "",
                    "preview_url": "",
                    "status": "ready" if ins_type in ("callout_text", "zoom_emphasis") else "pending",
                }
            )

        candidates.sort(key=lambda x: float(x["start_sec"]))
        last_end = -999.0
        last_broll_end = -999.0
        for item in candidates:
            st = float(item["start_sec"])
            is_img_broll = item["type"] in ("image_ai_ken_burns", "support_media")
            if st < last_end + min_any_gap:
                continue
            if is_img_broll and st < last_broll_end + min_broll_gap:
                continue
            visual_insertions.append(item)
            item_end = st + float(item["duration_sec"])
            last_end = item_end
            if is_img_broll:
                last_broll_end = item_end

    edit_plan = {
        "job_id": job.get("id"),
        "pauta_id": job.get("pauta_v2_id"),
        "creator_id": job.get("condomino_id"),
        "program_name": job.get("program_name"),
        "format": job.get("format"),
        "mode": job.get("mode"),
        "drive_context": {
            "source_file_id": job.get("source_drive_file_id"),
            "source_drive_files": job.get("source_drive_files") or [],
            "creator_root_folder_id": job.get("creator_root_folder_id"),
            "output_folder_hierarchy": job.get("output_folder_hierarchy"),
        },
        "dna_preset": preset,
        "duration_original_sec": round(duration_sec, 2),
        "duration_final_sec": round(total_final_sec, 2),
        "retakes_removed_count": retakes_count,
        "cuts_to_keep": cuts_to_keep,
        "discarded_segments": discarded,
        "chapters": chapters,
        "cta_timestamp_sec": cta_timestamp_sec,
        "shopping_or_qr_markers": parsed.get("shopping_or_qr_markers") or [],
        "visual_insertions": visual_insertions,
        "b_rolls": visual_insertions,
        "editorial_summary": str(parsed.get("editorial_summary") or "Cortes e normalização aplicados conforme DNA do programa."),
    }

    usage = getattr(response, "usage_metadata", None)
    telemetry = {
        "model": used_model,
        "prompt_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
        "completion_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
        "latency_ms": int((time.time() - started) * 1000),
    }

    return edit_plan, post_cut_segments, telemetry
