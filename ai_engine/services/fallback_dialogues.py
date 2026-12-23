"""Shared AI error classification and per-scenario fallback dialogues (Sprint 3 - T42, T47, PB20)."""

from typing import Any, Dict, List, Optional, Tuple


# Friendly Vietnamese notifications shown to learners by error category (PB20 / T47)
ERROR_MESSAGES_VI: Dict[str, str] = {
    "rate_limit": (
        "Hệ thống AI tạm thời đạt giới hạn lượt gọi miễn phí (Rate Limit 429). "
        "Đã tự động chuyển sang hội thoại mẫu dự phòng để bạn tiếp tục luyện tập."
    ),
    "timeout": (
        "Kết nối tới máy chủ AI phản hồi quá chậm (Timeout). "
        "Đã tự động chuyển sang hội thoại mẫu dự phòng để không làm gián đoạn buổi học."
    ),
    "network_error": (
        "Không thể kết nối mạng tới dịch vụ AI. Vui lòng kiểm tra kết nối Internet; "
        "hiện hệ thống đang sử dụng hội thoại mẫu dự phòng."
    ),
    "invalid_format": (
        "Phản hồi từ AI không đúng định dạng chuẩn. "
        "Hệ thống đã tự động chuyển sang phản hồi dự phòng an toàn."
    ),
    "unconfigured": (
        "Chưa cấu hình API Key thực tế cho dịch vụ AI. "
        "Đang sử dụng hội thoại mẫu dự phòng."
    ),
    "provider_error": (
        "Dịch vụ AI đang tạm thời gián đoạn. "
        "Hệ thống đã tự động chuyển sang hội thoại mẫu dự phòng."
    ),
    "manual_fallback": (
        "Đang sử dụng chế độ Hội thoại mẫu dự phòng theo lựa chọn của học viên."
    ),
}


def classify_ai_error(exc: Exception, provider: str = "AI") -> Tuple[str, str]:
    """Classify an AI provider exception into a standard Sprint 3 error_type and learner message."""
    exc_name = type(exc).__name__.lower()
    raw = str(exc).lower()
    combined = f"{exc_name} {raw}"

    if any(k in combined for k in ("429", "ratelimit", "rate_limit", "rate limit", "resource_exhausted", "quota", "too many requests")):
        error_type = "rate_limit"
    elif any(k in combined for k in ("timeout", "timed out", "deadline", "readtimeout", "connecttimeout")):
        error_type = "timeout"
    elif any(k in combined for k in ("apiconnectionerror", "connecterror", "connectionerror", "connection", "gaierror", "network", "name resolution", "offline", "dns", "unreachable")):
        error_type = "network_error"
    elif any(k in combined for k in ("json", "validationerror", "malformed", "schema", "invalid format")):
        error_type = "invalid_format"
    else:
        error_type = "provider_error"

    base_msg = ERROR_MESSAGES_VI[error_type]
    return error_type, f"[{provider}] {base_msg}"


