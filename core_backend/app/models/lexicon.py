"""
PostgreSQL models & DDL helpers for VocabTalk's 15,000-word EN-VI Lexicon
and SM-2 Spaced Repetition progress tracking.
"""
from datetime import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import ARRAY
from app.core.database import Base


class LexiconEntry(Base):
    __tablename__ = "lexicon_entries"

    id = Column(Integer, primary_key=True, index=True)
    word = Column(String(180), nullable=False)
    word_lower = Column(String(180), nullable=False, unique=True, index=True)
    ipa = Column(String(180), nullable=True)
    ipa_uk = Column(String(180), nullable=True)
    pos = Column(String(24), nullable=False, default="n", index=True)
    word_kind = Column(String(24), nullable=False, default="word")
    meaning_vi = Column(String(320), nullable=False)
    meaning_vi_full = Column(Text, nullable=True)
    example_en = Column(Text, nullable=True)
    wordnet_definition = Column(Text, nullable=True)
    cefr_level = Column(String(8), nullable=False, default="B1", index=True)
    topic_group = Column(String(60), nullable=False, default="core_general", index=True)
    category = Column(String(100), nullable=False, default="Core & General", index=True)
    subtopic = Column(String(120), nullable=False, default="core_general", index=True)
    packs = Column(ARRAY(String), nullable=False, default=list)
    frequency_rank = Column(Integer, nullable=False, default=99999, index=True)
    scenario_id = Column(Integer, ForeignKey("scenarios.id", ondelete="SET NULL"), nullable=True)
    is_lesson_vocab = Column(Boolean, nullable=False, default=False, index=True)
    toeic_topic = Column(String(60), nullable=True, index=True)
    toeic_band = Column(String(16), nullable=True, index=True)
    toeic_parts = Column(ARRAY(String), nullable=False, default=list)
    is_toeic_core = Column(Boolean, nullable=False, default=False, index=True)
    source = Column(String(120), nullable=False, default="Skypedia EN-VI (CC BY-SA 4.0)")
    created_at = Column(DateTime, default=datetime.utcnow)


class UserVocabProgress(Base):
    __tablename__ = "user_vocab_progress"
    __table_args__ = (UniqueConstraint("user_id", "lexicon_id", name="uq_user_vocab_progress"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    lexicon_id = Column(Integer, ForeignKey("lexicon_entries.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="learning")  # again | learning | mastered
    repetitions = Column(Integer, nullable=False, default=0)
    ease_factor = Column(Float, nullable=False, default=2.5)
    interval_days = Column(Integer, nullable=False, default=0)
    next_review_at = Column(DateTime, nullable=True, index=True)
    last_reviewed_at = Column(DateTime, default=datetime.utcnow)


LEXICON_INDEX_DDL = """
CREATE INDEX IF NOT EXISTS lexicon_word_prefix_idx ON lexicon_entries (word_lower text_pattern_ops);
CREATE INDEX IF NOT EXISTS lexicon_packs_gin_idx ON lexicon_entries USING GIN (packs);
CREATE INDEX IF NOT EXISTS lexicon_cat_level_freq_idx ON lexicon_entries (category, cefr_level, frequency_rank);
"""


def install_lexicon_tables(conn) -> None:
    """Create lexicon_entries & user_vocab_progress tables and high-speed indexes."""
    conn.exec_driver_sql("SELECT pg_advisory_xact_lock(774022)")
    Base.metadata.create_all(
        bind=conn,
        tables=[LexiconEntry.__table__, UserVocabProgress.__table__],
    )
    conn.exec_driver_sql(LEXICON_INDEX_DDL)
    # Enable pg_trgm for instant substring search on Vietnamese meanings & English words (best-effort)
    try:
        conn.exec_driver_sql("SAVEPOINT sp_trgm")
        conn.exec_driver_sql("CREATE EXTENSION IF NOT EXISTS pg_trgm")
        conn.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS lexicon_word_trgm_idx ON lexicon_entries USING GIN (word_lower gin_trgm_ops)"
        )
        conn.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS lexicon_meaning_trgm_idx ON lexicon_entries USING GIN (lower(meaning_vi) gin_trgm_ops)"
        )
        conn.exec_driver_sql("RELEASE SAVEPOINT sp_trgm")
    except Exception:
        conn.exec_driver_sql("ROLLBACK TO SAVEPOINT sp_trgm")
