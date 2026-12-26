"""
Structured Vocabulary Taxonomy & Classification for VocabTalk.

Organizes the 60 active scenarios / 14 topics / 296+ vocabulary entries into:
  - 5 Macro Domain Groups (nhóm chủ đề lớn)
  - 14 Topics (chủ đề chính) with complete Vietnamese metadata & descriptions
  - 60 Scenario-mapped Subtopics (chủ đề con chi tiết)
  - Part of Speech (pos): n, v, adj, adv, phrase, abbr
  - Word Kind (word_kind): word, phrase, expression

Safe & idempotent: never deletes records, never modifies scenario IDs,
and never overwrites non-empty admin descriptions.
"""
from __future__ import annotations

import re
from typing import Dict, Optional, Tuple

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.scenario import Scenario, Topic, Vocabulary

POS_LABELS_VI: Dict[str, str] = {
    "n": "Danh từ",
    "v": "Động từ",
    "adj": "Tính từ",
    "adv": "Trạng từ",
    "prep": "Giới từ",
    "conj": "Liên từ",
    "pron": "Đại từ",
    "det": "Từ hạn định",
    "interj": "Thán từ",
    "phrase": "Cụm từ",
    "idiom": "Thành ngữ",
    "expression": "Mẫu câu",
    "abbr": "Từ viết tắt",
}

WORD_KIND_LABELS_VI: Dict[str, str] = {
    "word": "Từ đơn",
    "phrase": "Cụm từ",
    "phrasal_verb": "Cụm động từ",
    "idiom": "Thành ngữ",
    "expression": "Mẫu câu giao tiếp",
}

PACK_META: Dict[str, Dict[str, str]] = {
    "lesson": {
        "name_vi": "60 bài luyện nói",
        "description": "Từ vựng mục tiêu gắn trực tiếp với 60 kịch bản hội thoại AI.",
        "color": "#0f766e",
        "bg": "#dff6f0",
    },
    "ngsl": {
        "name_vi": "NGSL Cốt lõi",
        "description": "Bộ từ thông dụng nhất bao phủ >90% văn bản tiếng Anh thường nhật.",
        "color": "#1d4ed8",
        "bg": "#e5efff",
    },
    "spoken": {
        "name_vi": "Văn nói (Spoken)",
        "description": "Từ vựng tần suất cao nhất trong hội thoại tiếng Anh nói hằng ngày.",
        "color": "#0369a1",
        "bg": "#e0f2fe",
    },
    "toeic": {
        "name_vi": "TOEIC (TSL)",
        "description": "Bộ từ chuyên luyện thi TOEIC & giao tiếp môi trường doanh nghiệp.",
        "color": "#b45309",
        "bg": "#ffefc9",
    },
    "business": {
        "name_vi": "Kinh doanh (BSL)",
        "description": "Từ vựng tài chính, hợp đồng, quản trị và thương lượng công sở.",
        "color": "#9a3412",
        "bg": "#ffedd5",
    },
    "academic": {
        "name_vi": "Học thuật (NAWL)",
        "description": "Từ vựng nghiên cứu, đại học, luận văn và IELTS Academic.",
        "color": "#6d28d9",
        "bg": "#ede9fe",
    },
    "idioms_phrasal": {
        "name_vi": "Thành ngữ & Cụm động từ",
        "description": "Phrasal verbs và idioms phổ biến giúp nói tự nhiên như người bản xứ.",
        "color": "#be185d",
        "bg": "#fce7f3",
    },
    "cefr": {
        "name_vi": "Chuẩn CEFR A1–C2",
        "description": "Từ vựng phân bậc chuẩn CEFR-J (A1–B2) và Octanove (C1–C2).",
        "color": "#15803d",
        "bg": "#dcfce7",
    },
}