# Curated multi-turn fallback dialogues per scenario theme (PB20 / T48)
_SCENARIO_FALLBACK_SCRIPTS: Dict[str, List[Dict[str, Any]]] = {
    "coffee": [
        {
            "ai_reply": "Certainly! Would you like that hot or iced, and what size would you prefer? (Chắc chắn rồi! Bạn muốn uống nóng hay đá, và chọn cỡ nào ạ?)",
            "better_phrasing": "Could I get a medium iced latte, please? (Mình cho tôi một ly latte đá cỡ vừa nhé?)",
            "suggested_hints": [
                "I'd like it iced, medium size please.",
                "Hot with less sweet, thank you.",
                "Do you have oat milk?",
            ],
        },
        {
            "ai_reply": "Got it! Would you like any customization like less sweet or oat milk? (Đã rõ! Bạn có muốn tùy chỉnh ít ngọt hoặc đổi sang sữa yến mạch không?)",
            "better_phrasing": "Could you make it less sweet with oat milk, please?",
            "suggested_hints": [
                "Less sweet with oat milk, please.",
                "Can I get this takeaway?",
                "How much is that in total?",
            ],
        },
        {
            "ai_reply": "Your iced latte is ready! That will be $4.50. Would you like a receipt? (Ly latte đá của bạn xong rồi! Tổng cộng 4.50 đô. Bạn có cần hóa đơn không?)",
            "better_phrasing": "Yes, can I have the receipt, please? (Vâng, cho tôi xin hóa đơn nhé?)",
            "suggested_hints": [
                "Yes, please give me a receipt.",
                "Can I pay by card?",
                "Thank you, have a nice day!",
            ],
        },
    ],
    "interview": [
        {
            "ai_reply": "Thank you for the introduction! Could you tell me about a challenging software project you built? (Cảm ơn phần giới thiệu của bạn! Bạn hãy chia sẻ về một dự án phần mềm thử thách nhất nhé?)",
            "better_phrasing": "I built a FastAPI backend service with automated tests during my third year.",
            "suggested_hints": [
                "I built a web app using Python FastAPI and React.",
                "The hardest challenge was handling API latency.",
                "My main role was backend API design.",
            ],
        },
        {
            "ai_reply": "Impressive teamwork! How do you usually handle tight project deadlines or bugs? (Tinh thần làm việc nhóm rất tốt! Bạn thường xử lý hạn chót gấp hoặc lỗi hệ thống thế nào?)",
            "better_phrasing": "I break tasks into smaller milestones and prioritize effective debugging.",
            "suggested_hints": [
                "I prioritize critical bugs first and communicate early.",
                "Teamwork and daily standups kept us on schedule.",
                "What does the engineering culture look like here?",
            ],
        },
    ],
    "airport": [
        {
            "ai_reply": "Thank you! How many checked bags and carry-on items do you have today? (Cảm ơn bạn! Hôm nay bạn có bao nhiêu hành lý ký gửi và hành lý xách tay?)",
            "better_phrasing": "I have one checked baggage and one carry-on backpack.",
            "suggested_hints": [
                "I have one checked bag and one backpack.",
                "Could I get an aisle seat, please?",
                "Which departure gate is my flight?",
            ],
        },
        {
            "ai_reply": "All set! Here is your boarding pass. Boarding starts at Gate B12 at 3:15 PM. (Xong rồi ạ! Đây là thẻ lên máy bay của bạn. Cửa khởi hành B12 mở lúc 3:15 chiều.)",
            "better_phrasing": "Thank you! Do I need to collect my luggage during the layover?",
            "suggested_hints": [
                "Thank you, what time does boarding start?",
                "Is Gate B12 far from security?",
                "Have a great shift, thank you!",
            ],
        },
    ],
    "scrum": [
        {
            "ai_reply": "Great progress yesterday! What are your main priorities for today's sprint? (Hôm qua tiến độ rất tốt! Hôm nay bạn ưu tiên làm phần nào trong sprint?)",
            "better_phrasing": "Today I will finish integration testing and submit a pull request.",
            "suggested_hints": [
                "Today I am working on API integration tests.",
                "I already submitted a pull request for review.",
                "My main blocker is waiting for third-party API limits.",
            ],
        },
        {
            "ai_reply": "Thanks for flagging that blocker early. Let's sync right after standup to resolve it! (Cảm ơn bạn đã báo sớm điểm nghẽn này. Mình sẽ trao đổi thêm ngay sau buổi họp nhé!)",
            "better_phrasing": "Sounds good! Let's review the fallback strategy after this call.",
            "suggested_hints": [
                "Sounds good, thank you!",
                "We plan to deploy to staging this afternoon.",
                "I will share the latency metrics in chat.",
            ],
        },
    ],
    "shopping": [
        {
            "ai_reply": "Of course! What size and color are you looking for? The fitting room is right over there. (Dĩ nhiên rồi! Bạn đang tìm kích cỡ và màu gì ạ? Phòng thử đồ ở ngay đằng kia.)",
            "better_phrasing": "Do you have this jacket in medium size and black color?",
            "suggested_hints": [
                "Do you have this in medium size?",
                "Where is the fitting room?",
                "Is there any discount today?",
            ],
        },
        {
            "ai_reply": "It looks great on you! It's 20% off today. Would you like to pay by cash or card? (Chiếc áo rất hợp với bạn! Hôm nay đang giảm 20%. Bạn muốn thanh toán tiền mặt hay thẻ?)",
            "better_phrasing": "I'll take it! Can I pay by credit card, please?",
            "suggested_hints": [
                "I'll take this one, can I pay by card?",
                "Could you check if you have a smaller size?",
                "Thank you for your help!",
            ],
        },
    ],
}


