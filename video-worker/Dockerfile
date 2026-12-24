FROM python:3.11-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    WORK_ROOT=/tmp/egregora_work

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-dejavu-core \
    fonts-liberation \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY src ./src
COPY assets ./assets

RUN useradd -m -u 10001 worker && mkdir -p /tmp/egregora_work && chown -R worker:worker /app /tmp/egregora_work
USER worker

ENTRYPOINT ["python", "-m", "src.main"]
