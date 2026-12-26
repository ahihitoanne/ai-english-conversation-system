"""PostgreSQL dictionary. Run python -m app.lexicon archive.zip [--apply]."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.core.database import engine, get_db

router = APIRouter()
SOURCE = "Open English WordNet 2026"
SHA256 = "126d271824ccfb57a991bbdfdf4d73b2662bda54b461a010b1aed83eb2a04597"

DDL = """
CREATE TABLE IF NOT EXISTS dictionary_senses (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lemma text NOT NULL CHECK (trim(lemma) <> ''),
    pos text NOT NULL, source text NOT NULL, sense_key text NOT NULL,
    definition text NOT NULL CHECK (trim(definition) <> ''),
    example text, ipa text,
    UNIQUE (source, lemma, sense_key)
);
CREATE INDEX IF NOT EXISTS dictionary_prefix ON dictionary_senses (lower(lemma) text_pattern_ops);
CREATE TABLE IF NOT EXISTS dictionary_imports (
    digest text PRIMARY KEY, source text NOT NULL, entries integer NOT NULL,
    imported_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vocabulary_scenario ON vocabulary(scenario_id);
ALTER TABLE vocabulary ADD COLUMN IF NOT EXISTS sense_id bigint REFERENCES dictionary_senses(id);
CREATE OR REPLACE FUNCTION vt_map_lesson_sense() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO dictionary_senses (lemma, pos, source, sense_key, definition)
    VALUES (trim(NEW.word), '', 'VocabTalk', trim(NEW.meaning_vi), trim(NEW.meaning_vi))
    ON CONFLICT (source, lemma, sense_key) DO UPDATE SET definition=excluded.definition
    RETURNING id INTO NEW.sense_id;
    RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER vt_link_sense BEFORE INSERT OR UPDATE OF word,meaning_vi
ON vocabulary FOR EACH ROW EXECUTE FUNCTION vt_map_lesson_sense();
UPDATE vocabulary SET word=word WHERE sense_id IS NULL;
"""

def install(conn):
    conn.exec_driver_sql("SELECT pg_advisory_xact_lock(774018)")
    if not conn.scalar(text("SELECT to_regclass('dictionary_imports') IS NOT NULL")):
        conn.exec_driver_sql(DDL)


def entries(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Expected the official english-wordnet-2026-json.zip")
    with ZipFile(path) as archive:
        meanings = {}
        files = [name for name in archive.namelist() if name.endswith(".json")]
        for name in files:
            if "/entries-" not in name and not name.endswith("/frames.json"):
                for key, data in json.loads(archive.read(name)).items():
                    sample = data.get("example", [None])[0]
                    if isinstance(sample, dict):
                        sample = sample.get("text")
                    meanings[key] = (data["definition"][0], sample, data["partOfSpeech"])
        for name in files:
            if "/entries-" not in name:
                continue
            for lemma, variants in json.loads(archive.read(name)).items():
                for variant in variants.values():
                    ipa = (variant.get("pronunciation") or [{}])[0].get("value")
                    for sense in variant["sense"]:
                        definition, example, pos = meanings[sense["synset"]]
                        yield lemma, pos, SOURCE, sense["id"], definition, example, ipa


def load(path, apply=False):
    from psycopg2.extras import execute_values
    with engine.begin() as conn:
        install(conn)
        if conn.scalar(text("SELECT count(*) FROM dictionary_imports WHERE digest=:key"), {"key": SHA256}):
            print("Already imported")
            return
        conn.exec_driver_sql("CREATE TEMP TABLE stage (LIKE dictionary_senses INCLUDING CONSTRAINTS EXCLUDING IDENTITY) ON COMMIT DROP")
        conn.exec_driver_sql("ALTER TABLE stage DROP COLUMN id")
        with conn.connection.cursor() as cur:
            execute_values(cur, "INSERT INTO stage VALUES %s", entries(path), page_size=2000)
        stats = conn.execute(text("SELECT count(*),count(distinct lemma),count(distinct (lemma,sense_key)) FROM stage")).one()
        print("senses, lemmas, distinct keys:", stats)
        if stats[0] != stats[2] or stats[1] < 30000:
            raise ValueError("Unexpected dictionary size or duplicate keys")
        if not apply:
            conn.rollback()
            return
        conn.exec_driver_sql("INSERT INTO dictionary_senses(lemma,pos,source,sense_key,definition,example,ipa) SELECT * FROM stage")
        conn.execute(text("INSERT INTO dictionary_imports(digest,source,entries) VALUES(:key,:source,:n)"),
                     dict(key=SHA256, source=SOURCE, n=stats[0]))
        conn.exec_driver_sql("ANALYZE dictionary_senses")


@router.get("/dictionary")
def lookup(q: str = Query(min_length=1, max_length=100), offset: int = Query(0, ge=0, le=100000),
           db: Session = Depends(get_db)):
    term = q.strip().lower()
    if not term:
        return []
    prefix = term.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"
    rows = db.execute(text("""
        SELECT d.id, lemma, d.pos, definition, source,
               coalesce(v.example_sentence,example) AS example, coalesce(v.ipa,d.ipa) AS ipa,
               v.scenario_id
        FROM dictionary_senses d
        LEFT JOIN LATERAL (
          SELECT v.* FROM vocabulary v JOIN scenarios s ON s.id=v.scenario_id
          WHERE v.sense_id=d.id AND s.is_active ORDER BY v.id LIMIT 1
        ) v ON d.source='VocabTalk'
        WHERE lower(lemma) LIKE :prefix ESCAPE '!'
          AND (d.source!='VocabTalk' OR v.id IS NOT NULL)
        ORDER BY lower(lemma) != :term, lower(lemma), source!='VocabTalk', d.id
        LIMIT 20 OFFSET :offset
    """), dict(term=term, prefix=prefix, offset=offset))
    return rows.mappings().all()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    load(args.archive, args.apply)
