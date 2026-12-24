import json
import os
import shutil
import time
from pathlib import Path
from typing import Any, Dict

from src.audio_transcribe import (
    build_srt_from_segments,
    build_txt_from_segments,
    detect_speech_blocks,
    extract_lightweight_audio,
    parse_srt_to_segments,
    probe_video_info,
    transcribe_audio_with_gemini,
)
from src.drive_io import (
    build_drive_service,
    download_drive_file,
    download_logo_or_data_url,
    ensure_output_folder_hierarchy,
    find_or_create_folder,
    upload_file_to_folder,
)
from src.edl_planner import build_edit_plan_with_skill7
from src.portal_client import PortalClient
from src.renderer import concat_raw_source_videos, render_edited_video
from src.subtitle_ass import generate_ass_subtitles


def _prepare_assets(
    drive_service,
    assets_cfg: Dict[str, Any],
    portal_base_url: str,
    assets_dir: Path,
) -> Dict[str, Any]:
    """Baixa todos os artefatos ativos configurados no Portal (logos, vinhetas, avatares fundo verde, trilha)."""
    resolved: Dict[str, Any] = {"chromakey_overlays": []}
    if not assets_cfg:
        return resolved

    for logo_key in ("cosmo_logo", "creator_logo"):
        cfg = assets_cfg.get(logo_key) or {}
        if cfg.get("enabled"):
            dest = assets_dir / f"{logo_key}.png"
            path = download_logo_or_data_url(
                drive_service,
                str(cfg.get("drive_file_id") or ""),
                str(cfg.get("source_url") or ""),
                portal_base_url,
                dest,
            )
            if path and path.exists():
                resolved[logo_key] = {**cfg, "path": str(path)}

    intro_cfg = assets_cfg.get("intro_video") or {}
    intro_fid = str(intro_cfg.get("drive_file_id") or "").strip()
    if intro_cfg.get("enabled") and intro_fid:
        dest = assets_dir / "intro.mp4"
        print(f"[Assets] Baixando vinheta de abertura (drive_file_id={intro_fid})...", flush=True)
        download_drive_file(drive_service, intro_fid, dest)
        if not dest.exists() or dest.stat().st_size == 0:
            raise RuntimeError(f"Vinheta de abertura ({intro_fid}) baixada vazia.")
        resolved["intro_video_path"] = str(dest)
        print(f"[Assets] Vinheta de abertura pronta: {dest.stat().st_size} bytes.", flush=True)
    else:
        print(f"[Assets] Vinheta de abertura desabilitada ou sem drive_file_id (enabled={intro_cfg.get('enabled')}, id='{intro_fid}').", flush=True)

    outro_cfg = assets_cfg.get("outro_video") or {}
    outro_fid = str(outro_cfg.get("drive_file_id") or "").strip()
    if outro_cfg.get("enabled") and outro_fid:
        dest = assets_dir / "outro.mp4"
        print(f"[Assets] Baixando vinheta de encerramento (drive_file_id={outro_fid})...", flush=True)
        download_drive_file(drive_service, outro_fid, dest)
        if not dest.exists() or dest.stat().st_size == 0:
            raise RuntimeError(f"Vinheta de encerramento ({outro_fid}) baixada vazia.")
        resolved["outro_video_path"] = str(dest)
        print(f"[Assets] Vinheta de encerramento pronta: {dest.stat().st_size} bytes.", flush=True)
    else:
        print(f"[Assets] Vinheta de encerramento desabilitada ou sem drive_file_id (enabled={outro_cfg.get('enabled')}, id='{outro_fid}').", flush=True)

    bg_cfg = assets_cfg.get("background_music") or {}
    if bg_cfg.get("enabled") and bg_cfg.get("drive_file_id"):
        dest = assets_dir / "bgm.mp3"
        download_drive_file(drive_service, str(bg_cfg["drive_file_id"]), dest)
        resolved["background_music"] = {**bg_cfg, "path": str(dest)}

    for idx, ov in enumerate(assets_cfg.get("chromakey_overlays") or []):
        if not ov.get("enabled") or not ov.get("drive_file_id"):
            continue
        dest = assets_dir / f"chroma_{idx}.mp4"
        download_drive_file(drive_service, str(ov["drive_file_id"]), dest)
        resolved["chromakey_overlays"].append({**ov, "path": str(dest)})

    return resolved


