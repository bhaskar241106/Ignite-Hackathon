from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Protocol

import httpx


@dataclass
class LLMConfig:
    provider: str
    model: str
    api_key: str | None
    base_url: str | None
    api_keys: tuple[str, ...] = ()
    timeout_s: float = 20.0
    max_tokens: int = 800

    @classmethod
    def from_env(cls) -> LLMConfig:
        raw_keys = (
            os.getenv("TRINETRA_LLM_API_KEYS")
            or os.getenv("GROQ_API_KEYS")
            or ""
        )
        parsed_keys = tuple(k.strip() for k in raw_keys.split(",") if k.strip())
        single_key = os.getenv("TRINETRA_LLM_API_KEY") or os.getenv("GROQ_API_KEY") or None
        if not parsed_keys and single_key:
            parsed_keys = (single_key.strip(),)

        provider = os.getenv("TRINETRA_LLM_PROVIDER", "").strip().lower()
        if not provider and parsed_keys:
            provider = "groq"
        if not provider:
            provider = "none"

        default_model = "openai/gpt-oss-20b" if provider == "groq" else "unconfigured"
        default_base = "https://api.groq.com/openai/v1" if provider == "groq" else None

        return cls(
            provider=provider,
            model=os.getenv("TRINETRA_LLM_MODEL", default_model).strip(),
            api_key=parsed_keys[0] if parsed_keys else single_key,
            api_keys=parsed_keys,
            base_url=(os.getenv("TRINETRA_LLM_BASE_URL") or default_base),
        )


@dataclass
class LLMResult:
    status: str  # 'live_llm' | 'provider_unavailable' | 'timeout' | 'auth_error' | 'rate_limited' | 'invalid_response'
    content: str | None
    model_used: str
    error_message: str | None = None


class LLMProvider(Protocol):
    def generate(self, system_prompt: str, user_prompt: str) -> LLMResult:
        ...


class ConfigurableLLMProvider:
    """
    Provider abstraction supporting OpenAI-compatible / Ollama / Gemini-compatible HTTP endpoints.
    Never fabricates a live response when credentials or provider are unconfigured.
    """

    def __init__(self, config: LLMConfig | None = None) -> None:
        self.config = config or LLMConfig.from_env()

    def _resolved_keys(self) -> tuple[str, ...]:
        if self.config.api_keys:
            return self.config.api_keys
        if self.config.api_key:
            return (self.config.api_key,)
        return ()

    def is_configured(self) -> bool:
        if self.config.provider in ("", "none", "unconfigured"):
            return False
        if self.config.provider in ("openai_compatible", "openai", "gemini", "groq") and not self._resolved_keys():
            return False
        return True

    def generate(self, system_prompt: str, user_prompt: str) -> LLMResult:
        if not self.is_configured():
            return LLMResult(
                status="provider_unavailable",
                content=None,
                model_used="deterministic_evidence_grounder",
                error_message="TRINETRA_LLM_PROVIDER / GROQ_API_KEYS not configured.",
            )

        default_base = (
            "https://api.groq.com/openai/v1"
            if self.config.provider == "groq"
            else "https://api.openai.com/v1"
        )
        base = (self.config.base_url or default_base).rstrip("/")
        url = f"{base}/chat/completions"

        payload = {
            "model": self.config.model,
            "max_tokens": self.config.max_tokens,
            "temperature": 0.1,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }

        keys = self._resolved_keys() or ("",)
        last_result: LLMResult | None = None

        for key in keys:
            headers = {"Content-Type": "application/json"}
            if key:
                headers["Authorization"] = f"Bearer {key}"

            try:
                with httpx.Client(timeout=self.config.timeout_s) as client:
                    resp = client.post(url, headers=headers, json=payload)
                if resp.status_code in (401, 403):
                    last_result = LLMResult(
                        status="auth_error",
                        content=None,
                        model_used=self.config.model,
                        error_message=f"LLM provider authentication failed ({resp.status_code}).",
                    )
                    continue
                if resp.status_code == 429:
                    last_result = LLMResult(
                        status="rate_limited",
                        content=None,
                        model_used=self.config.model,
                        error_message="LLM provider rate limit exceeded.",
                    )
                    continue
                resp.raise_for_status()
                data = resp.json()
                text = data["choices"][0]["message"]["content"]
                if not isinstance(text, str) or not text.strip():
                    last_result = LLMResult(
                        status="invalid_response",
                        content=None,
                        model_used=self.config.model,
                        error_message="Empty or malformed LLM output.",
                    )
                    continue
                return LLMResult(status="live_llm", content=text.strip(), model_used=self.config.model)
            except httpx.TimeoutException:
                last_result = LLMResult(
                    status="timeout",
                    content=None,
                    model_used=self.config.model,
                    error_message="LLM provider request timed out.",
                )
            except Exception as exc:
                last_result = LLMResult(
                    status="invalid_response",
                    content=None,
                    model_used=self.config.model,
                    error_message=f"LLM call failed: {exc}",
                )

        return last_result or LLMResult(
            status="provider_unavailable",
            content=None,
            model_used="deterministic_evidence_grounder",
            error_message="All configured LLM API keys failed.",
        )
