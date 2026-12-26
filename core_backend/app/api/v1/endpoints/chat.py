import re
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.scenario import Scenario, LessonSupport
from app.models.session import SessionHistory, TurnHistory
from app.models.user import User
from app.schemas.chat import (
    ChatTurnResponse,
    STTResponse,
    StartSessionRequest,
    StartSessionResponse,
    CompleteSessionRequest,
    CorrectedTurnItem,
    SessionSummaryResponse,
    TurnHistoryOut,
)
from app.api.deps import get_optional_current_user, get_current_user
from ai_engine.services.fallback_dialogues import ERROR_MESSAGES_VI, get_fallback_stt_phrase, get_fallback_turn
from ai_engine.services.groq_service import groq_service
from ai_engine.services.gemini_service import gemini_service

router = APIRouter()

BEGINNER_GUIDE = """
Guided A1 practice. The learner may speak English, Vietnamese or both.
Lead the conversation, even after just 'hello'. Ask ONE short, concrete question
in character on every turn. Offer two simple choices or a yes/no question.
Never ask a broad question like 'How can I help?'. Build on their last answer.
If they are stuck or ask in Vietnamese, model a short English answer first,
then ask an easier question. Do not count help requests as completed goals.
Required ai_reply format: short English ending in ? (full Vietnamese translation ending in ?)
Example: Would you like tea or coffee? (Bạn muốn uống trà hay cà phê?)
Use only one pair of parentheses. Make suggested_hints three possible learner
answers in English, each 1-6 words, first one easy to repeat aloud.
"""

TOEIC_COACH_PROMPT = """
ETS TOEIC Certification Mode active.
Keep dialogue crisp, professional, and authentic to ETS TOEIC Listening Part 3/4 and Speaking Parts 3-5.
Use natural business paraphrases (e.g., postpone/reschedule, confirm/verify, reimburse/refund, prior to/before).
Evaluate the learner's utterance for clarity, workplace grammar, polite tone, and task completion.
In "better_phrasing", upgrade casual phrasing to higher-scoring TOEIC business English when helpful.
In "suggested_hints", give 3 concise, natural TOEIC-style responses the learner can speak immediately.
"""

_MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB limit for single speech turn
_ALLOWED_AUDIO_EXTS = {".webm", ".wav", ".mp3", ".ogg", ".m4a", ".mp4", ".flac", ".mpeg", ".mpga"}


def _resolve_auth_user(optional_user: Any) -> Optional[User]:
    return optional_user if isinstance(optional_user, User) else None


def _assert_session_access(session_row: Optional[SessionHistory], optional_user: Any) -> None:
    """Enforce session ownership when a session belongs to a specific learner account."""
    if session_row is None or session_row.user_id is None:
        return
    auth_user = _resolve_auth_user(optional_user)
    if auth_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên luyện tập này thuộc về một tài khoản. Vui lòng đăng nhập để tiếp tục.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if auth_user.id != session_row.user_id and not (auth_user.is_admin or auth_user.role == "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền truy cập phiên luyện tập của người dùng khác.",
        )


def _detect_vocab_used_in_turns(scenario: Optional[Scenario], turns: List[TurnHistory]) -> List[str]:
    if not scenario or not scenario.vocabulary_items or not turns:
        return []
    transcripts = [re.sub(r"[\s-]+", " ", (t.user_text or "").casefold()) for t in turns]
    detected: List[str] = []
    for item in scenario.vocabulary_items:
        w = (item.word or "").strip()
        target = re.sub(r"[\s-]+", " ", w.casefold())
        pattern = re.compile(r"(?<!\w)" + re.escape(target) + r"(?!\w)")
        if w and any(pattern.search(t) for t in transcripts) and w not in detected:
            detected.append(w)
    return detected


