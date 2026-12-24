import statistics
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from src.audio_transcribe import probe_video_info


def _detect_chroma_key_from_corners(
    video_path: Path,
    fallback_hex: str = "00FF00",
    fallback_sim: float = 0.28,
    fallback_blend: float = 0.06,
) -> Tuple[str, float, float, bool]:
    """
    Amostra um frame real do avatar (64x64 RGB24 via FFmpeg) e lê a mediana RGB dos 4 cantos
    (ignorando os 2px mais externos por segurança contra artefato de borda H.264).
    Retorna (hex_color, similarity, blend, is_green_screen).
    Elimina o retângulo verde translúcido causado por diferença entre #00FF00 e o verde real do MP4.
    """
    try:
        proc = subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-ss",
                "0.5",
                "-i",
                str(video_path),
                "-vframes",
                "1",
                "-vf",
                "scale=64:64",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "pipe:1",
            ],
            capture_output=True,
            shell=False,
        )
        raw = proc.stdout or b""
        if len(raw) < 64 * 64 * 3:
            # Tenta o primeiro frame (caso vídeo seja mais curto que 0.5s)
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-i",
                    str(video_path),
                    "-vframes",
                    "1",
                    "-vf",
                    "scale=64:64",
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgb24",
                    "pipe:1",
                ],
                capture_output=True,
                shell=False,
            )
            raw = proc.stdout or b""
        if len(raw) < 64 * 64 * 3:
            return fallback_hex, fallback_sim, fallback_blend, True

        # Amostra 4 blocos de 8x8 próximos aos 4 cantos (margem de 3px das bordas)
        rs: List[int] = []
        gs: List[int] = []
        bs: List[int] = []
        corner_ranges = [
            (range(3, 11), range(3, 11)),      # top-left
            (range(53, 61), range(3, 11)),     # top-right
            (range(3, 11), range(53, 61)),     # bottom-left
            (range(53, 61), range(53, 61)),    # bottom-right
        ]
        for xs, ys in corner_ranges:
            for y in ys:
                for x in xs:
                    idx = (y * 64 + x) * 3
                    rs.append(raw[idx])
                    gs.append(raw[idx + 1])
                    bs.append(raw[idx + 2])

        med_r = int(round(statistics.median(rs)))
        med_g = int(round(statistics.median(gs)))
        med_b = int(round(statistics.median(bs)))

        is_green = med_g > med_r + 18 and med_g > med_b + 18
        if not is_green:
            return fallback_hex, fallback_sim, fallback_blend, True

        # Calcula dispersão de cor no fundo (sombras/gradientes de IA) para calibrar similarity
        diffs = [
            max(abs(r - med_r), abs(g - med_g), abs(b - med_b)) / 255.0
            for r, g, b in zip(rs, gs, bs)
        ]
        p90_diff = sorted(diffs)[int(len(diffs) * 0.90)]
        # Similarity generosa o suficiente para limpar sombras/gradientes sem comer o boneco
        sim = max(0.18, min(0.36, 0.16 + p90_diff * 1.4))
        blend = 0.05

        hex_color = f"{med_r:02X}{med_g:02X}{med_b:02X}"
        print(
            f"[Renderer] Chromakey auto-calibrado de {video_path.name}: 0x{hex_color} (sim={sim:.2f}, blend={blend:.2f}, p90={p90_diff:.2f})",
            flush=True,
        )
        return hex_color, sim, blend, True
    except Exception as exc:
        print(f"[Renderer] Aviso na auto-detecção de chromakey: {exc}", flush=True)
        return fallback_hex, fallback_sim, fallback_blend, True


def _run_ffmpeg(args: List[str]) -> None:
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args]
    proc = subprocess.run(cmd, capture_output=True, text=True, shell=False)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg falhou: {proc.stderr[-1000:]}")


def _overlay_xy(position: str, margin: int = 36) -> str:
    pos = str(position or "top_right")
    mapping = {
        "top_left": f"{margin}:{margin}",
        "top_center": f"(W-w)/2:{margin}",
        "top_right": f"W-w-{margin}:{margin}",
        "bottom_left": f"{margin}:H-h-{margin}",
        "bottom_center": f"(W-w)/2:H-h-{margin}",
        "bottom_right": f"W-w-{margin}:H-h-{margin}",
    }
    return mapping.get(pos, f"W-w-{margin}:{margin}")


