# Real Engineering Challenges & Solutions

Every challenge documented here was encountered and resolved directly during implementation and automated testing of APEX AI.

## 1. Preventing Runaway Agent Loops & Duplicate Side Effects
- **Challenge**: Unbounded self-healing loops burn API budgets and can repeatedly open duplicate GitHub PRs or trigger duplicate staging deployments after network retries.
- **Solution**: `ReliabilityEngine` enforces strict iteration ceilings, token/USD budget guards (`ModelProviderRouter`), and `Idempotency-Key` tracking in both Control Plane (`POST /api/v1/executions`) and AI Engine tool execution. Non-idempotent tools refuse blind retries without state inspection.

## 2. Eliminating Docker Socket Exposure Inside the AI Plane
- **Challenge**: Early prototypes mounted `/var/run/docker.sock` directly into the LLM service, meaning any prompt injection or tool bug could escalate to host root.
- **Solution**: Removed `/var/run/docker.sock` from `ai-engine` completely and isolated container execution into `sandbox-orchestrator/` authenticated with a distinct `SANDBOX_ORCHESTRATOR_SECRET`, enforcing `--network=none`, `--cap-drop=ALL`, `--read-only`, UID `10001`, custom seccomp profile, and pre-run build-script scanning (`10/10` security tests blocking all 8 attack vectors).

## 3. Deterministic SAST Regex False Negatives & False Positives
- **Challenge**: Expanding the security benchmark to 110 cases uncovered 3 real scanner bugs: Python `%s" % var` SQL formatting, nested parentheses in `SUM(cost)` before string concatenation, and a false positive on `yaml.load(..., Loader=yaml.SafeLoader)`.
- **Solution**: Fixed all three patterns in `ai-engine/app/security/engine.py` and gated CI against the 110-case benchmark (`1.00 F1`, `0.0% FPR`).

## 4. OpenTelemetry / Micrometer MDC `traceId` Overwriting Correlation IDs
- **Challenge**: Spring Boot 4's `ServerHttpObservationFilter` overwrote MDC `traceId`, breaking end-to-end `X-Trace-Id` correlation in `ApiResponse<T>` error envelopes.
- **Solution**: Stored incoming/generated request correlation IDs under `MDC.put("apexTraceId", traceId)` in `CorrelationIdFilter` and prioritized `apexTraceId` inside `ApiResponse.currentTraceId()`.

## 5. Windows SQLite File Handle Locking During Durable Checkpointer Tests
- **Challenge**: `with sqlite3.connect(...) as conn:` commits transactions in Python without closing the OS file descriptor, causing `WinError 32` cleanup failures when validating crash-restart recovery in temporary directories.
- **Solution**: Wrapped SQLite connections in explicit `try / finally: conn.close()` inside `DurableSqliteCheckpointer` (`ai-engine/app/graphs/checkpointer.py`).

## 6. Keeping Unexecuted Infrastructure Checks Honest
- **Challenge**: Local developer machines without Docker Desktop cannot execute Testcontainers or live gVisor/Docker sandbox spawns.
- **Solution**: Built the 6-state Evidence Center (`V9`) and documented local limitations explicitly in [known-limitations.md](known-limitations.md) so unexecuted tests report `NOT_EXECUTED` rather than simulated passes.
