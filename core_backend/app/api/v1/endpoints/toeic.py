"""
TOEIC Certification Center API endpoints.

Aligned with ETS TOEIC Listening & Reading (Parts 1-7), ETS Speaking (Parts 3-5),
and Barron's 600 Essential Words 12-topic curriculum.
"""
from __future__ import annotations

import math
import random
import re
from collections import defaultdict
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import case, func
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_optional_current_user
from app.core.database import get_db
from app.models.lexicon import LexiconEntry, UserVocabProgress
from app.models.scenario import Scenario
from app.models.user import User
from app.toeic_data import (
    TOEIC_BANDS,
    TOEIC_PART2_DRILLS,
    TOEIC_PARTS,
    TOEIC_STUDY_ROADMAP,
    TOEIC_TOPIC_MAP,
    TOEIC_TOPICS,
)
from app.vocab_taxonomy import POS_LABELS_VI

router = APIRouter()

BAND_CASE = case(
    (LexiconEntry.toeic_band == "450+", 1),
    (LexiconEntry.toeic_band == "600+", 2),
    (LexiconEntry.toeic_band == "750+", 3),
    (LexiconEntry.toeic_band == "900+", 4),
    else_=9,
)


def _apply_toeic_filters(
    q,
    topic: Optional[str] = None,
    band: Optional[str] = None,
    part: Optional[str] = None,
    pos: Optional[str] = None,
    search: Optional[str] = None,
):
    q = q.filter(LexiconEntry.is_toeic_core == True)
    if topic:
        q = q.filter(LexiconEntry.toeic_topic == topic.strip().lower())
    if band:
        q = q.filter(LexiconEntry.toeic_band == band.strip())
    if part:
        q = q.filter(LexiconEntry.toeic_parts.any(part.strip().lower()))
    if pos:
        q = q.filter(LexiconEntry.pos == pos.strip().lower())
    if search and search.strip():
        like = f"%{search.strip().lower()}%"
        q = q.filter(
            LexiconEntry.word_lower.like(like)
            | func.lower(LexiconEntry.meaning_vi).like(like)
        )
    return q


def _serialize_toeic_word(e: LexiconEntry) -> Dict[str, Any]:
    t_meta = TOEIC_TOPIC_MAP.get(e.toeic_topic or "", {})
    return {
        "id": e.id,
        "word": e.word,
        "ipa": e.ipa or "",
        "ipa_uk": e.ipa_uk or "",
        "pos": e.pos,
        "pos_vi": POS_LABELS_VI.get(e.pos, "Danh từ"),
        "meaning_vi": e.meaning_vi,
        "meaning_vi_full": e.meaning_vi_full or e.meaning_vi,
        "example_sentence": e.example_en or "",
        "toeic_topic": e.toeic_topic or "office_workplace",
        "toeic_topic_vi": str(t_meta.get("name_vi", "Văn phòng & Công sở")),
        "toeic_band": e.toeic_band or "600+",
        "toeic_parts": list(e.toeic_parts or []),
        "cefr_level": e.cefr_level,
        "frequency_rank": e.frequency_rank,
        "scenario_id": e.scenario_id,
    }


