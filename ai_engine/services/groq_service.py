import asyncio
import io
import os
from pathlib import Path
from typing import Any, Dict, Optional
from dotenv import load_dotenv
from groq import AsyncGroq

from .fallback_dialogues import ERROR_MESSAGES_VI, classify_ai_error, get_fallback_stt_phrase

# Ensure ai_engine/.env is loaded when running standalone outside FastAPI
_AI_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
if _AI_ENV_PATH.exists():
    load_dotenv(_AI_ENV_PATH, override=False)

_GROQ_PLACEHOLDER = "gsk_your_groq_api_key_here"

try:
    from app.core.config import settings
    DEFAULT_GROQ_KEY = getattr(settings, "GROQ_API_KEY", "")
    DEFAULT_TIMEOUT = float(getattr(settings, "AI_TIMEOUT_SECONDS", 10.0))
except Exception:
    DEFAULT_GROQ_KEY = os.getenv("GROQ_API_KEY", "")
    DEFAULT_TIMEOUT = float(os.getenv("AI_TIMEOUT_SECONDS", "10.0"))


class GroqService:
    """Speech-to-Text service backed by Groq Whisper."""

    def __init__(self, api_key: str = None, timeout_seconds: float = None):
        self.api_key = (api_key or DEFAULT_GROQ_KEY or os.getenv("GROQ_API_KEY", "")).strip()
        self.timeout_seconds = timeout_seconds or DEFAULT_TIMEOUT
        self.client = None
        if self.api_key and self.api_key != _GROQ_PLACEHOLDER:
            try:
                self.client = AsyncGroq(
                    api_key=self.api_key,
                    timeout=self.timeout_seconds,
                    max_retries=1,
                )
            except Exception as e:
                print(f"[GroqService] Initialization error: {e}")

    @property
    def is_configured(self) -> bool:
        """Return True when a non-placeholder Groq client is active."""
        return self.client is not None

    async def transcribe_audio(self, audio_bytes: bytes, filename: str = "audio.wav") -> str:
        """Transcribe speech audio bytes to text in-memory via Groq Whisper (never saves audio to disk)."""
        if not self.client:
            return get_fallback_stt_phrase(None, None, 1)

        file_obj = io.BytesIO(audio_bytes)
        file_obj.name = filename

        transcription = await asyncio.wait_for(
            self.client.audio.transcriptions.create(
                file=file_obj,
                model="whisper-large-v3-turbo",
                temperature=0.0,
                response_format="text",
            ),
            timeout=self.timeout_seconds + 1.0,
        )
        text = transcription if isinstance(transcription, str) else getattr(transcription, "text", str(transcription))
        return text.strip()

    async def transcribe_audio_detailed(
        self,
        audio_bytes: bytes,
        filename: str = "audio.wav",
        scenario_id: Optional[int] = None,
        scenario_title: Optional[str] = None,
        turn_index: int = 1,
    ) -> Dict[str, Any]:
        """Transcribe audio in-memory and classify transient STT errors for graceful fallback."""
        if not self.client:
            return {
                "text": get_fallback_stt_phrase(scenario_id, scenario_title, turn_index),
                "is_fallback": True,
                "error_type": "unconfigured",
                "user_message": ERROR_MESSAGES_VI["unconfigured"],
                "error": "GROQ_API_KEY is not configured",
            }

        try:
            text = await self.transcribe_audio(audio_bytes, filename=filename)
            return {
                "text": text,
                "is_fallback": False,
                "error_type": None,
                "user_message": None,
                "error": None,
            }
        except Exception as exc:
            error_type, user_msg = classify_ai_error(exc, provider="Groq STT")
            print(f"[GroqService] Transcription error ({error_type}): {exc}")
            return {
                "text": get_fallback_stt_phrase(scenario_id, scenario_title, turn_index),
                "is_fallback": True,
                "error_type": error_type,
                "user_message": user_msg,
                "error": f"Groq Whisper STT ({error_type}): {exc}",
            }


groq_service = GroqService()
