FROM python:3.13-slim AS builder

WORKDIR /build
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.13-slim

WORKDIR /srv/sandbox-orchestrator

# Install minimal runtime utilities only (daemon runs outside container; prefer rootless Docker / gVisor runsc)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd -g 10001 apex && useradd -u 10001 -g 10001 -m apex

COPY --from=builder /install /usr/local
COPY app ./app
RUN chown -R 10001:10001 /srv/sandbox-orchestrator
USER 10001:10001

ENV PYTHONUNBUFFERED=1
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8090/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8090"]
