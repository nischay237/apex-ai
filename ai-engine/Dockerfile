FROM python:3.13-slim AS builder

WORKDIR /build
COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir --prefix=/install .

FROM python:3.13-slim

RUN apt-get update && apt-get install -y --no-install-recommends git curl ca-certificates && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd -g 10001 apex && useradd -u 10001 -g 10001 -m apex

WORKDIR /app
COPY --from=builder /install /usr/local
COPY app ./app
RUN mkdir -p /tmp/apex-workspaces && chown -R 10001:10001 /app /tmp/apex-workspaces
USER 10001:10001

ENV PYTHONUNBUFFERED=1
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8000/health || exit 1
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
