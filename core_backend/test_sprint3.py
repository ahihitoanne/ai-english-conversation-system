"""
Sprint 3 Comprehensive Verification Suite (US04: PB16, PB17, PB19, PB20, PB21)
Covers Tasks: T38, T40, T41, T42, T45, T46, T47.

Run from workspace root:
    core_backend\.venv\Scripts\python.exe core_backend\test_sprint3.py
"""

import asyncio
import functools
import io
import os
import sys
import types as py_types
from pathlib import Path
from unittest.mock import AsyncMock, patch

print = functools.partial(print, flush=True)

CORE_DIR = Path(__file__).resolve().parent
ROOT_DIR = CORE_DIR.parent
for p in (str(ROOT_DIR), str(CORE_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from fastapi import HTTPException, UploadFile
from ai_engine.services.fallback_dialogues import classify_ai_error, get_fallback_turn
from ai_engine.services.gemini_service import GeminiService
from ai_engine.services.groq_service import GroqService
from app.core.database import SessionLocal, engine, init_db
from app.models.scenario import Scenario
from app.models.session import TurnHistory
from app.schemas.chat import CompleteSessionRequest, SessionSummaryResponse, StartSessionRequest
from app.api.v1.endpoints import chat as chat_ep
from app.api.v1.endpoints.scenarios import seed_default_scenarios


def run_coro(coro):
    """Drive pure coroutines without creating IOCP loopback sockets (sandbox-safe)."""
    while True:
        try:
            coro.send(None)
        except StopIteration as exc:
            return exc.value


async def _direct_wait_for(coro, timeout=None):
    return await coro


def _make_upload(content: bytes, filename: str = "sample.webm") -> UploadFile:
    uf = UploadFile(filename=filename, file=io.BytesIO(content))
    uf.read = AsyncMock(return_value=content)
    return uf


async def _run_async_suite():
    print("=" * 72)
    print("  VOCABTALK: SPRINT 3 VERIFICATION SUITE (T38, T40-T42, T45-T47)")
    print("=" * 72)

    assert engine.dialect.name == "postgresql", f"Expected PostgreSQL, got {engine.dialect.name}"
    init_db()
    db = SessionLocal()
    try:
        seed_default_scenarios(db)
        coffee_scenario = db.query(Scenario).filter(Scenario.title.ilike("%Coffee%")).first()
        interview_scenario = db.query(Scenario).filter(Scenario.title.ilike("%Interview%")).first()
        assert coffee_scenario is not None and interview_scenario is not None

        # ------------------------------------------------------------------
        # 1. T38 / PB16: Audio validation & standalone /stt + no disk save
        # ------------------------------------------------------------------
        print("\n[Step 1] Testing T38 / PB16: Audio Validation, /stt Endpoint & Zero Disk Save...")
        # Empty audio -> 400
        try:
            await chat_ep.transcribe_speech_only(_make_upload(b"", "empty.webm"), db=db)
            assert False, "Expected 400 on empty audio"
        except HTTPException as exc:
            assert exc.status_code == 400

        # Unsupported extension -> 400
        try:
            await chat_ep.transcribe_speech_only(_make_upload(b"abc", "script.txt"), db=db)
            assert False, "Expected 400 on unsupported extension"
        except HTTPException as exc:
            assert exc.status_code == 400

        # Oversized audio (>10MB) -> 413
        try:
            await chat_ep.transcribe_speech_only(
                _make_upload(b"0" * (10 * 1024 * 1024 + 1), "huge.webm"),
                db=db,
            )
            assert False, "Expected 413 on >10MB audio"
        except HTTPException as exc:
            assert exc.status_code == 413

        # Successful in-memory /stt call
        before_webm = set(ROOT_DIR.rglob("sprint3_unique_audio_*.webm"))
        with patch.object(
            chat_ep.groq_service,
            "transcribe_audio_detailed",
            new=AsyncMock(return_value={
                "text": "I would like a medium iced latte with oat milk.",
                "is_fallback": False,
                "error_type": None,
                "user_message": None,
                "error": None,
            }),
        ):
            stt_res = await chat_ep.transcribe_speech_only(
                _make_upload(b"fake-webm-bytes", "sprint3_unique_audio_test.webm"),
                scenario_id=coffee_scenario.id,
                turn_index=1,
                db=db,
            )
        after_webm = set(ROOT_DIR.rglob("sprint3_unique_audio_*.webm"))
        assert stt_res.user_text == "I would like a medium iced latte with oat milk."
        assert stt_res.is_fallback is False
        assert before_webm == after_webm, "Audio file must never be persisted to disk!"
        print("  -> T38 / PB16 Audio validation, /stt & zero-disk-storage PASSED!")

        # ------------------------------------------------------------------
        # 2. T40 & T41 / PB17: Prompt context includes goals, vocab & history
        # ------------------------------------------------------------------
        print("\n[Step 2] Testing T40 & T41 / PB17: Prompt Goals, Vocabulary & History...")
        svc = GeminiService(api_key="", timeout_seconds=5.0)
        prompt = svc._build_prompt(
            user_text="Can I get {something}?",
            scenario_context=coffee_scenario.context_description,
            user_role=coffee_scenario.user_role,
            ai_role=coffee_scenario.ai_role,
            conversation_history=[
                {"user_text": "Hello!", "ai_reply": "Hi! What can I get for you?", "ai_role": "Barista"}
            ],
            goals=coffee_scenario.goals,
            target_vocabularies=["takeaway", "iced latte", "oat milk"],
            custom_system_prompt="Keep replies friendly for A2 learners.",
        )
        assert "Scenario Goals:" in prompt
        assert "Greet the barista and order a drink" in prompt
        assert "Target Vocabulary: takeaway, iced latte, oat milk" in prompt
        assert "Keep replies friendly for A2 learners." in prompt
        assert "Can I get {something}?" in prompt
        assert "Recent conversation:" in prompt
        print("  -> Prompt injection with goals, target vocab, custom prompt & safe braces PASSED!")

        # ------------------------------------------------------------------
        # 3. T42 / PB17: Hardened JSON parser & malformed output handling
        # ------------------------------------------------------------------
        print("\n[Step 3] Testing T42 / PB17: Malformed JSON Recovery & Rejection...")
        noisy_output = (
            "Sure! Here is your JSON response:\n"
            '{"ai_reply": "Hot or iced?", "better_phrasing": null, '
            '"suggested_hints": ["Iced please", "Hot please", "Large", "Extra4"], '
            '"goals_achieved": ["Greet the barista and order a drink"]}\n'
            "Hope this helps!"
        )
        parsed = GeminiService._parse_json_payload(noisy_output)
        assert parsed["ai_reply"] == "Hot or iced?"
        assert len(parsed["suggested_hints"]) == 3
        assert parsed["goals_achieved"] == ["Greet the barista and order a drink"]

        for bad_raw in ("", "Not valid json at all", '{"ai_reply": "   "}'):
            try:
                GeminiService._parse_json_payload(bad_raw)
                assert False, f"Expected ValueError for bad payload: {bad_raw!r}"
            except ValueError:
                pass
        print("  -> Malformed JSON recovery and strict empty-reply rejection PASSED!")

        # ------------------------------------------------------------------
        # 4. T47 / PB20: Error Classification (429, Timeout, Network, Format)
        # ------------------------------------------------------------------
        print("\n[Step 4] Testing T47 / PB20: Error Classification & Scenario Fallbacks...")
        assert classify_ai_error(RuntimeError("HTTP 429 RESOURCE_EXHAUSTED quota exceeded"))[0] == "rate_limit"
        assert classify_ai_error(asyncio.TimeoutError("Request timed out"))[0] == "timeout"
        assert classify_ai_error(ConnectionError("Network unreachable / DNS error"))[0] == "network_error"
        assert classify_ai_error(ValueError("Malformed JSON: invalid format"))[0] == "invalid_format"

        fb_coffee_1 = get_fallback_turn("test", scenario_id=coffee_scenario.id, scenario_title=coffee_scenario.title, turn_index=1, error_type="rate_limit")
        fb_coffee_2 = get_fallback_turn("test", scenario_id=coffee_scenario.id, scenario_title=coffee_scenario.title, turn_index=2, error_type="timeout")
        fb_interview = get_fallback_turn("test", scenario_id=interview_scenario.id, scenario_title=interview_scenario.title, turn_index=1, error_type="network_error")
        assert fb_coffee_1["ai_reply"] != fb_coffee_2["ai_reply"]
        assert fb_coffee_1["ai_reply"] != fb_interview["ai_reply"]
        assert fb_coffee_1["is_fallback"] is True
        assert fb_coffee_1["error_type"] == "rate_limit"
        assert "429" in fb_coffee_1["user_message"]
        print("  -> Error Classification (429/Timeout/Network/JSON) & Scenario Fallbacks PASSED!")

        fake_groq = GroqService(api_key="gsk_fake_test_key", timeout_seconds=1.0)
        fake_groq.client = py_types.SimpleNamespace(
            audio=py_types.SimpleNamespace(
                transcriptions=py_types.SimpleNamespace(
                    create=AsyncMock(side_effect=RuntimeError("Error code: 429 - Too Many Requests"))
                )
            )
        )
        fake_gemini = GeminiService(api_key="AIzaFakeKey123", model_name="m1", fallback_models=["m2"], timeout_seconds=1.0)
        fake_gemini.client = py_types.SimpleNamespace(
            aio=py_types.SimpleNamespace(
                models=py_types.SimpleNamespace(
                    generate_content=AsyncMock(side_effect=asyncio.TimeoutError("LLM request timed out"))
                )
            )
        )

        # Verify session start returns initial message, goals, privacy_notice + completed guard (T45/T46)
        print("\n[Step 5] Testing T45 & T46 / PB19 & PB21: Session Start, Voice Turn Fallback & Guard...")
        session_info = chat_ep.start_session(StartSessionRequest(scenario_id=coffee_scenario.id), db=db, optional_user=None)
        assert session_info.initial_ai_message == coffee_scenario.initial_ai_message
        assert len(session_info.goals) >= 1
        assert "không đọc/nhập thông tin cá nhân" in session_info.privacy_notice

        with (
            patch.object(chat_ep, "groq_service", fake_groq),
            patch.object(chat_ep, "gemini_service", fake_gemini),
            patch("asyncio.wait_for", new=_direct_wait_for),
        ):
            voice_res = await chat_ep.process_voice_turn(
                audio=_make_upload(b"valid-audio-header-bytes", "turn1.webm"),
                scenario_id=coffee_scenario.id,
                turn_index=1,
                session_id=session_info.session_id,
                db=db,
            )

        assert voice_res.is_fallback is True
        assert voice_res.is_mock is True
        assert voice_res.error_type == "rate_limit"
        assert voice_res.user_message is not None and "Rate Limit 429" in voice_res.user_message
        assert "Groq Whisper STT (rate_limit)" in (voice_res.error_detail or "")
        assert "m1 [timeout]" in (voice_res.error_detail or "")
        assert voice_res.ai_reply

        saved_turns = db.query(TurnHistory).filter(TurnHistory.session_id == session_info.session_id).all()
        assert len(saved_turns) == 1

        summary_orm = chat_ep.complete_session(
            session_info.session_id,
            CompleteSessionRequest(duration_seconds=90, target_vocab_used=["iced latte"]),
            db=db,
            optional_user=None,
        )
        serialized = SessionSummaryResponse.model_validate(summary_orm)
        assert serialized.session_id == session_info.session_id
        assert serialized.status == "completed"

        try:
            await chat_ep.process_text_turn(
                user_text="One more thing",
                scenario_id=coffee_scenario.id,
                turn_index=2,
                session_id=session_info.session_id,
                db=db,
            )
            assert False, "Expected 400 when posting to completed session"
        except HTTPException as exc:
            assert exc.status_code == 400
            assert "already completed" in str(exc.detail).lower()

        print("  -> Graceful STT + LLM fallback, TurnHistory save, SessionSummaryResponse & completed guard PASSED!")
        print("\n" + "=" * 72)
        print("  >>> ALL SPRINT 3 VERIFICATION TESTS PASSED (100%) <<<")
        print("=" * 72)
    finally:
        db.close()


if __name__ == "__main__":
    run_coro(_run_async_suite())
