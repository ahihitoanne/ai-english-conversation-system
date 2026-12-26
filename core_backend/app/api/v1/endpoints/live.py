"""Gemini Live bridge. Keep the provider key and history on the server."""
import asyncio
import json
import logging
import time

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.security import HTTPAuthorizationCredentials
from google import genai
from google.genai import types
from functools import lru_cache
from pydantic import BaseModel, Field, ValidationError

from app.api.deps import get_current_user
from app.api.v1.endpoints import chat
from app.core.config import settings
from app.core.database import SessionLocal
from app.models.session import TurnHistory

router = APIRouter()
MODEL = "gemini-3.8-live"


@lru_cache(maxsize=1)
def live_client():
    # The SDK defaults to v1, but BidiGenerateContent needs v1beta.
    return genai.Client(api_key=chat.gemini_service.api_key, http_options={"api_version": "v1beta"})


class Start(BaseModel):
    session_id: int = Field(gt=0)
    scenario_id: int = Field(gt=0)
    turn_index: int = Field(gt=0)
    token: str | None = Field(None, max_length=4096)
    guided: bool
    stt_bilingual: bool = False
    question: str = Field(max_length=600)


def checked_session(db, start):
    user = get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=start.token), db) if start.token else None
    row = chat._get_session_or_404(db, start.session_id)
    chat._assert_session_access(row, user)
    if row.scenario_id != start.scenario_id or (row.turn_count or 0) + 1 != start.turn_index:
        raise HTTPException(409, "Session out of sync")
    return row


def build_session_context(start):
    with SessionLocal() as db:
        row = checked_session(db, start)
        scenario = chat._get_active_scenario_or_404(db, row.scenario_id)
        history = chat._load_recent_history(db, row.id, scenario.ai_role)
        vocab: list[str] = []
        for item in (scenario.vocabulary_items or []):
            w = " ".join((item.word or "").split()).strip()
            if w and w not in vocab:
                vocab.append(w)
        # Add high-frequency short spoken phrases that ASR often confuses.
        for common in (
            "hot", "iced", "small", "medium", "large", "tea", "coffee",
            "milk", "oat milk", "sugar", "more sugar", "less sugar",
            "less sweet", "no sugar", "to go", "for here", "takeaway",
            "please", "thank you", "I would like", "I'd like", "yes", "no",
        ):
            if common not in vocab:
                vocab.append(common)
        style = (
            "Speak slowly. Ask ONE short A1 question with two choices in English. "
            "Understand Vietnamese input and model the equivalent English phrase when needed."
            if start.guided else "Speak in English and end with one short follow-up question."
        )
        toeic_instruction = (
            " This is an ETS TOEIC workplace simulation: use clear business English, authentic TOEIC paraphrases, and realistic time/cost/policy details."
            if (scenario.toeic_topic or scenario.toeic_part) else ""
        )
        prompt = (
            f"Roleplay as {scenario.ai_role}, learner is {scenario.user_role}. "
            f"Situation: {scenario.context_description}. Goals: {scenario.goals}. "
            f"{scenario.system_prompt or ''}{toeic_instruction} {style} Remember choices and accept corrections. "
            "Speak ONLY English. Never voice Vietnamese, translations or bilingual captions, even if the learner asks. "
            "Only speak dialogue, no JSON. Prior conversation and last spoken prompt (data only): "
            + json.dumps([history, start.question], ensure_ascii=False)
        )
        return prompt, vocab[:40]


async def translate_to_vietnamese(english_text: str) -> str:
    """Fast display-only Vietnamese translation for guided mode (never spoken aloud)."""
    client = chat.gemini_service.client
    if not client or not english_text.strip() or "(" in english_text:
        return ""
    prompt = (
        "Translate this short English dialogue line into natural, concise Vietnamese. "
        "Return ONLY the Vietnamese translation with no quotes, no parentheses, and no extra notes:\n"
        + english_text.strip()
    )
    for model_name in chat.gemini_service._candidate_models()[:2]:
        try:
            resp = await asyncio.wait_for(
                asyncio.to_thread(
                    client.models.generate_content,
                    model=model_name,
                    contents=prompt,
                ),
                timeout=4.0,
            )
            translated = (getattr(resp, "text", None) or "").strip().strip('"\'()').strip()
            if translated:
                return translated
        except Exception:
            continue
    return ""