DOMAIN_GROUPS: Dict[str, Dict[str, str]] = {
    "everyday": {
        "name_vi": "Đời sống & Giao tiếp",
        "description": "Từ vựng sinh hoạt hằng ngày, gia đình, ăn uống, nhà ở và sở thích.",
        "icon": "home",
        "accent": "#0f766e",
        "bg": "#e4f5f1",
    },
    "mobility": {
        "name_vi": "Du lịch & Di chuyển",
        "description": "Từ vựng hỏi đường, khách sạn, sân bay, phương tiện công cộng và hải quan.",
        "icon": "plane",
        "accent": "#1d4ed8",
        "bg": "#e5efff",
    },
    "commerce": {
        "name_vi": "Mua sắm & Tài chính",
        "description": "Từ vựng mua sắm, chợ, siêu thị, đổi trả bảo hành và giao dịch ngân hàng.",
        "icon": "shopping-bag",
        "accent": "#b45309",
        "bg": "#ffefc9",
    },
    "career_tech": {
        "name_vi": "Học tập, Công việc & Công nghệ",
        "description": "Từ vựng đại học, nghiên cứu, phỏng vấn, hợp đồng, Scrum và dữ liệu.",
        "icon": "briefcase",
        "accent": "#6d28d9",
        "bg": "#ede9fe",
    },
    "wellbeing": {
        "name_vi": "Sức khỏe & Môi trường",
        "description": "Từ vựng nhà thuốc, khám bệnh, lối sống lành mạnh và phát triển bền vững.",
        "icon": "heart-pulse",
        "accent": "#15803d",
        "bg": "#dcfce7",
    },
    "core_general": {
        "name_vi": "Cốt lõi & Thành ngữ",
        "description": "Từ vựng nền tảng đa ngữ cảnh, cụm động từ (phrasal verbs) và thành ngữ thông dụng.",
        "icon": "sparkles",
        "accent": "#be185d",
        "bg": "#fce7f3",
    },
}

TOPIC_META: Dict[str, Dict[str, str]] = {
    "Daily Life": {
        "group": "everyday",
        "name_vi": "Đời sống hằng ngày",
        "description": "Giao tiếp đời sống thường nhật: kế hoạch cuối tuần, chia việc nhà và ứng xử với hàng xóm.",
        "icon": "sun",
    },
    "Social": {
        "group": "everyday",
        "name_vi": "Giao tiếp & Gia đình",
        "description": "Nói chuyện về gia đình, lời mời dự tiệc, xin lỗi lịch sự và hòa giải bất đồng.",
        "icon": "users",
    },
    "Food": {
        "group": "everyday",
        "name_vi": "Ăn uống",
        "description": "Gọi món ăn nhanh, cà phê, tiệm bánh, đặt bàn nhà hàng và hợp đồng dịch vụ tiệc.",
        "icon": "utensils",
    },
    "Housing": {
        "group": "everyday",
        "name_vi": "Nhà ở",
        "description": "Giới thiệu không gian sống, thuê phòng trọ gần trường và thương lượng gia hạn hợp đồng.",
        "icon": "home",
    },
    "Hobbies": {
        "group": "everyday",
        "name_vi": "Sở thích & Giải trí",
        "description": "Thể thao, tham gia câu lạc bộ nhiếp ảnh và tổ chức sự kiện chiếu phim cộng đồng.",
        "icon": "camera",
    },
    "Travel": {
        "group": "mobility",
        "name_vi": "Du lịch quốc tế",
        "description": "Hỏi đường, nhận phòng khách sạn, làm thủ tục sân bay, xử lý trễ chuyến và logistics.",
        "icon": "plane",
    },
    "Transport": {
        "group": "mobility",
        "name_vi": "Giao thông",
        "description": "Đi xe buýt, đặt vé tàu hỏa, tìm đồ thất lạc trên taxi và quy hoạch đô thị.",
        "icon": "bus",
    },
    "Shopping": {
        "group": "commerce",
        "name_vi": "Mua sắm & Tiêu dùng",
        "description": "Mua quần áo, trái cây, siêu thị, đổi trả bảo hành và thời trang bền vững.",
        "icon": "shopping-bag",
    },
    "Banking": {
        "group": "commerce",
        "name_vi": "Tài chính & Ngân hàng",
        "description": "Mở tài khoản sinh viên, báo mất thẻ, kiểm tra giao dịch và phản biện đề xuất vay vốn.",
        "icon": "landmark",
    },
    "Academic": {
        "group": "career_tech",
        "name_vi": "Học tập & Đại học",
        "description": "Làm quen bạn mới, mượn sách thư viện, bài tập nhóm, khóa luận và đạo đức AI.",
        "icon": "graduation-cap",
    },
    "Professional": {
        "group": "career_tech",
        "name_vi": "Công việc & Sự nghiệp",
        "description": "Ngày đầu đi làm, đổi ca, phỏng vấn IT, thương lượng lương, hợp đồng và gọi vốn startup.",
        "icon": "briefcase",
    },
    "Technology": {
        "group": "career_tech",
        "name_vi": "Công nghệ & Dữ liệu",
        "description": "Kết nối Wi-Fi, họp Scrum, báo cáo lỗi production, bảng dữ liệu và xử lý sự cố lớn.",
        "icon": "cpu",
    },
    "Healthcare": {
        "group": "wellbeing",
        "name_vi": "Y tế & Sức khỏe",
        "description": "Mua thuốc cảm, mô tả triệu chứng, trao đổi xét nghiệm và bảo mật dữ liệu y tế.",
        "icon": "heart-pulse",
    },
    "Environment": {
        "group": "wellbeing",
        "name_vi": "Môi trường & Bền vững",
        "description": "Dọn rác khuôn viên, giảm rác thải nhựa và tranh luận phát triển bền vững ven biển.",
        "icon": "leaf",
    },
    "Science & Humanities": {
        "group": "career_tech",
        "name_vi": "Khoa học & Xã hội",
        "description": "Khoa học tự nhiên, lịch sử, địa lý, pháp luật, tâm lý học và văn hóa nghệ thuật.",
        "icon": "flask",
    },
    "Phrasal Verbs & Idioms": {
        "group": "core_general",
        "name_vi": "Cụm động từ & Thành ngữ",
        "description": "Phrasal verbs và thành ngữ thông dụng giúp diễn đạt tự nhiên trong giao tiếp.",
        "icon": "sparkles",
    },
    "Core & General": {
        "group": "core_general",
        "name_vi": "Từ vựng cốt lõi",
        "description": "Từ vựng giao tiếp đa ngữ cảnh, động từ, tính từ và từ nối nền tảng A1–C2.",
        "icon": "layers",
    },
}

