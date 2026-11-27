FROM python:3.13-slim

WORKDIR /srv/sandbox-orchestrator

# Install static Docker CLI binary only (daemon runs outside container; prefer rootless Docker / gVisor runsc)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

ENV PYTHONUNBUFFERED=1
EXPOSE 8090

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8090"]
