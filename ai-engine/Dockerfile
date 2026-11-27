FROM python:3.13-slim

RUN apt-get update && apt-get install -y --no-install-recommends git curl ca-certificates && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd -g 10001 apex && useradd -u 10001 -g 10001 -m apex

WORKDIR /app
COPY pyproject.toml .
RUN pip install --no-cache-dir --upgrade pip && pip install --no-cache-dir -e ".[full]"

COPY app ./app
RUN mkdir -p /tmp/apex-workspaces && chown -R 10001:10001 /app /tmp/apex-workspaces
USER 10001:10001

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