# Maps scenario title -> (subtopic_slug, subtopic_vi)
SCENARIO_SUBTOPICS: Dict[str, Tuple[str, str]] = {
    # Academic
    "Introducing Yourself to a New Classmate": ("campus_intro", "Làm quen & nhập học"),
    "Asking a Librarian for a Book": ("library_books", "Thư viện & sách"),
    "Discussing a Group Project Assignment": ("group_projects", "Bài tập nhóm & thuyết trình"),
    "Explaining Your Thesis Proposal to an Advisor": ("thesis_research", "Khóa luận & nghiên cứu"),
    "Debating AI Ethics in University Education": ("ai_education_ethics", "Đạo đức AI giáo dục"),
    # Banking
    "Opening a Student Account": ("student_banking", "Tài khoản sinh viên"),
    "Reporting a Lost Bank Card": ("card_security", "Bảo mật thẻ & giao dịch"),
    "Challenging a Loan Proposal": ("loans_credit", "Vay vốn & tín dụng"),
    # Daily Life
    "Making a Weekend Plan with a Friend": ("social_plans", "Kế hoạch cuối tuần"),
    "Sharing Chores with a Roommate": ("household_chores", "Việc nhà & sinh hoạt"),
    "Resolving a Noise Complaint": ("neighbor_relations", "Ứng xử hàng xóm"),
    # Environment
    "Organizing a Campus Cleanup": ("campus_cleanup", "Dọn rác & tái chế"),
    "Reducing Plastic at a Campus Cafe": ("plastic_reduction", "Giảm rác thải nhựa"),
    "Mediating a Coastal Development Debate": ("coastal_sustainability", "Phát triển bền vững"),
    # Food
    "Ordering Fast Food": ("fast_food", "Đồ ăn nhanh"),
    "Booking a Simple Restaurant Table": ("restaurant_dining", "Nhà hàng & đặt bàn"),
    "Buying Breakfast at a Bakery": ("bakery_breakfast", "Tiệm bánh & bữa sáng"),
    "Ordering at a Coffee Shop": ("coffee_drinks", "Quán cà phê & đồ uống"),
    "Correcting a Restaurant Order": ("restaurant_service", "Xử lý gọi nhầm món"),
    "Negotiating a Catering Contract": ("catering_contracts", "Hợp đồng dịch vụ tiệc"),
    # Healthcare
    "Visiting a Pharmacy for Cold Medicine": ("pharmacy", "Hiệu thuốc & liều dùng"),
    "Describing Symptoms to a Doctor": ("doctor_visit", "Khám bệnh & triệu chứng"),
    "Discussing Medical Test Results and Lifestyle": ("lab_lifestyle", "Xét nghiệm & lối sống"),
    "Evaluating Healthcare Privacy Policy Changes": ("health_privacy", "Bảo mật dữ liệu y tế"),
    # Hobbies
    "Choosing a Sport Together": ("sports_activities", "Thể thao & vận động"),
    "Joining a Photography Club": ("clubs_creative", "Câu lạc bộ & nhiếp ảnh"),
    "Planning a Community Film Festival": ("community_events", "Sự kiện & liên hoan phim"),
    # Housing
    "Showing a Friend Around Your Home": ("home_rooms", "Không gian trong nhà"),
    "Looking for a Room Near Campus": ("renting_room", "Thuê phòng trọ"),
    "Negotiating a Lease Renewal": ("lease_negotiation", "Hợp đồng thuê nhà"),
    # Professional
    "Your First Morning at Work": ("first_day_work", "Ngày đầu đi làm"),
    "Swapping a Weekend Shift": ("shift_scheduling", "Lịch trực & đổi ca"),
    "IT Internship Interview": ("interviews", "Phỏng vấn thực tập IT"),
    "Negotiating a Job Offer and Salary": ("salary_offer", "Thương lượng lương & phúc lợi"),
    "Negotiating a Software Vendor Contract": ("vendor_contracts", "Hợp đồng & SLA"),
    "Pitching an AI Startup to Investors": ("startup_pitch", "Gọi vốn & khởi nghiệp"),
    # Shopping
    "Shopping at a Clothing Store": ("clothing_store", "Quần áo & thử đồ"),
    "Buying Fresh Fruit at a Market": ("market_produce", "Chợ & thực phẩm tươi"),
    "Buying Groceries at a Supermarket": ("supermarket", "Siêu thị & bảo quản"),
    "Returning a Defective Product": ("returns_warranty", "Đổi trả sản phẩm"),
    "Disputing a Warranty Exclusion": ("warranty_dispute", "Tranh luận bảo hành"),
    "Examining Sustainable Fashion Claims": ("sustainable_retail", "Thời trang bền vững"),
    # TOEIC Certification scenarios (12 ETS-aligned)
    "TOEIC Part 3: Scheduling a Client Meeting": ("office_workplace", "Đặt lịch họp khách hàng"),
    "TOEIC Part 3: Resolving an Invoice Discrepancy": ("finance_accounting", "Xử lý sai lệch hóa đơn"),
    "TOEIC Part 3: Booking a Hotel Conference Room": ("travel_hotels", "Đặt phòng hội nghị"),
    "TOEIC Part 3: Checking a Delayed Shipment": ("transport_logistics", "Kiểm tra lô hàng trễ"),
    "TOEIC Part 3: Annual Performance Review": ("hr_recruitment", "Đánh giá hiệu suất"),
    "TOEIC Part 3: Reporting Office Equipment Malfunction": ("manufacturing_tech", "Báo hỏng thiết bị"),
    "TOEIC Part 3: Planning a Product Launch Campaign": ("marketing_sales", "Chiến dịch ra mắt sản phẩm"),
    "TOEIC Part 3: Arranging a Corporate Banquet": ("dining_entertainment", "Đặt tiệc công ty"),
    "TOEIC Speaking Part 4: Conference Schedule Inquiry": ("travel_hotels", "Speaking Part 4: Lịch hội nghị"),
    "TOEIC Speaking Part 4: Store Policy & Warranty Call": ("shopping_orders", "Speaking Part 4: Bảo hành"),
    "TOEIC Speaking Part 5: Remote Work vs. Office Work": ("office_workplace", "Speaking Part 5: Làm từ xa"),
    "TOEIC Speaking Part 5: Investing in Employee Training": ("hr_recruitment", "Speaking Part 5: Đào tạo nhân sự"),
    # Social
    "Talking About Family": ("family", "Gia đình & người thân"),
    "Inviting a Friend to a Birthday Party": ("invitations_events", "Lời mời & tiệc sinh nhật"),
    "Apologizing for Missing a Meeting": ("apologies_scheduling", "Xin lỗi & hẹn lại"),
    "Mediating a Dispute Between Friends": ("conflict_resolution", "Hòa giải bất đồng"),
    # Technology
    "Getting Online at the Library": ("connectivity", "Wi-Fi & kết nối mạng"),
    "Software Daily Scrum Meeting": ("agile_delivery", "Scrum & quy trình code"),
    "Reporting a Production Bug to Stakeholders": ("production_bugs", "Báo lỗi & bản vá"),
    "Explaining a Data Dashboard": ("data_analytics", "Bảng dữ liệu & kiểm chứng"),
    "Managing a Major Product Outage Crisis": ("incident_crisis", "Khủng hoảng sập hệ thống"),
    # Transport
    "Taking the Bus to Campus": ("public_bus", "Xe buýt công cộng"),
    "Booking a Train Ticket and Changing Seats": ("train_ticketing", "Tàu hỏa & đặt vé"),
    "Recovering a Bag Left in a Taxi": ("taxi_lost_item", "Taxi & đồ thất lạc"),
    "Debating a Car-Free City Center": ("urban_mobility", "Giao thông đô thị"),
    # Travel
    "Asking for Street Directions": ("directions", "Hỏi & chỉ đường"),
    "Checking In at a Hotel": ("hotel_stay", "Khách sạn & lưu trú"),
    "Airport Flight Check-in": ("airport_checkin", "Sân bay & hành lý"),
    "Handling a Delayed Flight Complaint": ("flight_issues", "Sự cố chuyến bay"),
    "Resolving a Cross-Border Logistics Dispute": ("cross_border_logistics", "Hải quan & logistics"),
}

