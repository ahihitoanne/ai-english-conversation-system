from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_
from app.core.database import get_db
from app.models.scenario import Scenario, Vocabulary
from app.schemas.scenario import (
    ScenarioSchema,
    ScenarioCreate,
    ScenarioUpdate,
    VocabularySchema,
)
from app.api.deps import get_current_active_admin

router = APIRouter()


@router.get("", response_model=List[ScenarioSchema])
def get_all_scenarios(
    category: Optional[str] = Query(None, description="Filter by category: Daily Life, Professional, Travel"),
    difficulty: Optional[str] = Query(None, description="Filter by CEFR difficulty: A1, A2, B1, B2, C1"),
    search: Optional[str] = Query(None, description="Search keyword in title or context"),
    db: Session = Depends(get_db),
):
    """
    US02 - Browse and filter scenarios by category, CEFR difficulty level, and search keyword.
    """
    query = db.query(Scenario).filter(Scenario.is_active == True)

    if category:
        query = query.filter(Scenario.category.ilike(f"%{category.strip()}%"))
    if difficulty:
        query = query.filter(Scenario.difficulty_level == difficulty.upper().strip())
    if search:
        kw = f"%{search.strip()}%"
        query = query.filter(or_(Scenario.title.ilike(kw), Scenario.context_description.ilike(kw)))

    return query.order_by(Scenario.id.asc()).all()


@router.get("/{scenario_id}", response_model=ScenarioSchema)
def get_scenario_by_id(scenario_id: int, db: Session = Depends(get_db)):
    """
    US02 / US03 - Retrieve complete scenario details including 6 goals and target vocabulary.
    """
    scenario = (
        db.query(Scenario)
        .filter(Scenario.id == scenario_id, Scenario.is_active == True)
        .first()
    )
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    return scenario


@router.get("/{scenario_id}/vocabularies", response_model=List[VocabularySchema])
def get_scenario_vocabularies(scenario_id: int, db: Session = Depends(get_db)):
    """
    US03 - Pre-session Vocabulary Warm-up. Fetch target vocabularies with IPA and meanings.
    """
    scenario = (
        db.query(Scenario)
        .filter(Scenario.id == scenario_id, Scenario.is_active == True)
        .first()
    )
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    return scenario.vocabulary_items


@router.post("", response_model=ScenarioSchema, status_code=status.HTTP_201_CREATED)
def create_scenario(
    payload: ScenarioCreate,
    db: Session = Depends(get_db),
    admin_user = Depends(get_current_active_admin),
):
    """
    US06 (Admin) - Create a new scenario with target vocabulary items.
    """
    scenario = Scenario(
        title=payload.title,
        category=payload.category,
        difficulty_level=payload.difficulty_level.upper(),
        user_role=payload.user_role,
        ai_role=payload.ai_role,
        context_description=payload.context_description,
        initial_ai_message=payload.initial_ai_message,
        goals=payload.goals,
        system_prompt=payload.system_prompt,
        is_active=True,
    )
    db.add(scenario)
    db.flush()

    for item in payload.vocabulary_items:
        vocab = Vocabulary(
            scenario_id=scenario.id,
            word=item.word,
            ipa=item.ipa,
            meaning_vi=item.meaning_vi,
            example_sentence=item.example_sentence,
        )
        db.add(vocab)

    db.commit()
    db.refresh(scenario)
    return scenario


@router.put("/{scenario_id}", response_model=ScenarioSchema)
def update_scenario(
    scenario_id: int,
    payload: ScenarioUpdate,
    db: Session = Depends(get_db),
    admin_user = Depends(get_current_active_admin),
):
    """
    US06 (Admin) - Update existing scenario metadata.
    """
    scenario = db.query(Scenario).filter(Scenario.id == scenario_id).first()
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")

    update_dict = payload.model_dump(exclude_unset=True)
    for field, val in update_dict.items():
        if val is not None:
            setattr(scenario, field, val)

    db.commit()
    db.refresh(scenario)
    return scenario


@router.delete("/{scenario_id}", status_code=status.HTTP_200_OK)
def delete_scenario(
    scenario_id: int,
    db: Session = Depends(get_db),
    admin_user = Depends(get_current_active_admin),
):
    """
    US06 (Admin) - Soft delete a scenario by deactivating it.
    """
    scenario = db.query(Scenario).filter(Scenario.id == scenario_id).first()
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")

    scenario.is_active = False
    db.commit()
    return {"message": f"Scenario {scenario_id} deactivated successfully"}


