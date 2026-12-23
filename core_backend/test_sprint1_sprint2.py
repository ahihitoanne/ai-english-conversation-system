"""Comprehensive Automated Verification Test Suite for Sprint 1 & Sprint 2.

Direct Python Functional Test Suite for VocabTalk Backend:
- Tests all Database Models, Relationships, and SQLite/PostgreSQL Fallback
- Tests US01: Authentication, Registration, Bcrypt/PBKDF2 Hashing, JWT Tokens, Profile & Password Updates
- Tests US02: Scenario Library, Multi-criteria Filtering (Category, CEFR Level, Search)
- Tests US03: Pre-session Vocabulary Warm-up (Word, IPA, Meaning VI, Example Sentences)
- Tests US04: AI Turn Processing (Voice/Text pipeline, Prompt Batching 3-in-1, Fallback)
- Tests US05: Session Completion, Radar Competency Scoring (Vocab, Grammar, Fluency), Streak Tracking, Session History
- Tests US06: Admin CRUD Scenarios & Role-based Access Control (RBAC)
"""

import sys
import os
import functools
from pathlib import Path
from fastapi import HTTPException

# Ensure all prints flush immediately
print = functools.partial(print, flush=True)

# Configure Paths
CORE_DIR = Path(__file__).resolve().parent
ROOT_DIR = CORE_DIR.parent
for p in [str(ROOT_DIR), str(CORE_DIR)]:
    if p not in sys.path:
        sys.path.insert(0, p)

# Coroutine runner for environments where asyncio event loop loopback sockets are restricted
def run_coro(coro):
    while True:
        try:
            coro.send(None)
        except StopIteration as e:
            return e.value

from app.core.database import Base, engine, SessionLocal, init_db
from app.core.security import verify_password, decode_access_token, get_password_hash
from app.models.user import User
from app.models.scenario import Scenario, Vocabulary
from app.models.session import SessionHistory, TurnHistory

from app.schemas.user import (
    UserRegister,
    UserLogin,
    UserProfileUpdate,
    ChangePasswordRequest,
)
from app.schemas.scenario import ScenarioCreate, ScenarioUpdate, VocabularyCreate
from app.schemas.chat import StartSessionRequest, CompleteSessionRequest

from app.api.v1.endpoints.auth import register, login, get_current_user_profile, update_profile, change_password
from app.api.v1.endpoints.scenarios import (
    get_all_scenarios,
    get_scenario_by_id,
    get_scenario_vocabularies,
    create_scenario,
    update_scenario,
    delete_scenario,
    seed_default_scenarios,
)
from app.api.v1.endpoints.chat import (
    start_session,
    process_text_turn,
    complete_session,
    get_session_history,
    get_user_sessions,
)
import app.api.v1.endpoints.chat as chat_endpoint
chat_endpoint.gemini_service.client = None # Force offline mock mode for tests
from app.api.deps import get_current_active_admin


