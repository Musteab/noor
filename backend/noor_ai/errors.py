"""Safe, structured errors. Messages never contain transcript text, prompts or credentials."""

from __future__ import annotations

# code -> message that is safe to show a worshipper in the UI.
USER_MESSAGES = {
    "invalid_input": "The transcript could not be processed.",
    "credentials": "AI service is not configured. Captions continue without translation.",
    "access_denied": "AI service access is not permitted for this model or region.",
    "throttled": "AI service is busy. Please try again shortly.",
    "timeout": "AI service took too long to respond.",
    "model_error": "AI service returned an error.",
    "invalid_response": "AI service returned an unusable result.",
    "unavailable": "AI service is unavailable.",
}


class KhutbahAIError(Exception):
    """Raised by translate_segment / summarize_transcript.

    Attributes:
        code: stable machine-readable reason (see USER_MESSAGES keys).
        retryable: whether a later retry by the caller may succeed.
        user_message: short text safe to display in the UI.
    """

    def __init__(self, code: str, detail: str = "", *, retryable: bool = False) -> None:
        self.code = code if code in USER_MESSAGES else "unavailable"
        self.retryable = retryable
        self.user_message = USER_MESSAGES[self.code]
        super().__init__(f"{self.code}: {detail}" if detail else self.code)
