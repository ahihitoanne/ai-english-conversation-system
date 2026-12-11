import os
from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings

def _create_database_engine():
    db_url = settings.DATABASE_URL
    if db_url.startswith("sqlite"):
        return create_engine(db_url, connect_args={"check_same_thread": False})
    
    # Try PostgreSQL first with fast 1s timeout
    try:
        pg_engine = create_engine(
            db_url,
            pool_pre_ping=True,
            pool_size=10,
            max_overflow=20,
            connect_args={"connect_timeout": 1}
        )
        # Fast connection test
        with pg_engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        print("[Database] Successfully connected to PostgreSQL!")
        return pg_engine
    except Exception as e:
        if getattr(settings, "FALLBACK_TO_SQLITE", True):
            sqlite_url = getattr(settings, "SQLITE_URL", "sqlite:///./vocabtalk.db")
            print("[Database] PostgreSQL chua bat (Port 5432) -> Tu dong chuyen sang CSDL SQLite local: vocabtalk.db")
            return create_engine(sqlite_url, connect_args={"check_same_thread": False})
        raise

engine = _create_database_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    """FastAPI Dependency for obtaining DB session per request"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_db():
    """Create all tables defined in models"""
    # Import all models to register with Base.metadata
    from app.models.user import User  # noqa: F401
    from app.models.scenario import Scenario, Vocabulary  # noqa: F401
    from app.models.session import SessionHistory, TurnHistory  # noqa: F401
    Base.metadata.create_all(bind=engine)