def _escape_filter_path(path: Path) -> str:
    # Escapa dois-pontos e barras para filtros FFmpeg (ex.: ass=...)
    return str(path).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")


def _sanitize_source_colorspace(
    raw_video_path: Path,
    work_dir: Path,
    video_info: Dict[str, Any],
) -> Path:
    """
    Corrige metadados de cor inválidos ('reserved' / ausentes) comuns em vídeos de celular
    via remux instantâneo (sem recodificar) usando bitstream filter h264_metadata/hevc_metadata.
    """
    cs = str(video_info.get("color_space") or "").lower()
    codec = str(video_info.get("video_codec") or "").lower()
    if cs and cs not in ("reserved", "unknown", "unspecified"):
        return raw_video_path

    bsf = None
    if codec == "h264":
        bsf = "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1"
    elif codec in ("hevc", "h265"):
        bsf = "hevc_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1"

    if not bsf:
        return raw_video_path

    fixed_path = work_dir / "bruto_colorfixed.mp4"
    try:
        _run_ffmpeg(
            [
                "-i",
                str(raw_video_path),
                "-c",
                "copy",
                "-bsf:v",
                bsf,
                str(fixed_path),
            ]
        )
        if fixed_path.exists() and fixed_path.stat().st_size > 0:
            print(f"[Renderer] Metadado de cor '{cs or 'vazio'}' corrigido via {bsf}.", flush=True)
            return fixed_path
    except Exception as exc:
        print(f"[Renderer] Aviso ao corrigir bitstream de cor (seguindo com input flags): {exc}", flush=True)
    return raw_video_path


def _normalize_video_clip(
    input_path: Path,
    output_path: Path,
    target_w: int,
    target_h: int,
    crop_mode: str = "auto",
    is_vertical_source: bool = False,
    target_lufs: float = -14.0,
) -> Path:
    """Padroniza qualquer clipe (ou vinheta, mesmo sem áudio) para H.264 30fps yuv420p + AAC 48kHz stereo -14 LUFS."""
    clip_info = probe_video_info(input_path)
    safe_clip = _sanitize_source_colorspace(input_path, output_path.parent, clip_info)
    has_audio = bool(clip_info.get("has_audio"))

    if target_h > target_w:
        # Alvo Short 9:16 (1080x1920)
        if crop_mode == "keep_original" or is_vertical_source:
            vf = (
                f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
                f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p"
            )
        else:
            vf = (
                f"scale={target_w}:{target_h}:force_original_aspect_ratio=increase,"
                f"crop={target_w}:{target_h},setsar=1,fps=30,format=yuv420p"
            )
    else:
        vf = (
            f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
            f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p"
        )

    if has_audio:
        _run_ffmpeg(
            [
                "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                "-i", str(safe_clip),
                "-vf", vf,
                "-af", f"loudnorm=I={target_lufs}:TP=-1.5:LRA=11,aresample=48000",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
                "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-ar", "48000",
                "-movflags", "+faststart",
                str(output_path),
            ]
        )
    else:
        # Vinheta muda: sintetiza silêncio estéreo 48kHz para não quebrar o concat
        _run_ffmpeg(
            [
                "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                "-i", str(safe_clip),
                "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                "-map", "0:v:0", "-map", "1:a:0", "-shortest",
                "-vf", vf,
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
                "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-ar", "48000",
                "-movflags", "+faststart",
                str(output_path),
            ]
        )
    return output_path


