"""
Vocabulary Hub API endpoints for VocabTalk's 15,000-word EN-VI Lexicon.

Fast SQL-backed endpoints with true server-side pagination:
  - GET  /api/v1/vocabulary/overview    : 6 domain groups -> 17 topics -> subtopics, 8 packs, CEFR A1-C2
  - GET  /api/v1/vocabulary             : SQL-filtered, sorted, paginated word browser
  - GET  /api/v1/vocabulary/flashcards  : Deduplicated Flashcard decks (supports shuffle & SRS due queue)
  - GET  /api/v1/vocabulary/quiz        : Multiple-choice EN -> VI quiz with smart distractors
  - GET  /api/v1/vocabulary/export      : Anki/Quizlet/Excel CSV (UTF-8 BOM) or JSON export
  - GET  /api/v1/vocabulary/progress    : User's SM-2 spaced repetition mastery summary & map
  - POST /api/v1/vocabulary/progress    : Save review rating (again | learning | mastered) with SM-2 scheduling
"""
from __future__ import annotations

import csv
import io
import math
import random
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import case, func, or_, text
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_current_user
from app.core.database import get_db
from app.models.lexicon import LexiconEntry, UserVocabProgress
from app.models.scenario import Scenario, Topic
from app.models.user import User
from app.vocab_taxonomy import (
    DOMAIN_GROUPS,
    PACK_META,
    POS_LABELS_VI,
    SUBTOPIC_META,
    TOPIC_META,
    WORD_KIND_LABELS_VI,
)

router = APIRouter()

