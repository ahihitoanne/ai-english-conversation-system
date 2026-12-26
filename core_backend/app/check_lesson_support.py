"""Run on a seeded development database. All writes use a rollback-only transaction."""
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.core.database import engine, get_db
from app.api.deps import get_current_active_admin
from app.main import app


def check():
    with engine.connect() as conn, Session(bind=conn, join_transaction_mode="rollback_only") as db:
        tx = conn.begin()
        app.dependency_overrides[get_db] = lambda: db
        try:
            client = TestClient(app)
            scenario = client.get("/api/v1/scenarios").json()[0]["id"]
            url = f"/api/v1/scenarios/{scenario}/support"
            payload = {"challenge": "Test", "dialogue": [{"reply":"Test question?", "hint":"Yes."}],
                       "phrases":[{"reply":"Thanks", "hint":"Cảm ơn"}]}
            assert client.put(url, json=payload).status_code in (401,403)
            app.dependency_overrides[get_current_active_admin] = lambda: True
            assert client.put(url, json={"dialogue":[{"reply":" ", "hint":"ok"}]}).status_code == 422
            assert client.put(url, json=payload).status_code == 200
            assert client.get(url+"/admin").json() == payload
            app.dependency_overrides.pop(get_current_active_admin)
            assert client.get(url).json() == payload
            session_id = client.post("/api/v1/chat/sessions", json={"scenario_id": scenario}).json()["session_id"]
            response = client.post("/api/v1/chat/text-turn",
                                   data={"scenario_id":scenario, "session_id":session_id,
                                         "user_text":"Hello", "force_fallback":"true"})
            assert response.status_code == 200, response.text
            assert response.json()["ai_reply"] == "Test question?"
            assert response.json()["suggested_hints"] == ["Yes."]
            assert response.json()["is_fallback"]
            url = f"/api/v1/chat/sessions/{session_id}"
            report = client.post(url+"/complete", json={"duration_seconds":15})
            assert report.json()["status"] == "completed"
            assert report.json()["turn_count"] == 1
            assert client.get(url+"/history").json()[0]["ai_reply"] == "Test question?"
        finally:
            app.dependency_overrides.clear()
            tx.rollback()
    print("Lesson support checks passed")


if __name__ == "__main__":
    check()