def concat_raw_source_videos(part_paths: List[Path], work_dir: Path) -> Path:
    """
    Cenário A (Multi-arquivo): se o criador gravou o mesmo vídeo em 2+ partes,
    normaliza cada parte para o mesmo padrão técnico (H.264 30fps BT.709 + AAC 48kHz stereo)
    e concatena na ordem exata escolhida pelo Admin antes da transcrição/decupagem.
    """
    if not part_paths:
        raise RuntimeError("Nenhum arquivo de vídeo bruto fornecido para processamento.")
    if len(part_paths) == 1:
        return part_paths[0]

    first_info = probe_video_info(part_paths[0])
    is_vert = bool(first_info.get("is_vertical"))
    target_w, target_h = (1080, 1920) if is_vert else (1920, 1080)

    parts_dir = work_dir / "source_parts_norm"
    parts_dir.mkdir(parents=True, exist_ok=True)
    norm_files: List[Path] = []

    for idx, p in enumerate(part_paths, start=1):
        out_p = parts_dir / f"part_norm_{idx:02d}.mp4"
        p_info = probe_video_info(p)
        _normalize_video_clip(
            p,
            out_p,
            target_w=target_w,
            target_h=target_h,
            crop_mode="keep_original",
            is_vertical_source=bool(p_info.get("is_vertical")),
            target_lufs=-16.0,
        )
        norm_files.append(out_p)

    concat_txt = work_dir / "concat_raw_parts.txt"
    concat_txt.write_text(
        "\n".join(f"file '{str(p).replace(chr(39), '')}'" for p in norm_files) + "\n",
        encoding="utf-8",
    )
    merged = work_dir / "bruto_unido.mp4"
    _run_ffmpeg(
        [
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            str(merged),
        ]
    )
    print(f"[Renderer] {len(part_paths)} partes brutas unidas em {merged.name} ({target_w}x{target_h}).", flush=True)
    return merged