@router.get("/overview")
def get_toeic_overview(
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Complete TOEIC Certification overview: 12 official topics, 4 bands, 7 parts, 4-phase roadmap."""
    total_core = db.query(func.count(LexiconEntry.id)).filter(LexiconEntry.is_toeic_core == True).scalar() or 0
    topic_counts = dict(
        db.query(LexiconEntry.toeic_topic, func.count(LexiconEntry.id))
        .filter(LexiconEntry.is_toeic_core == True)
        .group_by(LexiconEntry.toeic_topic)
        .all()
    )
    band_counts_raw = dict(
        db.query(LexiconEntry.toeic_band, func.count(LexiconEntry.id))
        .filter(LexiconEntry.is_toeic_core == True)
        .group_by(LexiconEntry.toeic_band)
        .all()
    )
    topic_band_rows = (
        db.query(LexiconEntry.toeic_topic, LexiconEntry.toeic_band, func.count(LexiconEntry.id))
        .filter(LexiconEntry.is_toeic_core == True)
        .group_by(LexiconEntry.toeic_topic, LexiconEntry.toeic_band)
        .all()
    )
    topic_bands: Dict[str, Dict[str, int]] = defaultdict(dict)
    for t_slug, b_code, cnt in topic_band_rows:
        if t_slug and b_code:
            topic_bands[t_slug][b_code] = cnt

    # Scenario counts per TOEIC topic
    sc_rows = (
        db.query(Scenario.toeic_topic, func.count(Scenario.id))
        .filter(Scenario.is_active == True, Scenario.toeic_topic != None)
        .group_by(Scenario.toeic_topic)
        .all()
    )
    sc_counts = {slug: cnt for slug, cnt in sc_rows}
    total_scenarios = sum(sc_counts.values())

    # Optional user mastery progress per TOEIC topic & band
    mastered_by_topic: Dict[str, int] = defaultdict(int)
    mastered_by_band: Dict[str, int] = defaultdict(int)
    total_mastered = 0
    if current_user:
        prog_rows = (
            db.query(LexiconEntry.toeic_topic, LexiconEntry.toeic_band, func.count(UserVocabProgress.id))
            .join(UserVocabProgress, UserVocabProgress.lexicon_id == LexiconEntry.id)
            .filter(
                UserVocabProgress.user_id == current_user.id,
                UserVocabProgress.status == "mastered",
                LexiconEntry.is_toeic_core == True,
            )
            .group_by(LexiconEntry.toeic_topic, LexiconEntry.toeic_band)
            .all()
        )
        for t_slug, b_code, cnt in prog_rows:
            if t_slug:
                mastered_by_topic[t_slug] += cnt
            if b_code:
                mastered_by_band[b_code] += cnt
            total_mastered += cnt

    topics_out = []
    for t in TOEIC_TOPICS:
        slug = str(t["slug"])
        word_cnt = int(topic_counts.get(slug, 0))
        topics_out.append(
            {
                **t,
                "word_count": word_cnt,
                "scenario_count": int(sc_counts.get(slug, 0)),
                "mastered_count": int(mastered_by_topic.get(slug, 0)),
                "bands": {b["code"]: int(topic_bands[slug].get(b["code"], 0)) for b in TOEIC_BANDS},
            }
        )

    bands_out = [
        {
            **b,
            "word_count": int(band_counts_raw.get(b["code"], 0)),
            "mastered_count": int(mastered_by_band.get(b["code"], 0)),
        }
        for b in TOEIC_BANDS
    ]

    return {
        "summary": {
            "total_core_words": total_core,
            "topic_count": len(topics_out),
            "scenario_count": total_scenarios,
            "part2_drill_count": len(TOEIC_PART2_DRILLS),
            "mastered_count": total_mastered,
            "authenticated": current_user is not None,
        },
        "bands": bands_out,
        "parts": TOEIC_PARTS,
        "topics": topics_out,
        "roadmap": TOEIC_STUDY_ROADMAP,
    }


@router.get("/vocabulary")
def list_toeic_vocabulary(
    topic: Optional[str] = Query(None),
    band: Optional[str] = Query(None),
    part: Optional[str] = Query(None),
    pos: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(36, ge=1, le=120),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Paginated TOEIC-classified vocabulary across 12 official exam topics."""
    q = _apply_toeic_filters(db.query(LexiconEntry), topic, band, part, pos, search)
    total = q.count()
    rows = (
        q.order_by(BAND_CASE.asc(), LexiconEntry.frequency_rank.asc(), LexiconEntry.word_lower.asc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    page = (offset // limit) + 1
    total_pages = max(1, math.ceil(total / limit)) if total else 1
    return {
        "total": total,
        "page": page,
        "total_pages": total_pages,
        "limit": limit,
        "items": [_serialize_toeic_word(r) for r in rows],
    }


@router.get("/flashcards")
def get_toeic_flashcards(
    topic: Optional[str] = Query(None),
    band: Optional[str] = Query(None),
    part: Optional[str] = Query(None),
    limit: int = Query(25, ge=5, le=100),
    offset: int = Query(0, ge=0),
    shuffle: bool = Query(False),
    db: Session = Depends(get_db),
):
    """Focused TOEIC flashcard deck filtered by 12 official topics, band, and exam part."""
    q = _apply_toeic_filters(db.query(LexiconEntry), topic, band, part)
    available = q.count()
    if shuffle:
        rows = q.order_by(func.random()).limit(limit).all()
    else:
        rows = (
            q.order_by(BAND_CASE.asc(), LexiconEntry.frequency_rank.asc(), LexiconEntry.word_lower.asc())
            .offset(offset)
            .limit(limit)
            .all()
        )
    return {
        "deck_size": len(rows),
        "available_total": available,
        "cards": [_serialize_toeic_word(r) for r in rows],
    }


@router.get("/scenarios")
def list_toeic_scenarios(
    topic: Optional[str] = Query(None),
    band: Optional[str] = Query(None),
    part: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """List all TOEIC-standard speaking & workplace roleplay scenarios (ETS Parts 2-5)."""
    q = (
        db.query(Scenario)
        .filter(Scenario.is_active == True, Scenario.toeic_topic != None)
        .options(selectinload(Scenario.vocabulary_items))
    )
    if topic:
        q = q.filter(Scenario.toeic_topic == topic.strip().lower())
    if band:
        q = q.filter(Scenario.toeic_band == band.strip())
    if part:
        q = q.filter(Scenario.toeic_part.ilike(f"%{part.strip()}%"))

    rows = q.order_by(
        Scenario.title.like("TOEIC%").desc(),
        Scenario.toeic_band.asc(),
        Scenario.id.asc(),
    ).all()
    out = []
    for s in rows:
        t_meta = TOEIC_TOPIC_MAP.get(s.toeic_topic or "", {})
        out.append(
            {
                "id": s.id,
                "title": s.title,
                "category": s.category,
                "difficulty_level": s.difficulty_level,
                "user_role": s.user_role,
                "ai_role": s.ai_role,
                "context_description": s.context_description,
                "initial_ai_message": s.initial_ai_message,
                "goals": list(s.goals or []),
                "toeic_topic": s.toeic_topic,
                "toeic_topic_vi": str(t_meta.get("name_vi", s.category)),
                "toeic_part": s.toeic_part,
                "toeic_band": s.toeic_band,
                "is_ets_custom": s.title.startswith("TOEIC"),
                "vocabulary_items": [
                    {
                        "id": v.id,
                        "word": v.word,
                        "ipa": v.ipa,
                        "meaning_vi": v.meaning_vi,
                        "example_sentence": v.example_sentence,
                    }
                    for v in s.vocabulary_items
                ],
            }
        )
    return out


def _blank_sentence(example: str, target_word: str) -> Optional[str]:
    if not example or not target_word:
        return None
    pattern = re.compile(r"\b" + re.escape(target_word.strip()) + r"(?:s|es|ed|ing)?\b", re.IGNORECASE)
    if not pattern.search(example):
        return None
    return pattern.sub("_______", example, count=1)


@router.get("/drill")
def get_toeic_drill(
    mode: str = Query("part5", pattern="^(part5|part2|vocab)$"),
    topic: Optional[str] = Query(None),
    band: Optional[str] = Query(None),
    count: int = Query(10, ge=4, le=24),
    db: Session = Depends(get_db),
):
    """
    Generate authentic TOEIC interactive drills:
      - part5 : Incomplete Sentences (cloze) built from real business examples
      - part2 : Question-Response (audio A/B/C with trap explanations)
      - vocab : EN -> VI workplace quiz by official topic & target band
    """
    if mode == "part2":
        pool = list(TOEIC_PART2_DRILLS)
        if band:
            band_pool = [d for d in pool if d["band"] == band.strip()]
            if len(band_pool) >= 4:
                pool = band_pool
        random.shuffle(pool)
        chosen = pool[: min(count, len(pool))]
        return {"mode": "part2", "total_questions": len(chosen), "questions": chosen}

    q = _apply_toeic_filters(db.query(LexiconEntry), topic=topic, band=band)
    q = q.filter(LexiconEntry.example_en != None, LexiconEntry.example_en != "")
    pool_rows = q.order_by(func.random()).limit(260).all()
    if len(pool_rows) < 4:
        return {
            "mode": mode,
            "total_questions": 0,
            "questions": [],
            "message": "Chưa đủ từ trong bộ lọc hiện tại để tạo đề. Hãy chọn 'Tất cả chủ đề' hoặc mở rộng band điểm.",
        }

    # Pre-group by POS for realistic Part 5 distractors!
    by_pos: Dict[str, List[LexiconEntry]] = defaultdict(list)
    for r in pool_rows:
        by_pos[r.pos].append(r)

    questions = []
    for target in pool_rows:
        if len(questions) >= count:
            break
        if mode == "part5":
            blanked = _blank_sentence(target.example_en or "", target.word)
            if not blanked:
                continue
            cand_pool = [
                d
                for d in by_pos.get(target.pos, [])
                if d.id != target.id and d.word_lower != target.word_lower
            ]
            if len(cand_pool) < 6:
                cand_pool = [d for d in pool_rows if d.id != target.id and d.word_lower != target.word_lower]
            distractors: List[str] = []
            seen = {target.word_lower}
            for cand in random.sample(cand_pool, len(cand_pool)):
                if cand.word_lower in seen:
                    continue
                seen.add(cand.word_lower)
                distractors.append(cand.word)
                if len(distractors) == 3:
                    break
            if len(distractors) < 3:
                continue
            options = [target.word, *distractors]
            random.shuffle(options)
            t_meta = TOEIC_TOPIC_MAP.get(target.toeic_topic or "", {})
            questions.append(
                {
                    "id": target.id,
                    "sentence": blanked,
                    "full_sentence": target.example_en,
                    "correct_answer": target.word,
                    "options": options,
                    "ipa": target.ipa or "",
                    "pos_vi": POS_LABELS_VI.get(target.pos, "Danh từ"),
                    "meaning_vi": target.meaning_vi,
                    "toeic_band": target.toeic_band or "600+",
                    "toeic_topic_vi": str(t_meta.get("name_vi", "Văn phòng & Công sở")),
                }
            )
        else:  # vocab EN -> VI
            t_norm = target.meaning_vi.strip().lower()
            cand_pool = [
                d
                for d in by_pos.get(target.pos, pool_rows)
                if d.id != target.id and d.meaning_vi.strip().lower() != t_norm
            ]
            if len(cand_pool) < 6:
                cand_pool = [d for d in pool_rows if d.id != target.id and d.meaning_vi.strip().lower() != t_norm]
            distractors = []
            seen_m = {t_norm}
            for cand in random.sample(cand_pool, len(cand_pool)):
                mn = cand.meaning_vi.strip().lower()
                if mn in seen_m:
                    continue
                seen_m.add(mn)
                distractors.append(cand.meaning_vi)
                if len(distractors) == 3:
                    break
            if len(distractors) < 3:
                continue
            options = [target.meaning_vi, *distractors]
            random.shuffle(options)
            t_meta = TOEIC_TOPIC_MAP.get(target.toeic_topic or "", {})
            questions.append(
                {
                    "id": target.id,
                    "word": target.word,
                    "ipa": target.ipa or "",
                    "full_sentence": target.example_en,
                    "correct_answer": target.meaning_vi,
                    "options": options,
                    "pos_vi": POS_LABELS_VI.get(target.pos, "Danh từ"),
                    "meaning_vi": target.meaning_vi,
                    "toeic_band": target.toeic_band or "600+",
                    "toeic_topic_vi": str(t_meta.get("name_vi", "Văn phòng & Công sở")),
                }
            )

    return {"mode": mode, "total_questions": len(questions), "questions": questions}
