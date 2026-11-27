from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Awaitable, Callable

from app.core.event_client import ControlPlaneEventClient
from app.reliability.engine import ReliabilityEngine
from app.security.engine import SecretRedactor, ToolPermissionEnforcer


@dataclass
class McpToolSpec:
    name: str
    mcp_server: str
    description: str
    is_idempotent: bool
    requires_approval: bool
    handler: Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]


class ApexMcpGateway:
    """
    Model Context Protocol (MCP) tool gateway wrapping every agent tool invocation with:
      1. Least-privilege department allowlist check (ToolPermissionEnforcer)
      2. Loop detection, tool budget & idempotency guard (ReliabilityEngine)
      3. Secret redaction before persisting tool call telemetry (SecretRedactor)
    """

    def __init__(
        self,
        reliability: ReliabilityEngine,
        enforcer: ToolPermissionEnforcer,
        redactor: SecretRedactor,
        event_client: ControlPlaneEventClient,
    ) -> None:
        self.reliability = reliability
        self.enforcer = enforcer
        self.redactor = redactor
        self.event_client = event_client
        self._tools: dict[str, McpToolSpec] = {}

    def register(self, spec: McpToolSpec) -> None:
        self._tools[spec.name] = spec

    def list_tools(self) -> list[dict[str, Any]]:
        return [
            {
                "name": t.name,
                "mcp_server": t.mcp_server,
                "description": t.description,
                "is_idempotent": t.is_idempotent,
                "requires_approval": t.requires_approval,
            }
            for t in self._tools.values()
        ]

    async def invoke(
        self,
        *,
        execution_id: str,
        stage: str,
        agent_code: str,
        tool_name: str,
        arguments: dict[str, Any],
        idempotency_key: str | None = None,
        approval_verified: bool = False,
    ) -> dict[str, Any]:
        start = time.perf_counter()

        # 1. Enforce least-privilege tool allowlist
        try:
            self.enforcer.assert_tool_allowed(agent_code, tool_name)
        except Exception as exc:
            await self.event_client.emit({
                "execution_id": execution_id,
                "event_type": "TOOL_CALL",
                "agent_code": agent_code,
                "tool_name": tool_name,
                "mcp_server": "apex-mcp-gateway",
                "arguments": self.redactor.redact(str(arguments)),
                "status": "DENIED",
                "is_idempotent": True,
                "error_message": str(exc),
                "duration_ms": int((time.perf_counter() - start) * 1000),
            })
            raise

        spec = self._tools.get(tool_name)
        if spec is None:
            raise KeyError(f"Tool '{tool_name}' is not registered in MCP Gateway")

        if spec.requires_approval and not approval_verified:
            raise PermissionError(f"Tool '{tool_name}' requires verified human approval before execution")

        # 2. Enforce Reliability Engine loop guard, tool call cap, and idempotency
        already_done, cached = self.reliability.guard_tool_call(
            execution_id=execution_id,
            stage=stage,
            tool_name=tool_name,
            arguments=arguments,
            is_idempotent=spec.is_idempotent,
            idempotency_key=idempotency_key,
        )
        if already_done:
            return cached

        # 3. Execute tool safely
        result = await spec.handler(arguments)
        if not spec.is_idempotent and idempotency_key:
            self.reliability.mark_non_idempotent_completed(execution_id, idempotency_key, result)

        duration_ms = int((time.perf_counter() - start) * 1000)
        await self.event_client.emit({
            "execution_id": execution_id,
            "event_type": "TOOL_CALL",
            "agent_code": agent_code,
            "tool_name": tool_name,
            "mcp_server": spec.mcp_server,
            "arguments": self.redactor.redact(str(arguments))[:1000],
            "result": self.redactor.redact(str(result))[:1000],
            "status": "SUCCEEDED",
            "is_idempotent": spec.is_idempotent,
            "idempotency_key": idempotency_key,
            "duration_ms": duration_ms,
        })
        return result
