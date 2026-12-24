import json
import os
import re
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

from google import genai
from google.genai import types


def detect_speech_blocks(
    audio_path: Path,
    duration_sec: float,
    min_silence_sec: float = 0.40,
) -> List[Dict[str, float]]:
    """
    Usa `volumedetect` + `silencedetect` do FFmpeg para mapear com precisão de ~10ms
    os blocos reais onde existe voz ativa no microfone vs. silêncio real.
    Isso impede cortes no meio de palavras ou finais de frases (independente do drift do LLM).
    """
    # 1. Calibra o limiar de silêncio adaptativamente conforme o volume médio da gravação
    noise_db = -32.0
    try:
        vol_proc = subprocess.run(
            ["ffmpeg", "-i", str(audio_path), "-af", "volumedetect", "-f", "null", "-"],
            capture_output=True,
            text=True,
            shell=False,
        )
        m_mean = re.search(r"mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB", vol_proc.stderr or "")
        if m_mean:
            mean_db = float(m_mean.group(1))
            # 14 dB abaixo do volume médio, limitado entre -42 dB e -28 dB
            noise_db = max(-42.0, min(-28.0, mean_db - 14.0))
    except Exception:
        noise_db = -32.0

    # 2. Detecta todos os intervalos de silêncio real
    cmd = [
        "ffmpeg",
        "-i",
        str(audio_path),
        "-af",
        f"silencedetect=noise={noise_db:.1f}dB:d={min_silence_sec:.2f}",
        "-f",
        "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, shell=False)
    stderr = proc.stderr or ""

    silences: List[Tuple[float, float]] = []
    cur_start = None
    for line in stderr.splitlines():
        ms = re.search(r"silence_start:\s*(-?\d+(?:\.\d+)?)", line)
        if ms:
            cur_start = max(0.0, float(ms.group(1)))
            continue
        me = re.search(r"silence_end:\s*(-?\d+(?:\.\d+)?)", line)
        if me:
            end_val = min(duration_sec, float(me.group(1)))
            start_val = cur_start if cur_start is not None else 0.0
            if end_val > start_val:
                silences.append((start_val, end_val))
            cur_start = None

    if cur_start is not None and duration_sec > cur_start:
        silences.append((cur_start, duration_sec))

    # 3. Inverte os silêncios para obter os blocos reais de fala ativa
    speech_blocks: List[Dict[str, float]] = []
    cursor = 0.0
    for s_start, s_end in silences:
        if s_start - cursor >= 0.08:
            speech_blocks.append({"start_sec": round(cursor, 3), "end_sec": round(s_start, 3)})
        cursor = max(cursor, s_end)

    if duration_sec - cursor >= 0.08:
        speech_blocks.append({"start_sec": round(cursor, 3), "end_sec": round(duration_sec, 3)})

    if not speech_blocks and duration_sec > 0:
        speech_blocks = [{"start_sec": 0.0, "end_sec": round(duration_sec, 3)}]

    print(
        f"[Audio] silencedetect ({noise_db:.1f}dB): {len(speech_blocks)} blocos reais de fala, {len(silences)} silêncios.",
        flush=True,
    )
    return speech_blocks


def probe_video_info(video_path: Path) -> Dict[str, Any]:
    """Lê duração, resolução e orientação real do vídeo bruto via ffprobe (shell=False)."""
    cmd = [
        "ffprobe",
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(video_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True, shell=False)
    data = json.loads(proc.stdout or "{}")

    duration = float(data.get("format", {}).get("duration") or 0.0)
    width = 1920
    height = 1080
    has_audio = False
    video_codec = ""
    color_space = ""

    for stream in data.get("streams", []):
        codec_type = stream.get("codec_type")
        if codec_type == "video":
            video_codec = str(stream.get("codec_name") or "").lower()
            color_space = str(stream.get("color_space") or "").lower()
            w = int(stream.get("width") or 1920)
            h = int(stream.get("height") or 1080)
            # Trata rotação de celular (90/270 graus)
            rotation = 0
            for sd in stream.get("side_data_list", []):
                if "rotation" in sd:
                    rotation = abs(int(sd["rotation"]))
            tags_rot = stream.get("tags", {}).get("rotate")
            if tags_rot:
                rotation = abs(int(tags_rot))
            if rotation in (90, 270):
                w, h = h, w
            width, height = w, h
        elif codec_type == "audio":
            has_audio = True

    return {
        "duration_sec": duration,
        "width": width,
        "height": height,
        "is_vertical": height > width,
        "has_audio": has_audio,
        "video_codec": video_codec,
        "color_space": color_space,
    }


def extract_lightweight_audio(video_path: Path, out_mp3: Path) -> Path:
    """Extrai áudio mono leve (16kHz 64kbps) com limpeza básica para transcrição econômica em RAM."""
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "64k",
        "-af",
        "highpass=f=80,lowpass=f=7500",
        str(out_mp3),
    ]
    subprocess.run(cmd, check=True, shell=False, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    return out_mp3


def _format_srt_ts(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hours = ms_total // 3_600_000
    rem = ms_total % 3_600_000
    minutes = rem // 60_000
    rem = rem % 60_000
    secs = rem // 1000
    ms = rem % 1000
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def build_srt_from_segments(segments: List[Dict[str, Any]]) -> str:
    lines: List[str] = []
    idx = 1
    for seg in segments:
        text = str(seg.get("text") or "").strip()
        if not text:
            continue
        start = float(seg.get("start_sec") or 0.0)
        end = max(start + 0.25, float(seg.get("end_sec") or start + 1.0))
        lines.append(f"{idx}\n{_format_srt_ts(start)} --> {_format_srt_ts(end)}\n{text}\n")
        idx += 1
    return "\n".join(lines).strip()


def build_txt_from_segments(segments: List[Dict[str, Any]]) -> str:
    return "\n".join(str(s.get("text") or "").strip() for s in segments if str(s.get("text") or "").strip())


def _parse_srt_ts(ts: str) -> float:
    parts = ts.strip().replace(",", ".").split(":")
    if len(parts) != 3:
        return 0.0
    return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])


def parse_srt_to_segments(srt_text: str) -> List[Dict[str, Any]]:
    """Reconstrói segmentos (start_sec, end_sec, text) a partir de um .SRT salvo no checkpoint."""
    blocks = [b.strip() for b in str(srt_text or "").replace("\r\n", "\n").split("\n\n") if b.strip()]
    segments: List[Dict[str, Any]] = []
    for idx, block in enumerate(blocks, start=1):
        lines = [l.strip() for l in block.split("\n") if l.strip()]
        ts_line_idx = next((i for i, l in enumerate(lines) if "-->" in l), -1)
        if ts_line_idx == -1:
            continue
        start_str, end_str = lines[ts_line_idx].split("-->", 1)
        text = " ".join(lines[ts_line_idx + 1 :]).strip()
        if not text:
            continue
        segments.append(
            {
                "segment_id": idx,
                "start_sec": round(_parse_srt_ts(start_str), 3),
                "end_sec": round(_parse_srt_ts(end_str), 3),
                "text": text,
            }
        )
    return segments


def _get_transcribe_model_chain(preferred: str = "") -> List[str]:
    env_primary = (os.environ.get("GEMINI_MODEL_TRANSCRIBE") or os.environ.get("GEMINI_MODEL_FLASH") or "").strip()
    env_fallback = (os.environ.get("GEMINI_MODEL_FALLBACK") or "").strip()
    raw = [
        preferred.strip(),
        env_primary,
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-flash-latest",
        env_fallback,
    ]
    seen = set()
    chain: List[str] = []
    for m in raw:
        if m and m not in seen:
            seen.add(m)
            chain.append(m)
    return chain


def transcribe_audio_with_gemini(
    audio_path: Path,
    duration_sec: float,
    model_name: str = "",
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Transcreve o áudio em PT-BR com segmentos curtos (2-5s) numerados (`segment_id`)
    usando a Gemini File API com fallback automático de modelos (zero RAM pesada de Whisper).
    """
    api_key = (
        os.environ.get("PAUTAS_GEMINI_API_KEY")
        or os.environ.get("GEMINI_API_KEY")
        or ""
    ).strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY / PAUTAS_GEMINI_API_KEY não configurada no worker.")

    client = genai.Client(api_key=api_key)
    started = time.time()
    uploaded = client.files.upload(file=str(audio_path))

    try:
        prompt = (
            "Transcreva fielmente todo o áudio falado em Português do Brasil (PT-BR), "
            "incluindo eventuais erros de fala ou frases repetidas (retakes) para que o editor consiga removê-los depois.\n"
            f"A duração total do áudio é {duration_sec:.2f} segundos.\n"
            "Quebre a fala em segmentos curtos e naturais de 2 a 5 segundos cada (ideais para legendas e cortes precisos).\n"
            "Retorne ESTRITAMENTE um JSON no formato:\n"
            '{"segments": [{"segment_id": 1, "start_sec": 0.4, "end_sec": 3.8, "text": "..."}]}'
        )

        response = None
        used_model = ""
        last_err = None
        for candidate in _get_transcribe_model_chain(model_name):
            try:
                response = client.models.generate_content(
                    model=candidate,
                    contents=[uploaded, prompt],
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        temperature=0.1,
                    ),
                )
                used_model = candidate
                break
            except Exception as exc:
                last_err = exc
                print(f"[Transcribe] Modelo {candidate} indisponível ({exc}); tentando próximo fallback...", flush=True)

        if response is None:
            raise RuntimeError(f"Todos os modelos Gemini falharam na transcrição: {last_err}")

        raw_text = (response.text or "{}").strip()
        parsed = json.loads(raw_text)
        raw_segments = parsed.get("segments", [])
        segments: List[Dict[str, Any]] = []
        for i, item in enumerate(raw_segments, start=1):
            text = str(item.get("text") or "").strip()
            if not text:
                continue
            start_s = max(0.0, min(duration_sec, float(item.get("start_sec") or 0.0)))
            end_s = max(start_s + 0.2, min(duration_sec, float(item.get("end_sec") or start_s + 2.0)))
            segments.append(
                {
                    "segment_id": int(item.get("segment_id") or i),
                    "start_sec": round(start_s, 3),
                    "end_sec": round(end_s, 3),
                    "text": text,
                }
            )

        if not segments:
            raise RuntimeError("A transcrição retornou 0 segmentos de fala.")

        usage = getattr(response, "usage_metadata", None)
        telemetry = {
            "model": used_model,
            "prompt_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
            "completion_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
            "latency_ms": int((time.time() - started) * 1000),
        }
        return segments, telemetry
    finally:
        try:
            client.files.delete(name=uploaded.name)
        except Exception:
            pass