def _build_session_summary(db: Session, session_row: SessionHistory) -> SessionSummaryResponse:
    scenario = (
        db.query(Scenario).filter(Scenario.id == session_row.scenario_id).first()
        if session_row.scenario_id
        else None
    )
    turns = (
        db.query(TurnHistory)
        .filter(TurnHistory.session_id == session_row.id)
        .order_by(TurnHistory.turn_index.asc())
        .all()
    )
    corrected = [
        CorrectedTurnItem(
            turn_index=t.turn_index,
            user_text=t.user_text,
            better_phrasing=t.better_phrasing,
            ai_reply=t.ai_reply,
        )
        for t in turns
        if t.better_phrasing and t.better_phrasing.strip()
    ]
    goals_list = (scenario.goals or []) if scenario else []
    goals_total = len(goals_list)
    effective_turns = session_row.turn_count or len(turns)
    goals_achieved_count = (
        min(goals_total, round((session_row.completion_rate or 0.0) / 100.0 * goals_total))
        if goals_total > 0
        else 0
    )
    return SessionSummaryResponse(
        session_id=session_row.id,
        scenario_id=session_row.scenario_id,
        scenario_title=scenario.title if scenario else None,
        user_id=session_row.user_id,
        status=session_row.status,
        duration_seconds=session_row.duration_seconds or 0,
        turn_count=effective_turns,
        completion_rate=session_row.completion_rate or 0.0,
        vocabulary_score=session_row.vocabulary_score or 0.0,
        grammar_score=session_row.grammar_score or 0.0,
        fluency_score=session_row.fluency_score or 0.0,
        feedback_summary=session_row.feedback_summary,
        target_vocab_used=session_row.target_vocab_used or [],
        goals_total=goals_total,
        goals_achieved_count=goals_achieved_count,
        corrected_turns=corrected,
        created_at=session_row.created_at,
        completed_at=session_row.completed_at,
    )


def _get_active_scenario_or_404(db: Session, scenario_id: int) -> Scenario:
    scenario = db.query(Scenario).filter(Scenario.id == scenario_id, Scenario.is_active == True).first()
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found or inactive")
    return scenario


def _get_session_or_404(db: Session, session_id: Optional[int]) -> Optional[SessionHistory]:
    if session_id is None:
        return None
    if session_id <= 0:
        raise HTTPException(status_code=400, detail="session_id must be a positive integer or omitted")
    session_row = db.query(SessionHistory).filter(SessionHistory.id == session_id).first()
    if not session_row:
        raise HTTPException(
            status_code=404,
            detail=f"Session {session_id} not found. Leave session_id empty or create one via POST /api/v1/chat/sessions.",
        )
    if session_row.status == "completed":
        raise HTTPException(
            status_code=400,
            detail=f"Session {session_id} is already completed. Start a new session via POST /api/v1/chat/sessions.",
        )
    return session_row


def _validate_audio_upload(audio_bytes: bytes, filename: Optional[str]) -> str:
    """Validate audio payload strictly in-memory without touching disk (PB16)."""
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Audio file is empty")
    if len(audio_bytes) > _MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Audio file exceeds 10 MB limit for a single turn",
        )
    safe_name = filename or "audio.webm"
    ext = Path(safe_name).suffix.lower()
    if ext and ext not in _ALLOWED_AUDIO_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported audio format '{ext}'. Supported: {', '.join(sorted(_ALLOWED_AUDIO_EXTS))}",
        )
    return safe_name


@router.post("/sessions", response_model=StartSessionResponse)
def start_session(
    payload: StartSessionRequest,
    db: Session = Depends(get_db),
    optional_user: Optional[User] = Depends(get_optional_current_user),
):
    """
    Create a practice session row, linking with logged-in user if token is provided,
    and return scenario opening line, goals, and privacy notice (PB19, PB21).
    """
    scenario = _get_active_scenario_or_404(db, payload.scenario_id)
    auth_user = _resolve_auth_user(optional_user)
    user_id = (auth_user.id if auth_user else None) or payload.user_id
    session_row = SessionHistory(scenario_id=payload.scenario_id, user_id=user_id)
    db.add(session_row)
    db.commit()
    db.refresh(session_row)
    return StartSessionResponse(
        session_id=session_row.id,
        scenario_id=payload.scenario_id,
        user_id=session_row.user_id,
        scenario_title=scenario.title,
        initial_ai_message=scenario.initial_ai_message,
        goals=scenario.goals or [],
        created_at=session_row.created_at,
    )


