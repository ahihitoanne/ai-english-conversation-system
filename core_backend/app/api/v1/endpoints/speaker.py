"""Local audio filter, not an identity or authentication mechanism."""
from functools import lru_cache
import io
import json
import logging
from pathlib import Path
from threading import Lock
import wave

from fastapi import APIRouter, File, Form, HTTPException, Response

router = APIRouter()
logger = logging.getLogger(__name__)
MODEL = Path(__file__).resolve().parents[4] / "speaker_models/wespeaker_en_voxceleb_resnet34.onnx"
inference_lock = Lock()


@lru_cache(maxsize=1)
def extractor():
    import sherpa_onnx
    if not MODEL.is_file():
        raise FileNotFoundError(MODEL)
    config = sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(MODEL), num_threads=2)
    return sherpa_onnx.SpeakerEmbeddingExtractor(config)


def speech_samples(audio, enrolling):
    import numpy as np
    import webrtcvad
    with wave.open(io.BytesIO(audio)) as wav:
        if (wav.getframerate(), wav.getsampwidth(), wav.getnchannels()) != (16000, 2, 1):
            raise ValueError("Expected PCM16 mono 16 kHz")
        pcm = wav.readframes(480000)
    vad = webrtcvad.Vad(2)
    frames = [pcm[i:i+640] for i in range(0, len(pcm)-639, 640)]
    active = [i for i, frame in enumerate(frames) if vad.is_speech(frame, 16000)]
    if len(active) < (125 if enrolling else 16):
        return None
    # Remove idle time and extended non-speech gaps before comparing speakers.
    voiced = b"".join(frames[i] for i in active)
    return np.frombuffer(voiced, dtype="<i2").astype(np.float32) / 32768


def embedding(model, samples):
    import numpy as np
    stream = model.create_stream()
    stream.accept_waveform(16000, samples)
    stream.input_finished()
    if not model.is_ready(stream):
        raise ValueError("Not enough samples")
    vector = np.asarray(model.compute(stream), dtype=np.float32)
    norm = np.linalg.norm(vector)
    if not np.isfinite(norm) or norm == 0:
        raise ValueError("Invalid audio")
    return vector / norm


@router.post("/check")
def check_speaker(response: Response, audio: bytes = File(...), profile: str = Form("", max_length=12000)):
    response.headers["Cache-Control"] = "no-store"
    if len(audio) > 960044:
        raise HTTPException(413, "Bản ghi quá dài.")
    try:
        import numpy as np
        samples = speech_samples(audio, not profile)
        if samples is None:
            return {"accepted": False, "reason": "short"}
        with inference_lock:
            model = extractor()
            if not profile:
                return {"accepted": True, "profile": embedding(model, samples[:128000]).tolist()}
            reference = np.asarray(json.loads(profile), dtype=np.float32)
            if reference.shape != (model.dim,) or not np.isfinite(reference).all():
                raise ValueError("Invalid profile")
            reference /= max(float(np.linalg.norm(reference)), 1e-8)
            # Also reject sustained speaker changes within longer turns.
            if float(reference @ embedding(model, samples)) < 0.40:
                return {"accepted": False, "reason": "different"}
            # Overlapping 1.5 s windows catch changes across a window boundary.
            window = 24000
            if len(samples) >= 2 * window:
                last = len(samples) - window
                for start in [*range(0, last, window // 2), last]:
                    if float(reference @ embedding(model, samples[start:start+window])) < 0.30:
                        return {"accepted": False, "reason": "mixed"}
            return {"accepted": True}
    except (ImportError, OSError, RuntimeError) as exc:
        logger.exception("Speaker filter unavailable")
        if isinstance(exc, ModuleNotFoundError):
            reason = f"Backend thiếu thư viện {exc.name}."
        elif isinstance(exc, FileNotFoundError):
            reason = "Backend thiếu mô hình WeSpeaker."
        else:
            reason = "Backend không chạy được bộ lọc giọng."
        raise HTTPException(
            503, reason + " Nếu dùng Docker, hãy build lại backend. Có thể tạm bỏ chọn “Chỉ nhận giọng của tôi”."
        ) from exc
    except (wave.Error, EOFError, ValueError, TypeError, OverflowError) as exc:
        raise HTTPException(422, "Không đọc được mẫu giọng. Hãy thu lại.") from exc