# Build reverse lookup: subtopic_slug -> {name_vi, topic}
SUBTOPIC_META: Dict[str, Dict[str, str]] = {}
for _sc_title, (_slug, _label) in SCENARIO_SUBTOPICS.items():
    SUBTOPIC_META[_slug] = {"slug": _slug, "name_vi": _label}

EXTRA_SUBTOPIC_META: Dict[str, str] = {
    "core_a1_a2": "Nền tảng A1–A2",
    "core_b1_b2": "Trung cấp B1–B2",
    "core_c1_c2": "Nâng cao C1–C2",
    "core_verbs": "Động từ thông dụng",
    "core_adjectives": "Tính từ mô tả",
    "core_connectors": "Từ nối & Trạng từ",
    "phrasal_verbs": "Cụm động từ (Phrasal Verbs)",
    "idioms": "Thành ngữ (Idioms)",
    "natural_sciences": "Khoa học tự nhiên (Lý, Hóa, Sinh, Toán)",
    "law_politics": "Pháp luật & Chính trị",
    "history_culture": "Lịch sử, Địa lý & Nghệ thuật",
    "psychology_society": "Tâm lý & Xã hội học",
    "general_daily": "Đời sống chung",
    "general_social": "Giao tiếp & Cảm xúc",
    "general_food": "Thực phẩm & Ẩm thực",
    "general_housing": "Nhà cửa & Kiến trúc",
    "general_hobbies": "Thể thao, Âm nhạc & Giải trí",
    "general_travel": "Du lịch & Khám phá",
    "general_transport": "Phương tiện & Giao thông",
    "general_shopping": "Mua sắm & Thời trang",
    "general_banking": "Tài chính & Kinh tế",
    "general_academic": "Giáo dục & Học thuật",
    "general_professional": "Nghề nghiệp & Quản trị",
    "general_technology": "Công nghệ & Kỹ thuật",
    "general_healthcare": "Y tế & Cơ thể người",
    "general_environment": "Thiên nhiên & Khí hậu",
}
for _slug, _label in EXTRA_SUBTOPIC_META.items():
    SUBTOPIC_META.setdefault(_slug, {"slug": _slug, "name_vi": _label})

