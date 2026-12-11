from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel

class StartSessionRequest(BaseModel):
    scenario_id: int
    user_id: Optional[int] = None

class StartSessionResponse(BaseModel):
    session_id: int
    scenario_id: int
    user_id: Optional[int] = None
    created_at: datetime

class ChatTurnResponse(BaseModel):
    user_text: str
    ai_reply: str
    better_phrasing: Optional[str] = None
    suggested_hints: List[str] = []
    is_mock: bool = False
    model_used: Optional[str] = None
    stt_ms: Optional[float] = None
    llm_ms: Optional[float] = None
    total_ms: Optional[float] = None
    error_detail: Optional[str] = None

class CompleteSessionRequest(BaseModel):
    duration_seconds: int = 0
    feedback_summary: Optional[str] = None
    target_vocab_used: List[str] = []

class SessionSummaryResponse(BaseModel):
    session_id: int
    scenario_id: Optional[int] = None
    user_id: Optional[int] = None
    status: str
    duration_seconds: int
    turn_count: int
    completion_rate: float
    vocabulary_score: float
    grammar_score: float
    fluency_score: float
    feedback_summary: Optional[str] = None
    target_vocab_used: List[str] = []
    completed_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class TurnHistoryOut(BaseModel):
    id: int
    turn_index: int
    user_text: str
    ai_reply: str
    better_phrasing: Optional[str] = None
    suggested_hints: Optional[List[str]] = None
    latency_ms: Optional[float] = None
    created_at: datetime

    class Config:
        from_attributes = True
