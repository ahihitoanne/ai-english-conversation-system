from fastapi import APIRouter
from app.api.v1.endpoints import chat, scenarios, auth

api_router = APIRouter()

api_router.include_router(auth.router, prefix="/auth", tags=["Authentication & Profile (US01)"])
api_router.include_router(chat.router, prefix="/chat", tags=["Voice Chat & Sessions (US04, US05)"])
api_router.include_router(scenarios.router, prefix="/scenarios", tags=["Scenarios & Vocabulary (US02, US03, US06)"])
api_router.include_router(scenarios.topics_router, prefix="/topics", tags=["Topics Management (US06 / PB26)"])
