import asyncio
import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from .fallback_dialogues import ERROR_MESSAGES_VI, classify_ai_error, get_fallback_turn

_AI_ROOT = Path(__file__).resolve().parent.parent
_AI_ENV_PATH = _AI_ROOT / ".env"
_PROMPT_PATH = _AI_ROOT / "prompts" / "chat_system.txt"

if _AI_ENV_PATH.exists():
    load_dotenv(_AI_ENV_PATH, override=False)

_GEMINI_PLACEHOLDER = "your_gemini_api_key_here"
_DEFAULT_PROMPT_TEMPLATE = """You are roleplaying as {ai_role} in an English speaking practice app called VocabTalk.
The user is roleplaying as {user_role}.
Context: {scenario_context}
{goals_block}{vocab_block}{custom_instructions_block}{history_block}
User just said: "{user_text}"

INSTRUCTIONS & BILINGUAL SUPPORT RULES:
1. Stay strictly in character as {ai_role} and gently guide the user toward uncompleted scenario goals.
2. Encourage natural use of the scenario's target vocabulary when appropriate.
3. If user speaks Vietnamese or asks for translation/help in Vietnamese:
   - "ai_reply": Respond in English as your role, and ALWAYS include the Vietnamese translation right after in parentheses so the learner understands immediately.
   - "better_phrasing": Translate user's Vietnamese intent into natural English for their role: "Vietnamese input -> Natural English expression"
   - "suggested_hints": Provide 3 concise English responses.
4. If user speaks English:
   - "ai_reply": In-character English response (1-2 sentences max, friendly, ending with an open question).
   - "better_phrasing": If user made grammar/phrasing errors, provide: "User phrasing -> Better phrasing". If natural, return null.
   - "suggested_hints": 3 concise English response hints.
5. "goals_achieved": Return a JSON array of exact goal strings from the Scenario Goals list above addressed by the user so far ([] if none).

Respond strictly in valid JSON with this exact structure:
{{
  "ai_reply": "Spoken English response (with Vietnamese translation in parentheses if user spoke Vietnamese or needs guidance)",
  "better_phrasing": "Better phrasing or Vietnamese -> English translation, or null",
  "suggested_hints": ["Short English hint 1", "Short English hint 2", "Short English hint 3"],
  "goals_achieved": []
}}"""


def _read_setting(name: str, default: str = "") -> str:
    try:
        from app.core.config import settings
        val = getattr(settings, name, "")
        if val:
            return str(val).strip()
    except Exception:
        pass
    return os.getenv(name, default).strip()


class GeminiTurnSchema(BaseModel):
    """Structured JSON output contract expected from Gemini."""

    ai_reply: str
    better_phrasing: Optional[str] = None
    suggested_hints: List[str] = Field(default_factory=list)
    goals_achieved: List[str] = Field(default_factory=list)


