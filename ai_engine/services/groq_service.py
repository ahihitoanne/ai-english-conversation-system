import asyncio
import io
import os
from pathlib import Path
from typing import Any, Dict, List, Optional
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
    DEFAULT_STT_MODEL = settings.GROQ_STT_MODEL
    DEFAULT_TIMEOUT = float(getattr(settings, "AI_TIMEOUT_SECONDS", 10.0))
except Exception:
    DEFAULT_GROQ_KEY = os.getenv("GROQ_API_KEY", "")
    DEFAULT_STT_MODEL = os.getenv("GROQ_STT_MODEL", "whisper-large-v3")
    DEFAULT_TIMEOUT = float(os.getenv("AI_TIMEOUT_SECONDS", "10.0"))


class GroqService:
    """Speech-to-Text service backed by Groq Whisper."""

    def __init__(self, api_key: str = None, timeout_seconds: float = None):
        self.api_key = (api_key or DEFAULT_GROQ_KEY or os.getenv("GROQ_API_KEY", "")).strip()
        self.timeout_seconds = max(float(timeout_seconds or DEFAULT_TIMEOUT), 20.0)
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

    async def transcribe_audio(
        self, audio_bytes: bytes, filename: str = "audio.wav", *,
        scenario_title: Optional[str] = None,
        target_vocabularies: Optional[List[str]] = None,
        guided: bool = False,
    ) -> str:
        """Transcribe speech audio bytes to text in-memory via Groq Whisper (never saves audio to disk)."""
        if not self.client:
            return get_fallback_stt_phrase(None, None, 1)

        file_obj = io.BytesIO(audio_bytes)
        file_obj.name = filename

        # Give Whisper concise English/domain vocabulary context without full sentences
        # that Whisper can echo/hallucinate on short or noisy clips.
        topic = " ".join((scenario_title or "").split())[:100]
        vocab_clean = []
        for word in (target_vocabularies or []):
            w = " ".join(str(word).split()).strip()
            if w and w not in vocab_clean:
                vocab_clean.append(w)
        vocab_str = ", ".join(vocab_clean[:20])

        prompt_parts = []
        if topic:
            prompt_parts.append(topic)
        if vocab_str:
            prompt_parts.append(f"Vocabulary: {vocab_str}")
        prompt = ". ".join(prompt_parts) if prompt_parts else ""

        kwargs: Dict[str, Any] = {
            "file": file_obj,
            "model": DEFAULT_STT_MODEL,
            "temperature": 0.0,
            "response_format": "text",
        }
        if not guided:
            kwargs["language"] = "en"
        if prompt:
            kwargs["prompt"] = prompt

        transcription = await asyncio.wait_for(
            self.client.audio.transcriptions.create(**kwargs),
            timeout=self.timeout_seconds * 1.5,
        )
        text = transcription if isinstance(transcription, str) else getattr(transcription, "text", str(transcription))
        cleaned = text.strip()
        if cleaned and prompt and cleaned.lower().strip(". ") == prompt.lower().strip(". "):
            return ""
        return cleaned

    async def transcribe_audio_detailed(
        self,
        audio_bytes: bytes,
        filename: str = "audio.wav",
        scenario_id: Optional[int] = None,
        scenario_title: Optional[str] = None,
        target_vocabularies: Optional[List[str]] = None,
        turn_index: int = 1,
        guided: bool = False,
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
            text = await self.transcribe_audio(
                audio_bytes,
                filename=filename,
                scenario_title=scenario_title,
                target_vocabularies=target_vocabularies,
                guided=guided,
            )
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