def _prepare_visual_insertions(
    portal: PortalClient,
    drive_service,
    job_id: str,
    edit_plan: Dict[str, Any],
    brolls_dir: Path,
) -> list:
    """
    Baixa imagens aprovadas para `visual_insertions`:
    - `image_ai_ken_burns`: baixa do storage protegido do Portal (`broll_asset_filename`);
    - `support_media`: baixa do Google Drive (`drive_file_id`).
    Retorna lista pronta para o renderer e para upload na subpasta `brolls/` do Drive.
    """
    raw_items = edit_plan.get("visual_insertions") or []
    if not isinstance(raw_items, list):
        return []

    brolls_dir.mkdir(parents=True, exist_ok=True)
    resolved = []
    for idx, item in enumerate(raw_items, start=1):
        if not isinstance(item, dict) or item.get("enabled") is False:
            continue
        ins_type = str(item.get("type") or "")
        entry = dict(item)

        if ins_type == "image_ai_ken_burns":
            fname = str(item.get("broll_asset_filename") or "").strip()
            if fname:
                local_img = portal.download_broll_asset(job_id, fname, brolls_dir / fname)
                if local_img and local_img.exists():
                    entry["local_image_path"] = str(local_img)
        elif ins_type == "support_media":
            fid = str(item.get("drive_file_id") or "").strip()
            if fid:
                ext = Path(str(item.get("drive_file_name") or "anexo.png")).suffix or ".png"
                dest = brolls_dir / f"support_{idx:02d}{ext}"
                try:
                    download_drive_file(drive_service, fid, dest)
                    if dest.exists():
                        entry["local_image_path"] = str(dest)
                except Exception as exc:
                    print(f"[Worker] Aviso ao baixar anexo Drive {fid}: {exc}", flush=True)

        resolved.append(entry)
    return resolved


