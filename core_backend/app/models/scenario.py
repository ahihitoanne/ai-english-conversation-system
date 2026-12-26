from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, JSON
from sqlalchemy.orm import relationship
from app.core.database import Base

class Topic(Base):
    __tablename__ = "topics"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, index=True, nullable=False)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Scenario(Base):
    __tablename__ = "scenarios"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    category = Column(String(100), nullable=False, default="Daily Life") # "Daily Life", "Professional", "Travel", etc.
    difficulty_level = Column(String(20), nullable=False, default="B1")   # CEFR: A1, A2, B1, B2, C1
    user_role = Column(String(100), nullable=False)                     # e.g., "Customer"
    ai_role = Column(String(100), nullable=False)                       # e.g., "Barista"
    context_description = Column(Text, nullable=False)
    initial_ai_message = Column(Text, nullable=False)
    goals = Column(JSON, nullable=True)                                 # List of checklists/goals
    system_prompt = Column(Text, nullable=True)                         # Custom prompt instructions for AI
    toeic_topic = Column(String(60), nullable=True, index=True)
    toeic_part = Column(String(40), nullable=True)
    toeic_band = Column(String(16), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    vocabulary_items = relationship("Vocabulary", back_populates="scenario", cascade="all, delete-orphan", order_by="Vocabulary.id")
    sessions = relationship("SessionHistory", back_populates="scenario")


class LessonSupport(Base):
    __tablename__ = "lesson_support"
    scenario_id = Column(Integer, ForeignKey("scenarios.id", ondelete="CASCADE"), primary_key=True)
    dialogue = Column(JSON, nullable=False, default=list)
    phrases = Column(JSON, nullable=False, default=list)
    challenge = Column(Text, nullable=False, default="")


class Vocabulary(Base):
    __tablename__ = "vocabulary"

    id = Column(Integer, primary_key=True, index=True)
    scenario_id = Column(Integer, ForeignKey("scenarios.id", ondelete="CASCADE"), nullable=False)
    word = Column(String(150), nullable=False)
    ipa = Column(String(150), nullable=True)
    meaning_vi = Column(String(255), nullable=False)
    example_sentence = Column(Text, nullable=True)
    pos = Column(String(20), nullable=True, index=True)
    word_kind = Column(String(20), nullable=True)
    subtopic = Column(String(120), nullable=True, index=True)
    topic_group = Column(String(60), nullable=True, index=True)

    # Relationship
    scenario = relationship("Scenario", back_populates="vocabulary_items")