LEVEL_ORDER = {"A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5, "C2": 6}
LEVEL_CASE = case(
    (LexiconEntry.cefr_level == "A1", 1),
    (LexiconEntry.cefr_level == "A2", 2),
    (LexiconEntry.cefr_level == "B1", 3),
    (LexiconEntry.cefr_level == "B2", 4),
    (LexiconEntry.cefr_level == "C1", 5),
    (LexiconEntry.cefr_level == "C2", 6),
    else_=9,
)


class ProgressUpdateRequest(BaseModel):
    lexicon_id: int = Field(..., ge=1)
    status: str = Field(..., pattern="^(again|learning|mastered)$")


def _scenario_title_map(db: Session, scenario_ids: List[int]) -> Dict[int, str]:
    clean_ids = list({sid for sid in scenario_ids if sid})
    if not clean_ids:
        return {}
    rows = db.query(Scenario.id, Scenario.title).filter(Scenario.id.in_(clean_ids)).all()
    return {sid: title for sid, title in rows}


def _serialize_entry(entry: LexiconEntry, sc_titles: Dict[int, str]) -> Dict[str, Any]:
    t_meta = TOPIC_META.get(entry.category, {})
    g_meta = DOMAIN_GROUPS.get(entry.topic_group, DOMAIN_GROUPS["core_general"])
    st_vi = SUBTOPIC_META.get(entry.subtopic, {}).get("name_vi", entry.subtopic)
    return {
        "id": entry.id,
        "word": entry.word,
        "ipa": entry.ipa or "",
        "ipa_uk": entry.ipa_uk or "",
        "meaning_vi": entry.meaning_vi,
        "meaning_vi_full": entry.meaning_vi_full or entry.meaning_vi,
        "example_sentence": entry.example_en or "",
        "wordnet_definition": entry.wordnet_definition,
        "pos": entry.pos,
        "pos_vi": POS_LABELS_VI.get(entry.pos, "Danh từ"),
        "word_kind": entry.word_kind,
        "word_kind_vi": WORD_KIND_LABELS_VI.get(entry.word_kind, "Từ đơn"),
        "group": entry.topic_group,
        "group_vi": g_meta["name_vi"],
        "category": entry.category,
        "category_vi": t_meta.get("name_vi", entry.category),
        "subtopic": entry.subtopic,
        "subtopic_vi": st_vi,
        "difficulty_level": entry.cefr_level,
        "packs": list(entry.packs or []),
        "frequency_rank": entry.frequency_rank,
        "scenario_id": entry.scenario_id,
        "scenario_title": sc_titles.get(entry.scenario_id, "") if entry.scenario_id else "",
        "is_lesson_vocab": bool(entry.is_lesson_vocab),
        "source": entry.source,
    }


def _apply_sql_filters(
    query,
    pack: Optional[str] = None,
    group: Optional[str] = None,
    category: Optional[str] = None,
    subtopic: Optional[str] = None,
    difficulty: Optional[str] = None,
    pos: Optional[str] = None,
    word_kind: Optional[str] = None,
    search: Optional[str] = None,
):
    if pack:
        p = pack.strip().lower()
        if p == "lesson":
            query = query.filter(LexiconEntry.is_lesson_vocab == True)
        else:
            query = query.filter(LexiconEntry.packs.any(p))
    if group:
        query = query.filter(LexiconEntry.topic_group == group.strip().lower())
    if category:
        query = query.filter(func.lower(LexiconEntry.category) == category.strip().lower())
    if subtopic:
        query = query.filter(LexiconEntry.subtopic == subtopic.strip().lower())
    if difficulty:
        query = query.filter(LexiconEntry.cefr_level == difficulty.strip().upper())
    if pos:
        query = query.filter(LexiconEntry.pos == pos.strip().lower())
    if word_kind:
        query = query.filter(LexiconEntry.word_kind == word_kind.strip().lower())
    if search and search.strip():
        kw = search.strip().lower()
        like_pat = f"%{kw}%"
        query = query.filter(
            or_(
                LexiconEntry.word_lower.like(like_pat),
                func.lower(LexiconEntry.meaning_vi).like(like_pat),
                func.lower(LexiconEntry.meaning_vi_full).like(like_pat),
            )
        )
    return query


@router.get("/overview")
def get_vocabulary_overview(db: Session = Depends(get_db)):
    """SQL-aggregated overview of 15,000+ words across 6 groups, 17 topics, 8 packs, and CEFR A1-C2."""
    total_words = db.query(func.count(LexiconEntry.id)).scalar() or 0
    lesson_words = (
        db.query(func.count(LexiconEntry.id)).filter(LexiconEntry.is_lesson_vocab == True).scalar() or 0
    )

    level_rows = (
        db.query(LexiconEntry.cefr_level, func.count(LexiconEntry.id))
        .group_by(LexiconEntry.cefr_level)
        .all()
    )
    levels_summary = dict(sorted(((lv, cnt) for lv, cnt in level_rows), key=lambda kv: LEVEL_ORDER.get(kv[0], 9)))

    pos_rows = (
        db.query(LexiconEntry.pos, func.count(LexiconEntry.id))
        .group_by(LexiconEntry.pos)
        .order_by(func.count(LexiconEntry.id).desc())
        .all()
    )
    pos_summary = [
        {"code": code, "label_vi": POS_LABELS_VI.get(code, code), "count": cnt}
        for code, cnt in pos_rows
    ]

    kind_rows = (
        db.query(LexiconEntry.word_kind, func.count(LexiconEntry.id))
        .group_by(LexiconEntry.word_kind)
        .order_by(func.count(LexiconEntry.id).desc())
        .all()
    )
    kind_summary = [
        {"code": code, "label_vi": WORD_KIND_LABELS_VI.get(code, code), "count": cnt}
        for code, cnt in kind_rows
    ]

    # Pack counts via PostgreSQL unnest(packs)
    pack_counts_rows = db.execute(
        text("SELECT p, count(*) FROM lexicon_entries, unnest(packs) AS p GROUP BY p")
    ).fetchall()
    pack_counts = {row[0]: int(row[1]) for row in pack_counts_rows}
    packs_out = []
    for p_slug, p_meta in PACK_META.items():
        cnt = pack_counts.get(p_slug, 0)
        if cnt > 0:
            packs_out.append(
                {
                    "slug": p_slug,
                    "name_vi": p_meta["name_vi"],
                    "description": p_meta["description"],
                    "color": p_meta["color"],
                    "bg": p_meta["bg"],
                    "count": cnt,
                }
            )

    # Category x Level aggregates
    cat_level_rows = (
        db.query(LexiconEntry.category, LexiconEntry.cefr_level, func.count(LexiconEntry.id))
        .group_by(LexiconEntry.category, LexiconEntry.cefr_level)
        .all()
    )
    cat_levels: Dict[str, Dict[str, int]] = defaultdict(dict)
    cat_totals: Dict[str, int] = defaultdict(int)
    for cat, lv, cnt in cat_level_rows:
        cat_levels[cat][lv] = cnt
        cat_totals[cat] += cnt

    # Category x Subtopic aggregates
    cat_sub_rows = (
        db.query(LexiconEntry.category, LexiconEntry.subtopic, func.count(LexiconEntry.id))
        .group_by(LexiconEntry.category, LexiconEntry.subtopic)
        .order_by(func.count(LexiconEntry.id).desc())
        .all()
    )
    cat_subs: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    all_subtopics = set()
    for cat, st, cnt in cat_sub_rows:
        all_subtopics.add(st)
        cat_subs[cat].append(
            {
                "slug": st,
                "name_vi": SUBTOPIC_META.get(st, {}).get("name_vi", st),
                "total_count": cnt,
            }
        )

    topics_db = {t.name: t for t in db.query(Topic).all()}
    sc_counts_rows = (
        db.query(Scenario.category, func.count(Scenario.id))
        .filter(Scenario.is_active == True)
        .group_by(Scenario.category)
        .all()
    )
    sc_counts = {cat: cnt for cat, cnt in sc_counts_rows}

    groups_out = []
    for g_slug, g_meta in DOMAIN_GROUPS.items():
        g_topics = []
        g_total = 0
        for t_name, t_meta in TOPIC_META.items():
            if t_meta["group"] != g_slug:
                continue
            t_total = cat_totals.get(t_name, 0)
            if t_total == 0:
                continue
            g_total += t_total
            db_t = topics_db.get(t_name)
            g_topics.append(
                {
                    "name": t_name,
                    "name_vi": t_meta["name_vi"],
                    "description": (db_t.description if db_t and db_t.description else t_meta["description"]),
                    "icon": t_meta["icon"],
                    "group": g_slug,
                    "scenario_count": sc_counts.get(t_name, 0),
                    "total_vocab": t_total,
                    "unique_vocab": t_total,
                    "levels": dict(sorted(cat_levels[t_name].items(), key=lambda kv: LEVEL_ORDER.get(kv[0], 9))),
                    "subtopics": cat_subs[t_name],
                }
            )
        if g_topics:
            groups_out.append(
                {
                    "slug": g_slug,
                    "name_vi": g_meta["name_vi"],
                    "description": g_meta["description"],
                    "icon": g_meta["icon"],
                    "accent": g_meta["accent"],
                    "bg": g_meta["bg"],
                    "topic_count": len(g_topics),
                    "total_vocab": g_total,
                    "unique_vocab": g_total,
                    "topics": g_topics,
                }
            )

    wordnet_count = (
        db.execute(
            text("SELECT count(*) FROM dictionary_senses WHERE source = 'Open English WordNet 2026'")
        ).scalar()
        or 0
    )

    return {
        "summary": {
            "total_words": total_words,
            "unique_words": total_words,
            "lesson_words": lesson_words,
            "group_count": len(groups_out),
            "topic_count": sum(g["topic_count"] for g in groups_out),
            "subtopic_count": len(all_subtopics),
            "scenario_count": sum(sc_counts.values()),
            "wordnet_senses": wordnet_count,
            "levels": levels_summary,
            "pos": pos_summary,
            "word_kinds": kind_summary,
        },
        "packs": packs_out,
        "groups": groups_out,
    }


@router.get("")
def list_vocabulary(
    pack: Optional[str] = Query(None),
    group: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    subtopic: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    pos: Optional[str] = Query(None),
    word_kind: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort: str = Query("freq_asc"),
    limit: int = Query(36, ge=1, le=120),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Fast SQL server-side paginated vocabulary browser across 15,000+ EN-VI words."""
    base_q = _apply_sql_filters(
        db.query(LexiconEntry),
        pack=pack,
        group=group,
        category=category,
        subtopic=subtopic,
        difficulty=difficulty,
        pos=pos,
        word_kind=word_kind,
        search=search,
    )
    total = base_q.count()

    s = (sort or "freq_asc").strip().lower()
    order_clauses = []
    if search and search.strip():
        kw = search.strip().lower()
        order_clauses.append(case((LexiconEntry.word_lower == kw, 0), (LexiconEntry.word_lower.like(f"{kw}%"), 1), else_=2))
    if s == "level_asc":
        order_clauses.extend([LEVEL_CASE.asc(), LexiconEntry.frequency_rank.asc(), LexiconEntry.word_lower.asc()])
    elif s == "level_desc":
        order_clauses.extend([LEVEL_CASE.desc(), LexiconEntry.frequency_rank.asc(), LexiconEntry.word_lower.asc()])
    elif s == "alpha_asc":
        order_clauses.append(LexiconEntry.word_lower.asc())
    elif s == "alpha_desc":
        order_clauses.append(LexiconEntry.word_lower.desc())
    elif s == "lesson_first":
        order_clauses.extend([LexiconEntry.is_lesson_vocab.desc(), LEVEL_CASE.asc(), LexiconEntry.frequency_rank.asc()])
    else:  # freq_asc (default: most useful high-frequency words first!)
        order_clauses.extend([LexiconEntry.frequency_rank.asc(), LEVEL_CASE.asc(), LexiconEntry.word_lower.asc()])

    rows = base_q.order_by(*order_clauses).offset(offset).limit(limit).all()
    sc_titles = _scenario_title_map(db, [r.scenario_id for r in rows if r.scenario_id])
    items = [_serialize_entry(r, sc_titles) for r in rows]

    page = (offset // limit) + 1
    total_pages = max(1, math.ceil(total / limit)) if total else 1
    return {
        "total": total,
        "offset": offset,
        "limit": limit,
        "page": page,
        "total_pages": total_pages,
        "items": items,
    }


@router.get("/flashcards")
def get_flashcard_deck(
    pack: Optional[str] = Query(None),
    group: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    subtopic: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    pos: Optional[str] = Query(None),
    limit: int = Query(25, ge=5, le=100),
    offset: int = Query(0, ge=0),
    shuffle: bool = Query(False),
    only_due: bool = Query(False),
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Build a focused Flashcard deck (default 25 cards) with optional shuffle & SRS due-queue filtering."""
    q = _apply_sql_filters(
        db.query(LexiconEntry),
        pack=pack,
        group=group,
        category=category,
        subtopic=subtopic,
        difficulty=difficulty,
        pos=pos,
    )

    if only_due and current_user:
        now_utc = datetime.utcnow()
        q = (
            q.join(UserVocabProgress, UserVocabProgress.lexicon_id == LexiconEntry.id)
            .filter(
                UserVocabProgress.user_id == current_user.id,
                or_(
                    UserVocabProgress.status == "again",
                    UserVocabProgress.next_review_at == None,
                    UserVocabProgress.next_review_at <= now_utc,
                ),
            )
        )

    available_total = q.count()
    if shuffle:
        rows = q.order_by(func.random()).limit(limit).all()
    else:
        rows = (
            q.order_by(LEVEL_CASE.asc(), LexiconEntry.frequency_rank.asc(), LexiconEntry.word_lower.asc())
            .offset(offset)
            .limit(limit)
            .all()
        )
    sc_titles = _scenario_title_map(db, [r.scenario_id for r in rows if r.scenario_id])
    cards = [_serialize_entry(r, sc_titles) for r in rows]
    return {
        "deck_size": len(cards),
        "available_total": available_total,
        "offset": offset,
        "only_due": only_due,
        "cards": cards,
    }


@router.get("/quiz")
def get_vocabulary_quiz(
    pack: Optional[str] = Query(None),
    group: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    subtopic: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    pos: Optional[str] = Query(None),
    count: int = Query(10, ge=4, le=30),
    db: Session = Depends(get_db),
):
    """Fast SQL-sampled EN -> VI multiple-choice quiz with realistic same-level/topic distractors."""
    q = _apply_sql_filters(
        db.query(LexiconEntry),
        pack=pack,
        group=group,
        category=category,
        subtopic=subtopic,
        difficulty=difficulty,
        pos=pos,
    )
    pool_count = q.count()
    if pool_count < 4:
        return {
            "total_questions": 0,
            "questions": [],
            "message": "Cần tối thiểu 4 từ trong bộ lọc hiện tại để tạo bài trắc nghiệm.",
        }

    chosen = q.order_by(func.random()).limit(min(count, pool_count)).all()
    # Fetch a pool of distractors in ONE query (preferring same filters, fallback to full lexicon)
    distractor_rows = q.order_by(func.random()).limit(min(120, max(pool_count, 40))).all()
    if len(distractor_rows) < 20:
        extra = db.query(LexiconEntry).order_by(func.random()).limit(60).all()
        distractor_rows.extend(extra)

    questions = []
    for target in chosen:
        t_mean_norm = target.meaning_vi.strip().lower()
        same_bucket = [
            d
            for d in distractor_rows
            if d.id != target.id
            and d.meaning_vi.strip().lower() != t_mean_norm
            and (d.pos == target.pos or d.cefr_level == target.cefr_level)
        ]
        fallback_bucket = [
            d
            for d in distractor_rows
            if d.id != target.id and d.meaning_vi.strip().lower() != t_mean_norm
        ]
        source_pool = same_bucket if len(same_bucket) >= 6 else fallback_bucket
        distractors: List[str] = []
        seen = {t_mean_norm}
        for cand in random.sample(source_pool, len(source_pool)):
            m_norm = cand.meaning_vi.strip().lower()
            if m_norm in seen:
                continue
            seen.add(m_norm)
            distractors.append(cand.meaning_vi)
            if len(distractors) == 3:
                break
        if len(distractors) < 3:
            continue
        options = [target.meaning_vi, *distractors]
        random.shuffle(options)
        t_meta = TOPIC_META.get(target.category, {})
        st_vi = SUBTOPIC_META.get(target.subtopic, {}).get("name_vi", target.subtopic)
        questions.append(
            {
                "id": target.id,
                "word": target.word,
                "ipa": target.ipa or "",
                "pos": target.pos,
                "pos_vi": POS_LABELS_VI.get(target.pos, "Danh từ"),
                "difficulty_level": target.cefr_level,
                "category": target.category,
                "category_vi": t_meta.get("name_vi", target.category),
                "subtopic_vi": st_vi,
                "example_sentence": target.example_en or "",
                "correct_answer": target.meaning_vi,
                "options": options,
                "scenario_id": target.scenario_id,
            }
        )
    return {"total_questions": len(questions), "questions": questions}


@router.get("/progress")
def get_vocab_progress(
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Return user's SM-2 spaced repetition summary and per-word status map."""
    if not current_user:
        return {
            "authenticated": False,
            "summary": {"mastered": 0, "learning": 0, "again": 0, "due_count": 0, "reviewed_total": 0},
            "items": {},
        }

    now_utc = datetime.utcnow()
    rows = (
        db.query(UserVocabProgress)
        .filter(UserVocabProgress.user_id == current_user.id)
        .all()
    )
    mastered = 0
    learning = 0
    again = 0
    due_count = 0
    items_map: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        if r.status == "mastered":
            mastered += 1
        elif r.status == "again":
            again += 1
        else:
            learning += 1
        is_due = r.status == "again" or (r.next_review_at is not None and r.next_review_at <= now_utc)
        if is_due:
            due_count += 1
        items_map[str(r.lexicon_id)] = {
            "status": r.status,
            "repetitions": r.repetitions,
            "interval_days": r.interval_days,
            "next_review_at": r.next_review_at.isoformat() if r.next_review_at else None,
        }

    return {
        "authenticated": True,
        "summary": {
            "mastered": mastered,
            "learning": learning,
            "again": again,
            "due_count": due_count,
            "reviewed_total": len(rows),
        },
        "items": items_map,
    }


@router.post("/progress")
def update_vocab_progress(
    payload: ProgressUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update a user's SM-2 spaced repetition progress for a lexicon word."""
    entry = db.query(LexiconEntry).filter(LexiconEntry.id == payload.lexicon_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Không tìm thấy từ vựng trong kho.")

    now_utc = datetime.utcnow()
    rec = (
        db.query(UserVocabProgress)
        .filter(
            UserVocabProgress.user_id == current_user.id,
            UserVocabProgress.lexicon_id == entry.id,
        )
        .first()
    )
    if not rec:
        rec = UserVocabProgress(
            user_id=current_user.id,
            lexicon_id=entry.id,
            repetitions=0,
            ease_factor=2.5,
            interval_days=0,
        )
        db.add(rec)

    # Lightweight SM-2 scheduling
    if payload.status == "again":
        rec.status = "again"
        rec.repetitions = 0
        rec.ease_factor = max(1.3, (rec.ease_factor or 2.5) - 0.2)
        rec.interval_days = 0
        rec.next_review_at = now_utc
    elif payload.status == "learning":
        rec.status = "learning"
        rec.repetitions = max(1, (rec.repetitions or 0))
        rec.interval_days = 1
        rec.next_review_at = now_utc + timedelta(days=1)
    else:  # mastered
        rec.status = "mastered"
        reps = (rec.repetitions or 0) + 1
        ef = min(3.0, (rec.ease_factor or 2.5) + 0.1)
        if reps == 1:
            interval = 3
        elif reps == 2:
            interval = 7
        else:
            interval = min(180, max(7, round((rec.interval_days or 7) * ef)))
        rec.repetitions = reps
        rec.ease_factor = ef
        rec.interval_days = interval
        rec.next_review_at = now_utc + timedelta(days=interval)

    rec.last_reviewed_at = now_utc
    db.commit()
    db.refresh(rec)

    return {
        "lexicon_id": rec.lexicon_id,
        "status": rec.status,
        "repetitions": rec.repetitions,
        "interval_days": rec.interval_days,
        "next_review_at": rec.next_review_at.isoformat() if rec.next_review_at else None,
    }


@router.get("/export")
def export_vocabulary(
    pack: Optional[str] = Query(None),
    group: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    subtopic: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    pos: Optional[str] = Query(None),
    limit: int = Query(2000, ge=1, le=15000),
    format: str = Query("csv", pattern="^(csv|json)$"),
    db: Session = Depends(get_db),
):
    """Export filtered vocabulary deck as UTF-8 BOM CSV (Anki/Quizlet/Excel) or JSON."""
    q = _apply_sql_filters(
        db.query(LexiconEntry),
        pack=pack,
        group=group,
        category=category,
        subtopic=subtopic,
        difficulty=difficulty,
        pos=pos,
    )
    rows = (
        q.order_by(LEVEL_CASE.asc(), LexiconEntry.frequency_rank.asc(), LexiconEntry.word_lower.asc())
        .limit(limit)
        .all()
    )
    sc_titles = _scenario_title_map(db, [r.scenario_id for r in rows if r.scenario_id])
    items = [_serialize_entry(r, sc_titles) for r in rows]

    if format == "json":
        return {"count": len(items), "items": items}

    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Word",
            "IPA",
            "IPA_UK",
            "POS",
            "POS_VI",
            "CEFR",
            "Meaning_VI",
            "All_Meanings_VI",
            "Example",
            "Topic",
            "Topic_VI",
            "Subtopic_VI",
            "Packs",
            "Source",
        ]
    )
    for x in items:
        writer.writerow(
            [
                x["word"],
                x["ipa"],
                x["ipa_uk"],
                x["pos"],
                x["pos_vi"],
                x["difficulty_level"],
                x["meaning_vi"],
                x["meaning_vi_full"],
                x["example_sentence"],
                x["category"],
                x["category_vi"],
                x["subtopic_vi"],
                ", ".join(x["packs"]),
                x["source"],
            ]
        )
    buf.seek(0)
    slug = (pack or category or group or "all").lower().replace(" ", "-").replace("&", "and")
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="vocabtalk-{slug}.csv"'},
    )
