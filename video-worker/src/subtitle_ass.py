from pathlib import Path
from typing import Any, Dict, List, Optional


def _format_ass_ts(seconds: float) -> str:
    cs_total = max(0, int(round(seconds * 100)))
    h = cs_total // 360000
    rem = cs_total % 360000
    m = rem // 6000
    rem = rem % 6000
    s = rem // 100
    cs = rem % 100
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _escape_ass_text(text: str) -> str:
    clean = str(text or "").replace("\\", "").replace("{", "(").replace("}", ")")
    clean = " ".join(clean.split())
    return clean


def _wrap_text(text: str, max_chars_per_line: int, max_lines: int = 3) -> str:
    words = text.split()
    lines: List[str] = []
    cur: List[str] = []
    cur_len = 0
    for w in words:
        if cur and cur_len + 1 + len(w) > max_chars_per_line:
            lines.append(" ".join(cur))
            cur = [w]
            cur_len = len(w)
        else:
            cur.append(w)
            cur_len += (1 if cur_len else 0) + len(w)
    if cur:
        lines.append(" ".join(cur))
    return "\\N".join(lines[:max_lines])


def generate_ass_subtitles(
    segments: List[Dict[str, Any]],
    out_path: Path,
    video_format: str = "short_9_16",
    style_name: str = "cosmo_clean_gold",
    include_subtitles: bool = True,
    callouts: Optional[List[Dict[str, Any]]] = None,
) -> Optional[Path]:
    """
    Gera arquivo `.ass` unificando:
    1) Legendas corridas (Layer 0) nas Zonas Seguras (quando `include_subtitles=True`);
    2) Letreiros de destaque (Layer 1) nos 3 estilos Cosmo Alma TV:
       - `ouro_mistico`: frase/palavra de impacto em dourado Ouro Cosmo (#E2B042) no terço superior seguro;
       - `lower_third`: tarja discreta azul-noite com texto limpo no canto inferior esquerdo seguro;
       - `citacao_card`: cartão editorial para frases-chave / reflexões.
    Funciona mesmo em vídeos longos 16:9 com legendas corridas desligadas (`include_subtitles=False`).
    """
    active_callouts = [
        c
        for c in (callouts or [])
        if c.get("enabled", True)
        and str(c.get("type") or "") == "callout_text"
        and str(c.get("callout_text") or "").strip()
    ]
    if not include_subtitles and not active_callouts:
        return None

    is_short = video_format == "short_9_16"
    play_res_x = 1080 if is_short else 1920
    play_res_y = 1920 if is_short else 1080
    font_size = 58 if is_short else 52
    margin_l = 90 if is_short else 140
    margin_r = 150 if is_short else 140
    margin_v = 430 if is_short else 85
    max_chars = 26 if is_short else 48

    # Cores ASS são &HAABBGGRR (ordem invertida BGR!)
    if style_name == "cosmo_white_bold":
        primary_col = "&H00FFFFFF"
        outline_col = "&H00111622"
        back_col = "&H80000000"
        border_style = 1
        outline_w = 4
    elif style_name == "cosmo_minimal":
        primary_col = "&H00F8F9FC"
        outline_col = "&H00111622"
        back_col = "&H96111622"
        border_style = 3
        outline_w = 2
    else:
        # cosmo_clean_gold: Ouro Cosmo Alma TV (#E2B042 -> BGR 42B0E2)
        primary_col = "&H0042B0E2"
        outline_col = "&H00111622"
        back_col = "&H90111622"
        border_style = 1
        outline_w = 4

    # Dimensões dos 3 estilos de Letreiro (zonas livres das logos e das legendas corridas)
    ouro_size = 66 if is_short else 70
    ouro_margin_v = 300 if is_short else 150
    lt_size = 44 if is_short else 46
    lt_margin_l = 76 if is_short else 96
    lt_margin_v = 620 if is_short else 195
    card_size = 50 if is_short else 54
    card_margin_v = 560 if is_short else 210

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {play_res_x}
PlayResY: {play_res_y}
ScaledBorderAndShadow: yes
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVu Sans,{font_size},{primary_col},&H00FFFFFF,{outline_col},{back_col},1,0,0,0,100,100,0,0,{border_style},{outline_w},2,2,{margin_l},{margin_r},{margin_v},1
Style: CalloutOuro,DejaVu Sans,{ouro_size},&H0042B0E2,&H00FFFFFF,&H00111622,&H88111622,1,0,0,0,100,100,1.5,0,1,5,3,8,90,90,{ouro_margin_v},1
Style: CalloutLowerThird,DejaVu Sans,{lt_size},&H00F8F9FC,&H0042B0E2,&H38111622,&H40111622,1,0,0,0,100,100,0.5,0,3,18,0,1,{lt_margin_l},140,{lt_margin_v},1
Style: CalloutCard,DejaVu Sans,{card_size},&H00FFFFFF,&H0042B0E2,&H40111622,&H45111622,1,1,0,0,100,100,0.5,0,3,22,0,2,110,110,{card_margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events: List[str] = []

    if include_subtitles:
        for seg in segments:
            txt = _escape_ass_text(seg.get("text", ""))
            if not txt:
                continue
            start = _format_ass_ts(float(seg.get("start_sec") or 0.0))
            end = _format_ass_ts(float(seg.get("end_sec") or 0.5))
            wrapped = _wrap_text(txt, max_chars)
            events.append(f"Dialogue: 0,{start},{end},Default,,0,0,0,,{wrapped}")

    for c in active_callouts:
        txt = _escape_ass_text(c.get("callout_text", ""))
        if not txt:
            continue
        start_s = max(0.0, float(c.get("start_sec") or 0.0))
        dur_s = max(1.8, min(12.0, float(c.get("duration_sec") or 3.5)))
        start_ts = _format_ass_ts(start_s)
        end_ts = _format_ass_ts(start_s + dur_s)

        c_style = str(c.get("callout_style") or "ouro_mistico").strip().lower()
        if c_style == "lower_third":
            ass_style = "CalloutLowerThird"
            wrapped = _wrap_text(txt, 26 if is_short else 42, max_lines=2)
            # Detalhe dourado no início da tarja
            body = f"{{\\fad(280,280)}}{{\\c&H0042B0E2&}}▎ {{\\c&H00F8F9FC&}}{wrapped}"
        elif c_style == "citacao_card":
            ass_style = "CalloutCard"
            wrapped = _wrap_text(f'"{txt}"', 24 if is_short else 40, max_lines=3)
            body = f"{{\\fad(320,320)}}{wrapped}"
        else:
            ass_style = "CalloutOuro"
            wrapped = _wrap_text(txt.upper(), 20 if is_short else 32, max_lines=2)
            body = f"{{\\fad(280,280)}}{wrapped}"

        events.append(f"Dialogue: 1,{start_ts},{end_ts},{ass_style},,0,0,0,,{body}")

    if not events:
        return None

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")
    return out_path