# Curated POS overrides (lowercase word -> pos) to match the exact teaching meaning in VocabTalk.
POS_OVERRIDES: Dict[str, str] = {
    # Acronyms
    "sla": "abbr",
    # Conversational expressions
    "nice to meet you": "expression",
    "sounds great": "expression",
    "cash or card": "expression",
    "for here": "phrase",
    "after meals": "phrase",
    "on foot": "phrase",
    "take turns": "phrase",
    "hang out": "phrase",
    "pick up": "phrase",
    "move in": "phrase",
    "book tickets": "phrase",
    "mixed up": "adj",
    "turn left": "phrase",
    "go straight": "phrase",
    # Common verbs (many have noun homographs in WordNet)
    "borrow": "v",
    "renew": "v",
    "delegate": "v",
    "freeze": "v",
    "recycle": "v",
    "play": "v",
    "join": "v",
    "swap": "v",
    "connect": "v",
    "works": "v",
    "deploy": "v",
    "reschedule": "v",
    "collect": "v",
    "bring": "v",
    "rebuild": "v",
    "wait": "v",
    "retest": "v",
    "check-out": "n",
    "follow-up": "n",
    "problem-solving": "n",
    # Adjectives / determiners
    "free": "adj",
    "fresh": "adj",
    "sweet": "adj",
    "ripe": "adj",
    "organic": "adj",
    "defective": "adj",
    "faulty": "adj",
    "drowsy": "adj",
    "elevated": "adj",
    "preventive": "adj",
    "ephemeral": "adj",
    "nuanced": "adj",
    "quiet": "adj",
    "comparable": "adj",
    "new": "adj",
    "scalable": "adj",
    "reusable": "adj",
    "single-use": "adj",
    "irreversible": "adj",
    "vegetarian": "adj",
    "itemized": "adj",
    "striped": "adj",
    "phased": "adj",
    "nearest": "adj",
    "expedited": "adj",
    "sorry": "adj",
    "decaf": "n",
    "less sweet": "phrase",
    # Adverbs
    "instead": "adv",
    "tomorrow": "adv",
    "tonight": "adv",
    # Context-specific nouns (even if WordNet ranks verb first)
    "change": "n",
    "deposit": "n",
    "order": "n",
    "shift": "n",
    "rehearsal": "n",
    "schedule": "n",
    "notice": "n",
    "receipt": "n",
    "refund": "n",
    "replacement": "n",
    "warranty": "n",
    "exchange": "n",
    "discount": "n",
    "audit": "n",
    "bill": "n",
    "check": "n",
    "checkout": "n",
    "rent": "n",
    "repairs": "n",
    "lease": "n",
    "counteroffer": "n",
    "concession": "n",
    "feedback": "n",
    "scope": "n",
    "benchmark": "n",
    "benefit": "n",
    "probation": "n",
    "runway": "n",
    "moat": "n",
    "hotfix": "n",
    "rollback": "n",
    "workaround": "n",
    "impact": "n",
    "sample": "n",
    "trend": "n",
    "blocker": "n",
    "layover": "n",
    "carry-on": "n",
    "stop": "n",
    "ticket": "n",
    "clearance": "n",
    "manifest": "n",
    "voucher": "n",
    "breach": "n",
    "safeguard": "n",
    "trial": "n",
    "incentive": "n",
    "litter": "n",
    "volunteer": "n",
    "gloves": "n",
    "screen": "n",
    "screening": "n",
    "sponsor": "n",
    "takeaway": "n",
    "combo": "n",
    "fries": "n",
    "ketchup": "n",
    "total": "n",
    "menu": "n",
    "water": "n",
    "bread": "n",
    "milk": "n",
    "bag": "n",
    "cash": "n",
    "card": "n",
    "fee": "n",
    "wallet": "n",
    "account": "n",
    "corner": "n",
    "elevator": "n",
    "reservation": "n",
    "accommodation": "n",
    "compensation": "n",
    "itinerary": "n",
    "rebooking": "n",
    "post-mortem": "n",
    "cadence": "n",
    "wi-fi": "n",
    "student id": "n",
    "iced latte": "n",
    "oat milk": "n",
    "soft drink": "n",
    "boarding pass": "n",
    "checked baggage": "n",
    "aisle seat": "n",
    "departure gate": "n",
    "connecting flight": "n",
    "key card": "n",
    "fitting room": "n",
    "expiry date": "n",
    "reusable bag": "n",
    "due date": "n",
    "late fee": "n",
    "slide deck": "n",
    "research gap": "n",
    "academic integrity": "n",
    "algorithmic bias": "n",
    "balanced diet": "n",
    "side effect": "n",
    "sore throat": "n",
    "informed consent": "n",
    "audit trail": "n",
    "movie theater": "n",
    "traffic light": "n",
    "window seat": "n",
    "table for two": "phrase",
    "first day": "n",
    "cash flow": "n",
    "grace period": "n",
    "base salary": "n",
    "hybrid work": "n",
    "data residency": "n",
    "termination clause": "n",
    "unit economics": "n",
    "acquisition cost": "n",
    "pull request": "n",
    "root cause": "n",
    "blast radius": "n",
    "back seat": "n",
    "refund policy": "n",
    "round-trip": "adj",
    "de-identification": "n",
    "over-reliance": "n",
    "debugging": "n",
    "teamwork": "n",
    "internship": "n",
    "deadline": "n",
    "choice": "n",
    "chores": "n",
    "laundry": "n",
    "disturbance": "n",
    "compromise": "n",
    "address": "n",
    "breakfast": "n",
    "lunch": "n",
    "collateral": "n",
    "major": "n",
}

