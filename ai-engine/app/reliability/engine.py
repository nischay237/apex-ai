from __future__ import annotations

import asyncio
import hashlib
import json
import secrets
import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Literal, TypeVar

T = TypeVar("T")

FailureCategory = Literal[
    "TRANSIENT_RATE_LIMIT",
    "TRANSIENT_TIMEOUT",
    "TRANSIENT_NETWORK",
    "POLICY_DENIED",
    "BUDGET_EXCEEDED",
    "LOOP_DETECTED",
    "NON_IDEMPOTENT",
    "DETERMINISTIC_LOGIC",
]

_RETRYABLE_CATEGORIES: frozenset[str] = frozenset({
    "TRANSIENT_RATE_LIMIT",
    "TRANSIENT_TIMEOUT",
    "TRANSIENT_NETWORK",
})


class ReliabilityError(Exception):
    """Base error raised by the APEX AI Reliability Engine."""


class AgentLoopDetectedError(ReliabilityError):
    """Raised when an agent repeats the same stage + tool call beyond allowed threshold."""


class BudgetExceededError(ReliabilityError):
    """Raised when token, USD cost, tool call, iteration, or wall-clock budget is exceeded."""


class NonIdempotentRetryError(ReliabilityError):
    """Raised when a caller attempts to blindly retry a non-idempotent side-effecting action."""


def classify_failure(exc: Exception) -> FailureCategory:
    """Classifies exceptions into deterministic retryable vs fail-fast failure categories."""
    if isinstance(exc, AgentLoopDetectedError):
        return "LOOP_DETECTED"
    if isinstance(exc, BudgetExceededError):
        return "BUDGET_EXCEEDED"
    if isinstance(exc, NonIdempotentRetryError):
        return "NON_IDEMPOTENT"
    if isinstance(exc, PermissionError):
        return "POLICY_DENIED"
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
        return "TRANSIENT_TIMEOUT"
    if isinstance(exc, (ConnectionError, OSError)):
        return "TRANSIENT_NETWORK"

    msg = str(exc).lower()
    if any(tok in msg for tok in ("429", "rate limit", "too many requests", "overloaded", "503")):
        return "TRANSIENT_RATE_LIMIT"
    if any(tok in msg for tok in ("timeout", "timed out", "deadline exceeded")):
        return "TRANSIENT_TIMEOUT"
    if any(tok in msg for tok in ("connection reset", "temporarily unavailable", "502", "504", "network")):
        return "TRANSIENT_NETWORK"
    if isinstance(exc, (ValueError, TypeError, KeyError, AttributeError)):
        return "DETERMINISTIC_LOGIC"
    return "TRANSIENT_NETWORK"


@dataclass
class ExecutionBudget:
    max_tool_calls: int = 25
    max_iterations: int = 12
    token_budget: int = 150000
    budget_usd: float = 2.50
    timeout_seconds: int = 900
    max_repeat_identical_calls: int = 3


@dataclass
class ExecutionReliabilityState:
    execution_id: str
    budget: ExecutionBudget
    started_at: float = field(default_factory=time.monotonic)
    tool_calls_count: int = 0
    iterations_count: int = 0
    tokens_used: int = 0
    spent_usd: float = 0.0
    retry_count: int = 0
    call_fingerprints: dict[str, int] = field(default_factory=lambda: defaultdict(int))
    idempotency_results: dict[str, Any] = field(default_factory=dict)
    completed_non_idempotent_keys: set[str] = field(default_factory=set)
    failures: list[dict[str, Any]] = field(default_factory=list)
    decision_trace: list[dict[str, Any]] = field(default_factory=list)


