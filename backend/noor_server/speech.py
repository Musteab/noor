"""Stream 16 kHz mono PCM to AWS and convert its results into NOOR segments."""

import asyncio
import os
from collections.abc import AsyncIterator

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


def credentials():
    resolved = boto3.Session(region_name=REGION).get_credentials()
    if resolved is None:
        raise RuntimeError("AWS credentials unavailable")
    return resolved.get_frozen_credentials()


async def transcribe(
    frames: AsyncIterator[bytes], language: str, source_epoch: int, *, fast_cues: bool = False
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
    async with AsyncTranscribeStreamingClient(config=config) as client:
        stream = await client.start_stream_transcription(
            language_code=language,
            media_sample_rate_hertz=16000,
            media_encoding=MediaEncoding.PCM,
            enable_partial_results_stabilization=True,
            partial_results_stability="high" if fast_cues else "medium",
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
            try:
                _, output = await stream.await_output()
                if output is None:
                    raise RuntimeError("Transcribe returned no output")
                async for event in output:
                    if not isinstance(event, TranscriptResultStreamTranscriptEvent):
                        raise RuntimeError(f"Unexpected Transcribe event: {type(event).__name__}")
                    transcript = event.value.transcript
                    for result in (transcript.results or []) if transcript else []:
                        alternatives = result.alternatives or []
                        if not alternatives or not alternatives[0].transcript or not result.result_id:
                            continue
                        alternative = alternatives[0]
                        scores = [
                            item.confidence for item in alternative.items or []
                            if item.confidence is not None
                        ]
                        stable_words = [item for item in alternative.items or [] if item.type == "pronunciation"]
                        stable = bool(stable_words) and all(item.stable for item in stable_words)
                        start = max(0, round((result.start_time or 0) * 1000))
                        end = max(start, round((result.end_time or 0) * 1000))
                        yield {
                            "segment_id": f"{source_epoch}-{result.result_id}",
                            "language": result.language_code or language,
                            "text": alternative.transcript,
                            "start_ms": start,
                            "end_ms": end,
                            "is_partial": bool(result.is_partial),
                            "confidence": sum(scores) / len(scores) if scores else None,
                            "stable": stable,
                        }
                await sender
            finally:
                if not sender.done():
                    sender.cancel()
                await asyncio.gather(sender, return_exceptions=True)