_WN_POS_MAP = {"n": "n", "v": "v", "a": "adj", "s": "adj", "r": "adv"}


def get_subtopic_for_scenario(title: str, category: str) -> Tuple[str, str]:
    clean_title = (title or "").strip()
    if clean_title in SCENARIO_SUBTOPICS:
        return SCENARIO_SUBTOPICS[clean_title]
    slug = re.sub(r"[^a-z0-9]+", "_", (category or "general").lower()).strip("_") or "general"
    label = TOPIC_META.get(category, {}).get("name_vi", category or "Tổng hợp")
    return slug, label


def classify_word_kind(word: str, pos: str) -> str:
    clean = (word or "").strip()
    if pos == "expression":
        return "expression"
    if " " in clean:
        return "phrase"
    return "word"


def detect_pos(word: str, db: Optional[Session] = None) -> str:
    clean = (word or "").strip()
    lower = clean.lower()
    if lower in POS_OVERRIDES:
        return POS_OVERRIDES[lower]
    if clean.isupper() and 2 <= len(clean) <= 6:
        return "abbr"
    if db is not None:
        wn_pos = db.execute(
            text(
                "SELECT pos FROM dictionary_senses "
                "WHERE source = 'Open English WordNet 2026' AND lower(lemma) = :w "
                "GROUP BY pos ORDER BY count(*) DESC LIMIT 1"
            ),
            {"w": lower},
        ).scalar()
        if wn_pos in _WN_POS_MAP:
            return _WN_POS_MAP[wn_pos]
    if " " in clean:
        return "phrase"
    return "n"


