"""Additive catalog release. Never reset admin edits on subsequent starts."""
import json
from pathlib import Path
from sqlalchemy import text
from app.core.database import SessionLocal
from app.models.scenario import Scenario, Vocabulary, Topic
from app.models.session import SessionHistory
from app.models.user import User

ROOT = Path(__file__).parent
RELEASE = "course-60-v1"
MOVE = {
    "Shopping at a Clothing Store": "Shopping",
    "Ordering Fast Food": "Food",
    "Ordering at a Coffee Shop": "Food",
    "Booking a Simple Restaurant Table": "Food",
    "Software Daily Scrum Meeting": "Technology",
    "Reporting a Production Bug to Stakeholders": "Technology",
    "Managing a Major Product Outage Crisis": "Technology",
    "Booking a Train Ticket and Changing Seats": "Transport",
}


def upgrade(db):
    db.execute(text("SELECT pg_advisory_xact_lock(774019)"))
    db.execute(text("CREATE TABLE IF NOT EXISTS catalog_releases (version text PRIMARY KEY, applied_at timestamptz DEFAULT now())"))
    if db.scalar(text("SELECT count(*) FROM catalog_releases WHERE version=:v"), {"v": RELEASE}):
        return
    extension = json.loads((ROOT / "extension.json").read_text(encoding="utf8"))
    base = ROOT.parent / "data" / "seed_scenarios_25.json"
    old = json.loads(base.read_text(encoding="utf8"))["scenarios"] if base.exists() else []
    existing = {s.title.casefold(): s for s in db.query(Scenario)}
    if not old and not all(x in existing for x in ("ordering fast food", "resolving a cross-border logistics dispute")):
        raise RuntimeError("Mount core_backend/data before importing lessons")
    categories = {t.name.casefold() for t in db.query(Topic)}
    for item in old + extension:
        title = item["title"]
        if title.casefold() in existing:
            continue
        words = item.pop("vocabulary_items")
        if len(words) < 4 or not item["goals"] or item["difficulty_level"] not in ("A1","A2","B1","B2","C1"):
            raise ValueError(title)
        scenario = Scenario(**item, vocabulary_items=[Vocabulary(**w) for w in words])
        db.add(scenario)
        existing[title.casefold()] = scenario
    for scenario in existing.values():
        if scenario.title in MOVE and scenario.is_active is not False:
            scenario.category = MOVE[scenario.title]
        if scenario.category.casefold() not in categories:
            db.add(Topic(name=scenario.category))
            categories.add(scenario.category.casefold())
    db.flush()
    db.execute(text("INSERT INTO catalog_releases(version) VALUES (:v)"), {"v": RELEASE})


if __name__ == "__main__":
    with SessionLocal.begin() as db:
        upgrade(db)
        print("Active lessons:", db.query(Scenario).filter_by(is_active=True).count())
