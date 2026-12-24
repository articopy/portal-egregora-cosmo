import base64
import io
import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import google.auth
from google.oauth2 import service_account
from google.oauth2.credentials import Credentials as OAuthCredentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload, MediaIoBaseDownload
import requests

DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]


def _normalize_name(name: str) -> str:
    nfkd = unicodedata.normalize("NFKD", str(name or ""))
    ascii_only = "".join(c for c in nfkd if not unicodedata.combining(c))
    return ascii_only.strip().upper()


def _escape_q(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def build_drive_service(oauth_access_token: Optional[str] = None):
    """
    Autentica no Google Drive:
    1º Prioridade: `oauth_access_token` temporário (1h) enviado pelo Portal Egrégora no claim,
       gerado a partir da conta Google conectada em /gestao-pautas?tab=agentes (cota real do Meu Drive).
    2º OAuth via env (`GOOGLE_DRIVE_OAUTH_JSON_B64` ou `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN`).
    3º Fallback: Service Account (`GOOGLE_DRIVE_SERVICE_ACCOUNT_B64/JSON`) ou ADC (Shared Drives).
    """
    if oauth_access_token and str(oauth_access_token).strip():
        creds = OAuthCredentials(token=str(oauth_access_token).strip(), scopes=DRIVE_SCOPES)
        return build("drive", "v3", credentials=creds, cache_discovery=False)

    oauth_b64 = os.environ.get("GOOGLE_DRIVE_OAUTH_JSON_B64", "").strip()
    if oauth_b64:
        info = json.loads(base64.b64decode(oauth_b64).decode("utf-8"))
        creds = OAuthCredentials.from_authorized_user_info(info, scopes=DRIVE_SCOPES)
        return build("drive", "v3", credentials=creds, cache_discovery=False)

    refresh_token = os.environ.get("GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN", "").strip()
    client_id = os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "").strip()
    client_secret = os.environ.get("GOOGLE_OAUTH_CLIENT_SECRET", "").strip()
    if refresh_token and client_id and client_secret:
        creds = OAuthCredentials(
            token=None,
            refresh_token=refresh_token,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=client_id,
            client_secret=client_secret,
            scopes=DRIVE_SCOPES,
        )
        return build("drive", "v3", credentials=creds, cache_discovery=False)

    b64 = os.environ.get("GOOGLE_DRIVE_SERVICE_ACCOUNT_B64", "").strip()
    raw_json = os.environ.get("GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON", "").strip()

    creds = None
    if b64:
        info = json.loads(base64.b64decode(b64).decode("utf-8"))
        creds = service_account.Credentials.from_service_account_info(info, scopes=DRIVE_SCOPES)
    elif raw_json:
        info = json.loads(raw_json)
        creds = service_account.Credentials.from_service_account_info(info, scopes=DRIVE_SCOPES)
    else:
        creds, _ = google.auth.default(scopes=DRIVE_SCOPES)

    return build("drive", "v3", credentials=creds, cache_discovery=False)


def extract_drive_file_id(url_or_id: str) -> str:
    raw = str(url_or_id or "").strip()
    if not raw:
        return ""
    if re.fullmatch(r"[a-zA-Z0-9_-]{15,80}", raw):
        return raw
    for pat in (
        r"/file/d/([a-zA-Z0-9_-]{15,80})",
        r"/folders/([a-zA-Z0-9_-]{15,80})",
        r"[?&]id=([a-zA-Z0-9_-]{15,80})",
    ):
        m = re.search(pat, raw)
        if m:
            return m.group(1)
    return raw


def download_drive_file(service, file_id: str, dest_path: Path) -> Path:
    clean_id = extract_drive_file_id(file_id)
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    request = service.files().get_media(fileId=clean_id, supportsAllDrives=True)
    with open(dest_path, "wb") as fh:
        downloader = MediaIoBaseDownload(fh, request, chunksize=8 * 1024 * 1024)
        done = False
        while not done:
            _, done = downloader.next_chunk()
    return dest_path


