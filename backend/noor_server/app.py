"""NOOR private sessions, microphone ingestion and AI event routing."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import secrets
import time
from collections import deque
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from noor_ai import KhutbahAIError, summarize_transcript, translate_segment
from noor_recognition import PrayerCueDetector, QuranMatcher, default_index

from .speech import KHUTBAH_LANGUAGES, transcribe

log = logging.getLogger("noor_server")
Mode = Literal["prayer", "taraweeh", "khutbah"]
TargetLanguage = Literal["en", "ms", "ar", "original"]
Language = Literal["ar-SA", "ar-AE", "ms-MY", "en-US", "en-GB"]
# Khutbah input: automatic Malay/Arabic identification or an explicit override.
InputLanguage = Literal["auto", "ms-MY", "ar-SA"]
PAIR_TTL = 600
SESSION_TTL = 3 * 3600
MAX_SESSIONS = int(os.getenv("NOOR_MAX_SESSIONS", "50"))
MAX_STREAMS = int(os.getenv("NOOR_MAX_ACTIVE_STREAMS", "3"))
MAX_STREAM_SECONDS = int(os.getenv("NOOR_MAX_AUDIO_SECONDS", "1800"))
MAX_TOTAL_SECONDS = int(os.getenv("NOOR_MAX_TOTAL_AUDIO_SECONDS", "14400"))
MAX_FRAME_BYTES = 32000
DEMO_ENABLED = os.getenv("NOOR_DEMO_ENABLED", "").lower() in {"1", "true", "yes"}
WEB_ORIGIN = os.getenv("WEB_ORIGIN", "").rstrip("/")
sessions: dict[str, Session] = {}
active_streams = 0
audio_seconds = 0.0
pair_attempts: dict[str, deque[float]] = {}
# Like sessions, live subscriptions belong to the single API worker. The two
# devices retain the link across worker restarts, never a reusable pairing code.
watch_queues: dict[str, set[asyncio.Queue]] = {}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class CreateSession(BaseModel):
    mode: Mode
    device_id: str | None = Field(default=None, min_length=1, max_length=128)
    device_type: Literal["phone", "watch", "web"] = "phone"
    language: Language | None = None
    target_language: TargetLanguage = "en"
    input_language: InputLanguage | None = None
    remember_prayer: bool = False
    prayer_link: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")


class PairSession(BaseModel):
    pairing_code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    device_id: str | None = Field(default=None, min_length=1, max_length=128)
    device_type: Literal["phone", "watch", "web"] = "watch"
    remember_prayer: bool = False


class SourceSelection(BaseModel):
    device_id: str = Field(min_length=1, max_length=128)


class InputLanguageSelection(BaseModel):
    input_language: InputLanguage


class SurahSelection(BaseModel):
    surah: int | None = Field(ge=1, le=114, strict=True)


class DemoSegment(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    segment_id: str | None = Field(default=None, min_length=1, max_length=80)
    language: Language | None = None
    start_ms: int = Field(default=0, ge=0)
    end_ms: int = Field(default=1000, ge=0)
    is_partial: bool = False
    confidence: float | None = Field(default=None, ge=0, le=1)


@dataclass
class AudioSource:
    device_id: str
    epoch: int
    stop: asyncio.Event = field(default_factory=asyncio.Event)
    # Set to close the current Transcribe stream and reopen it with new language settings.
    restart: asyncio.Event = field(default_factory=asyncio.Event)
    done: asyncio.Event = field(default_factory=asyncio.Event)


@dataclass
class Session:
    mode: Mode
    language: str
    target_language: str
    pairing_code: str
    id: str = field(default_factory=lambda: secrets.token_urlsafe(12))
    status: str = "active"
    active_source: str | None = None
    source_epoch: int = 0
    created: float = field(default_factory=time.monotonic)
    pairing_expires: float = field(default_factory=lambda: time.monotonic() + PAIR_TTL)
    devices: dict[str, str] = field(default_factory=dict)
    tokens: dict[str, str] = field(default_factory=dict)
    online: dict[str, int] = field(default_factory=dict)
    sequence: int = 0
    history: deque[dict] = field(default_factory=lambda: deque(maxlen=240))
    subscribers: set[asyncio.Queue] = field(default_factory=set)
    audio: AudioSource | None = None
    cues: PrayerCueDetector = field(default_factory=PrayerCueDetector)
    quran: QuranMatcher | None = None
    surah_hint: int | None = None
    final_segments: dict[str, dict] = field(default_factory=dict)
    tasks: set[asyncio.Task] = field(default_factory=set)
    end_task: asyncio.Task | None = None
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    link_owner: str | None = None
    pending_link: str | None = field(default=None, repr=False)
    link_issued: bool = False
    prayer_route: str | None = field(default=None, repr=False)
    input_language: str = "auto"
    audio_ms: int = 0  # khutbah clock across language restarts and mic handoffs

    def recognition(self) -> dict:
        if self.mode != "khutbah":
            return {"language": self.language}
        if self.input_language == "auto":
            return {"language": None, "language_options": KHUTBAH_LANGUAGES, "preferred_language": "ms-MY"}
        return {"language": self.input_language}

    def state(self) -> dict:
        return {
            "mode": self.mode, "status": self.status,
            "active_source": self.active_source, "source_epoch": self.source_epoch,
            "target_language": self.target_language,
            "surah_hint": self.surah_hint,
            **({"input_language": self.input_language} if self.mode == "khutbah" else {}),
            # Paired devices with live presence, so clients never infer a watch from the server link.
            "devices": [
                {"device_id": d, "device_type": t, "online": self.online.get(d, 0) > 0}
                for d, t in self.devices.items()
            ],
        }

    def add_device(self, device_id: str | None, device_type: str) -> tuple[str, str]:
        if len(self.devices) >= 8:
            raise HTTPException(409, "Session device limit reached")
        device_id = device_id or secrets.token_urlsafe(9)
        if device_id in self.devices:
            raise HTTPException(409, "Device ID already paired")
        token = secrets.token_urlsafe(32)
        self.devices[device_id] = device_type
        self.tokens[token_hash(token)] = device_id
        return device_id, token

    def response(self, device_id: str, token: str) -> dict:
        return {
            "session_id": self.id,
            "device_id": device_id,
            "token": token,
            "pairing_code": self.pairing_code,
            "pairing_expires_in": max(0, int(self.pairing_expires - time.monotonic())),
            "language": self.language,
            **self.state(),
        }

    def device(self, token: str | None) -> str | None:
        return self.tokens.get(token_hash(token)) if token else None

    def publish_unlocked(self, event_type: str, payload: dict) -> dict:
        self.sequence += 1
        event = {
            "version": 1, "id": secrets.token_urlsafe(10), "session_id": self.id,
            "sequence": self.sequence, "type": event_type,
            "occurred_at": now_iso(), "payload": payload,
        }
        if event_type not in {"prayer.cue", "caption.partial"}:
            self.history.append(event)
        if self.prayer_route and event_type in {"session.state", "prayer.cue", "audio.state"}:
            if self.status == "active" or event_type == "session.state":
                notify_watch(self.prayer_route, event)
            if self.status != "active":
                self.prayer_route = None
        for subscriber in tuple(self.subscribers):
            try:
                subscriber.put_nowait(event)
            except asyncio.QueueFull:
                self.subscribers.discard(subscriber)
                while not subscriber.empty():
                    subscriber.get_nowait()
                subscriber.put_nowait(None)
        return event

    async def publish(self, event_type: str, payload: dict) -> dict:
        async with self.lock:
            return self.publish_unlocked(event_type, payload)

    def background(self, coro) -> asyncio.Task:
        task = asyncio.create_task(coro)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        return task

    def reset_recognition(self):
        self.cues = PrayerCueDetector()
        self.quran = QuranMatcher(default_index(), surah_hint=self.surah_hint) if self.mode == "taraweeh" else None


def get_session(session_id: str) -> Session:
    session = sessions.get(session_id)
    if session is None or time.monotonic() - session.created > SESSION_TTL:
        raise HTTPException(404, "Session unavailable")
    return session


def bearer(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


def authenticate(session: Session, authorization: str | None) -> str:
    device = session.device(bearer(authorization))
    if device is None:
        raise HTTPException(401, "Session credential required")
    return device


def cleanup_sessions():
    for key, session in tuple(sessions.items()):
        if time.monotonic() - session.created > SESSION_TTL:
            if session.prayer_route:
                notify_watch(session.prayer_route, {"type": "watch.idle"})
            if session.audio:
                session.audio.stop.set()
            for task in session.tasks:
                task.cancel()
            sessions.pop(key, None)


@asynccontextmanager
async def lifespan(_app):
    default_index()
    yield
    for session in sessions.values():
        if session.audio:
            session.audio.stop.set()
        for task in session.tasks:
            task.cancel()


app = FastAPI(title="NOOR session API", version="1", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[WEB_ORIGIN] if WEB_ORIGIN else [],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "noor", "version": 1}


@app.post("/sessions", status_code=201)
async def create_session(body: CreateSession):
    cleanup_sessions()
    if len(sessions) >= MAX_SESSIONS:
        raise HTTPException(503, "Session capacity reached")
    used_codes = {s.pairing_code for s in sessions.values() if s.status == "active"}
    code = f"{secrets.randbelow(1000000):06d}"
    while code in used_codes:
        code = f"{secrets.randbelow(1000000):06d}"
    language = body.language or ("ms-MY" if body.mode == "khutbah" else "ar-SA")
    if body.mode in {"prayer", "taraweeh"} and language not in {"ar-SA", "ar-AE"}:
        raise HTTPException(422, "Prayer and Taraweeh require Arabic recognition")
    session = Session(body.mode, language, body.target_language, code)
    if body.mode == "khutbah":
        explicit = body.language if body.language in KHUTBAH_LANGUAGES else None
        session.input_language = body.input_language or explicit or "auto"
    device_id, token = session.add_device(body.device_id, body.device_type)
    if body.remember_prayer:
        session.link_owner = device_id
    if body.device_type == "phone" and body.mode == "prayer" and body.prayer_link:
        # A second tab or an abandoned session must never mix two streams of cues.
        for old in sessions.values():
            if old.prayer_route == body.prayer_link:
                old.prayer_route = None
        session.prayer_route = body.prayer_link
    session.active_source = device_id
    session.reset_recognition()
    sessions[session.id] = session
    await session.publish("session.state", session.state())
    return session.response(device_id, token)


def check_pair_rate(request: Request):
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    if len(pair_attempts) > 1000:
        for name, attempts in tuple(pair_attempts.items()):
            if not attempts or now - attempts[-1] > 60:
                pair_attempts.pop(name, None)
    attempts = pair_attempts.setdefault(key, deque())
    while attempts and now - attempts[0] > 60:
        attempts.popleft()
    if len(attempts) >= 30:
        raise HTTPException(429, "Too many pairing attempts")
    attempts.append(now)


async def pair_device(session: Session, body: PairSession):
    async with session.lock:
        if (session.status != "active" or time.monotonic() >= session.pairing_expires
                or not secrets.compare_digest(session.pairing_code, body.pairing_code)):
            raise HTTPException(404, "Pairing code invalid or expired")
        device_id, token = session.add_device(body.device_id, body.device_type)
        response = session.response(device_id, token)
        owner = session.link_owner
        if (body.remember_prayer and owner and not session.link_issued
                and {session.devices[owner], body.device_type} == {"phone", "watch"}):
            # The phone receives only the routing address. It cannot use it to
            # subscribe. Neither side receives the other's session credential.
            receiver = secrets.token_urlsafe(32)
            sender = token_hash(receiver)
            session.link_issued = True
            session.pending_link = sender if body.device_type == "watch" else receiver
            response["prayer_link"] = receiver if body.device_type == "watch" else sender
        session.publish_unlocked("session.state", session.state())
        return response


@app.post("/sessions/pair")
async def pair_by_code(body: PairSession, request: Request):
    check_pair_rate(request)
    for session in sessions.values():
        if secrets.compare_digest(session.pairing_code, body.pairing_code):
            return await pair_device(session, body)
    raise HTTPException(404, "Pairing code invalid or expired")


@app.post("/sessions/{session_id}/pair")
async def pair_by_id(session_id: str, body: PairSession, request: Request):
    check_pair_rate(request)
    return await pair_device(get_session(session_id), body)


@app.get("/sessions/{session_id}")
async def session_state(session_id: str, authorization: str | None = Header(None)):
    session = get_session(session_id)
    authenticate(session, authorization)
    return {"session_id": session.id, "language": session.language, **session.state()}


@app.post("/sessions/{session_id}/surah")
async def select_surah(session_id: str, body: SurahSelection, authorization: str | None = Header(None)):
    session = get_session(session_id)
    authenticate(session, authorization)
    async with session.lock:
        if session.status != "active" or session.quran is None:
            raise HTTPException(409, "An active Taraweeh session is required")
        session.surah_hint = body.surah
        session.publish_unlocked("session.state", session.state())
        for event in session.quran.prefer_surah(body.surah):
            session.publish_unlocked(event["type"], event["payload"])
        return session.state()


@app.post("/sessions/{session_id}/input-language")
async def select_input_language(session_id: str, body: InputLanguageSelection,
                                authorization: str | None = Header(None)):
    """Switch khutbah speech recognition without ending the session or clearing captions."""
    session = get_session(session_id)
    authenticate(session, authorization)
    async with session.lock:
        if session.status != "active" or session.mode != "khutbah":
            raise HTTPException(409, "An active khutbah session is required")
        if session.input_language != body.input_language:
            session.input_language = body.input_language
            if session.audio and not session.audio.stop.is_set():
                session.audio.restart.set()
            session.publish_unlocked("session.state", session.state())
    return session.state()


@app.post("/sessions/{session_id}/source")
async def select_source(session_id: str, body: SourceSelection, authorization: str | None = Header(None)):
    session = get_session(session_id)
    authenticate(session, authorization)
    async with session.lock:
        if session.status != "active":
            raise HTTPException(409, "Session is not active")
        if body.device_id not in session.devices:
            raise HTTPException(404, "Device is not paired")
        if session.active_source != body.device_id:
            if session.audio:
                session.audio.stop.set()
            session.active_source = body.device_id
            session.source_epoch += 1
            session.reset_recognition()
            session.publish_unlocked("session.state", session.state())
    return session.state()


async def translate_final(session: Session, segment: dict):
    if session.target_language == "original":
        return
    try:
        payload = await translate_segment(
            segment["segment_id"], segment["text"], segment["language"], session.target_language,
        )
        await session.publish("caption.translation", payload)
    except KhutbahAIError as exc:
        log.warning("translation failed code=%s", exc.code)


async def process_segment(session: Session, segment: dict, epoch: int, demo: bool = False):
    async with session.lock:
        if epoch != session.source_epoch or session.status not in {"active", "ending"}:
            return
        if segment["is_partial"]:
            caption = {k: segment[k] for k in ("segment_id", "language", "text", "start_ms")}
            session.publish_unlocked("caption.partial", caption)
        else:
            caption = {k: segment[k] for k in ("segment_id", "language", "text", "start_ms", "end_ms")}
            session.publish_unlocked("caption.final", caption)
            if session.mode == "khutbah" and caption["segment_id"] not in session.final_segments:
                session.final_segments[caption["segment_id"]] = caption
                session.background(translate_final(session, caption))
        for event in session.cues.process(segment, session.mode):
            if demo:
                event["payload"]["source"] = "demo"
            session.publish_unlocked(event["type"], event["payload"])
        if session.quran is not None:
            for event in session.quran.process(segment):
                session.publish_unlocked(event["type"], event["payload"])


async def finish_session(session: Session):
    audio = session.audio
    if audio:
        try:
            await asyncio.wait_for(audio.done.wait(), timeout=10)
        except TimeoutError:
            log.warning("audio finalization timed out session=%s", session.id)
            async with session.lock:
                session.source_epoch += 1
    if session.mode == "khutbah":
        await session.publish("khutbah.summary_status", {"status": "generating"})
        try:
            target = session.target_language if session.target_language != "original" else "en"
            summary = await summarize_transcript(list(session.final_segments.values()), target)
            await session.publish("khutbah.summary", summary)
            await session.publish("khutbah.summary_status", {"status": "ready"})
        except KhutbahAIError as exc:
            log.warning("summary failed code=%s", exc.code)
            await session.publish("khutbah.summary_status", {"status": "failed"})
    async with session.lock:
        session.status = "ended"
        session.publish_unlocked("session.state", session.state())


@app.post("/sessions/{session_id}/end")
async def end_session(session_id: str, authorization: str | None = Header(None)):
    session = get_session(session_id)
    authenticate(session, authorization)
    async with session.lock:
        if session.status == "active":
            session.status = "ending"
            if session.audio:
                session.audio.stop.set()
            session.publish_unlocked("session.state", session.state())
            session.end_task = session.background(finish_session(session))
    return session.state()


@app.post("/sessions/{session_id}/demo")
async def demo_segment(session_id: str, body: DemoSegment, authorization: str | None = Header(None)):
    if not DEMO_ENABLED:
        raise HTTPException(404, "Demo input disabled")
    session = get_session(session_id)
    authenticate(session, authorization)
    if session.status != "active" or session.audio is not None:
        raise HTTPException(409, "Demo input requires active session with no live microphone")
    if body.end_ms < body.start_ms:
        raise HTTPException(422, "end_ms must be at or after start_ms")
    segment = body.model_dump()
    segment["segment_id"] = body.segment_id or f"demo-{secrets.token_hex(6)}"
    segment["language"] = body.language or session.recognition()["language"] or session.language
    await process_segment(session, segment, session.source_epoch, demo=True)
    return {"accepted": True}


async def authenticate_socket(ws: WebSocket, session_id: str) -> tuple[Session, str] | None:
    try:
        session = get_session(session_id)
    except HTTPException:
        await ws.close(code=1008, reason="Session unavailable")
        return None
    origin = ws.headers.get("origin")
    if WEB_ORIGIN and origin and origin != WEB_ORIGIN and not origin.startswith(("http://localhost:", "http://127.0.0.1:")):
        await ws.close(code=1008, reason="Origin not allowed")
        return None
    token = ws.query_params.get("token") or bearer(ws.headers.get("authorization"))
    device = session.device(token)
    if device is None:
        await ws.close(code=1008, reason="Session credential required")
        return None
    await ws.accept()
    return session, device


@app.websocket("/ws/sessions/{session_id}/events")
async def events(ws: WebSocket, session_id: str):
    auth = await authenticate_socket(ws, session_id)
    if auth is None:
        return
    session, device = auth
    queue: asyncio.Queue = asyncio.Queue(maxsize=300)
    async with session.lock:
        for event in session.history:
            if event["type"] not in {"session.state", "audio.state"}:
                queue.put_nowait(event)
        session.subscribers.add(queue)
        session.online[device] = session.online.get(device, 0) + 1
        session.publish_unlocked("session.state", session.state())
        if session.active_source is not None:
            session.publish_unlocked("audio.state", {
                "device_id": session.active_source,
                "source_epoch": session.source_epoch,
                "status": "listening" if session.audio and not session.audio.stop.is_set() else "stopped",
            })

    async def send():
        sent_link = False
        while True:
            event = await queue.get()
            if event is None:
                return
            # Unicast to the creator only. Never put a reusable link in event
            # history, a broadcast payload or a URL. Retry on early reconnect.
            if (not sent_link and session.link_owner == device and session.pending_link
                    and session.status == "active" and time.monotonic() < session.pairing_expires):
                await ws.send_json({"type": "watch.link", "session_id": session.id,
                                    "prayer_link": session.pending_link})
                sent_link = True
            await ws.send_json(event)

    async def receive():
        while True:
            await ws.receive_text()

    sender, receiver = asyncio.create_task(send()), asyncio.create_task(receive())
    try:
        await asyncio.wait({sender, receiver}, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in (sender, receiver):
            task.cancel()
        await asyncio.gather(sender, receiver, return_exceptions=True)
        async with session.lock:
            session.subscribers.discard(queue)
            session.online[device] = max(0, session.online.get(device, 1) - 1)
            session.publish_unlocked("session.state", session.state())


def notify_watch(route: str, event: dict):
    for queue in tuple(watch_queues.get(route, ())):
        if queue.full():
            # Disconnect a slow reader instead of replaying a backlog of cues.
            while not queue.empty():
                queue.get_nowait()
            queue.put_nowait(None)
        else:
            queue.put_nowait(event)


@app.websocket("/ws/watch/prayer")
async def watch_prayer(ws: WebSocket):
    """Receive-only. Reconnect with a state snapshot, never captions or old cues."""
    key = bearer(ws.headers.get("authorization"))
    if not key or len(key) != 43 or ws.headers.get("origin"):
        await ws.close(code=1008)
        return
    route = token_hash(key)
    if sum(map(len, watch_queues.values())) >= MAX_SESSIONS * 8 or len(watch_queues.get(route, ())) >= 2:
        await ws.close(code=1013)
        return
    queue: asyncio.Queue = asyncio.Queue(maxsize=16)
    watch_queues.setdefault(route, set()).add(queue)

    def current():
        return next((s for s in sessions.values() if s.prayer_route == route
                     and s.status == "active" and time.monotonic() - s.created < SESSION_TTL), None)

    async def send():
        session = current()
        if session:
            await ws.send_json({"type": "session.state", "session_id": session.id, "payload": session.state()})
            if session.audio and not session.audio.stop.is_set():
                await ws.send_json({"type": "audio.state", "session_id": session.id,
                                    "payload": {"status": "listening", "device_id": session.audio.device_id}})
        else:
            await ws.send_json({"type": "watch.idle"})
        while True:
            session = current()
            remaining = SESSION_TTL - (time.monotonic() - session.created) if session else None
            try:
                event = await asyncio.wait_for(queue.get(), remaining)
            except TimeoutError:
                if session and not current():
                    session.prayer_route = None
                    await ws.send_json({"type": "watch.idle"})
                continue
            if event is None:
                await ws.close(code=1013)
                return
            if event["type"] in {"prayer.cue", "audio.state"}:
                active = current()
                if not active or active.id != event["session_id"]:
                    continue
            await ws.send_json(event)

    try:
        await ws.accept()
        sender, receiver = asyncio.create_task(send()), asyncio.create_task(ws.receive())
        try:
            await asyncio.wait({sender, receiver}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            sender.cancel()
            receiver.cancel()
            await asyncio.gather(sender, receiver, return_exceptions=True)
    finally:
        watch_queues[route].discard(queue)
        if not watch_queues[route]:
            del watch_queues[route]


@app.websocket("/ws/sessions/{session_id}/audio")
async def audio(ws: WebSocket, session_id: str):
    global active_streams, audio_seconds
    auth = await authenticate_socket(ws, session_id)
    if auth is None:
        return
    session, device = auth
    source: AudioSource | None = None
    disconnected = False
    try:
        start = await asyncio.wait_for(ws.receive_json(), timeout=10)
        if (not isinstance(start, dict) or start.get("type") not in {"audio.start", "start"}
                or start.get("device_id", device) != device
                or start.get("sample_rate", start.get("sample_rate_hz")) != 16000 or start.get("channels") != 1
                or start.get("encoding") not in {"pcm_s16le", "pcm16le", "pcm"}):
            await ws.close(code=1003, reason="Expected 16 kHz mono PCM start message")
            return
        # A user's explicit audio.start claims the mic. Stop the previous
        # source and let its AWS stream close before opening the new one.
        previous: AudioSource | None = None
        async with session.lock:
            if session.status != "active":
                await ws.close(code=1008, reason="Session is not active")
                return
            if session.audio and not session.audio.done.is_set():
                if session.audio.device_id == device:
                    await ws.close(code=1008, reason="Audio source already connected")
                    return
                previous = session.audio
                previous.stop.set()
            if session.active_source != device:
                session.active_source = device
                session.source_epoch += 1
                session.reset_recognition()
                session.publish_unlocked("session.state", session.state())
        if previous:
            await asyncio.wait_for(previous.done.wait(), timeout=10)
        async with session.lock:
            if (session.status != "active" or session.active_source != device or session.audio is not None
                    or active_streams >= MAX_STREAMS or audio_seconds >= MAX_TOTAL_SECONDS):
                await ws.close(code=1008, reason="Source not available or capacity reached")
                return
            session.source_epoch += 1
            session.reset_recognition()
            source = AudioSource(device, session.source_epoch)
            session.audio = source
            active_streams += 1
            session.publish_unlocked("session.state", session.state())
            session.publish_unlocked("audio.state", {
                "device_id": device, "source_epoch": source.epoch, "status": "listening",
            })

        queue: asyncio.Queue[bytes] = asyncio.Queue(maxsize=300)  # 30 s of 100 ms frames
        ended = asyncio.Event()

        async def pump():
            try:
                await read_frames()
            finally:
                ended.set()

        async def read_frames():
            global audio_seconds
            nonlocal disconnected
            start_time = time.monotonic()
            local_seconds = 0.0
            while not source.stop.is_set():
                if (time.monotonic() - start_time >= MAX_STREAM_SECONDS or local_seconds >= MAX_STREAM_SECONDS
                        or audio_seconds >= MAX_TOTAL_SECONDS):
                    return
                incoming = asyncio.create_task(ws.receive())
                stopping = asyncio.create_task(source.stop.wait())
                try:
                    done, _ = await asyncio.wait(
                        {incoming, stopping}, timeout=20, return_when=asyncio.FIRST_COMPLETED,
                    )
                    if stopping in done:
                        return
                    if incoming not in done:
                        disconnected = True
                        return
                    message = incoming.result()
                    if message["type"] == "websocket.disconnect":
                        disconnected = True
                        return
                    if (data := message.get("bytes")) is not None:
                        if not data or len(data) > MAX_FRAME_BYTES or len(data) % 2:
                            raise ValueError("Invalid PCM frame")
                        seconds = len(data) / 32000
                        if local_seconds + seconds > MAX_STREAM_SECONDS or audio_seconds + seconds > MAX_TOTAL_SECONDS:
                            return
                        audio_seconds += seconds
                        local_seconds += seconds
                        if queue.full():  # never block the socket on a stalled stream
                            queue.get_nowait()
                        queue.put_nowait(data)
                    else:
                        text = (message.get("text") or "").strip()
                        if text == "stop":
                            return
                        control = json.loads(text)
                        if isinstance(control, dict) and control.get("type") in {"stop", "audio.stop"}:
                            return
                        raise ValueError("Unsupported audio message")
                finally:
                    for task in (incoming, stopping):
                        if not task.done():
                            task.cancel()
                    await asyncio.gather(incoming, stopping, return_exceptions=True)

        async def stream_frames(restart: asyncio.Event):
            while not restart.is_set() and not (ended.is_set() and queue.empty()):
                getter = asyncio.create_task(queue.get())
                others = {asyncio.create_task(restart.wait()), asyncio.create_task(ended.wait())}
                done, _ = await asyncio.wait({getter, *others}, return_when=asyncio.FIRST_COMPLETED)
                for task in (getter, *others):
                    if not task.done():
                        task.cancel()
                await asyncio.gather(*others, return_exceptions=True)
                if getter in done and not getter.cancelled():
                    chunk = getter.result()
                    session.audio_ms += len(chunk) // 32
                    yield chunk

        reader = asyncio.create_task(pump())
        try:
            while True:
                # Each pass is one Transcribe stream. A language switch closes it,
                # flushes its finals and reopens on the same microphone socket.
                source.restart.clear()
                options = session.recognition()
                offset = session.audio_ms if session.mode == "khutbah" else 0
                async for segment in transcribe(
                    stream_frames(source.restart), options.pop("language"), source.epoch,
                    fast_cues=session.mode == "prayer", offset_ms=offset, **options,
                ):
                    await process_segment(session, segment, source.epoch)
                if not source.restart.is_set() or source.stop.is_set():
                    break
            if not reader.done():
                source.stop.set()
            await reader
        finally:
            if not reader.done():
                reader.cancel()
            await asyncio.gather(reader, return_exceptions=True)
    except WebSocketDisconnect:
        disconnected = True
    except TimeoutError:
        disconnected = True
    except Exception as exc:
        log.warning("Audio stream ended error=%s", type(exc).__name__)
        disconnected = True
    finally:
        if source is not None:
            async with session.lock:
                active_streams -= 1
                if session.audio is source:
                    session.audio = None
                    if session.source_epoch == source.epoch:
                        session.publish_unlocked("audio.state", {
                            "device_id": device, "source_epoch": source.epoch,
                            "status": "disconnected" if disconnected else "stopped",
                        })
                source.done.set()
        try:
            await ws.close()
        except (RuntimeError, WebSocketDisconnect):
            pass
