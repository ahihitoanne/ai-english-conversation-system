"""
Idempotent catalog seeder for VocabTalk (adds 25 CEFR-balanced scenarios across 6 topics).
Total after seeding on top of default 5 scenarios = 30 active scenarios (A1-C1: 6 each).

Run from workspace root:
    core_backend\\.venv\\Scripts\\python.exe core_backend\\seed_catalog.py
Or inside Docker:
    docker exec -it vocabtalk_backend python /app/core_backend/seed_catalog.py
"""

from collections import Counter
import json
from pathlib import Path
import sys

CORE_DIR = Path(__file__).resolve().parent
ROOT_DIR = CORE_DIR.parent
for path in (str(ROOT_DIR), str(CORE_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from sqlalchemy import func

from app.api.v1.endpoints.scenarios import _ensure_topic_exists, seed_default_scenarios
from app.core.database import SessionLocal, init_db
from app.models.scenario import Scenario, Vocabulary

CATALOG_PATH = CORE_DIR / "data" / "seed_scenarios_25.json"


def seed_catalog(catalog_path: Path = CATALOG_PATH) -> dict:
    payload = json.loads(catalog_path.read_text(encoding="utf-8"))
    topics = payload.get("topics", [])
    scenarios = payload.get("scenarios", [])

    init_db()
    db = SessionLocal()
    try:
        seed_default_scenarios(db)

        for topic in topics:
            _ensure_topic_exists(db, topic["name"], topic.get("description"))
        db.commit()

        existing_titles = {
            (row[0] or "").strip().lower()
            for row in db.query(Scenario.title).all()
        }

        added_scenarios = 0
        added_vocab = 0
        skipped_scenarios = 0

        for item in scenarios:
            title = item["title"].strip()
            if title.lower() in existing_titles:
                skipped_scenarios += 1
                continue

            _ensure_topic_exists(db, item["category"])
            scenario = Scenario(
                title=title,
                category=item["category"].strip(),
                difficulty_level=item["difficulty_level"].strip().upper(),
                user_role=item["user_role"].strip(),
                ai_role=item["ai_role"].strip(),
                context_description=item["context_description"].strip(),
                initial_ai_message=item["initial_ai_message"].strip(),
                goals=list(item.get("goals", [])),
                system_prompt=item.get("system_prompt"),
                is_active=True,
            )
            db.add(scenario)
            db.flush()

            vocab_rows = []
            for v in item.get("vocabulary_items", []):
                vocab_rows.append(
                    Vocabulary(
                        scenario_id=scenario.id,
                        word=v["word"].strip(),
                        ipa=(v.get("ipa") or "").strip() or None,
                        meaning_vi=v["meaning_vi"].strip(),
                        example_sentence=(v.get("example_sentence") or "").strip() or None,
                    )
                )
            if vocab_rows:
                db.add_all(vocab_rows)
                added_vocab += len(vocab_rows)

            existing_titles.add(title.lower())
            added_scenarios += 1

        db.commit()

        active_rows = (
            db.query(Scenario.difficulty_level, Scenario.category)
            .filter(Scenario.is_active == True)
            .all()
        )
        by_level = Counter(row[0] for row in active_rows)
        by_topic = Counter(row[1] for row in active_rows)
        total_vocab = db.query(func.count(Vocabulary.id)).scalar() or 0

        summary = {
            "added_scenarios": added_scenarios,
            "skipped_scenarios": skipped_scenarios,
            "added_vocab": added_vocab,
            "total_active_scenarios": len(active_rows),
            "total_vocab": total_vocab,
            "by_level": dict(sorted(by_level.items())),
            "by_topic": dict(sorted(by_topic.items())),
        }
        return summary
    finally:
        db.close()


if __name__ == "__main__":
    result = seed_catalog()
    print("=" * 64)
    print("  VOCABTALK CATALOG SEED SUMMARY")
    print("=" * 64)
    print(f"  Added scenarios   : {result['added_scenarios']}")
    print(f"  Skipped (exists)  : {result['skipped_scenarios']}")
    print(f"  Added vocab items : {result['added_vocab']}")
    print(f"  Active scenarios  : {result['total_active_scenarios']}")
    print(f"  Total vocab items : {result['total_vocab']}")
    print(f"  By CEFR level     : {result['by_level']}")
    print(f"  By topic          : {result['by_topic']}")
    print("=" * 64)
