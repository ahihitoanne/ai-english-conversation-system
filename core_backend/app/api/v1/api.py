from fastapi import APIRouter
from app.api.v1.endpoints import chat, scenarios, auth, grammar, speaker, vocabulary, toeic
from app.api.v1.endpoints import live

api_router = APIRouter()
from app.lexicon import router as dictionary_router
api_router.include_router(dictionary_router, tags=["Dictionary"])
api_router.include_router(vocabulary.router, prefix="/vocabulary", tags=["Vocabulary Hub & Flashcards"])
api_router.include_router(toeic.router, prefix="/toeic", tags=["TOEIC Certification Center"])
api_router.include_router(live.router, prefix="/chat")
api_router.include_router(speaker.router, prefix="/speaker", tags=["Speaker filter"])
api_router.include_router(grammar.router, prefix="/grammar", tags=["Grammar"])

api_router.include_router(auth.router, prefix="/auth", tags=["Authentication & Profile (US01)"])
api_router.include_router(chat.router, prefix="/chat", tags=["Voice Chat & Sessions (US04, US05)"])
api_router.include_router(scenarios.router, prefix="/scenarios", tags=["Scenarios & Vocabulary (US02, US03, US06)"])
api_router.include_router(scenarios.topics_router, prefix="/topics", tags=["Topics Management (US06 / PB26)"])