def seed_default_scenarios(db: Session):
    """Seed comprehensive default Scenarios defined in SRS and Project Backlog if DB is empty."""
    if db.query(Scenario).first():
        return

    # Scenario 1: Ordering at a Coffee Shop (Daily Life - A2)
    s1 = Scenario(
        title="Ordering at a Coffee Shop",
        category="Daily Life",
        difficulty_level="A2",
        user_role="Customer",
        ai_role="Barista",
        context_description="You are ordering your favorite coffee drink, customizing sugar and size, and paying at the counter.",
        initial_ai_message="Hi there! Welcome to Green Bean Coffee. What can I get started for you today?",
        goals=[
            "Greet the barista and order a drink",
            "Specify size and temperature (iced or hot)",
            "Request customization (less sweet / oat milk)",
            "Ask for the price and ask for a receipt"
        ],
        is_active=True
    )
    db.add(s1)
    db.flush()

    vocab_s1 = [
        Vocabulary(scenario_id=s1.id, word="takeaway", ipa="/ˈteɪkəweɪ/", meaning_vi="mang đi", example_sentence="Can I get this takeaway, please?"),
        Vocabulary(scenario_id=s1.id, word="iced latte", ipa="/aɪst ˈlɑːteɪ/", meaning_vi="latte đá", example_sentence="I'd like a medium iced latte."),
        Vocabulary(scenario_id=s1.id, word="less sweet", ipa="/lɛs swiːt/", meaning_vi="ít ngọt", example_sentence="Could you make it less sweet?"),
        Vocabulary(scenario_id=s1.id, word="receipt", ipa="/rɪˈsiːt/", meaning_vi="hóa đơn", example_sentence="Can I have the receipt, please?"),
        Vocabulary(scenario_id=s1.id, word="decaf", ipa="/ˈdiːkæf/", meaning_vi="cà phê không caffein", example_sentence="Do you offer decaf espresso?"),
        Vocabulary(scenario_id=s1.id, word="oat milk", ipa="/oʊt mɪlk/", meaning_vi="sữa yến mạch", example_sentence="I prefer oat milk over dairy milk.")
    ]
    db.add_all(vocab_s1)

    # Scenario 2: IT Internship Interview (Professional - B2)
    s2 = Scenario(
        title="IT Internship Interview",
        category="Professional",
        difficulty_level="B2",
        user_role="Intern Candidate (3rd-year CS student)",
        ai_role="Technical Lead Interviewer",
        context_description="You are interviewing for a Software Engineering Internship at a fast-growing tech startup.",
        initial_ai_message="Welcome! Thanks for taking the time to meet with us today. Could you briefly introduce yourself and your technical background?",
        goals=[
            "Introduce yourself and your programming stack",
            "Discuss a challenging project you built",
            "Explain how you handle team conflict and tight deadlines",
            "Ask an insightful question about team engineering culture"
        ],
        is_active=True
    )
    db.add(s2)
    db.flush()

    vocab_s2 = [
        Vocabulary(scenario_id=s2.id, word="internship", ipa="/ˈɪntɜːrnʃɪp/", meaning_vi="kỳ thực tập", example_sentence="I am applying for the backend engineering internship position."),
        Vocabulary(scenario_id=s2.id, word="teamwork", ipa="/ˈtiːmwɜːrk/", meaning_vi="làm việc nhóm", example_sentence="Teamwork was essential for delivering our software project on time."),
        Vocabulary(scenario_id=s2.id, word="problem-solving", ipa="/ˈprɒbləm ˌsɒlvɪŋ/", meaning_vi="giải quyết vấn đề", example_sentence="I enjoy hands-on problem-solving in distributed backend systems."),
        Vocabulary(scenario_id=s2.id, word="deadline", ipa="/ˈdedlaɪn/", meaning_vi="hạn chót", example_sentence="We managed to meet the tight project deadline successfully."),
        Vocabulary(scenario_id=s2.id, word="scalable", ipa="/ˈskeɪləbl/", meaning_vi="có khả năng mở rộng", example_sentence="We designed a scalable REST API using FastAPI and PostgreSQL."),
        Vocabulary(scenario_id=s2.id, word="debugging", ipa="/diːˈbʌɡɪŋ/", meaning_vi="sửa lỗi mã nguồn", example_sentence="Effective debugging skills helped isolate the database latency issue.")
    ]
    db.add_all(vocab_s2)

    # Scenario 3: Checking in at an International Airport (Travel - B1)
    s3 = Scenario(
        title="Airport Flight Check-in",
        category="Travel",
        difficulty_level="B1",
        user_role="International Traveler",
        ai_role="Airline Check-in Agent",
        context_description="You are checking in at the airline counter for your flight to Tokyo with carry-on and checked luggage.",
        initial_ai_message="Good afternoon! Welcome to SkyWings Airlines. May I have your passport and booking reference, please?",
        goals=[
            "Provide passport and flight destination",
            "State baggage count (checked bag and carry-on)",
            "Request a preferred seat (window or aisle)",
            "Ask for the boarding gate number and departure time"
        ],
        is_active=True
    )
    db.add(s3)
    db.flush()

    vocab_s3 = [
        Vocabulary(scenario_id=s3.id, word="boarding pass", ipa="/ˈbɔːrdɪŋ pæs/", meaning_vi="thẻ lên máy bay", example_sentence="Here is your boarding pass for flight SQ21."),
        Vocabulary(scenario_id=s3.id, word="checked baggage", ipa="/tʃɛkt ˈbæɡɪdʒ/", meaning_vi="hành lý ký gửi", example_sentence="I have one checked baggage and one backpack."),
        Vocabulary(scenario_id=s3.id, word="aisle seat", ipa="/aɪl siːt/", meaning_vi="ghế cạnh lối đi", example_sentence="Could I get an aisle seat near the front?"),
        Vocabulary(scenario_id=s3.id, word="departure gate", ipa="/dɪˈpɑːrtʃər ɡeɪt/", meaning_vi="cửa khởi hành", example_sentence="What is the departure gate for this flight?"),
        Vocabulary(scenario_id=s3.id, word="layover", ipa="/ˈleɪoʊvər/", meaning_vi="thời gian quá cảnh", example_sentence="Do I need to collect my bags during the layover in Singapore?"),
        Vocabulary(scenario_id=s3.id, word="carry-on", ipa="/ˈkæri ɒn/", meaning_vi="hành lý xách tay", example_sentence="Does this backpack fit the carry-on size limits?")
    ]
    db.add_all(vocab_s3)

    # Scenario 4: Daily Scrum Standup (Professional - B1)
    s4 = Scenario(
        title="Software Daily Scrum Meeting",
        category="Professional",
        difficulty_level="B1",
        user_role="Backend Developer",
        ai_role="Scrum Master",
        context_description="You are reporting your 3 daily standup points: yesterday's achievements, today's plan, and existing blockers.",
        initial_ai_message="Good morning team! Let's start our daily standup. What did you accomplish yesterday, and what are you working on today?",
        goals=[
            "Share tasks completed yesterday (API development)",
            "State goals for today (integration testing & review)",
            "Raise a blocker regarding 3rd party API rate limits"
        ],
        is_active=True
    )
    db.add(s4)
    db.flush()

    vocab_s4 = [
        Vocabulary(scenario_id=s4.id, word="blocker", ipa="/ˈblɒkər/", meaning_vi="trở ngại / điểm nghẽn", example_sentence="My main blocker is waiting for the third-party API key approval."),
        Vocabulary(scenario_id=s4.id, word="pull request", ipa="/pʊl rɪˈkwest/", meaning_vi="yêu cầu hợp nhất code", example_sentence="I submitted a pull request for the authentication module."),
        Vocabulary(scenario_id=s4.id, word="integration", ipa="/ˌɪntɪˈɡreɪʃn/", meaning_vi="tích hợp hệ thống", example_sentence="Today I am focusing on STT and LLM integration testing."),
        Vocabulary(scenario_id=s4.id, word="deploy", ipa="/dɪˈplɔɪ/", meaning_vi="triển khai phần mềm", example_sentence="We plan to deploy the demo backend to staging this afternoon.")
    ]
    db.add_all(vocab_s4)

    # Scenario 5: Shopping for Clothes (Daily Life - A1)
    s5 = Scenario(
        title="Shopping at a Clothing Store",
        category="Daily Life",
        difficulty_level="A1",
        user_role="Shopper",
        ai_role="Sales Assistant",
        context_description="You are browsing clothes, trying on a jacket, and asking for a different size or color.",
        initial_ai_message="Hello! Can I help you find anything today, or are you just browsing?",
        goals=[
            "Ask for a jacket in a specific size or color",
            "Ask where the fitting room is",
            "Inquire about discounts or payment methods"
        ],
        is_active=True
    )
    db.add(s5)
    db.flush()

    vocab_s5 = [
        Vocabulary(scenario_id=s5.id, word="fitting room", ipa="/ˈfɪtɪŋ ruːm/", meaning_vi="phòng thử đồ", example_sentence="Excuse me, where is the fitting room?"),
        Vocabulary(scenario_id=s5.id, word="size", ipa="/saɪz/", meaning_vi="kích cỡ", example_sentence="Do you have this jacket in medium size?"),
        Vocabulary(scenario_id=s5.id, word="discount", ipa="/ˈdɪskaʊnt/", meaning_vi="giảm giá", example_sentence="Is there any student discount available?"),
        Vocabulary(scenario_id=s5.id, word="cash or card", ipa="/kæʃ ɔːr kɑːrd/", meaning_vi="tiền mặt hay thẻ", example_sentence="Do you accept credit card or only cash?")
    ]
    db.add_all(vocab_s5)

    db.commit()
    print("[Database] Seeded 5 comprehensive default scenarios successfully!")
