"""Quick verification script for Groq Whisper + Google GenAI (google-genai) pipeline.

Run from repo root or core_backend/:
  core_backend\.venv\Scripts\python.exe core_backend\test_ai_pipeline.py
  core_backend\.venv\Scripts\python.exe core_backend\test_ai_pipeline.py --tts
  core_backend\.venv\Scripts\python.exe core_backend\test_ai_pipeline.py --audio path\to\speech.wav
"""

import argparse
import asyncio
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Optional

CORE_DIR = Path(__file__).resolve().parent
ROOT_DIR = CORE_DIR.parent
for path_str in (str(ROOT_DIR), str(CORE_DIR)):
    if path_str not in sys.path:
        sys.path.insert(0, path_str)

from ai_engine.services.gemini_service import gemini_service
from ai_engine.services.groq_service import groq_service


def _synthesize_windows_tts_wav(target_path: Path, sentence: str) -> bool:
    """Create a temporary spoken English WAV via built-in Windows SpeechSynthesizer."""
    escaped = sentence.replace("'", "''")
    out_escaped = str(target_path).replace("'", "''")
    ps_script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.SetOutputToWaveFile('{out_escaped}'); "
        f"$s.Speak('{escaped}'); "
        "$s.Dispose()"
    )
    res = subprocess.run(["powershell", "-NoProfile", "-Command", ps_script], capture_output=True, text=True)
    return res.returncode == 0 and target_path.exists() and target_path.stat().st_size > 1000


async def _run_checks(audio_path: Optional[Path], use_tts: bool) -> int:
    print("=== VocabTalk AI Pipeline Check ===")
    print(f"Groq key configured   : {groq_service.is_configured}")
    print(f"Gemini key configured : {gemini_service.is_configured}")
    print(f"Gemini primary model  : {gemini_service.model_name}")
    print(f"Gemini fallback models: {gemini_service.fallback_models}")

    sample_input = "Hello, I want order one iced latte less sweet, please."
    if audio_path or use_tts:
        temp_wav = None
        if not audio_path and use_tts:
            temp_dir = Path(tempfile.mkdtemp(prefix="vocabtalk_tts_"))
            temp_wav = temp_dir / "tts_sample.wav"
            print("\n[1/2] Generating sample spoken WAV via Windows SpeechSynthesizer...")
            if not _synthesize_windows_tts_wav(temp_wav, sample_input):
                print("  Failed to synthesize TTS audio. Pass --audio <file> instead.")
                return 1
            audio_path = temp_wav

        print(f"\n[1/2] Testing Groq Whisper STT on: {audio_path}")
        audio_bytes = audio_path.read_bytes()
        t0 = time.perf_counter()
        try:
            transcript = await groq_service.transcribe_audio(audio_bytes, filename=audio_path.name)
            stt_ms = round((time.perf_counter() - t0) * 1000, 2)
            print(f"  STT latency : {stt_ms} ms")
            print(f"  Transcript  : {transcript}")
            sample_input = transcript or sample_input
        except Exception as exc:
            print(f"  STT FAILED  : {exc}")
            return 1
    else:
        print("\n[1/2] Skipping Groq STT audio upload (pass --tts or --audio <file> to test STT).")

    print("\n[2/2] Testing Google GenAI 3-in-1 JSON turn...")
    t1 = time.perf_counter()
    reply = await gemini_service.generate_turn_response(
        user_text=sample_input,
        scenario_context="Ordering coffee at a counter, choosing size, ice, and sweetness.",
        user_role="Customer",
        ai_role="Barista",
        conversation_history=[
            {
                "user_text": "Hi there!",
                "ai_reply": "Welcome to Green Bean Coffee! What can I get started for you?",
                "ai_role": "Barista",
            }
        ],
    )
    llm_ms = round((time.perf_counter() - t1) * 1000, 2)
    print(f"  LLM latency : {llm_ms} ms")
    print(f"  Model used  : {reply.get('model_used')} (is_mock={reply.get('is_mock')})")
    if reply.get("error"):
        print(f"  Error detail: {reply['error']}")
        return 1
    print("  JSON output :")
    print(json.dumps(reply, ensure_ascii=False, indent=2))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify VocabTalk Groq + google-genai pipeline")
    parser.add_argument("--audio", type=Path, default=None, help="Path to an English speech audio file (.wav/.webm/.mp3)")
    parser.add_argument("--tts", action="store_true", help="Generate a temporary English WAV using Windows TTS and test full E2E")
    args = parser.parse_args()
    if args.audio and not args.audio.exists():
        print(f"Audio file not found: {args.audio}")
        return 1
    return asyncio.run(_run_checks(args.audio, args.tts))


if __name__ == "__main__":
    raise SystemExit(main())