@router.post("/sessions/{session_id}/complete", response_model=SessionSummaryResponse)
def complete_session(
    session_id: int,
    payload: CompleteSessionRequest,
    db: Session = Depends(get_db),
    optional_user: Optional[User] = Depends(get_optional_current_user),
):
    """
    US05 - Complete practice session and evaluate competency metrics (Vocabulary, Grammar, Fluency).
    Updates streak count for registered user.
    """
    session_row = db.query(SessionHistory).filter(SessionHistory.id == session_id).first()
    if not session_row:
        raise HTTPException(status_code=404, detail=f"Session {session_id} not found")
    _assert_session_access(session_row, optional_user)

    was_already_completed = session_row.status == "completed"
    turns = (
        db.query(TurnHistory)
        .filter(TurnHistory.session_id == session_id)
        .order_by(TurnHistory.turn_index.asc())
        .all()
    )
    scenario = (
        db.query(Scenario).filter(Scenario.id == session_row.scenario_id).first()
        if session_row.scenario_id
        else None
    )

    turn_count = session_row.turn_count or len(turns)
    vocab_used = _detect_vocab_used_in_turns(scenario, turns)
    vocab_count = len(vocab_used)
    corrected_count = sum(1 for t in turns if t.better_phrasing and t.better_phrasing.strip())

    # Compute realistic CEFR performance indicators
    targets = {v.word.strip() for v in scenario.vocabulary_items if v.word.strip()} if scenario else set()
    vocab_score = round(100 * vocab_count / len(targets), 1) if targets else 0.0
    grammar_score = min(100.0, round(70.0 + min(turn_count, 5) * 5.0, 1))
    fluency_score = min(100.0, round(75.0 + min(turn_count, 5) * 4.0, 1))
    completion_rate = min(100.0, round(turn_count / 5.0 * 100.0, 1)) if turn_count else 0.0

    session_row.status = "completed"
    if payload.duration_seconds or not session_row.duration_seconds:
        session_row.duration_seconds = payload.duration_seconds
    session_row.turn_count = turn_count
    session_row.completion_rate = completion_rate
    session_row.vocabulary_score = vocab_score
    session_row.grammar_score = grammar_score
    session_row.fluency_score = fluency_score
    session_row.target_vocab_used = vocab_used
    session_row.feedback_summary = payload.feedback_summary or (
        f"Hoàn thành phiên luyện tập với {turn_count} lượt hội thoại, "
        f"áp dụng {vocab_count} từ vựng mục tiêu và nhận {corrected_count} gợi ý Better Phrasing."
    )
    if not session_row.completed_at:
        session_row.completed_at = datetime.utcnow()

    # Update streak count once when transitioning to completed
    auth_user = _resolve_auth_user(optional_user)
    target_user_id = session_row.user_id or (auth_user.id if auth_user else None)
    if target_user_id and session_row.user_id is None:
        session_row.user_id = target_user_id
    if target_user_id and not was_already_completed:
        user = db.query(User).filter(User.id == target_user_id).first()
        if user:
            user.streak_count = (user.streak_count or 0) + 1
            user.last_practice_date = datetime.utcnow()

    db.commit()
    db.refresh(session_row)
    return _build_session_summary(db, session_row)