def process_single_job(portal: PortalClient, job: Dict[str, Any]) -> None:
    job_id = str(job["id"])
    phase = str(job.get("phase") or "full")
    work_root = Path(os.environ.get("WORK_ROOT", "/tmp/egregora_work"))
    work_dir = work_root / job_id
    assets_dir = work_dir / "assets"
    brolls_dir = work_dir / "brolls"

    try:
        work_dir.mkdir(parents=True, exist_ok=True)
        assets_dir.mkdir(parents=True, exist_ok=True)
        drive = build_drive_service(oauth_access_token=job.get("drive_oauth_access_token"))

        # 1. Download do(s) vídeo(s) bruto(s) do Google Drive (suporta Cenário A multi-arquivo ordenado)
        source_files = job.get("source_drive_files") or []
        if not isinstance(source_files, list) or len(source_files) == 0:
            source_files = [
                {
                    "id": str(job["source_drive_file_id"]),
                    "name": str(job.get("source_drive_file_name") or "bruto.mp4"),
                }
            ]

        downloaded_parts = []
        total_parts = len(source_files)
        for p_idx, sf in enumerate(source_files, start=1):
            fid = str(sf.get("id") or "").strip()
            if not fid:
                continue
            label = (
                "Baixando vídeo bruto do Google Drive..."
                if total_parts == 1
                else f"Baixando parte {p_idx} de {total_parts} do Google Drive..."
            )
            portal.report_progress(job_id, "DOWNLOADING", 8 + int((p_idx / max(1, total_parts)) * 10), label)
            part_dest = work_dir / (f"bruto_part_{p_idx:02d}.mp4" if total_parts > 1 else "bruto.mp4")
            downloaded_parts.append(download_drive_file(drive, fid, part_dest))

        if total_parts > 1:
            portal.report_progress(
                job_id,
                "DOWNLOADING",
                20,
                f"Unindo {total_parts} partes gravadas na ordem selecionada...",
            )
        raw_video_path = concat_raw_source_videos(downloaded_parts, work_dir)
        video_info = probe_video_info(raw_video_path)
        duration_orig = float(video_info.get("duration_sec") or 0.0)

        edit_plan = job.get("existing_edit_plan")
        transcript_srt = job.get("existing_transcript_srt") or ""
        post_cut_segments = parse_srt_to_segments(transcript_srt) if transcript_srt else []
        transcript_txt = build_txt_from_segments(post_cut_segments) if post_cut_segments else ""
        telemetry_total = {"model": "gemini-flash-latest", "prompt_tokens": 0, "completion_tokens": 0, "latency_ms": 0}

        if phase in ("full", "plan_only") or not edit_plan:
            # 2. Extração de áudio leve + Detecção de silêncios reais + Transcrição via Gemini
            portal.report_progress(job_id, "TRANSCRIBING", 30, "Analisando silêncios reais do áudio e transcrevendo...")
            audio_mp3 = extract_lightweight_audio(raw_video_path, work_dir / "audio.mp3")
            speech_blocks = detect_speech_blocks(audio_mp3, duration_orig)
            raw_segments, t_trans = transcribe_audio_with_gemini(audio_mp3, duration_orig)

            # 3. Agente Montador (Skill 7) gera o edit_plan.json ancorado nos silêncios reais
            portal.report_progress(job_id, "PLANNING", 45, "Skill 7 analisando roteiro e ancorando cortes nos silêncios reais...")
            edit_plan, post_cut_segments, t_plan = build_edit_plan_with_skill7(
                job, raw_segments, duration_orig, speech_blocks=speech_blocks
            )

            transcript_txt = build_txt_from_segments(post_cut_segments)
            transcript_srt = build_srt_from_segments(post_cut_segments)
            telemetry_total = {
                "model": t_plan.get("model") or t_trans.get("model"),
                "prompt_tokens": int(t_trans.get("prompt_tokens", 0)) + int(t_plan.get("prompt_tokens", 0)),
                "completion_tokens": int(t_trans.get("completion_tokens", 0)) + int(t_plan.get("completion_tokens", 0)),
                "latency_ms": int(t_trans.get("latency_ms", 0)) + int(t_plan.get("latency_ms", 0)),
            }

            pause = bool(job.get("require_plan_approval")) and phase == "plan_only"
            portal.submit_plan(
                job_id=job_id,
                edit_plan=edit_plan,
                transcript_txt=transcript_txt,
                transcript_srt=transcript_srt,
                chapters=edit_plan.get("chapters") or [],
                duration_original_sec=duration_orig,
                duration_final_sec=float(edit_plan.get("duration_final_sec") or duration_orig),
                retakes_removed_count=int(edit_plan.get("retakes_removed_count") or 0),
                pause_for_approval=pause,
            )

            if pause:
                print(f"[Worker] Job {job_id} pausado aguardando aprovação do plano pela Gestão.", flush=True)
                return

        # 4. Preparar artefatos (logos, vinhetas, avatares, trilha), B-Rolls aprovados e Legendas/Letreiros .ass
        portal.report_progress(job_id, "RENDERING", 62, "Preparando artefatos, B-Rolls aprovados e letreiros...")
        is_hybrid = str(job.get("mode") or "") == "ia_pre_edicao"
        resolved_assets = (
            {}
            if is_hybrid
            else _prepare_assets(
                drive,
                job.get("assets") or {},
                str(job.get("portal_base_url") or ""),
                assets_dir,
            )
        )
        resolved_insertions = _prepare_visual_insertions(
            portal=portal,
            drive_service=drive,
            job_id=job_id,
            edit_plan=edit_plan,
            brolls_dir=brolls_dir,
        )

        ass_path = None
        if not is_hybrid:
            preset = edit_plan.get("dna_preset") or {}
            include_subs = bool(preset.get("burn_subtitles", True)) and bool(post_cut_segments)
            callout_items = [
                ins for ins in resolved_insertions if ins.get("type") == "callout_text"
            ]
            if include_subs or callout_items:
                ass_path = generate_ass_subtitles(
                    post_cut_segments,
                    work_dir / "legendas.ass",
                    video_format=str(edit_plan.get("format") or "short_9_16"),
                    style_name=str(preset.get("subtitle_style") or "cosmo_clean_gold"),
                    include_subtitles=include_subs,
                    callouts=callout_items,
                )

        # 5. Renderização determinística FFmpeg
        portal.report_progress(job_id, "RENDERING", 75, "Renderizando vídeo final no FFmpeg (B-Rolls, letreiros, -14 LUFS)...")
        final_video_path = render_edited_video(
            raw_video_path=raw_video_path,
            work_dir=work_dir,
            edit_plan=edit_plan,
            video_info=video_info,
            ass_path=ass_path,
            resolved_assets=resolved_assets,
            resolved_insertions=[] if is_hybrid else resolved_insertions,
        )
        final_info = probe_video_info(final_video_path)

        # 6. Upload automático para `VIDEOS > EDITADOS IA > {slug}` (SEM seo_otimizador/thumbnail)
        # Renova o access token OAuth imediatamente antes do upload para nunca expirar durante renders longos
        portal.report_progress(job_id, "UPLOADING", 88, "Criando pasta VIDEOS > EDITADOS IA e enviando entregáveis...")
        fresh_drive_token = portal.get_fresh_drive_token() or job.get("drive_oauth_access_token")
        drive_upload = build_drive_service(oauth_access_token=fresh_drive_token)

        hierarchy = job.get("output_folder_hierarchy") or ["VIDEOS", "EDITADOS IA", job.get("output_subfolder_name") or job_id]
        out_folder_id, out_folder_url = ensure_output_folder_hierarchy(
            drive_upload,
            str(job["creator_root_folder_id"]),
            hierarchy,
        )

        video_uploaded = upload_file_to_folder(drive_upload, out_folder_id, final_video_path, "video/mp4")

        txt_path = work_dir / "transcricao.txt"
        txt_path.write_text(transcript_txt or "", encoding="utf-8")
        upload_file_to_folder(drive_upload, out_folder_id, txt_path, "text/plain")

        srt_path = work_dir / "transcricao.srt"
        srt_path.write_text(transcript_srt or "", encoding="utf-8")
        upload_file_to_folder(drive_upload, out_folder_id, srt_path, "application/x-subrip")

        plan_path = work_dir / "edit_plan.json"
        plan_path.write_text(json.dumps(edit_plan, ensure_ascii=False, indent=2), encoding="utf-8")
        upload_file_to_folder(drive_upload, out_folder_id, plan_path, "application/json")

        # Sobe também as imagens B-Roll aprovadas em `brolls/` (auditoria e uso por editor humano no modo híbrido)
        uploaded_brolls = [
            ins for ins in resolved_insertions if ins.get("local_image_path") and Path(ins["local_image_path"]).exists()
        ]
        if uploaded_brolls:
            brolls_folder_id = find_or_create_folder(drive_upload, out_folder_id, "brolls")
            for b_idx, ins in enumerate(uploaded_brolls, start=1):
                lp = Path(ins["local_image_path"])
                mm = int(float(ins.get("start_sec") or 0) // 60)
                ss = int(float(ins.get("start_sec") or 0) % 60)
                ext = lp.suffix or ".png"
                mime = "image/jpeg" if ext.lower() in (".jpg", ".jpeg") else "image/webp" if ext.lower() == ".webp" else "image/png"
                upload_file_to_folder(
                    drive_upload,
                    brolls_folder_id,
                    lp,
                    mime,
                    remote_name=f"{mm:02d}m{ss:02d}s_broll_{b_idx:02d}{ext}",
                )

        # 7. Notifica conclusão ao Portal (move para Aguardando Aprovação da Gestão)
        portal.complete_job(
            job_id,
            {
                "output_drive_folder_id": out_folder_id,
                "output_drive_folder_url": out_folder_url,
                "output_video_file_id": video_uploaded["id"],
                "output_video_url": video_uploaded["url"],
                "duration_original_sec": round(duration_orig, 2),
                "duration_final_sec": round(float(final_info.get("duration_sec") or edit_plan.get("duration_final_sec") or 0), 2),
                "retakes_removed_count": int(edit_plan.get("retakes_removed_count") or 0),
                "transcript_txt": transcript_txt or None,
                "transcript_srt": transcript_srt or None,
                "chapters": edit_plan.get("chapters") or [],
                "edit_plan": edit_plan,
                "telemetry": telemetry_total,
            },
        )
        print(f"[Worker] Job {job_id} concluído com sucesso -> {out_folder_url}", flush=True)
    except Exception as exc:
        print(f"[Worker] Erro no job {job_id}: {exc}", flush=True)
        portal.fail_job(job_id, str(exc))
        raise
    finally:
        # Limpeza obrigatória de disco em qualquer cenário (sucesso ou erro)
        shutil.rmtree(work_dir, ignore_errors=True)


def main() -> None:
    mode = os.environ.get("WORKER_MODE", "cloud_run_job").strip().lower()
    portal = PortalClient()

    if mode == "poll":
        interval = max(5, int(os.environ.get("POLL_INTERVAL_SEC", "15")))
        print(f"[Worker] Iniciado em modo POLL (Oracle/VPS) a cada {interval}s...", flush=True)
        while True:
            try:
                job = portal.claim_job()
                if job:
                    process_single_job(portal, job)
                else:
                    time.sleep(interval)
            except Exception as exc:
                print(f"[Worker] Erro no ciclo poll: {exc}", flush=True)
                time.sleep(interval)
    else:
        job_id = os.environ.get("JOB_ID", "").strip()
        phase = os.environ.get("JOB_PHASE", "").strip() or None
        if not job_id:
            raise RuntimeError("WORKER_MODE=cloud_run_job exige JOB_ID na variável de ambiente.")
        job = portal.claim_job(job_id=job_id, phase=phase)
        if not job:
            print(f"[Worker] Job {job_id} não está elegível para execução.", flush=True)
            return
        process_single_job(portal, job)


if __name__ == "__main__":
    main()