class ReliabilityEngine:
    """
    Dedicated APEX AI Reliability Subsystem:
    - Prevents infinite agent loops via fingerprint hashing
    - Enforces hard tool-call, iteration, token, USD cost, and wall-clock budgets
    - Exponential backoff with jitter for transient LLM/HTTP rate-limit failures
    - Protects non-idempotent operations against duplicate execution
    """

    def __init__(self) -> None:
        self._states: dict[str, ExecutionReliabilityState] = {}

    def get_or_create(self, execution_id: str, budget: ExecutionBudget | None = None) -> ExecutionReliabilityState:
        if execution_id not in self._states:
            self._states[execution_id] = ExecutionReliabilityState(
                execution_id=execution_id,
                budget=budget or ExecutionBudget(),
            )
        return self._states[execution_id]

    def check_timeout_and_budget(self, execution_id: str) -> None:
        state = self.get_or_create(execution_id)
        elapsed = time.monotonic() - state.started_at
        if elapsed > state.budget.timeout_seconds:
            raise BudgetExceededError(
                f"Execution {execution_id} exceeded wall-clock timeout ({elapsed:.1f}s > {state.budget.timeout_seconds}s)"
            )
        if state.tokens_used > state.budget.token_budget:
            raise BudgetExceededError(
                f"Execution {execution_id} exceeded token budget ({state.tokens_used} > {state.budget.token_budget})"
            )
        if state.spent_usd > state.budget.budget_usd:
            raise BudgetExceededError(
                f"Execution {execution_id} exceeded USD budget (${state.spent_usd:.4f} > ${state.budget.budget_usd:.4f})"
            )

    def record_iteration(self, execution_id: str, stage: str) -> int:
        state = self.get_or_create(execution_id)
        self.check_timeout_and_budget(execution_id)
        state.iterations_count += 1
        if state.iterations_count > state.budget.max_iterations:
            raise BudgetExceededError(
                f"Execution {execution_id} exceeded max iterations ({state.iterations_count} > {state.budget.max_iterations}) at {stage}"
            )
        return state.iterations_count

    def record_token_and_cost(self, execution_id: str, tokens: int, cost_usd: float) -> None:
        state = self.get_or_create(execution_id)
        state.tokens_used += max(0, tokens)
        state.spent_usd = round(state.spent_usd + max(0.0, cost_usd), 6)
        self.check_timeout_and_budget(execution_id)

    def guard_tool_call(
        self,
        execution_id: str,
        stage: str,
        tool_name: str,
        arguments: dict[str, Any],
        *,
        is_idempotent: bool = True,
        idempotency_key: str | None = None,
    ) -> tuple[bool, Any]:
        """
        Validates loop guard, tool budget, and idempotency before executing a tool.
        Returns (already_completed, cached_result).
        """
        state = self.get_or_create(execution_id)
        self.check_timeout_and_budget(execution_id)

        if not is_idempotent:
            if not idempotency_key:
                raise NonIdempotentRetryError(
                    f"Non-idempotent tool '{tool_name}' requires an explicit idempotency_key"
                )
            if idempotency_key in state.completed_non_idempotent_keys:
                return True, state.idempotency_results.get(idempotency_key)

        state.tool_calls_count += 1
        if state.tool_calls_count > state.budget.max_tool_calls:
            raise BudgetExceededError(
                f"Execution {execution_id} exceeded max tool calls ({state.tool_calls_count} > {state.budget.max_tool_calls})"
            )

        canonical = json.dumps({"stage": stage, "tool": tool_name, "args": arguments}, sort_keys=True, default=str)
        fp = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        state.call_fingerprints[fp] += 1
        if state.call_fingerprints[fp] > state.budget.max_repeat_identical_calls:
            raise AgentLoopDetectedError(
                f"Infinite loop detected: tool '{tool_name}' invoked identically {state.call_fingerprints[fp]} times in stage '{stage}'"
            )

        return False, None

    def mark_non_idempotent_completed(self, execution_id: str, idempotency_key: str, result: Any) -> None:
        state = self.get_or_create(execution_id)
        state.completed_non_idempotent_keys.add(idempotency_key)
        state.idempotency_results[idempotency_key] = result

    def record_decision(
        self,
        execution_id: str,
        stage: str,
        actor: str,
        decision: str,
        reason: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        state = self.get_or_create(execution_id)
        state.decision_trace.append({
            "timestamp": time.time(),
            "stage": stage,
            "actor": actor,
            "decision": decision,
            "reason": reason,
            "metadata": metadata or {},
        })

    def get_execution_summary(self, execution_id: str) -> dict[str, Any]:
        state = self.get_or_create(execution_id)
        return {
            "execution_id": execution_id,
            "iterations_count": state.iterations_count,
            "tool_calls_count": state.tool_calls_count,
            "tokens_used": state.tokens_used,
            "spent_usd": state.spent_usd,
            "retry_count": state.retry_count,
            "failures_count": len(state.failures),
            "failure_categories": [f.get("category") for f in state.failures],
            "decision_trace": list(state.decision_trace),
        }

    async def execute_with_backoff(
        self,
        execution_id: str,
        operation: Callable[[], Awaitable[T]],
        *,
        is_idempotent: bool = True,
        max_attempts: int = 3,
        base_delay_seconds: float = 0.25,
    ) -> T:
        """Retries ONLY transient errors with exponential backoff + jitter for idempotent operations."""
        state = self.get_or_create(execution_id)
        attempts = max_attempts if is_idempotent else 1
        last_exc: Exception | None = None

        for attempt in range(1, attempts + 1):
            try:
                return await operation()
            except Exception as exc:
                last_exc = exc
                category = classify_failure(exc)
                state.failures.append({
                    "attempt": attempt,
                    "category": category,
                    "error": str(exc),
                    "timestamp": time.time(),
                })
                if not is_idempotent:
                    raise NonIdempotentRetryError(
                        f"Refusing automatic retry for non-idempotent operation after failure ({category}): {exc}"
                    ) from exc
                if category not in _RETRYABLE_CATEGORIES:
                    # Fail fast on deterministic logic, policy, loop, or budget violations
                    raise
                if attempt == attempts:
                    break
                state.retry_count += 1
                delay = base_delay_seconds * (2 ** (attempt - 1)) + secrets.SystemRandom().uniform(0, 0.05)
                await asyncio.sleep(delay)

        assert last_exc is not None
        raise last_exc
