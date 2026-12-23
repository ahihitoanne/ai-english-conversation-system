FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app:/app/core_backend

# Install system dependencies for psycopg2 and audio handling
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# Copy and install python dependencies
COPY core_backend/requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend app and ai_engine modules
COPY core_backend/ /app/core_backend/
RUN python /app/core_backend/setup_speaker.py
COPY ai_engine/ /app/ai_engine/

EXPOSE 8000

WORKDIR /app/core_backend
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
