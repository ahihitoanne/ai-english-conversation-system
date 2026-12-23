"""
Sprint 4 Comprehensive Verification Suite (PB22 - PB27 & PA02/PA04 Alignment)
Covers:
- PA02 Auth Alignment: min_length=8 password boundary, 60-minute (3600s) JWT lifetime, /auth/logout
- PB22 & PB23 (US04): Structured Better Phrasing with Vietnamese explanation, Quick Hints & U009 manual fallback
- PB24 & PB25 (US05): Auto target-vocab detection, CorrectedTurns summary, idempotent streak_count, session ownership RBAC (403)
- PB26 (US06 / U012-U013): Admin Scenario status filtering/restore + Topic CRUD & U013 deletion guard (active & hidden scenarios)
- PB27 (US06 / U014): Admin Vocabulary CRUD (add, update, permanent delete) + learner 403 rejection

Run from workspace root:
    core_backend\\.venv\\Scripts\\python.exe core_backend\\test_sprint4.py
"""

import functools
import sys
import uuid
from pathlib import Path
from fastapi import HTTPException
from pydantic import ValidationError

print = functools.partial(print, flush=True)

CORE_DIR = Path(__file__).resolve().parent
ROOT_DIR = CORE_DIR.parent
for p in (str(ROOT_DIR), str(CORE_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.core.database import SessionLocal, engine, init_db
from app.core.security import decode_access_token
from app.models.scenario import Scenario, Topic, Vocabulary
from app.models.user import User
from app.schemas.chat import CompleteSessionRequest, StartSessionRequest
from app.schemas.scenario import (
    ScenarioCreate,
    ScenarioUpdate,
    TopicCreate,
    TopicUpdate,
    VocabularyCreate,
    VocabularyUpdate,
)
from app.schemas.user import UserRegister
from app.api.deps import get_current_active_admin
from app.api.v1.endpoints.auth import logout, register
from app.api.v1.endpoints.scenarios import (
    add_scenario_vocabulary,
    create_scenario,
    create_topic,
    delete_scenario,
    delete_scenario_vocabulary,
    delete_topic,
    get_admin_scenarios,
    get_all_topics,
    restore_scenario,
    seed_default_scenarios,
    update_scenario,
    update_scenario_vocabulary,
    update_topic,
)
from app.api.v1.endpoints import chat as chat_ep


def run_coro(coro):
    while True:
        try:
            coro.send(None)
        except StopIteration as exc:
            return exc.value


def run_sprint4_tests():
    print("=" * 74)
    print("  VOCABTALK: SPRINT 4 FULL VERIFICATION SUITE (PB22 - PB27 & PA02)")
    print("=" * 74)

    assert engine.dialect.name == "postgresql", f"Expected PostgreSQL, got {engine.dialect.name}"
    init_db()
    db = SessionLocal()

    created_topic_id = None
    created_scenario_id = None
    try:
        seed_default_scenarios(db)

        # ------------------------------------------------------------------
        # 1. PA02 / PA04 Auth Alignment (Password >= 8 chars, JWT 3600s, Logout)
        # ------------------------------------------------------------------
        print("\n[Step 1] Testing PA02 Auth Alignment (Password >= 8, JWT 60m, Logout)...")
        try:
            UserRegister(email="short@example.org", password="1234567", full_name="Short")
            assert False, "Expected ValidationError for 7-character password"
        except ValidationError:
            pass

        uid_a = uuid.uuid4().hex[:8]
        uid_b = uuid.uuid4().hex[:8]
        token_a = register(
            UserRegister(
                email=f"s4.learnerA.{uid_a}@vocabtalk.edu.vn",
                password="ValidPassword8!",
                full_name="Learner A",
                level="B1",
            ),
            db,
        )
        token_b = register(
            UserRegister(
                email=f"s4.learnerB.{uid_b}@vocabtalk.edu.vn",
                password="ValidPassword8!",
                full_name="Learner B",
                level="A2",
            ),
            db,
        )
        claims_a = decode_access_token(token_a.access_token)
        assert claims_a is not None
        jwt_ttl = claims_a["exp"] - claims_a["iat"]
        assert jwt_ttl == 3600, f"Expected JWT lifetime 3600s (60 min), got {jwt_ttl}s"

        learner_a = db.query(User).filter(User.id == token_a.user_id).first()
        learner_b = db.query(User).filter(User.id == token_b.user_id).first()
        admin_user = db.query(User).filter(User.email == "admin@vocabtalk.edu.vn").first()
        assert learner_a is not None and learner_b is not None and admin_user is not None

        logout_res = logout(learner_a)
        assert logout_res["user_id"] == learner_a.id
        print("  -> Password >= 8 boundary, 3600s JWT lifetime & /auth/logout PASSED!")

        # ------------------------------------------------------------------
        # 2. PB22, PB23 & U009: Better Phrasing explanation, Hints & Manual Fallback
        # ------------------------------------------------------------------
        print("\n[Step 2] Testing PB22, PB23 & U009: Better Phrasing, Hints & Manual Fallback...")
        coffee = db.query(Scenario).filter(Scenario.title.ilike("%Coffee%")).first()
        assert coffee is not None

        sess = chat_ep.start_session(
            StartSessionRequest(scenario_id=coffee.id),
            db=db,
            optional_user=learner_a,
        )
        assert sess.user_id == learner_a.id

        turn1 = run_coro(
            chat_ep.process_text_turn(
                user_text="I want iced latte less sweet with oat milk please",
                scenario_id=coffee.id,
                turn_index=1,
                session_id=sess.session_id,
                force_fallback=True,
                db=db,
                optional_user=learner_a,
            )
        )
        assert turn1.is_fallback is True
        assert turn1.error_type == "manual_fallback"
        assert turn1.better_phrasing is not None and "Giải thích:" in turn1.better_phrasing
        assert 1 <= len(turn1.suggested_hints) <= 3
        print("  -> PB22 Better Phrasing explanation, PB23 hints & U009 manual fallback PASSED!")

        # ------------------------------------------------------------------
        # 3. PB24 & PB25: Session Report, Auto Vocab Detection, Idempotent Streak & Ownership
        # ------------------------------------------------------------------
        print("\n[Step 3] Testing PB24 & PB25: Session Report, Auto Vocab, Idempotent Streak & RBAC...")
        # Anonymous caller must be blocked (401) from reading Learner A's session
        for fn in (
            lambda: chat_ep.get_session_history(sess.session_id, db=db, optional_user=None),
            lambda: chat_ep.get_session_summary(sess.session_id, db=db, optional_user=None),
        ):
            try:
                fn()
                assert False, "Expected 401 when anonymous caller accesses Learner A's session"
            except HTTPException as exc:
                assert exc.status_code == 401

        # Learner B must be blocked (403) from reading or posting to Learner A's session
        for fn in (
            lambda: chat_ep.get_session_history(sess.session_id, db=db, optional_user=learner_b),
            lambda: chat_ep.get_session_summary(sess.session_id, db=db, optional_user=learner_b),
        ):
            try:
                fn()
                assert False, "Expected 403 when Learner B accesses Learner A's session"
            except HTTPException as exc:
                assert exc.status_code == 403

        streak_before = learner_a.streak_count or 0
        # Complete without explicit target_vocab_used -> backend auto-detects from turns!
        report1 = chat_ep.complete_session(
            sess.session_id,
            CompleteSessionRequest(duration_seconds=125, target_vocab_used=[]),
            db=db,
            optional_user=learner_a,
        )
        db.refresh(learner_a)
        assert report1.status == "completed"
        assert report1.scenario_title == coffee.title
        assert "iced latte" in report1.target_vocab_used
        assert "less sweet" in report1.target_vocab_used
        assert "oat milk" in report1.target_vocab_used
        assert len(report1.corrected_turns) == 1
        assert learner_a.streak_count == streak_before + 1

        # Calling complete_session a second time must NOT double-increment streak_count
        report2 = chat_ep.complete_session(
            sess.session_id,
            CompleteSessionRequest(duration_seconds=125, target_vocab_used=[]),
            db=db,
            optional_user=learner_a,
        )
        db.refresh(learner_a)
        assert report2.status == "completed"
        assert learner_a.streak_count == streak_before + 1, "Streak must not double-increment!"

        my_list = chat_ep.get_user_sessions(current_user=learner_a, db=db)
        assert any(item.session_id == sess.session_id and item.scenario_title == coffee.title for item in my_list)
        print("  -> Auto vocab detection, CorrectedTurns report, idempotent streak & session 403 guard PASSED!")

        # ------------------------------------------------------------------
        # 4. PB26: Admin Topic CRUD, U013 Deletion Guard & Scenario Restore
        # ------------------------------------------------------------------
        print("\n[Step 4] Testing PB26: Topic CRUD, U013 Guard (Active + Hidden) & Scenario Restore...")
        try:
            get_current_active_admin(learner_a)
            assert False, "Learner must be rejected with 403"
        except HTTPException as exc:
            assert exc.status_code == 403

        topics_initial = get_all_topics(db=db)
        assert len(topics_initial) >= 3

        topic_name = f"Healthcare_{uuid.uuid4().hex[:6]}"
        new_topic = create_topic(
            TopicCreate(name=topic_name, description="Medical & clinic conversations"),
            db=db,
            admin_user=admin_user,
        )
        created_topic_id = new_topic.id
        assert new_topic.scenario_count == 0

        sc = create_scenario(
            ScenarioCreate(
                title=f"Visiting Campus Clinic {uuid.uuid4().hex[:5]}",
                category=topic_name,
                difficulty_level="A2",
                user_role="Patient",
                ai_role="Doctor",
                context_description="Describing fever and sore throat symptoms at a clinic.",
                initial_ai_message="Hello! What symptoms bring you in today?",
                goals=["Describe symptoms", "Ask about medication dosage"],
                vocabulary_items=[
                    VocabularyCreate(
                        word="prescription",
                        ipa="/prɪˈskrɪpʃn/",
                        meaning_vi="đơn thuốc",
                        example_sentence="Here is your prescription for three days.",
                    )
                ],
            ),
            db=db,
            admin_user=admin_user,
        )
        created_scenario_id = sc.id

        # U013: Deleting topic with active scenario -> 400
        try:
            delete_topic(created_topic_id, db=db, admin_user=admin_user)
            assert False, "Expected 400 when deleting topic containing active scenario"
        except HTTPException as exc:
            assert exc.status_code == 400

        # Soft-delete scenario -> verify hidden filter & U013 STILL blocks topic deletion!
        delete_scenario(created_scenario_id, db=db, admin_user=admin_user)
        hidden_list = get_admin_scenarios(
            status_filter="hidden", category=None, difficulty=None, search=None, db=db, admin_user=admin_user
        )
        assert any(item.id == created_scenario_id for item in hidden_list)

        try:
            delete_topic(created_topic_id, db=db, admin_user=admin_user)
            assert False, "Expected 400 when deleting topic containing soft-deleted scenario (U013)"
        except HTTPException as exc:
            assert exc.status_code == 400

        # Restore scenario & test topic rename propagation
        restored = restore_scenario(created_scenario_id, db=db, admin_user=admin_user)
        assert restored.is_active is True

        renamed_topic_name = f"{topic_name}_Renamed"
        updated_t = update_topic(
            created_topic_id,
            TopicUpdate(name=renamed_topic_name),
            db=db,
            admin_user=admin_user,
        )
        assert updated_t.name == renamed_topic_name
        db.refresh(restored)
        assert restored.category == renamed_topic_name

        # ------------------------------------------------------------------
        # 5. PB27: Admin Vocabulary CRUD (Add, Update, Permanent Delete)
        # ------------------------------------------------------------------
        print("\n[Step 5] Testing PB27: Admin Vocabulary CRUD (Add, Update, Hard Delete)...")
        added_vocab = add_scenario_vocabulary(
            created_scenario_id,
            VocabularyCreate(
                word="symptom",
                ipa="/ˈsɪmptəm/",
                meaning_vi="triệu chứng",
                example_sentence="Fever is a common symptom.",
            ),
            db=db,
            admin_user=admin_user,
        )
        assert added_vocab.id is not None

        updated_vocab = update_scenario_vocabulary(
            created_scenario_id,
            added_vocab.id,
            VocabularyUpdate(meaning_vi="triệu chứng bệnh lý"),
            db=db,
            admin_user=admin_user,
        )
        assert updated_vocab.meaning_vi == "triệu chứng bệnh lý"

        del_v = delete_scenario_vocabulary(
            created_scenario_id,
            added_vocab.id,
            db=db,
            admin_user=admin_user,
        )
        assert "deleted" in del_v["message"]
        assert db.query(Vocabulary).filter(Vocabulary.id == added_vocab.id).first() is None
        print("  -> PB27 Vocabulary Add, Update & Permanent Delete PASSED!")

        # Move test scenario to Daily Life, soft-delete it, and delete empty test topic
        update_scenario(
            created_scenario_id,
            ScenarioUpdate(category="Daily Life", is_active=False),
            db=db,
            admin_user=admin_user,
        )
        del_t = delete_topic(created_topic_id, db=db, admin_user=admin_user)
        assert "deleted" in del_t["message"]
        created_topic_id = None
        print("  -> PB26 Topic Rename, Restore & Empty Topic Deletion PASSED!")

        print("\n" + "=" * 74)
        print("  >>> ALL SPRINT 4 VERIFICATION TESTS PASSED (100%) <<<")
        print("=" * 74)
    finally:
        if created_scenario_id is not None:
            sc_cleanup = db.query(Scenario).filter(Scenario.id == created_scenario_id).first()
            if sc_cleanup and sc_cleanup.is_active:
                sc_cleanup.is_active = False
                db.commit()
        if created_topic_id is not None:
            t_cleanup = db.query(Topic).filter(Topic.id == created_topic_id).first()
            if t_cleanup:
                # only remove if unlinked
                cnt = db.query(Scenario).filter(Scenario.category == t_cleanup.name).count()
                if cnt == 0:
                    db.delete(t_cleanup)
                    db.commit()
        db.close()


if __name__ == "__main__":
    run_sprint4_tests()
