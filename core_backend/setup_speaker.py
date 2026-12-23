"""Install the local speaker model, checking the publisher's release checksum."""
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

MODEL = Path(__file__).resolve().parent / "speaker_models" / "wespeaker_en_voxceleb_resnet34.onnx"
URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/" + MODEL.name
DIGEST = "6928c40c3b5c695352998c261cb6f2250c4e52a991e324c0f63c2e10fe7c31f8"

if __name__ == "__main__":
    if not MODEL.exists() or sha256(MODEL.read_bytes()).hexdigest() != DIGEST:
        with urlopen(URL, timeout=60) as response:
            data = response.read(26534405)
        if sha256(data).hexdigest() != DIGEST:
            raise ValueError("Speaker model checksum mismatch")
        MODEL.parent.mkdir(exist_ok=True)
        MODEL.write_bytes(data)
    print("WeSpeaker ready")