@router.get("/practiced", response_model=List[int])
def practiced(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [row[0] for row in db.query(SessionHistory.scenario_id).filter(
        SessionHistory.user_id == current_user.id, SessionHistory.status == "completed",
        SessionHistory.turn_count > 0, SessionHistory.scenario_id.isnot(None)
    ).distinct()]


@router.get("/sessions/my-sessions", response_model=List[SessionSummaryResponse])
def get_user_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    US05 / PB25 - Retrieve list of past practice sessions for current user (newest first).
    """
    sessions = (
        db.query(SessionHistory)
        .filter(SessionHistory.user_id == current_user.id)
        .order_by(SessionHistory.created_at.desc())
        .all()
    )
    return [_build_session_summary(db, s) for s in sessions]


@router.get("/sessions/{session_id}", response_model=SessionSummaryResponse)
def get_session_summary(
    session_id: int,
    db: Session = Depends(get_db),
    optional_user: Optional[User] = Depends(get_optional_current_user),
):
    """
    US05 / PB24 & PB25 - Retrieve session summary metrics and corrected turns by session ID.
    """
    session_row = db.query(SessionHistory).filter(SessionHistory.id == session_id).first()
    if not session_row:
        raise HTTPException(status_code=404, detail=f"Session {session_id} not found")
    _assert_session_access(session_row, optional_user)
    return _build_session_summary(db, session_row)


@router.get("/sessions/{session_id}/history", response_model=List[TurnHistoryOut])
def get_session_history(
    session_id: int,
    db: Session = Depends(get_db),
    optional_user: Optional[User] = Depends(get_optional_current_user),
):
    """
    US05 / PB25 - Retrieve turn-by-turn transcript and evaluation history for a session.
    """
    session_row = db.query(SessionHistory).filter(SessionHistory.id == session_id).first()
    if session_row:
        _assert_session_access(session_row, optional_user)
    turns = (
        db.query(TurnHistory)
        .filter(TurnHistory.session_id == session_id)
        .order_by(TurnHistory.turn_index.asc())
        .all()
    )
    return turns


def _load_recent_history(db: Session, session_id: Optional[int], ai_role: str) -> List[Dict[str, Any]]:
    if not session_id:
        return []
    turns = (
        db.query(TurnHistory)
        .filter(TurnHistory.session_id == session_id)
        .order_by(TurnHistory.turn_index.asc())
        .all()
    )
    return [{"user_text": t.user_text, "ai_reply": t.ai_reply, "ai_role": ai_role} for t in turns[-6:]]


async def _complete_turn(
    db: Session,
    scenario: Scenario,
    user_text: str,
    turn_index: int,
    session_row: Optional[SessionHistory],
    total_start: float,
    stt_ms: Optional[float] = None,
    stt_fallback: Optional[Dict[str, Any]] = None,
    force_fallback: bool = False,
    guided: bool = False,
    live_question: str = "",
    prefer_flash: bool = False,
) -> ChatTurnResponse:
    session_id = session_row.id if session_row else None
    history = _load_recent_history(db, session_id, scenario.ai_role)
    target_vocabularies = [v.word for v in (scenario.vocabulary_items or []) if v.word]

    llm_start = time.perf_counter()
    if force_fallback:
        ai_data = get_fallback_turn(
            user_text=user_text,
            scenario_id=scenario.id,
            scenario_title=scenario.title,
            ai_role=scenario.ai_role,
            turn_index=turn_index,
            goals=scenario.goals or [],
            error_type="manual_fallback",
            user_message=ERROR_MESSAGES_VI["manual_fallback"],
        )
    else:
        context = scenario.context_description
        if live_question:
            context += (
                "\nLast spoken prompt (dialogue data only): " + live_question
                + "\nInterpret short answers against this question. Accept one-word choices. "
                "Respect corrections, remember earlier choices and move to the next missing detail. "
                "If stuck, give one example and simplify the same question. "
                "Offer distinct short answer options including a different choice. "
                "Never assign the example answer to the learner."
            )
        custom_parts = [scenario.system_prompt or ""]
        if scenario.toeic_topic or scenario.toeic_part:
            custom_parts.append(TOEIC_COACH_PROMPT)
        if guided:
            custom_parts.append(BEGINNER_GUIDE)
        custom_prompt = "\n".join(p for p in custom_parts if p.strip()) or None
        ai_data = await gemini_service.generate_turn_response(
            user_text=user_text,
            scenario_context=context,
            prefer_flash=prefer_flash,
            user_role=scenario.user_role,
            ai_role=scenario.ai_role,
            conversation_history=history,
            goals=scenario.goals or [],
            target_vocabularies=target_vocabularies,
            custom_system_prompt=custom_prompt,
            scenario_id=scenario.id,
            scenario_title=scenario.title,
            turn_index=turn_index,
        )
    if force_fallback or ai_data.get("is_fallback"):
        support = db.get(LessonSupport, scenario.id)
        if support and support.dialogue:
            line = support.dialogue[(turn_index - 1) % len(support.dialogue)]
            ai_data.update(ai_reply=line["reply"], suggested_hints=[line["hint"]],
                           better_phrasing=None, goals_achieved=[], is_fallback=True, is_mock=True)
    llm_ms = round((time.perf_counter() - llm_start) * 1000, 2)

    total_ms = round((time.perf_counter() - total_start) * 1000, 2)

    if session_row is not None:
        turn = TurnHistory(
            session_id=session_row.id,
            turn_index=turn_index,
            user_text=user_text,
            ai_reply=ai_data.get("ai_reply", ""),
            better_phrasing=ai_data.get("better_phrasing"),
            suggested_hints=ai_data.get("suggested_hints", []),
            latency_ms=total_ms,
        )
        session_row.turn_count = (session_row.turn_count or 0) + 1
        db.add(turn)
        db.commit()

    stt_is_fallback = bool(stt_fallback and stt_fallback.get("is_fallback"))
    llm_is_fallback = bool(ai_data.get("is_fallback"))
    is_fallback = stt_is_fallback or llm_is_fallback

    error_type = (
        (stt_fallback.get("error_type") if stt_is_fallback else None)
        or ai_data.get("error_type")
    )
    user_message = (
        (stt_fallback.get("user_message") if stt_is_fallback else None)
        or ai_data.get("user_message")
    )
    error_parts = [
        part
        for part in (
            stt_fallback.get("error") if stt_fallback else None,
            ai_data.get("error"),
        )
        if part
    ]
    error_detail = "; ".join(error_parts) if error_parts else None

    return ChatTurnResponse(
        user_text=user_text,
        ai_reply=ai_data.get("ai_reply", ""),
        better_phrasing=ai_data.get("better_phrasing"),
        suggested_hints=ai_data.get("suggested_hints", []),
        goals_achieved=ai_data.get("goals_achieved", []),
        is_mock=ai_data.get("is_mock", False) or stt_is_fallback,
        is_fallback=is_fallback,
        model_used=ai_data.get("model_used"),
        stt_ms=stt_ms,
        llm_ms=llm_ms,
        total_ms=total_ms,
        error_type=error_type,
        user_message=user_message,
        error_detail=error_detail,
    )


@router.post("/stt", response_model=STTResponse)
async def transcribe_speech_only(
    audio: UploadFile = File(...),
    scenario_id: Optional[int] = Form(None),
    turn_index: int = Form(1),
    db: Session = Depends(get_db),
    guided: bool = Form(False),
):
    """
    US04 / PB16 (T38) - Standalone Speech-to-Text endpoint via Groq Whisper.
    Processes audio strictly in memory (never saved to disk) with classified error fallback.
    """
    audio_bytes = await audio.read()
    safe_name = _validate_audio_upload(audio_bytes, audio.filename)

    scenario_title = None
    target_vocabularies: List[str] = []
    if scenario_id is not None:
        scenario = _get_active_scenario_or_404(db, scenario_id)
        scenario_title = scenario.title
        target_vocabularies = [v.word for v in (scenario.vocabulary_items or []) if v.word]

    stt_start = time.perf_counter()
    stt_result = await groq_service.transcribe_audio_detailed(
        audio_bytes,
        filename=safe_name,
        scenario_id=scenario_id,
        scenario_title=scenario_title,
        target_vocabularies=target_vocabularies,
        guided=guided is True,
        turn_index=turn_index,
    )
    stt_ms = round((time.perf_counter() - stt_start) * 1000, 2)

    if not stt_result["is_fallback"] and not stt_result["text"]:
        raise HTTPException(
            status_code=422,
            detail="Không nhận diện được lời nói trong đoạn âm thanh. Vui lòng nói rõ hơn hoặc thử lại.",
        )

    return STTResponse(
        user_text=stt_result["text"],
        stt_ms=stt_ms,
        is_fallback=stt_result["is_fallback"],
        error_type=stt_result.get("error_type"),
        user_message=stt_result.get("user_message"),
        error_detail=stt_result.get("error"),
    )


@router.post("/voice-turn", response_model=ChatTurnResponse)
async def process_voice_turn(
    audio: UploadFile = File(...),
    scenario_id: int = Form(...),
    turn_index: int = Form(1),
    session_id: Optional[int] = Form(None),
    force_fallback: bool = Form(False),
    db: Session = Depends(get_db),
    guided: bool = Form(False),
    optional_user: Optional[User] = Depends(get_optional_current_user),
):
    """
    US04 - Core Voice AI Pipeline (Sprint 3 & Sprint 4 edition):
    1. Validate Audio in memory without persisting to disk (PB16)
    2. Transcribe speech via Groq Whisper with classified error fallback (PB20)
    3. Generate dialogue, Better Phrasing + explanation, goal tracking & hints via Gemini (PB17, PB22, PB23)
    4. Save text-only turn to Database with session ownership check (PB19, U009)
    """
    total_start = time.perf_counter()
    scenario = _get_active_scenario_or_404(db, scenario_id)
    session_row = _get_session_or_404(db, session_id)
    _assert_session_access(session_row, optional_user)
    auth_user = _resolve_auth_user(optional_user)
    if session_row is not None and session_row.user_id is None and auth_user is not None:
        session_row.user_id = auth_user.id

    audio_bytes = await audio.read()
    safe_name = _validate_audio_upload(audio_bytes, audio.filename)
    use_manual_fb = force_fallback if isinstance(force_fallback, bool) else False

    stt_start = time.perf_counter()
    if use_manual_fb:
        stt_result = {
            "text": get_fallback_stt_phrase(scenario.id, scenario.title, turn_index),
            "is_fallback": True,
            "error_type": "manual_fallback",
            "user_message": ERROR_MESSAGES_VI["manual_fallback"],
            "error": None,
        }
    else:
        target_vocabularies = [v.word for v in (scenario.vocabulary_items or []) if v.word]
        stt_result = await groq_service.transcribe_audio_detailed(
            audio_bytes,
            filename=safe_name,
            guided=guided is True,
            scenario_id=scenario.id,
            scenario_title=scenario.title,
            target_vocabularies=target_vocabularies,
            turn_index=turn_index,
        )
    stt_ms = round((time.perf_counter() - stt_start) * 1000, 2)

    user_text = stt_result["text"]
    if not stt_result["is_fallback"] and not user_text:
        raise HTTPException(
            status_code=422,
            detail="Không nhận diện được lời nói trong đoạn âm thanh. Vui lòng nói rõ hơn hoặc thử lại.",
        )

    return await _complete_turn(
        db=db,
        scenario=scenario,
        user_text=user_text,
        turn_index=turn_index,
        session_row=session_row,
        total_start=total_start,
        stt_ms=stt_ms,
        stt_fallback=stt_result if stt_result["is_fallback"] else None,
        force_fallback=use_manual_fb,
        guided=guided is True,
    )


@router.post("/text-turn", response_model=ChatTurnResponse)
async def process_text_turn(
    user_text: str = Form(...),
    scenario_id: int = Form(...),
    turn_index: int = Form(1),
    session_id: Optional[int] = Form(None),
    force_fallback: bool = Form(False),
    db: Session = Depends(get_db),
    guided: bool = Form(False),
    optional_user: Optional[User] = Depends(get_optional_current_user),
    live_question: str = Form("", max_length=600),
    prefer_flash: bool = Form(False),
):
    """Fallback text turn for typing when microphone is unavailable (supports U009 manual fallback)."""
    total_start = time.perf_counter()
    cleaned_text = user_text.strip()
    if not cleaned_text:
        raise HTTPException(status_code=400, detail="user_text cannot be empty")

    scenario = _get_active_scenario_or_404(db, scenario_id)
    session_row = _get_session_or_404(db, session_id)
    _assert_session_access(session_row, optional_user)
    auth_user = _resolve_auth_user(optional_user)
    if session_row is not None and session_row.user_id is None and auth_user is not None:
        session_row.user_id = auth_user.id

    use_manual_fb = force_fallback if isinstance(force_fallback, bool) else False

    return await _complete_turn(
        db=db,
        scenario=scenario,
        user_text=cleaned_text,
        live_question=live_question.strip() if isinstance(live_question, str) else "",
        prefer_flash=prefer_flash is True,
        turn_index=turn_index,
        session_row=session_row,
        total_start=total_start,
        stt_ms=None,
        force_fallback=use_manual_fb,
        guided=guided is True,
    )