def download_logo_or_data_url(
    service,
    drive_file_id: str,
    source_url: str,
    portal_base_url: str,
    dest_path: Path,
) -> Optional[Path]:
    """Resolve logo vindo do Google Drive, Data URL (Otimizador YouTube) ou URL pública do Portal (/logo.png)."""
    if drive_file_id:
        return download_drive_file(service, drive_file_id, dest_path)

    url = str(source_url or "").strip()
    if not url:
        return None

    if url.startswith("data:image/"):
        match = re.match(r"^data:image/([a-zA-Z0-9+.-]+);base64,(.+)$", url, re.DOTALL)
        if not match:
            return None
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        dest_path.write_bytes(base64.b64decode(match.group(2)))
        return dest_path

    if url.startswith("/"):
        url = f"{portal_base_url.rstrip('/')}{url}"

    if url.startswith("https://") or url.startswith("http://"):
        res = requests.get(url, timeout=30)
        res.raise_for_status()
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        dest_path.write_bytes(res.content)
        return dest_path

    return None


def find_or_create_folder(service, parent_id: str, folder_name: str) -> str:
    """Encontra subpasta (case/acento-insensitive) ou cria automaticamente."""
    q = (
        f"'{_escape_q(parent_id)}' in parents "
        f"and mimeType = 'application/vnd.google-apps.folder' "
        f"and trashed = false"
    )
    resp = (
        service.files()
        .list(
            q=q,
            fields="files(id,name)",
            pageSize=100,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        )
        .execute()
    )
    target_norm = _normalize_name(folder_name)
    for item in resp.get("files", []):
        if _normalize_name(item.get("name", "")) == target_norm:
            return str(item["id"])

    created = (
        service.files()
        .create(
            body={
                "name": folder_name,
                "mimeType": "application/vnd.google-apps.folder",
                "parents": [parent_id],
            },
            fields="id",
            supportsAllDrives=True,
        )
        .execute()
    )
    return str(created["id"])


def ensure_output_folder_hierarchy(
    service,
    creator_root_folder_id: str,
    hierarchy: List[str],
) -> Tuple[str, str]:
    """
    Garante automaticamente o padrão oficial:
      Pasta Raiz do Criador > VIDEOS > EDITADOS IA > {YYYY-MM-DD}_{programa}_{slug}
    """
    current_parent = creator_root_folder_id
    for segment in hierarchy:
        safe_name = re.sub(r'[<>:"/\\|?*]+', "-", str(segment or "").strip())[:100]
        if not safe_name:
            continue
        current_parent = find_or_create_folder(service, current_parent, safe_name)

    folder_url = f"https://drive.google.com/drive/folders/{current_parent}"
    return current_parent, folder_url


def upload_file_to_folder(
    service,
    folder_id: str,
    local_path: Path,
    mime_type: str,
    remote_name: Optional[str] = None,
) -> Dict[str, str]:
    """Faz upload (ou atualiza se já existir arquivo com mesmo nome na subpasta)."""
    name = remote_name or local_path.name
    q = (
        f"'{_escape_q(folder_id)}' in parents "
        f"and name = '{_escape_q(name)}' "
        f"and trashed = false"
    )
    existing = (
        service.files()
        .list(
            q=q,
            fields="files(id,webViewLink)",
            pageSize=1,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        )
        .execute()
        .get("files", [])
    )

    media = MediaFileUpload(str(local_path), mimetype=mime_type, resumable=True, chunksize=8 * 1024 * 1024)

    if existing:
        file_id = existing[0]["id"]
        updated = (
            service.files()
            .update(
                fileId=file_id,
                media_body=media,
                fields="id,webViewLink",
                supportsAllDrives=True,
            )
            .execute()
        )
        return {
            "id": str(updated["id"]),
            "url": str(updated.get("webViewLink") or f"https://drive.google.com/file/d/{updated['id']}/view"),
        }

    created = (
        service.files()
        .create(
            body={"name": name, "parents": [folder_id]},
            media_body=media,
            fields="id,webViewLink",
            supportsAllDrives=True,
        )
        .execute()
    )
    return {
        "id": str(created["id"]),
        "url": str(created.get("webViewLink") or f"https://drive.google.com/file/d/{created['id']}/view"),
    }
