from typing import List, Optional
from pydantic import BaseModel

class VocabularySchema(BaseModel):
    id: Optional[int] = None
    scenario_id: Optional[int] = None
    word: str
    ipa: Optional[str] = None
    meaning_vi: str
    example_sentence: Optional[str] = None

    class Config:
        from_attributes = True

class VocabularyCreate(BaseModel):
    word: str
    ipa: Optional[str] = None
    meaning_vi: str
    example_sentence: Optional[str] = None

class ScenarioSchema(BaseModel):
    id: int
    title: str
    category: str
    difficulty_level: str = "B1"
    user_role: str
    ai_role: str
    context_description: str
    initial_ai_message: str
    goals: List[str] = []
    vocabulary_items: List[VocabularySchema] = []

    class Config:
        from_attributes = True

class ScenarioCreate(BaseModel):
    title: str
    category: str = "Daily Life"
    difficulty_level: str = "B1"
    user_role: str
    ai_role: str
    context_description: str
    initial_ai_message: str
    goals: List[str] = []
    system_prompt: Optional[str] = None
    vocabulary_items: List[VocabularyCreate] = []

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
