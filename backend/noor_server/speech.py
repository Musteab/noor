"""Stream 16 kHz mono PCM to AWS and convert its results into NOOR segments."""

import asyncio
import os
from collections.abc import AsyncIterator, Sequence

import boto3
from aws_sdk_transcribe_streaming import (
    AsyncTranscribeStreamingClient,
    AsyncTranscribeStreamingConfig,
)
from aws_sdk_transcribe_streaming.models import (
    AudioEvent,
    AudioStreamAudioEvent,
    MediaEncoding,
    TranscriptResultStreamTranscriptEvent,
)
from smithy_http.aio.crt import AWSCRTHTTPClient

REGION = os.getenv("AWS_REGION", "ap-southeast-1")
# Both are streaming languages in ap-southeast-1 (Transcribe supported-languages table).
KHUTBAH_LANGUAGES = ("ms-MY", "ar-SA")


def credentials():
    resolved = boto3.Session(region_name=REGION).get_credentials()
    if resolved is None:
        raise RuntimeError("AWS credentials unavailable")
    return resolved.get_frozen_credentials()


def stream_params(language: str | None, language_options: Sequence[str] | None,
                  preferred_language: str | None, fast_cues: bool) -> dict:
    """StartStreamTranscription arguments. One fixed language or multi-language identification."""
    params = {
        "media_sample_rate_hertz": 16000,
        "media_encoding": MediaEncoding.PCM,
        "enable_partial_results_stabilization": True,
        "partial_results_stability": "high" if fast_cues else "medium",
    }
    if language_options:
        # Multi-language identification labels every result, so a khatib can move
        # between Malay and Arabic inside one stream. It requires PCM, as used here.
        params["identify_multiple_languages"] = True
        params["language_options"] = ",".join(language_options)
        if preferred_language:
            params["preferred_language"] = preferred_language
    else:
        params["language_code"] = language
    return params


def to_segment(result, fallback_language: str, source_epoch: int, offset_ms: int) -> dict | None:
    alternatives = result.alternatives or []
    if not alternatives or not alternatives[0].transcript or not result.result_id:
        return None
    alternative = alternatives[0]
    scores = [item.confidence for item in alternative.items or [] if item.confidence is not None]
    stable_words = [item for item in alternative.items or [] if item.type == "pronunciation"]
    stable = bool(stable_words) and all(item.stable for item in stable_words)
    start = offset_ms + max(0, round((result.start_time or 0) * 1000))
    end = max(start, offset_ms + round((result.end_time or 0) * 1000))
    return {
        "segment_id": f"{source_epoch}-{result.result_id}",
        "language": result.language_code or fallback_language,
        "text": alternative.transcript,
        "start_ms": start,
        "end_ms": end,
        "is_partial": bool(result.is_partial),
        "confidence": sum(scores) / len(scores) if scores else None,
        "stable": stable,
    }


async def transcribe(
    frames: AsyncIterator[bytes], language: str | None, source_epoch: int, *, fast_cues: bool = False,
    language_options: Sequence[str] | None = None, preferred_language: str | None = None,
    offset_ms: int = 0,
) -> AsyncIterator[dict]:
    # Boto3 resolves local SSO and the ECS task role through the same chain.
    # Pass short-lived credentials only in memory to the streaming SDK.
    creds = await asyncio.to_thread(credentials)
    endpoint = os.getenv(
        "TRANSCRIBE_ENDPOINT",
        f"https://transcribestreaming.{REGION}.api.aws",
    )
    config = await AsyncTranscribeStreamingConfig.resolve(
        region=REGION,
        endpoint_uri=endpoint,
        transport=AWSCRTHTTPClient(),
        aws_access_key_id=creds.access_key,
        aws_secret_access_key=creds.secret_key,
        aws_session_token=creds.token,
    )
    fallback = language or preferred_language or (language_options or ["und"])[0]
    async with AsyncTranscribeStreamingClient(config=config) as client:
        stream = await client.start_stream_transcription(
            **stream_params(language, language_options, preferred_language, fast_cues)
        )

        async def send_audio():
            try:
                async for chunk in frames:
                    await stream.input_stream.send(
                        AudioStreamAudioEvent(value=AudioEvent(audio_chunk=chunk))
                    )
            finally:
                await stream.input_stream.close()

        async with stream:
            sender = asyncio.create_task(send_audio())
            open_partials: dict[str, dict] = {}
            try:
                _, output = await stream.await_output()
                if output is None:
                    raise RuntimeError("Transcribe returned no output")
                async for event in output:
                    if not isinstance(event, TranscriptResultStreamTranscriptEvent):
                        raise RuntimeError(f"Unexpected Transcribe event: {type(event).__name__}")
                    transcript = event.value.transcript
                    for result in (transcript.results or []) if transcript else []:
                        segment = to_segment(result, fallback, source_epoch, offset_ms)
                        if segment is None:
                            continue
                        if segment["is_partial"]:
                            # Later partials inherit the last identified language.
                            open_partials[segment["segment_id"]] = segment
                        else:
                            open_partials.pop(segment["segment_id"], None)
                        fallback = segment["language"] if result.language_code else fallback
                        yield segment
                # A stream closed for a language switch can end mid-utterance.
                # Keep that recognized text as final so no "live" caption is left behind.
                for segment in open_partials.values():
                    yield {**segment, "is_partial": False}
                await sender
            finally:
                if not sender.done():
                    sender.cancel()
                await asyncio.gather(sender, return_exceptions=True)