def _build_ken_burns_broll_clip(
    image_path: Path,
    output_path: Path,
    target_w: int,
    target_h: int,
    duration_sec: float,
    display_mode: str = "fullscreen",
    is_short: bool = False,
) -> Path:
    """
    Transforma uma imagem estática (B-Roll IA ou Foto do Drive) em um clipe H.264 30fps
    com movimento Ken Burns suave (1.0x -> 1.07x).
    - `fullscreen`: preenche todo o quadro (target_w x target_h).
    - `pip_gold`: cria janela destacada com moldura Ouro Cosmo (#E2B042) mantendo o apresentador visível.
    """
    dur = max(1.8, min(15.0, float(duration_sec or 4.5)))
    frames = max(30, int(round(dur * 30)))

    if display_mode == "pip_gold":
        box_w = int(target_w * (0.76 if is_short else 0.44))
        box_w = max(320, (box_w // 2) * 2)
        box_h = int(round(box_w * (9 / 16)))
        box_h = max(200, (box_h // 2) * 2)
        zoom_step = round(0.065 / max(1, frames), 6)
        vf = (
            f"scale={box_w * 2}:{box_h * 2}:force_original_aspect_ratio=increase,"
            f"crop={box_w * 2}:{box_h * 2},"
            f"zoompan=z='min(zoom+{zoom_step},1.08)':d={frames}:"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={box_w}x{box_h}:fps=30,"
            f"pad=iw+12:ih+12:6:6:color=#E2B042,format=yuv420p"
        )
    else:
        zoom_step = round(0.075 / max(1, frames), 6)
        vf = (
            f"scale={target_w * 2}:{target_h * 2}:force_original_aspect_ratio=increase,"
            f"crop={target_w * 2}:{target_h * 2},"
            f"zoompan=z='min(zoom+{zoom_step},1.09)':d={frames}:"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={target_w}x{target_h}:fps=30,"
            f"format=yuv420p"
        )

    _run_ffmpeg(
        [
            "-loop",
            "1",
            "-i",
            str(image_path),
            "-vf",
            vf,
            "-t",
            f"{dur:.2f}",
            "-r",
            "30",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "19",
            "-pix_fmt",
            "yuv420p",
            "-an",
            str(output_path),
        ]
    )
    return output_path


def _build_zoom_emphasis_filter(
    zoom_windows: List[Dict[str, Any]],
    target_w: int,
    target_h: int,
) -> Optional[str]:
    """
    Constrói expressão determinística de zoom suave (1.00x -> 1.09x com rampa 0.35s)
    focada no terço superior/rosto do apresentador apenas nos trechos marcados.
    """
    if not zoom_windows:
        return None
    terms: List[str] = []
    for z in zoom_windows[:15]:
        s = max(0.0, float(z.get("start_sec") or 0.0))
        d = max(1.5, min(10.0, float(z.get("duration_sec") or 3.5)))
        e = s + d
        # Envelope suave 0 -> 1 -> 0 (rampa de 0.35s na entrada e na saída)
        terms.append(
            f"(between(t,{s:.2f},{e:.2f})*min(1,min((t-{s:.2f})/0.35,({e:.2f}-t)/0.35)))"
        )
    if not terms:
        return None
    env_expr = "+".join(terms)
    factor_expr = f"(1+0.09*min(1,{env_expr}))"
    return (
        f"scale=w='trunc({target_w}*{factor_expr}/2)*2':"
        f"h='trunc({target_h}*{factor_expr}/2)*2':eval=frame,"
        f"crop={target_w}:{target_h}:(iw-ow)/2:(ih-oh)*0.30"
    )


def render_edited_video(
    raw_video_path: Path,
    work_dir: Path,
    edit_plan: Dict[str, Any],
    video_info: Dict[str, Any],
    ass_path: Optional[Path],
    resolved_assets: Dict[str, Any],
    resolved_insertions: Optional[List[Dict[str, Any]]] = None,
) -> Path:
    """
    Executa a renderização determinística completa via FFmpeg (shell=False):
    1) Recorta cada intervalo `cuts_to_keep` aplicando enquadramento 9:16/16:9 e micro-fade de áudio;
    2) Concatena os trechos com normalização -14 LUFS;
    3) Aplica artefatos configurados no Portal (Chancela Cosmo, Logo do Criador,
       Avatares animados .mp4 com fundo verde via `chromakey`, legendas `.ass` e trilha opcional);
    4) Normaliza e anexa Vinheta de Abertura (`intro`) e Vinheta de Encerramento (`outro`).
    """
    video_format = str(edit_plan.get("format") or "short_9_16")
    is_short = video_format == "short_9_16"
    target_w, target_h = (1080, 1920) if is_short else (1920, 1080)

    preset = edit_plan.get("dna_preset") or {}
    crop_mode = str(preset.get("crop_mode") or "auto")
    crossfade_sec = max(0.0, float(preset.get("crossfade_ms", 25)) / 1000.0)
    target_lufs = float(preset.get("target_lufs", -14.0))
    cuts = edit_plan.get("cuts_to_keep") or []
    if not cuts:
        cuts = [{"start_sec": 0.0, "end_sec": float(video_info.get("duration_sec") or 60.0)}]

    # 1. Sanitizar metadado de cor (celular 'reserved') e extrair cada segmento
    safe_source_path = _sanitize_source_colorspace(raw_video_path, work_dir, video_info)
    seg_files: List[Path] = []
    segs_dir = work_dir / "segments"
    segs_dir.mkdir(parents=True, exist_ok=True)

    is_vertical = bool(video_info.get("is_vertical"))
    if is_short:
        if crop_mode == "keep_original" or is_vertical:
            base_vf = (
                f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
                f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p"
            )
        else:
            base_vf = (
                f"scale={target_w}:{target_h}:force_original_aspect_ratio=increase,"
                f"crop={target_w}:{target_h},setsar=1,fps=30,format=yuv420p"
            )
    else:
        base_vf = (
            f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
            f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p"
        )

    for idx, cut in enumerate(cuts, start=1):
        start_s = max(0.0, float(cut["start_sec"]))
        end_s = max(start_s + 0.25, float(cut["end_sec"]))
        dur_s = end_s - start_s
        fade_d = min(crossfade_sec, dur_s * 0.2)
        fade_out_start = max(0.0, dur_s - fade_d)

        af_parts = ["aresample=48000"]
        if fade_d >= 0.005:
            af_parts.append(f"afade=t=in:st=0:d={fade_d:.3f}")
            af_parts.append(f"afade=t=out:st={fade_out_start:.3f}:d={fade_d:.3f}")

        seg_out = segs_dir / f"seg_{idx:04d}.mp4"
        _run_ffmpeg(
            [
                "-ss",
                f"{start_s:.3f}",
                "-to",
                f"{end_s:.3f}",
                "-color_range",
                "tv",
                "-colorspace",
                "bt709",
                "-color_primaries",
                "bt709",
                "-color_trc",
                "bt709",
                "-i",
                str(safe_source_path),
                "-vf",
                base_vf,
                "-af",
                ",".join(af_parts),
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "19",
                "-pix_fmt",
                "yuv420p",
                "-colorspace",
                "bt709",
                "-color_primaries",
                "bt709",
                "-color_trc",
                "bt709",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-ac",
                "2",
                "-ar",
                "48000",
                str(seg_out),
            ]
        )
        seg_files.append(seg_out)

    # 2. Concatenar segmentos cortados + normalizar áudio para -14 LUFS
    concat_list = work_dir / "concat_body.txt"
    concat_list.write_text(
        "\n".join(f"file '{str(p).replace(chr(39), '')}'" for p in seg_files) + "\n",
        encoding="utf-8",
    )
    body_concat = work_dir / "body_concat.mp4"
    _run_ffmpeg(
        [
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c:v",
            "copy",
            "-af",
            f"loudnorm=I={target_lufs}:TP=-1.5:LRA=11,aresample=48000",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ac",
            "2",
            "-ar",
            "48000",
            str(body_concat),
        ]
    )

    # 3. Aplicar Zoom de Ênfase, B-Rolls (Ken Burns Tela Cheia / PiP), Legendas + Letreiros (.ass),
    #    Branding (Logo Cosmo + Logo Criador), Avatares Chromakey e Trilha
    body_styled = work_dir / "body_styled.mp4"
    inputs: List[str] = ["-i", str(body_concat)]
    filter_chains: List[str] = []
    current_v = "[0:v]"
    current_a = "[0:a]"
    next_input_idx = 1

    active_insertions = [
        ins for ins in (resolved_insertions or []) if ins.get("enabled", True)
    ]

    # 3.0 Zoom de Ênfase suave no rosto do apresentador (custo zero de IA)
    zoom_items = [ins for ins in active_insertions if ins.get("type") == "zoom_emphasis"]
    zoom_vf = _build_zoom_emphasis_filter(zoom_items, target_w, target_h)
    if zoom_vf:
        filter_chains.append(f"{current_v}{zoom_vf}[v_zoom]")
        current_v = "[v_zoom]"

    # 3.1 B-Rolls com imagem aprovada (Nano Banana ou Anexo Drive) -> Ken Burns + crossfade suave
    broll_items = [
        ins
        for ins in active_insertions
        if ins.get("type") in ("image_ai_ken_burns", "support_media")
        and ins.get("local_image_path")
        and Path(ins["local_image_path"]).exists()
    ]
    if broll_items:
        broll_clips_dir = work_dir / "broll_clips"
        broll_clips_dir.mkdir(parents=True, exist_ok=True)
        for b_idx, ins in enumerate(broll_items):
            img_path = Path(ins["local_image_path"])
            start_s = max(0.0, float(ins.get("start_sec") or 0.0))
            dur_s = max(1.8, min(15.0, float(ins.get("duration_sec") or 4.5)))
            d_mode = str(ins.get("display_mode") or "fullscreen").lower()
            kb_clip = broll_clips_dir / f"broll_{b_idx:02d}.mp4"
            _build_ken_burns_broll_clip(
                image_path=img_path,
                output_path=kb_clip,
                target_w=target_w,
                target_h=target_h,
                duration_sec=dur_s,
                display_mode=d_mode,
                is_short=is_short,
            )

            inputs.extend(["-i", str(kb_clip)])
            idx_i = next_input_idx
            next_input_idx += 1
            fade_d = min(0.35, dur_s * 0.2)
            fade_out_st = max(0.0, dur_s - fade_d)
            out_label = f"[v_br_{b_idx}]"
            if d_mode == "pip_gold":
                ov_xy = "(W-w)/2:240" if is_short else "W-w-64:110"
            else:
                ov_xy = "0:0"

            filter_chains.append(
                f"[{idx_i}:v]setpts=PTS-STARTPTS,format=rgba,"
                f"fade=t=in:st=0:d={fade_d:.2f}:alpha=1,"
                f"fade=t=out:st={fade_out_st:.2f}:d={fade_d:.2f}:alpha=1,"
                f"setpts=PTS+{start_s:.2f}/TB[br_{idx_i}];"
                f"{current_v}[br_{idx_i}]overlay={ov_xy}:enable='between(t,{start_s:.2f},{start_s + dur_s:.2f})':eof_action=pass:shortest=0{out_label}"
            )
            current_v = out_label

    # 3a. Legendas corridas + Letreiros de destaque (.ass) — aplica sempre que ass_path existir
    if ass_path and ass_path.exists():
        escaped_ass = _escape_filter_path(ass_path)
        filter_chains.append(f"{current_v}ass='{escaped_ass}'[v_sub]")
        current_v = "[v_sub]"

    # 3b. Chancela Cosmo Alma TV + Selo do Criador (padrão Otimizador YouTube)
    for logo_key in ("cosmo_logo", "creator_logo"):
        logo_item = resolved_assets.get(logo_key)
        if not logo_item or not logo_item.get("path"):
            continue
        logo_path = Path(logo_item["path"])
        if not logo_path.exists():
            continue
        width_px = int(logo_item.get("width_px") or (150 if logo_key == "cosmo_logo" else 240))
        if is_short:
            width_px = max(72, min(320, int(width_px * 0.85)))
        opacity = max(0.1, min(1.0, float(logo_item.get("opacity") or 0.95)))
        xy = _overlay_xy(str(logo_item.get("position") or "top_right"), margin=36)
        inputs.extend(["-i", str(logo_path)])
        idx_i = next_input_idx
        next_input_idx += 1
        out_label = f"[v_{logo_key}]"
        filter_chains.append(
            f"[{idx_i}:v]scale={width_px}:-1,format=rgba,colorchannelmixer=aa={opacity:.2f}[lg_{idx_i}];"
            f"{current_v}[lg_{idx_i}]overlay={xy}:format=auto{out_label}"
        )
        current_v = out_label

    # 3c. Avatares animados .mp4 com fundo verde (Chromakey auto-calibrado + despill + limpeza de alpha residual)
    cta_ts = float(edit_plan.get("cta_timestamp_sec") or 0.0)
    final_body_dur = float(edit_plan.get("duration_final_sec") or 30.0)
    for ov_idx, ov in enumerate(resolved_assets.get("chromakey_overlays") or []):
        ov_path = Path(ov["path"]) if ov.get("path") else None
        if not ov_path or not ov_path.exists():
            continue
        manual_hex = str(ov.get("chroma_color") or "#00FF00").lstrip("#").upper()
        manual_sim = max(0.05, min(0.6, float(ov.get("similarity") or 0.28)))
        manual_blend = max(0.0, min(0.25, float(ov.get("blend") or 0.06)))

        # Auto-calibra a cor exata do fundo verde se estiver no padrão #00FF00
        if manual_hex in ("00FF00", "00B140", "00D400", ""):
            chroma_hex, similarity, blend, is_green = _detect_chroma_key_from_corners(
                ov_path,
                fallback_hex=manual_hex or "00FF00",
                fallback_sim=manual_sim,
                fallback_blend=manual_blend,
            )
        else:
            chroma_hex, similarity, blend, is_green = manual_hex, manual_sim, manual_blend, False

        scale_pct = max(12, min(100, int(ov.get("scale_pct") or 32)))
        ov_w = max(120, int(target_w * (scale_pct / 100.0)))
        xy = _overlay_xy(str(ov.get("position") or "bottom_right"), margin=24)

        trigger = str(ov.get("trigger") or "cta_middle")
        if trigger == "start":
            start_at = 0.5
        elif trigger == "end":
            start_at = max(0.0, final_body_dur - 8.0)
        elif trigger == "custom_sec" and ov.get("trigger_sec") is not None:
            start_at = max(0.0, float(ov["trigger_sec"]))
        else:
            start_at = max(0.5, cta_ts)

        inputs.extend(["-itsoffset", f"{start_at:.2f}", "-i", str(ov_path)])
        idx_i = next_input_idx
        next_input_idx += 1
        out_label = f"[v_ck_{ov_idx}]"
        # 1) crop de 4px em cada borda remove filetes verdes de compressão H.264
        # 2) chromakey em espaço YUV com cor real amostrada dos cantos
        # 3) despill neutraliza reflexo verde nas bordas do boneco/botão
        # 4) lut no canal alpha zera 100% de névoa/retângulo semitransparente (< 22%)
        despill_part = ",despill=type=green:mix=0.65:expand=0" if is_green else ""
        filter_chains.append(
            f"[{idx_i}:v]crop=iw-8:ih-8:4:4,scale={ov_w}:-1,"
            f"chromakey=0x{chroma_hex}:{similarity:.2f}:{blend:.2f},format=rgba"
            f"{despill_part},"
            f"lutrgb=a='if(lt(val,58),0,if(gt(val,215),255,val))'[ck_{idx_i}];"
            f"{current_v}[ck_{idx_i}]overlay={xy}:eof_action=pass:shortest=0{out_label}"
        )
        current_v = out_label

    # 3d. Trilha ambiente opcional com volume reduzido sob a voz
    bg_music = resolved_assets.get("background_music")
    if bg_music and bg_music.get("path") and Path(bg_music["path"]).exists():
        vol_db = float(bg_music.get("volume_db") or -24.0)
        inputs.extend(["-stream_loop", "-1", "-i", str(bg_music["path"])])
        idx_i = next_input_idx
        next_input_idx += 1
        filter_chains.append(
            f"[{idx_i}:a]volume={vol_db:.1f}dB,aresample=48000[bgm_{idx_i}];"
            f"{current_a}[bgm_{idx_i}]amix=inputs=2:duration=first:dropout_transition=2[a_mix]"
        )
        current_a = "[a_mix]"

    if filter_chains:
        map_v = "0:v" if current_v == "[0:v]" else current_v
        map_a = "0:a" if current_a == "[0:a]" else current_a
        _run_ffmpeg(
            [
                *inputs,
                "-filter_complex",
                ";".join(filter_chains),
                "-map",
                map_v,
                "-map",
                map_a,
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "20",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-ac",
                "2",
                "-ar",
                "48000",
                "-movflags",
                "+faststart",
                str(body_styled),
            ]
        )
    else:
        body_styled = body_concat

    # 4. Normalizar e concatenar Vinheta de Abertura (intro) + Corpo + Vinheta de Encerramento (outro)
    final_clips: List[Path] = []
    intro_path = resolved_assets.get("intro_video_path")
    if intro_path and Path(intro_path).exists():
        print(f"[Renderer] Normalizando vinheta de abertura: {intro_path}", flush=True)
        intro_norm = work_dir / "intro_norm.mp4"
        _normalize_video_clip(Path(intro_path), intro_norm, target_w, target_h, "keep_original", is_short, target_lufs)
        final_clips.append(intro_norm)

    final_clips.append(body_styled)

    outro_path = resolved_assets.get("outro_video_path")
    if outro_path and Path(outro_path).exists():
        print(f"[Renderer] Normalizando vinheta de encerramento: {outro_path}", flush=True)
        outro_norm = work_dir / "outro_norm.mp4"
        _normalize_video_clip(Path(outro_path), outro_norm, target_w, target_h, "keep_original", is_short, target_lufs)
        final_clips.append(outro_norm)

    output_name = "video_decupado.mp4" if edit_plan.get("mode") == "ia_pre_edicao" else "video_final.mp4"
    final_output = work_dir / output_name

    if len(final_clips) == 1:
        body_styled.replace(final_output)
        return final_output

    # Concatenação via filter_complex `concat` (100% imune a diferenças de timebase, SAR ou metadados entre vinhetas e corpo)
    concat_inputs: List[str] = []
    concat_prep: List[str] = []
    concat_pairs: List[str] = []
    for idx, clip_p in enumerate(final_clips):
        clip_meta = probe_video_info(clip_p)
        print(
            f"[Renderer] Clipe final #{idx + 1}: {clip_p.name} ({clip_meta.get('duration_sec', 0):.2f}s, {clip_meta.get('width')}x{clip_meta.get('height')}, audio={clip_meta.get('has_audio')})",
            flush=True,
        )
        concat_inputs.extend(["-i", str(clip_p)])
        concat_prep.append(
            f"[{idx}:v]scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
            f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p,setpts=PTS-STARTPTS[cv{idx}];"
            f"[{idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS[ca{idx}]"
        )
        concat_pairs.append(f"[cv{idx}][ca{idx}]")

    n_clips = len(final_clips)
    fc_concat = (
        ";".join(concat_prep)
        + f";{''.join(concat_pairs)}concat=n={n_clips}:v=1:a=1[vout][aout]"
    )
    _run_ffmpeg(
        [
            *concat_inputs,
            "-filter_complex",
            fc_concat,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ac",
            "2",
            "-ar",
            "48000",
            "-movflags",
            "+faststart",
            str(final_output),
        ]
    )
    return final_output
