from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings


def _normalize_postgres_url(raw_url: str) -> str:
    """Normalize PostgreSQL URLs to use the installed psycopg2 driver across SQLAlchemy 2.0/2.1+."""
    db_url = (raw_url or "").strip()
    if db_url.startswith("postgres://"):
        return "postgresql+psycopg2://" + db_url[len("postgres://"):]
    if db_url.startswith("postgresql://"):
        return "postgresql+psycopg2://" + db_url[len("postgresql://"):]
    return db_url


def _create_postgresql_engine():
    """Create a strict PostgreSQL SQLAlchemy engine (no SQLite fallback)."""
    db_url = _normalize_postgres_url(settings.DATABASE_URL)
    if not db_url.startswith(("postgresql+psycopg2://", "postgresql+psycopg://")):
        raise ValueError(
            f"DATABASE_URL must be a PostgreSQL connection string (got: {settings.DATABASE_URL!r})."
        )

    return create_engine(
        db_url,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        connect_args={"connect_timeout": 3},
    )


engine = _create_postgresql_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """FastAPI Dependency for obtaining DB session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_postgres_connection():
    """Verify PostgreSQL connectivity and raise an actionable error if unreachable."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:
        raise RuntimeError(
            "Cannot connect to PostgreSQL at port 5432. "
            "Start Docker Desktop and run 'docker compose up -d' first."
        ) from exc


def init_db():
    """Verify PostgreSQL connection and create all tables defined in models."""
    check_postgres_connection()
    # Import all models to register with Base.metadata
    from app.models.user import User  # noqa: F401
    from app.models.scenario import Scenario, Topic, Vocabulary  # noqa: F401
    from app.models.session import SessionHistory, TurnHistory  # noqa: F401
    Base.metadata.create_all(bind=engine)