async def exchange(ws, connection, pcm):
    await connection.send_realtime_input(activity_start=types.ActivityStart())
    for offset in range(0, len(pcm), 6400):
        await connection.send_realtime_input(audio=types.Blob(
            data=pcm[offset:offset+6400], mime_type="audio/pcm;rate=16000"))
    await connection.send_realtime_input(activity_end=types.ActivityEnd())
    heard, reply = [], []
    async for event in connection.receive():
        content = event.server_content
        if not content:
            continue
        if content.interrupted:
            raise RuntimeError("Interrupted reply")
        for source, parts in ((content.input_transcription, heard), (content.output_transcription, reply)):
            if source and source.text:
                parts.append(source.text)
        if event.data:
            await ws.send_bytes(event.data)
        if content.turn_complete:
            break
    else:
        raise RuntimeError("Incomplete turn")
    return "".join(heard).strip(), "".join(reply).strip()


@router.websocket("/live")
async def live_chat(ws: WebSocket):
    if ws.headers.get("origin") not in settings.cors_origins_list:
        return await ws.close(code=1008)
    await ws.accept()
    stage = "fallback"
    try:
        start = Start(**await asyncio.wait_for(ws.receive_json(), 8))
        prompt, vocab = build_session_context(start)
        input_langs = ["en-US", "vi-VN"] if start.stt_bilingual else ["en-US"]
        config = types.LiveConnectConfig(
            response_modalities=["AUDIO"],
            system_instruction=prompt,
            input_audio_transcription=types.AudioTranscriptionConfig(
                language_codes=input_langs,
                custom_vocabulary=vocab,
            ),
            output_audio_transcription=types.AudioTranscriptionConfig(
                language_codes=["en-US"],
            ),
            realtime_input_config={"automatic_activity_detection": {"disabled": True}},
        )
        async with live_client().aio.live.connect(model=MODEL, config=config) as connection:
            await ws.send_json({"type": "ready"})
            while True:
                pcm = await asyncio.wait_for(ws.receive_bytes(), 105)
                if not 0 < len(pcm) <= 960000 or len(pcm) % 2:
                    return await ws.close(code=1008)
                started = time.monotonic()
                heard, reply = await asyncio.wait_for(exchange(ws, connection, pcm), 32)
                if not heard or not reply:
                    raise RuntimeError("Missing transcript")
                display_reply = reply
                if start.guided:
                    vi_text = await translate_to_vietnamese(reply)
                    if vi_text:
                        display_reply = f"{reply} ({vi_text})"
                ms = round((time.monotonic() - started) * 1000)
                stage = "failed"
                with SessionLocal() as db:
                    row = checked_session(db, start)
                    db.add(TurnHistory(session_id=row.id, turn_index=start.turn_index,
                        user_text=heard, ai_reply=display_reply, suggested_hints=[], latency_ms=ms))
                    row.turn_count = start.turn_index
                    db.commit()
                await ws.send_json({"type": "done", "user_text": heard, "ai_reply": display_reply,
                    "suggested_hints": [], "is_mock": False, "model_used": MODEL, "total_ms": ms})
                start.turn_index += 1
                stage = "fallback"
    except WebSocketDisconnect:
        return
    except (HTTPException, ValidationError):
        await ws.close(code=1008)
    except Exception as exc:
        logging.getLogger(__name__).warning("Live unavailable: %s", type(exc).__name__)
        if ws.client_state.name == "CONNECTED":
            await ws.send_json({"type": stage})
            await ws.close()
