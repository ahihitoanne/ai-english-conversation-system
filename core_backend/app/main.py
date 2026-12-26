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
    print("[Startup] Connecting to PostgreSQL and initializing tables...")
    try:
        init_db()
        from app.lexicon import install
        with engine.begin() as conn:
            install(conn)
            from app.vocab_taxonomy import install_vocab_columns
            install_vocab_columns(conn)
            from app.models.lexicon import install_lexicon_tables
            install_lexicon_tables(conn)
            from app.toeic_data import install_toeic_columns
            install_toeic_columns(conn)
        from app.core.database import SessionLocal
        db = SessionLocal()
        try:
            seed_default_scenarios(db)
            from app.catalog_upgrade import upgrade
            upgrade(db)
            from app.vocab_taxonomy import sync_vocab_taxonomy
            sync_vocab_taxonomy(db)
            from app.models.lexicon import LexiconEntry
            if db.query(LexiconEntry).filter(LexiconEntry.is_toeic_core == True).count() == 0 and db.query(LexiconEntry).count() > 0:
                from app.toeic_data import sync_toeic_system
                sync_toeic_system(db)
            db.commit()
        finally:
            db.close()
        print("[Startup] PostgreSQL database initialized and seeded successfully!")
    except Exception as e:
        print(f"[Startup Error] PostgreSQL initialization failed: {e}")
        raise
    yield
    print("[Shutdown] Cleaning up connections...")

app = FastAPI(
    title=settings.APP_NAME,
    description="Backend API for VocabTalk - AI Hands-free Voice English Practice (Sprint 1, 2, 3 & 4)",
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
    return {
        "app": settings.APP_NAME,
        "status": "online",
        "docs_url": "/docs",
        "database": "PostgreSQL",
        "sprint_status": "Sprint 1, 2, 3 & 4 Active"
    }

@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_status = "connected (PostgreSQL)"
    except Exception as e:
        db_status = f"unreachable: {str(e)}"
    return {"status": "healthy", "database": db_status}
