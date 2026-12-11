import sys
from pathlib import Path

# Ensure project root and core_backend are in sys.path for cross-module imports
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))
CORE_DIR = Path(__file__).resolve().parent.parent
if str(CORE_DIR) not in sys.path:
    sys.path.insert(0, str(CORE_DIR))

from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.core.config import settings
from app.core.database import init_db, get_db, engine
from app.api.v1.api import api_router
from app.api.v1.endpoints.scenarios import seed_default_scenarios

@asynccontextmanager
async def lifespan(app: FastAPI):
    db_type = "PostgreSQL" if "postgres" in str(engine.url) else "SQLite"
    print(f"[Startup] Initializing {db_type} tables...")
    try:
        init_db()
        from app.core.database import SessionLocal
        db = SessionLocal()
        try:
            seed_default_scenarios(db)
        finally:
            db.close()
        print(f"[Startup] {db_type} database initialized and seeded successfully!")
    except Exception as e:
        print(f"[Startup Warning] Database initialization issue: {e}")
    yield
    print("[Shutdown] Cleaning up connections...")

app = FastAPI(
    title=settings.APP_NAME,
    description="Backend API for VocabTalk - AI Hands-free Voice English Practice (Sprint 1 & Sprint 2)",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)

@app.get("/")
def root():
    db_type = "PostgreSQL" if "postgres" in str(engine.url) else "SQLite"
    return {
        "app": settings.APP_NAME,
        "status": "online",
        "docs_url": "/docs",
        "database": db_type,
        "sprint_status": "Sprint 1 & Sprint 2 Completed"
    }

@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_type = "PostgreSQL" if "postgres" in str(engine.url) else "SQLite"
        db_status = f"connected ({db_type})"
    except Exception as e:
        db_status = f"unreachable: {str(e)}"
    return {"status": "healthy", "database": db_status}