def _resolve_script_key(scenario_id: Optional[int], scenario_title: Optional[str]) -> Optional[str]:
    title_lower = (scenario_title or "").lower()
    if "coffee" in title_lower or scenario_id == 1:
        return "coffee"
    if "interview" in title_lower or "internship" in title_lower or scenario_id == 2:
        return "interview"
    if "airport" in title_lower or "flight" in title_lower or scenario_id == 3:
        return "airport"
    if "scrum" in title_lower or "standup" in title_lower or scenario_id == 4:
        return "scrum"
    if "shop" in title_lower or "cloth" in title_lower or scenario_id == 5:
        return "shopping"
    return None


def get_fallback_stt_phrase(scenario_id: Optional[int], scenario_title: Optional[str], turn_index: int) -> str:
    """Provide a contextual fallback learner transcript when Groq STT fails transiently."""
    key = _resolve_script_key(scenario_id, scenario_title)
    if key and key in _SCENARIO_FALLBACK_SCRIPTS:
        script = _SCENARIO_FALLBACK_SCRIPTS[key]
        turn_data = script[max(0, turn_index - 1) % len(script)]
        hints = turn_data.get("suggested_hints") or []
        if hints:
            return str(hints[0])
    return "Hello, could we practice this scenario together? (Hội thoại mẫu dự phòng khi STT gián đoạn)"


def get_fallback_turn(
    user_text: str,
    scenario_id: Optional[int] = None,
    scenario_title: Optional[str] = None,
    ai_role: str = "Conversation Partner",
    turn_index: int = 1,
    goals: Optional[List[str]] = None,
    error_type: str = "provider_error",
    user_message: Optional[str] = None,
    error_detail: Optional[str] = None,
) -> Dict[str, Any]:
    """Return a structured scenario-aware fallback response matching ChatTurnResponse."""
    key = _resolve_script_key(scenario_id, scenario_title)
    safe_turn_idx = max(0, (turn_index or 1) - 1)

    if key and key in _SCENARIO_FALLBACK_SCRIPTS:
        script = _SCENARIO_FALLBACK_SCRIPTS[key]
        chosen = script[min(safe_turn_idx, len(script) - 1)]
        ai_reply = chosen["ai_reply"]
        better_phrasing = (
            f"Input: '{user_text}' -> Gợi ý: '{chosen['better_phrasing']}' "
            "(Giải thích: Mẫu câu lịch sự, tự nhiên theo đúng ngữ cảnh giao tiếp)"
        )
        hints = list(chosen["suggested_hints"])
    else:
        next_goal = goals[0] if goals else "tiếp tục đoạn hội thoại"
        ai_reply = (
            f"That sounds interesting! As your {ai_role}, could you share a bit more detail? "
            f"(Nghe rất thú vị! Để tiếp tục mục tiêu '{next_goal}', bạn có thể nói rõ hơn chút không?)"
        )
        better_phrasing = None
        hints = [
            "Yes, let me explain a bit more.",
            "Could you repeat that question, please?",
            "What would you recommend?",
        ]

    resolved_user_msg = user_message or ERROR_MESSAGES_VI.get(error_type, ERROR_MESSAGES_VI["provider_error"])

    return {
        "ai_reply": ai_reply,
        "better_phrasing": better_phrasing,
        "suggested_hints": hints,
        "goals_achieved": [],
        "is_mock": True,
        "is_fallback": True,
        "model_used": "scripted-fallback",
        "error_type": error_type,
        "user_message": resolved_user_msg,
        "error": error_detail,
    }

