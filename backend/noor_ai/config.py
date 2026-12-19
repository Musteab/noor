"""Environment-driven configuration for the NOOR khutbah AI adapter."""

from __future__ import annotations

import os
from dataclasses import dataclass

DEFAULT_MODEL_ID = "global.anthropic.claude-haiku-4-5-20251001-v1:0"
DEFAULT_REGION = "ap-southeast-1"


def _env_float(name: str, default: float, minimum: float, maximum: float) -> float:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a number") from exc
    return min(max(value, minimum), maximum)


def _env_int(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc
    return min(max(value, minimum), maximum)


@dataclass(frozen=True)
class KhutbahAIConfig:
    """Bounded settings. Credentials are never configured here; boto3 uses the
    default AWS credential chain (ECS task role in production, AWS_PROFILE locally)."""

    model_id: str = DEFAULT_MODEL_ID
    region: str = DEFAULT_REGION
    # Overall wall-clock deadline per public call, including botocore retries.
    translation_timeout_s: float = 10.0
    summary_timeout_s: float = 60.0
    connect_timeout_s: float = 3.0
    # botocore "standard" retries for throttling / transient 5xx / connection errors.
    max_retries: int = 2
    # Extra attempts when the model returns an unusable (malformed) response.
    invalid_output_retries: int = 1
    # Maximum concurrent Bedrock calls from this process (dedicated thread pool).
    max_concurrency: int = 8
    translation_max_tokens: int = 1024
    summary_max_tokens: int = 2048
    temperature: float = 0.0

    @classmethod
    def from_env(cls) -> "KhutbahAIConfig":
        return cls(
            model_id=(os.environ.get("BEDROCK_MODEL_ID") or DEFAULT_MODEL_ID).strip(),
            region=(os.environ.get("AWS_REGION") or DEFAULT_REGION).strip(),
            translation_timeout_s=_env_float("NOOR_AI_TRANSLATION_TIMEOUT_S", 10.0, 1.0, 60.0),
            summary_timeout_s=_env_float("NOOR_AI_SUMMARY_TIMEOUT_S", 60.0, 5.0, 300.0),
            max_retries=_env_int("NOOR_AI_MAX_RETRIES", 2, 0, 5),
            max_concurrency=_env_int("NOOR_AI_MAX_CONCURRENCY", 8, 1, 64),
        )