class GeminiService:
    """Roleplay dialogue, Better Phrasing, and reply-hint service using google-genai."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_name: Optional[str] = None,
        fallback_models: Optional[List[str]] = None,
        timeout_seconds: Optional[float] = None,
    ):
        self.api_key = (api_key or _read_setting("GEMINI_API_KEY")).strip()
        self.model_name = (model_name or _read_setting("GEMINI_MODEL", "gemini-3.5-flash-lite")) or "gemini-3.5-flash-lite"
        self.timeout_seconds = float(timeout_seconds or _read_setting("AI_TIMEOUT_SECONDS", "10.0") or 10.0)

        if fallback_models is not None:
            self.fallback_models = [m.strip() for m in fallback_models if m.strip()]
        else:
            raw_fallbacks = _read_setting("GEMINI_FALLBACK_MODELS", "gemini-3.8-flash")
            self.fallback_models = [m.strip() for m in raw_fallbacks.split(",") if m.strip()]

        self.client: Optional[genai.Client] = None
        if self.api_key and self.api_key != _GEMINI_PLACEHOLDER:
            try:
                self.client = genai.Client(
                    api_key=self.api_key,
                    http_options=types.HttpOptions(
                        timeout=int(self.timeout_seconds * 1000),
                        retry_options=types.HttpRetryOptions(attempts=1),
                    ),
                )
            except Exception as e:
                print(f"[GeminiService] Initialization error: {e}")

    @property
    def is_configured(self) -> bool:
        """Return True when a non-placeholder Gemini client is active."""
        return self.client is not None

    def _candidate_models(self, prefer_flash: bool = False) -> List[str]:
        """Return ordered unique model names to try (primary first, then fallbacks)."""
        ordered = [self.model_name] + self.fallback_models
        if prefer_flash and "gemini-3.8-flash" in ordered:
            ordered.insert(0, "gemini-3.8-flash")
        return list(dict.fromkeys(m for m in ordered if m))

    def _format_history(self, conversation_history: Optional[List[Dict[str, Any]]]) -> str:
        if not conversation_history:
            return ""
        lines = []
        for turn in conversation_history[-6:]:
            user_line = turn.get("user_text") or ""
            ai_line = turn.get("ai_reply") or ""
            if user_line:
                lines.append(f"- User: {user_line}")
            if ai_line:
                lines.append(f"- {turn.get('ai_role', 'AI')}: {ai_line}")
        if not lines:
            return ""
        return "\nRecent conversation:\n" + "\n".join(lines) + "\n"

    def _build_prompt(
        self,
        user_text: str,
        scenario_context: str,
        user_role: str,
        ai_role: str,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        goals: Optional[List[str]] = None,
        target_vocabularies: Optional[List[str]] = None,
        custom_system_prompt: Optional[str] = None,
    ) -> str:
        history_block = self._format_history(conversation_history)
        goals_block = (
            "\nScenario Goals:\n" + "\n".join(f"- {g}" for g in goals if g) + "\n"
            if goals
            else ""
        )
        vocab_block = (
            "\nTarget Vocabulary: " + ", ".join(v for v in target_vocabularies if v) + "\n"
            if target_vocabularies
            else ""
        )
        custom_instructions_block = (
            f"\nAdditional Scenario Instructions: {custom_system_prompt.strip()}\n"
            if custom_system_prompt and custom_system_prompt.strip()
            else ""
        )

        template = (
            _PROMPT_PATH.read_text(encoding="utf-8")
            if _PROMPT_PATH.exists()
            else _DEFAULT_PROMPT_TEMPLATE.replace("{{", "{").replace("}}", "}")
        )
        replacements = {
            "{ai_role}": ai_role,
            "{user_role}": user_role,
            "{scenario_context}": scenario_context,
            "{goals_block}": goals_block,
            "{vocab_block}": vocab_block,
            "{custom_instructions_block}": custom_instructions_block,
            "{history_block}": history_block,
            "{user_text}": user_text,
        }
        pattern = re.compile("|".join(re.escape(k) for k in replacements))
        return pattern.sub(lambda m: replacements[m.group(0)], template)

    @staticmethod
    def _parse_json_payload(raw_text: str) -> Dict[str, Any]:
        """Parse and validate LLM JSON output, recovering cleanly from fences or stray text."""
        cleaned = (raw_text or "").strip()
        if not cleaned:
            raise ValueError("Malformed JSON: empty response from Gemini")

        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            if lines and lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            cleaned = "\n".join(lines).strip()

        parsed: Any = None
        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError:
            # Extract outermost JSON object in case model included surrounding explanation text
            match = re.search(r"\{[\s\S]*\}", cleaned)
            if not match:
                raise ValueError("Malformed JSON: no JSON object found in response")
            parsed = json.loads(match.group(0))

        if not isinstance(parsed, dict):
            raise ValueError("Malformed JSON: root payload must be a JSON object")

        raw_hints = parsed.get("suggested_hints") or []
        if not isinstance(raw_hints, list):
            raw_hints = [str(raw_hints)]
        hints = [str(item).strip() for item in raw_hints if str(item).strip()][:3]

        raw_goals = parsed.get("goals_achieved") or []
        if not isinstance(raw_goals, list):
            raw_goals = [str(raw_goals)]
        goals_achieved = [str(item).strip() for item in raw_goals if str(item).strip()]

        validated = GeminiTurnSchema(
            ai_reply=str(parsed.get("ai_reply") or "").strip(),
            better_phrasing=parsed.get("better_phrasing"),
            suggested_hints=hints,
            goals_achieved=goals_achieved,
        )
        if not validated.ai_reply:
            raise ValueError("Malformed JSON: ai_reply is empty")

        return {
            "ai_reply": validated.ai_reply,
            "better_phrasing": validated.better_phrasing,
            "suggested_hints": validated.suggested_hints,
            "goals_achieved": validated.goals_achieved,
        }

    async def generate_turn_response(
        self,
        user_text: str,
        scenario_context: str,
        user_role: str,
        ai_role: str,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        goals: Optional[List[str]] = None,
        target_vocabularies: Optional[List[str]] = None,
        custom_system_prompt: Optional[str] = None,
        scenario_id: Optional[int] = None,
        scenario_title: Optional[str] = None,
        turn_index: int = 1,
        prefer_flash: bool = False,
    ) -> Dict[str, Any]:
        """Generate roleplay reply, Better Phrasing, goal progress, and hints in one JSON call."""
        if not self.client:
            return get_fallback_turn(
                user_text=user_text,
                scenario_id=scenario_id,
                scenario_title=scenario_title,
                ai_role=ai_role,
                turn_index=turn_index,
                goals=goals,
                error_type="unconfigured",
                user_message=ERROR_MESSAGES_VI["unconfigured"],
                error_detail=None,
            )

        prompt = self._build_prompt(
            user_text=user_text,
            scenario_context=scenario_context,
            user_role=user_role,
            ai_role=ai_role,
            conversation_history=conversation_history,
            goals=goals,
            target_vocabularies=target_vocabularies,
            custom_system_prompt=custom_system_prompt,
        )
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=GeminiTurnSchema,
            temperature=0.7,
        )

        errors: List[str] = []
        last_error_type = "provider_error"
        last_user_message = ERROR_MESSAGES_VI["provider_error"]

        for candidate_model in self._candidate_models(prefer_flash):
            try:
                response = await asyncio.wait_for(
                    self.client.aio.models.generate_content(
                        model=candidate_model,
                        contents=prompt,
                        config=config,
                    ),
                    timeout=self.timeout_seconds + 1.0,
                )
                data = self._parse_json_payload(response.text or "")
                data["is_mock"] = False
                data["is_fallback"] = False
                data["model_used"] = candidate_model
                data["error_type"] = None
                data["user_message"] = None
                data["error"] = None
                return data
            except Exception as exc:
                last_error_type, last_user_message = classify_ai_error(exc, provider="Gemini LLM")
                err_msg = f"{candidate_model} [{last_error_type}]: {exc}"
                print(f"[GeminiService] Generation error ({err_msg})")
                errors.append(err_msg)

        return get_fallback_turn(
            user_text=user_text,
            scenario_id=scenario_id,
            scenario_title=scenario_title,
            ai_role=ai_role,
            turn_index=turn_index,
            goals=goals,
            error_type=last_error_type,
            user_message=last_user_message,
            error_detail="; ".join(errors),
        )


gemini_service = GeminiService()