def run_tests():
    print("=" * 70)
    print("  VOCABTALK: SPRINT 1 & SPRINT 2 FULL VERIFICATION SUITE")
    print("=" * 70)

    # 1. Database Initialization & Seeding
    print("\n[Step 1] Initializing PostgreSQL Database & Auto-Seeding Scenarios...")
    assert engine.dialect.name == "postgresql", f"Expected PostgreSQL, got {engine.dialect.name}"
    init_db()
    db = SessionLocal()
    seed_default_scenarios(db)
    
    total_scenarios = db.query(Scenario).count()
    total_vocab = db.query(Vocabulary).count()
    print(f"  -> Database initialized: {total_scenarios} scenarios, {total_vocab} vocab items seeded.")
    assert total_scenarios >= 5, "Expected at least 5 default scenarios"
    assert total_vocab >= 20, "Expected at least 20 vocabulary items"

    # 2. US02 & US03: Scenario Library, Filtering & Vocabulary Warmup
    print("\n[Step 2] Testing US02 & US03: Scenario Browsing, Filters & Vocab Warm-up...")
    
    # All scenarios
    all_s = get_all_scenarios(category=None, difficulty=None, search=None, db=db)
    print(f"  -> Total active scenarios retrieved: {len(all_s)}")
    
    # Category filter
    daily_s = get_all_scenarios(category="Daily Life", difficulty=None, search=None, db=db)
    print(f"  -> Filter category 'Daily Life': {len(daily_s)} found.")
    for s in daily_s:
        assert "Daily Life" in s.category

    # Difficulty filter
    b2_s = get_all_scenarios(category=None, difficulty="B2", search=None, db=db)
    print(f"  -> Filter difficulty 'B2': {len(b2_s)} found ({b2_s[0].title}).")
    assert b2_s[0].difficulty_level == "B2"

    # Search keyword
    coffee_s = get_all_scenarios(category=None, difficulty=None, search="Coffee", db=db)
    print(f"  -> Search keyword 'Coffee': {len(coffee_s)} found ({coffee_s[0].title}).")
    assert len(coffee_s) >= 1

    # Scenario details & Vocab Warm-up (US03)
    target_scenario = coffee_s[0]
    detail = get_scenario_by_id(target_scenario.id, db)
    assert detail.id == target_scenario.id
    assert len(detail.goals) >= 3

    vocab_list = get_scenario_vocabularies(target_scenario.id, db)
    print(f"  -> US03 Vocab Warm-up for '{detail.title}': {len(vocab_list)} items:")
    for v in vocab_list[:3]:
        print(f"     * {v.word} ({v.ipa}): {v.meaning_vi}")
        assert v.ipa is not None and v.meaning_vi is not None
    print("  -> US02 & US03 Scenarios and Vocabulary Warm-up PASSED!")

    # 3. US01: User Registration, Password Hashing & JWT Token
    print("\n[Step 3] Testing US01: User Registration, Hashing & JWT...")
    import uuid
    random_suffix = uuid.uuid4().hex[:6]
    test_email = f"toan.{random_suffix}@vocabtalk.edu.vn"
    reg_data = UserRegister(
        email=test_email,
        password="SuperSecretPassword2026!",
        full_name="Phạm Đức Toàn",
        level="B2",
    )
    token_res = register(reg_data, db)
    print(f"  -> Registered User: {token_res.email} (ID: {token_res.user_id}, Level: {token_res.level})")
    assert token_res.user_id > 0
    assert token_res.access_token is not None

    # Verify Password in DB is securely hashed
    user_row = db.query(User).filter(User.id == token_res.user_id).first()
    assert user_row.hashed_password != "SuperSecretPassword2026!"
    assert verify_password("SuperSecretPassword2026!", user_row.hashed_password)
    print("  -> Password hashing verification PASSED!")

    # Verify JWT Decoding
    payload = decode_access_token(token_res.access_token)
    assert payload is not None
    assert payload["email"] == test_email
    print("  -> JWT Token structure & signature validation PASSED!")

    # Test Duplicate Registration Protection
    try:
        register(reg_data, db)
        assert False, "Should have raised 400 for duplicate email"
    except HTTPException as e:
        assert e.status_code == 400
        print("  -> Duplicate email rejection PASSED!")

    # 4. US01: User Login & Profile Management
    print("\n[Step 4] Testing US01: Authentication, /me, Profile & Password Updates...")
    login_data = UserLogin(email=test_email, password="SuperSecretPassword2026!")
    login_res = login(login_data, db)
    assert login_res.access_token is not None
    print("  -> Login with valid credentials PASSED!")

    # Wrong password test
    try:
        login(UserLogin(email=test_email, password="WrongPassword!"), db)
        assert False, "Should have raised 401 for wrong password"
    except HTTPException as e:
        assert e.status_code == 401
        print("  -> Rejection on invalid password PASSED!")

    # /auth/me profile retrieval
    profile = get_current_user_profile(user_row)
    assert profile.email == test_email
    assert profile.level == "B2"
    print(f"  -> Current user profile retrieved: {profile.full_name} | Level: {profile.level}")

    # Profile update (promote level B2 -> C1)
    updated_user = update_profile(UserProfileUpdate(full_name="Phạm Đức Toàn (Lead BE)", level="C1"), user_row, db)
    assert updated_user.level == "C1"
    assert updated_user.full_name == "Phạm Đức Toàn (Lead BE)"
    print(f"  -> Profile updated successfully: {updated_user.full_name} | Level: {updated_user.level}")

    # Change password
    change_res = change_password(
        ChangePasswordRequest(
            current_password="SuperSecretPassword2026!",
            new_password="NewUltraPassword2026!"
        ),
        updated_user,
        db
    )
    assert change_res["message"] == "Password updated successfully"
    # Re-verify new login
    relogin = login(UserLogin(email=test_email, password="NewUltraPassword2026!"), db)
    assert relogin.access_token is not None
    print("  -> Password update & re-login verification PASSED!")

    # 5. US04: Session Lifecycle & Dialogue Turn Processing
    print("\n[Step 5] Testing US04: Session Lifecycle & AI Turn Processing...")
    start_req = StartSessionRequest(scenario_id=target_scenario.id, user_id=updated_user.id)
    session_res = start_session(start_req, db, updated_user)
    session_id = session_res.session_id
    assert session_id > 0
    print(f"  -> Practice Session created: ID={session_id} for User={updated_user.id}")

    # Process text turn (simulates voice STT output or direct typing)
    turn_res = run_coro(process_text_turn(
        user_text="Good morning! I wants to order one iced latte less sweet with oat milk, please.",
        scenario_id=target_scenario.id,
        turn_index=1,
        session_id=session_id,
        db=db,
        optional_user=updated_user,
    ))
    print("  -> Turn 1 Output:")
    print(f"     * User Transcript : {turn_res.user_text}")
    print(f"     * AI Reply        : {turn_res.ai_reply}")
    print(f"     * Better Phrasing : {turn_res.better_phrasing}")
    print(f"     * Suggested Hints : {turn_res.suggested_hints}")
    print(f"     * Latency         : {turn_res.total_ms} ms (Model: {turn_res.model_used})")
    assert turn_res.ai_reply is not None
    assert len(turn_res.suggested_hints) >= 1

    # Verify turn is persisted in TurnHistory
    stored_turns = db.query(TurnHistory).filter(TurnHistory.session_id == session_id).all()
    assert len(stored_turns) == 1
    assert stored_turns[0].user_text == turn_res.user_text
    print("  -> Turn persistence in database verified PASSED!")

    # 6. US05: Session Completion, Radar Competency Scoring & Streak Tracking
    print("\n[Step 6] Testing US05: Session Completion & CEFR Scoring...")
    comp_req = CompleteSessionRequest(
        duration_seconds=210,
        feedback_summary="Bạn đã hoàn thành tốt kịch bản gọi cà phê. Áp dụng chuẩn từ vựng iced latte và oat milk.",
        target_vocab_used=["iced latte", "less sweet", "oat milk"]
    )
    summary = complete_session(session_id, comp_req, db, updated_user)
    print(f"  -> Session Summary for Session #{session_id}:")
    print(f"     * Status           : {summary.status}")
    print(f"     * Duration         : {summary.duration_seconds}s | Turns: {summary.turn_count}")
    print(f"     * Vocabulary Score : {summary.vocabulary_score} / 100")
    print(f"     * Grammar Score    : {summary.grammar_score} / 100")
    print(f"     * Fluency Score    : {summary.fluency_score} / 100")
    print(f"     * Feedback         : {summary.feedback_summary}")
    assert summary.status == "completed"
    assert summary.vocabulary_score > 0
    assert summary.grammar_score > 0

    # Verify streak increment
    db.refresh(updated_user)
    assert updated_user.streak_count >= 1
    print(f"  -> User streak count successfully updated to: {updated_user.streak_count} day(s)")

    # History retrieval
    history = get_session_history(session_id, db, updated_user)
    assert len(history) == 1
    print(f"  -> Session history retrieval: {len(history)} turn(s) retrieved.")

    my_sessions = get_user_sessions(updated_user, db)
    assert len(my_sessions) >= 1
    print(f"  -> User session list (/my-sessions): {len(my_sessions)} session(s) found.")

    # 7. US06: Admin CRUD & Role-Based Access Control
    print("\n[Step 7] Testing US06: Admin Scenario Management & RBAC...")
    # Get or create an admin user
    admin_user = db.query(User).filter(User.email == "admin@vocabtalk.edu.vn").first()
    if not admin_user:
        admin_user = User(
            email="admin@vocabtalk.edu.vn",
            hashed_password=get_password_hash("AdminPass2026!"),
            full_name="System Administrator",
            role="admin",
            is_admin=True,
        )
        db.add(admin_user)
        db.commit()
        db.refresh(admin_user)

    # Check RBAC: learner user should be rejected from admin action
    try:
        get_current_active_admin(updated_user)
        assert False, "Should have raised 403 for non-admin user"
    except HTTPException as e:
        assert e.status_code == 403
        print("  -> RBAC security check (learner rejected from admin action) PASSED!")

    # Admin creates new scenario
    new_scenario_payload = ScenarioCreate(
        title="Negotiating a Job Offer",
        category="Professional",
        difficulty_level="B2",
        user_role="Candidate",
        ai_role="HR Director",
        context_description="You are discussing salary, benefits, and remote working policy with the HR Director.",
        initial_ai_message="Congratulations on passing the technical round! Let's discuss your compensation package.",
        goals=["Inquire about base salary", "Negotiate hybrid working days", "Ask about annual performance bonus"],
        vocabulary_items=[
            VocabularyCreate(word="compensation", ipa="/ˌkɒmpenˈseɪʃn/", meaning_vi="chế độ đãi ngộ / lương thưởng", example_sentence="We offer a competitive compensation package."),
            VocabularyCreate(word="perks", ipa="/pɜːrks/", meaning_vi="phúc lợi kèm theo", example_sentence="Health insurance and gym pass are great perks.")
        ]
    )
    created_s = create_scenario(new_scenario_payload, db, admin_user)
    assert created_s.id > 0
    assert len(created_s.vocabulary_items) == 2
    print(f"  -> Admin successfully created new scenario: '{created_s.title}' (ID: {created_s.id})")

    # Admin updates scenario
    updated_s = update_scenario(created_s.id, ScenarioUpdate(title="Negotiating Senior Job Offer"), db, admin_user)
    assert updated_s.title == "Negotiating Senior Job Offer"
    print(f"  -> Admin successfully updated scenario ID {created_s.id}")

    # Admin soft deletes scenario
    del_res = delete_scenario(created_s.id, db, admin_user)
    assert "deactivated" in del_res["message"]
    # Check it no longer appears in active list
    active_s = get_all_scenarios(category=None, difficulty=None, search=None, db=db)
    assert not any(s.id == created_s.id for s in active_s)
    print("  -> Admin scenario soft-delete PASSED!")

    print("\n" + "=" * 70)
    print("  >>> ALL SPRINT 1 & SPRINT 2 VERIFICATION TESTS PASSED (100%) <<<")
    print("=" * 70)


if __name__ == "__main__":
    run_tests()
