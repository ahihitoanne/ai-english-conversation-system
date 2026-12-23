from datetime import datetime
from typing import List, Optional
from pydantic import AliasChoices, BaseModel, ConfigDict, Field


DEFAULT_PRIVACY_NOTICE = (
    "Lưu ý quyền riêng tư: Hệ thống không lưu tệp âm thanh sau xử lý, nhưng văn bản hội thoại "
    "được gửi qua AI gói miễn phí. Vui lòng không đọc/nhập thông tin cá nhân nhạy cảm (SĐT, CCCD, mật khẩu)."
)


class StartSessionRequest(BaseModel):
    scenario_id: int
    user_id: Optional[int] = None


class StartSessionResponse(BaseModel):
    session_id: int
    scenario_id: int
    user_id: Optional[int] = None
    scenario_title: Optional[str] = None
    initial_ai_message: Optional[str] = None
    goals: List[str] = Field(default_factory=list)
    privacy_notice: str = DEFAULT_PRIVACY_NOTICE
    created_at: datetime


class STTResponse(BaseModel):
    """Response for standalone Speech-to-Text check (Sprint 3 - PB16 / T38)."""

    user_text: str
    stt_ms: float
    is_fallback: bool = False
    error_type: Optional[str] = None
    user_message: Optional[str] = None
    error_detail: Optional[str] = None


class ChatTurnResponse(BaseModel):
    user_text: str
    ai_reply: str
    better_phrasing: Optional[str] = None
    suggested_hints: List[str] = Field(default_factory=list)
    goals_achieved: List[str] = Field(default_factory=list)
    is_mock: bool = False
    is_fallback: bool = False
    model_used: Optional[str] = None
    stt_ms: Optional[float] = None
    llm_ms: Optional[float] = None
    total_ms: Optional[float] = None
    error_type: Optional[str] = None
    user_message: Optional[str] = None
    error_detail: Optional[str] = None


class CompleteSessionRequest(BaseModel):
    duration_seconds: int = 0
    feedback_summary: Optional[str] = None
    target_vocab_used: List[str] = Field(default_factory=list)


class CorrectedTurnItem(BaseModel):
    turn_index: int
    user_text: str
    better_phrasing: str
    ai_reply: str


class SessionSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    session_id: int = Field(..., validation_alias=AliasChoices("session_id", "id"))
    scenario_id: Optional[int] = None
    scenario_title: Optional[str] = None
    user_id: Optional[int] = None
    status: str
    duration_seconds: int
    turn_count: int
    completion_rate: float
    vocabulary_score: float
    grammar_score: float
    fluency_score: float
    feedback_summary: Optional[str] = None
    target_vocab_used: List[str] = Field(default_factory=list)
    goals_total: int = 0
    goals_achieved_count: int = 0
    corrected_turns: List[CorrectedTurnItem] = Field(default_factory=list)
    created_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class TurnHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    turn_index: int
    user_text: str
    ai_reply: str
    better_phrasing: Optional[str] = None
    suggested_hints: Optional[List[str]] = None
    latency_ms: Optional[float] = None
    created_at: datetime