def install_vocab_columns(conn) -> None:
    """Safely add nullable classification columns & indexes to vocabulary table."""
    conn.exec_driver_sql("SELECT pg_advisory_xact_lock(774021)")
    conn.exec_driver_sql("ALTER TABLE vocabulary ADD COLUMN IF NOT EXISTS pos VARCHAR(20)")
    conn.exec_driver_sql("ALTER TABLE vocabulary ADD COLUMN IF NOT EXISTS word_kind VARCHAR(20)")
    conn.exec_driver_sql("ALTER TABLE vocabulary ADD COLUMN IF NOT EXISTS subtopic VARCHAR(120)")
    conn.exec_driver_sql("ALTER TABLE vocabulary ADD COLUMN IF NOT EXISTS topic_group VARCHAR(60)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS vocabulary_pos_idx ON vocabulary(pos)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS vocabulary_subtopic_idx ON vocabulary(subtopic)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS vocabulary_group_idx ON vocabulary(topic_group)")


def sync_vocab_taxonomy(db: Session, force: bool = False) -> dict:
    """
    Idempotently enrich:
      1. topics.description (only fills blank/NULL descriptions unless force=True)
      2. vocabulary.pos, word_kind, subtopic, topic_group
    """
    updated_topics = 0
    topics = db.query(Topic).all()
    for topic in topics:
        meta = TOPIC_META.get(topic.name)
        if not meta:
            continue
        if force or not (topic.description or "").strip():
            topic.description = meta["description"]
            updated_topics += 1

    updated_vocab = 0
    rows = db.query(Vocabulary, Scenario).join(Scenario, Vocabulary.scenario_id == Scenario.id).all()
    for vocab, scenario in rows:
        meta = TOPIC_META.get(scenario.category, {})
        group_slug = meta.get("group", "everyday")
        subtopic_slug, _ = get_subtopic_for_scenario(scenario.title, scenario.category)
        needs_update = force or not vocab.pos or not vocab.word_kind or not vocab.subtopic or not vocab.topic_group
        if not needs_update:
            continue
        pos = detect_pos(vocab.word, db=db) if (force or not vocab.pos) else vocab.pos
        word_kind = classify_word_kind(vocab.word, pos)
        vocab.pos = pos
        vocab.word_kind = word_kind
        vocab.subtopic = subtopic_slug
        vocab.topic_group = group_slug
        updated_vocab += 1

    db.commit()
    return {
        "updated_topics": updated_topics,
        "updated_vocab": updated_vocab,
        "total_vocab_checked": len(rows),
    }
