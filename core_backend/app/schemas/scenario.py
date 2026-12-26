from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class DialogueLine(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    reply: str = Field(min_length=1, max_length=500)
    hint: str = Field(min_length=1, max_length=500)


class LessonSupportSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    dialogue: List[DialogueLine] = Field(default_factory=list, max_length=30)
    phrases: List[DialogueLine] = Field(default_factory=list, max_length=30)
    challenge: str = Field(default="", max_length=500)


class VocabularySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: Optional[int] = None
    scenario_id: Optional[int] = None
    word: str
    ipa: Optional[str] = None
    meaning_vi: str
    example_sentence: Optional[str] = None
    pos: Optional[str] = None
    word_kind: Optional[str] = None
    subtopic: Optional[str] = None
    topic_group: Optional[str] = None


class VocabularyCreate(BaseModel):
    word: str = Field(..., min_length=1)
    ipa: Optional[str] = None
    meaning_vi: str = Field(..., min_length=1)
    example_sentence: Optional[str] = None


class VocabularyUpdate(BaseModel):
    word: Optional[str] = None
    ipa: Optional[str] = None
    meaning_vi: Optional[str] = None
    example_sentence: Optional[str] = None


class TopicSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: Optional[str] = None
    scenario_count: int = 0
    active_scenario_count: int = 0
    created_at: Optional[datetime] = None


class TopicCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = None


class TopicUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = None


class ScenarioSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    category: str
    difficulty_level: str = "B1"
    user_role: str
    ai_role: str
    context_description: str
    initial_ai_message: str
    goals: List[str] = Field(default_factory=list)
    system_prompt: Optional[str] = None
    toeic_topic: Optional[str] = None
    toeic_part: Optional[str] = None
    toeic_band: Optional[str] = None
    is_active: bool = True
    vocabulary_items: List[VocabularySchema] = Field(default_factory=list)


class ScenarioCreate(BaseModel):
    title: str = Field(..., min_length=1)
    category: str = "Daily Life"
    difficulty_level: str = "B1"
    user_role: str = Field(..., min_length=1)
    ai_role: str = Field(..., min_length=1)
    context_description: str = Field(..., min_length=1)
    initial_ai_message: str = Field(..., min_length=1)
    goals: List[str] = Field(default_factory=list)
    system_prompt: Optional[str] = None
    vocabulary_items: List[VocabularyCreate] = Field(default_factory=list)


class ScenarioUpdate(BaseModel):
    title: Optional[str] = None
    category: Optional[str] = None
    difficulty_level: Optional[str] = None
    user_role: Optional[str] = None
    ai_role: Optional[str] = None
    context_description: Optional[str] = None
    initial_ai_message: Optional[str] = None
    goals: Optional[List[str]] = None
    system_prompt: Optional[str] = None
    is_active: Optional[bool] = None
