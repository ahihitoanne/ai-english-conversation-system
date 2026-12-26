"""Read-only functional checks for a fully populated local installation."""
from collections import Counter
from types import SimpleNamespace
from fastapi.testclient import TestClient
from sqlalchemy import text
from app.main import app
from app.core.database import SessionLocal
from app.api.v1.endpoints.chat import _detect_vocab_used_in_turns

def check():
    client = TestClient(app)
    lessons = client.get("/api/v1/scenarios").json()
    print(Counter(s["difficulty_level"] for s in lessons))
    assert len(lessons) >= 60
    assert all("system_prompt" not in s for s in lessons)
    assert all(s["vocabulary_items"] for s in lessons)
    assert len(client.get("/api/v1/scenarios?difficulty=A1").json()) >= 12
    for q in ("compensation", "book", "a", "go"):
        result = client.get("/api/v1/dictionary", params={"q": q})
        print(q, result.status_code, result.elapsed.total_seconds(), len(result.json()))
        assert result.is_success and result.json()[0]["lemma"].lower() == q
        if q == "compensation":
            assert len({e["definition"] for e in result.json() if e["scenario_id"]}) >= 2
    with SessionLocal() as db:
        assert not db.scalar(text("SELECT count(*) FROM vocabulary WHERE sense_id IS NULL"))
        assert db.scalar(text("SELECT count(*) FROM dictionary_senses WHERE source!='VocabTalk'")) == 185181
    scenario = SimpleNamespace(vocabulary_items=[SimpleNamespace(word=w) for w in ("free", "check-in", "ice cream")])
    turns = [SimpleNamespace(user_text=t) for t in ("Freedom! Check in. Ice", "cream")]
    assert _detect_vocab_used_in_turns(scenario, turns) == ["check-in"]
    print("OK")

if __name__ == "__main__":
    check()
