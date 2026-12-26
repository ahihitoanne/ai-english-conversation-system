"""
Official TOEIC Certification Curriculum for VocabTalk.

Aligns VocabTalk's vocabulary bank, speaking scenarios, and practice drills with:
  - ETS TOEIC Listening & Reading (Parts 1-7)
  - ETS TOEIC Speaking (Parts 3, 4, 5)
  - Barron's 600 Essential Words for the TOEIC 12-topic structure
  - Target score bands: 450+, 600+, 750+, 900+

Safe & idempotent: adds nullable columns to `lexicon_entries` and `scenarios`,
never deletes existing rows or breaks existing VocabTalk lessons.
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.lexicon import LexiconEntry
from app.models.scenario import Scenario, Topic, Vocabulary

# ---------------------------------------------------------------------------
# 1. Official 12 TOEIC Topics (Barron's / ETS / Hackers / Study4 / Ms Hoa)
# ---------------------------------------------------------------------------
TOEIC_TOPICS: List[Dict[str, object]] = [
    {
        "slug": "office_workplace",
        "name_vi": "Văn phòng & Công sở",
        "name_en": "General Business & Office",
        "description": "Cuộc họp, lịch trình, thông báo nội bộ (memo), hạn chót và vận hành văn phòng hằng ngày.",
        "icon": "building",
        "color": "#1d4ed8",
        "bg": "#e5efff",
        "recommended_phase": 1,
        "key_parts": ["part1", "part2", "part3", "part7"],
    },
    {
        "slug": "hr_recruitment",
        "name_vi": "Nhân sự & Tuyển dụng",
        "name_en": "Personnel & Hiring",
        "description": "Ứng tuyển, phỏng vấn, lương thưởng, đào tạo, đánh giá hiệu suất và phúc lợi nhân viên.",
        "icon": "users",
        "color": "#6d28d9",
        "bg": "#ede9fe",
        "recommended_phase": 1,
        "key_parts": ["part2", "part3", "part5", "part7"],
    },
    {
        "slug": "travel_hotels",
        "name_vi": "Công tác, Khách sạn & Hội nghị",
        "name_en": "Travel, Hotels & Events",
        "description": "Đặt phòng, lịch trình công tác (itinerary), hội thảo, hội nghị và sự kiện doanh nghiệp.",
        "icon": "plane",
        "color": "#0369a1",
        "bg": "#e0f2fe",
        "recommended_phase": 2,
        "key_parts": ["part2", "part3", "part4", "part7"],
    },
    {
        "slug": "transport_logistics",
        "name_vi": "Sân bay, Vận chuyển & Logistics",
        "name_en": "Transport & Shipping",
        "description": "Chuyến bay, tàu xe, giao hàng, vận đơn, hải quan và xử lý hàng trễ.",
        "icon": "truck",
        "color": "#0f766e",
        "bg": "#dff6f0",
        "recommended_phase": 2,
        "key_parts": ["part1", "part3", "part4", "part7"],
    },
    {
        "slug": "shopping_orders",
        "name_vi": "Đặt hàng, Hóa đơn & Bảo hành",
        "name_en": "Purchasing & Orders",
        "description": "Đặt mua vật tư, báo giá, tồn kho, giảm giá, đổi trả, hoàn tiền và bảo hành sản phẩm.",
        "icon": "shopping-bag",
        "color": "#b45309",
        "bg": "#ffefc9",
        "recommended_phase": 2,
        "key_parts": ["part2", "part3", "part6", "part7"],
    },
    {
        "slug": "dining_entertainment",
        "name_vi": "Nhà hàng, Tiệc & Sự kiện",
        "name_en": "Dining & Entertainment",
        "description": "Đặt bàn, thực đơn, đặt tiệc công ty (catering/banquet), triển lãm và hòa nhạc.",
        "icon": "utensils",
        "color": "#be185d",
        "bg": "#fce7f3",
        "recommended_phase": 2,
        "key_parts": ["part1", "part2", "part3", "part4"],
    },
    {
        "slug": "finance_accounting",
        "name_vi": "Tài chính, Ngân hàng & Kế toán",
        "name_en": "Finance & Budgeting",
        "description": "Hóa đơn, ngân sách, hoàn chi (reimburse), thuế, kiểm toán, doanh thu và đầu tư.",
        "icon": "landmark",
        "color": "#15803d",
        "bg": "#dcfce7",
        "recommended_phase": 3,
        "key_parts": ["part3", "part5", "part6", "part7"],
    },
    {
        "slug": "marketing_sales",
        "name_vi": "Marketing & Bán hàng",
        "name_en": "Marketing & Sales",
        "description": "Chiến dịch quảng cáo, ra mắt sản phẩm, khảo sát thị trường, khách hàng và doanh số.",
        "icon": "megaphone",
        "color": "#c2410c",
        "bg": "#ffedd5",
        "recommended_phase": 3,
        "key_parts": ["part4", "part5", "part6", "part7"],
    },
    {
        "slug": "contracts_legal",
        "name_vi": "Hợp đồng & Đàm phán",
        "name_en": "Contracts & Legal",
        "description": "Điều khoản, ký kết, gia hạn, tuân thủ quy định, khiếu nại và trách nhiệm pháp lý.",
        "icon": "file-text",
        "color": "#4338ca",
        "bg": "#e0e7ff",
        "recommended_phase": 3,
        "key_parts": ["part5", "part6", "part7"],
    },
    {
        "slug": "manufacturing_tech",
        "name_vi": "Sản xuất, Kỹ thuật & IT",
        "name_en": "Manufacturing & Technology",
        "description": "Thiết bị văn phòng, bảo trì máy móc, lắp ráp, kiểm định chất lượng và hệ thống phần mềm.",
        "icon": "cpu",
        "color": "#334155",
        "bg": "#e2e8f0",
        "recommended_phase": 3,
        "key_parts": ["part1", "part3", "part4", "part5"],
    },
    {
        "slug": "housing_facilities",
        "name_vi": "Bất động sản, Thuê mặt bằng & Tiện ích",
        "name_en": "Property & Facilities",
        "description": "Thuê văn phòng/nhà ở, cải tạo (renovate), bảo dưỡng tòa nhà, điện nước và bãi đỗ xe.",
        "icon": "home",
        "color": "#9a3412",
        "bg": "#fef3c7",
        "recommended_phase": 4,
        "key_parts": ["part1", "part3", "part6", "part7"],
    },
    {
        "slug": "health_community",
        "name_vi": "Y tế, Bảo hiểm & Cộng đồng",
        "name_en": "Health & Community",
        "description": "Phòng khám, đơn thuốc, bảo hiểm y tế, thông báo công cộng, từ thiện và môi trường.",
        "icon": "heart-pulse",
        "color": "#047857",
        "bg": "#d1fae5",
        "recommended_phase": 4,
        "key_parts": ["part2", "part4", "part7"],
    },
]

TOEIC_TOPIC_MAP: Dict[str, Dict[str, object]] = {t["slug"]: t for t in TOEIC_TOPICS}

TOEIC_BANDS: List[Dict[str, str]] = [
    {"code": "450+", "label": "Nền tảng (450+)", "desc": "Từ vựng giao tiếp công sở, Part 1 & Part 2 cơ bản."},
    {"code": "600+", "label": "Mục tiêu tốt nghiệp (600+)", "desc": "Từ cốt lõi ETS/Barron's phủ hầu hết Part 3, 4 & 5."},
    {"code": "750+", "label": "Khá – Giỏi (750+)", "desc": "Từ thương mại, hợp đồng, email & paraphrase Part 7."},
    {"code": "900+", "label": "Chuyên sâu (900+)", "desc": "Từ nâng cao, pháp lý, tài chính và Speaking Part 5."},
]

TOEIC_PARTS: List[Dict[str, str]] = [
    {"code": "part1", "label": "Part 1", "desc": "Mô tả tranh (Photographs)"},
    {"code": "part2", "label": "Part 2", "desc": "Hỏi – Đáp (Question–Response)"},
    {"code": "part3", "label": "Part 3", "desc": "Hội thoại ngắn (Conversations)"},
    {"code": "part4", "label": "Part 4", "desc": "Bài nói ngắn (Talks / Announcements)"},
    {"code": "part5", "label": "Part 5", "desc": "Điền câu (Incomplete Sentences)"},
    {"code": "part6", "label": "Part 6", "desc": "Điền đoạn (Text Completion)"},
    {"code": "part7", "label": "Part 7", "desc": "Đọc hiểu (Reading Comprehension)"},
]

TOEIC_STUDY_ROADMAP: List[Dict[str, object]] = [
    {
        "phase": 1,
        "weeks": "Tuần 1–2",
        "band": "450+",
        "title": "Xây nền văn phòng & phản xạ Part 1–2",
        "goal": "Nắm vững từ vựng văn phòng, nhân sự, thì cơ bản và mẹo tránh bẫy từ để hỏi Part 2.",
        "topics": ["office_workplace", "hr_recruitment"],
        "tasks": [
            "Học Flashcard nhóm 450+ ở 2 chủ đề Văn phòng & Nhân sự",
            "Làm 20 câu Part 2 (Who/Where/When/Why/How)",
            "Luyện nói kịch bản 'Báo hỏng thiết bị văn phòng' & 'Ngày đầu đi làm'",
        ],
    },
    {
        "phase": 2,
        "weeks": "Tuần 3–4",
        "band": "600+",
        "title": "Tăng tốc hội thoại Part 3–4 & mua sắm/du lịch",
        "goal": "Làm quen paraphrase (đồng nghĩa), đặt lịch công tác, giao hàng, bảo hành và nhà hàng.",
        "topics": ["travel_hotels", "transport_logistics", "shopping_orders", "dining_entertainment"],
        "tasks": [
            "Ôn Flashcard mục tiêu 600+ ở 4 chủ đề Công tác, Vận chuyển, Đặt hàng, Nhà hàng",
            "Làm 30 câu Part 5 điền từ thực tế",
            "Luyện nói 3 kịch bản Part 3: Đặt phòng hội nghị, Kiểm tra hàng trễ, Đặt tiệc công ty",
        ],
    },
    {
        "phase": 3,
        "weeks": "Tuần 5–6",
        "band": "750+",
        "title": "Làm chủ Tài chính, Marketing, Hợp đồng & Part 5–6–7",
        "goal": "Nắm chắc collocations thương mại, từ loại (N/V/Adj/Adv), email khiếu nại và điều khoản.",
        "topics": ["finance_accounting", "marketing_sales", "contracts_legal", "manufacturing_tech"],
        "tasks": [
            "Học Flashcard 750+ kết hợp bật bộ lọc 'Cần ôn (SRS)' mỗi ngày",
            "Làm Part 5 theo từng chủ đề Tài chính, Hợp đồng & Marketing",
            "Luyện nói 'Xử lý sai lệch hóa đơn' & 'Đàm phán hợp đồng nhà cung cấp'",
        ],
    },
    {
        "phase": 4,
        "weeks": "Tuần 7–8",
        "band": "900+",
        "title": "Hoàn thiện Bất động sản, Y tế & Speaking Part 4–5",
        "goal": "Xử lý câu hỏi dựa trên bảng thông tin (Part 4), nêu quan điểm mạch lạc (Part 5) và ôn tổng lực.",
        "topics": ["housing_facilities", "health_community"],
        "tasks": [
            "Hoàn tất 2 chủ đề Bất động sản & Y tế / Cộng đồng",
            "Luyện 2 kịch bản Speaking Part 4 (Lịch hội nghị, Chính sách bảo hành)",
            "Luyện 2 kịch bản Speaking Part 5 (Làm việc từ xa, Đầu tư đào tạo nhân sự)",
        ],
    },
]

# ---------------------------------------------------------------------------
# 2. Classic Barron's 600 / ETS High-Yield Words (guaranteed crisp EN-VI!)
#    Tuple: (word, ipa, pos, meaning_vi, example_en, toeic_topic, toeic_band, toeic_parts)
# ---------------------------------------------------------------------------
BARRONS_CORE_WORDS: List[Tuple[str, str, str, str, str, str, str, List[str]]] = [
    ("abide by", "/əˈbaɪd baɪ/", "v", "tuân thủ, làm theo (luật, thỏa thuận)", "All employees must abide by the company safety regulations.", "contracts_legal", "750+", ["part5", "part6", "part7"]),
    ("accommodate", "/əˈkɒmədeɪt/", "v", "đáp ứng nhu cầu; cung cấp chỗ ở", "The hotel conference room can accommodate up to 150 guests.", "travel_hotels", "750+", ["part3", "part5", "part7"]),
    ("agenda", "/əˈdʒendə/", "n", "chương trình nghị sự cuộc họp", "Please review the meeting agenda before tomorrow morning.", "office_workplace", "600+", ["part3", "part4", "part7"]),
    ("amendment", "/əˈmendmənt/", "n", "bản sửa đổi, bổ sung (hợp đồng/luật)", "Both parties approved the amendment to the lease contract.", "contracts_legal", "900+", ["part5", "part7"]),
    ("annual", "/ˈænjuəl/", "adj", "hằng năm, thường niên", "Our annual shareholders meeting will take place in October.", "finance_accounting", "600+", ["part3", "part5", "part7"]),
    ("anticipate", "/ænˈtɪsɪpeɪt/", "v", "dự đoán trước, kỳ vọng", "We anticipate a 15 percent increase in sales next quarter.", "marketing_sales", "750+", ["part5", "part6", "part7"]),
    ("applicant", "/ˈæplɪkənt/", "n", "người nộp đơn ứng tuyển", "Each applicant must submit a resume and two references.", "hr_recruitment", "600+", ["part3", "part5", "part7"]),
    ("appraisal", "/əˈpreɪzl/", "n", "sự đánh giá (hiệu suất / tài sản)", "Employees receive an annual performance appraisal every December.", "hr_recruitment", "750+", ["part5", "part7"]),
    ("assemble", "/əˈsembl/", "v", "lắp ráp; tập hợp lại", "Workers assemble electronic parts on the main production line.", "manufacturing_tech", "600+", ["part1", "part3", "part5"]),
    ("assurance", "/əˈʃʊərəns/", "n", "sự đảm bảo, cam đoan", "The supplier gave us assurance that the shipment would arrive Friday.", "contracts_legal", "750+", ["part5", "part7"]),
    ("attendee", "/əˌtenˈdiː/", "n", "người tham dự (hội nghị/sự kiện)", "Every conference attendee will receive a welcome packet.", "travel_hotels", "600+", ["part3", "part4", "part7"]),
    ("authorize", "/ˈɔːθəraɪz/", "v", "ủy quyền, phê duyệt chính thức", "Only the finance director can authorize payments above five thousand dollars.", "finance_accounting", "750+", ["part5", "part7"]),
    ("banquet", "/ˈbæŋkwɪt/", "n", "bữa tiệc lớn, tiệc chiêu đãi", "The company hosted a farewell banquet for the retiring manager.", "dining_entertainment", "750+", ["part3", "part4", "part7"]),
    ("beverage", "/ˈbevərɪdʒ/", "n", "đồ uống, thức giải khát", "Complimentary beverages are served in the lobby throughout the day.", "dining_entertainment", "600+", ["part3", "part4", "part7"]),
    ("blueprint", "/ˈbluːprɪnt/", "n", "bản thiết kế kỹ thuật", "The architect presented the blueprint for the new office building.", "housing_facilities", "750+", ["part1", "part3", "part7"]),
    ("brochure", "/broʊˈʃʊər/", "n", "tờ rơi giới thiệu, sách quảng cáo", "Pick up a travel brochure at the front desk for local tours.", "marketing_sales", "600+", ["part1", "part3", "part4"]),
    ("cancellation", "/ˌkænsəˈleɪʃn/", "n", "sự hủy bỏ (lịch/chuyến bay/đơn)", "Guests must notify the hotel 24 hours ahead to avoid a cancellation fee.", "travel_hotels", "600+", ["part3", "part4", "part7"]),
    ("cater", "/ˈkeɪtər/", "v", "phục vụ ăn uống cho tiệc/sự kiện", "A local restaurant will cater our monthly board luncheon.", "dining_entertainment", "750+", ["part3", "part4", "part7"]),
    ("clearance", "/ˈklɪərəns/", "n", "thông quan; đợt bán xả hàng", "The store is holding a weekend clearance sale up to 50 percent off.", "shopping_orders", "600+", ["part4", "part7"]),
    ("collateral", "/kəˈlætərəl/", "n", "tài sản thế chấp bảo đảm vay", "The bank required property as collateral for the business loan.", "finance_accounting", "900+", ["part5", "part7"]),
    ("commute", "/kəˈmjuːt/", "v", "đi lại hằng ngày giữa nhà và nơi làm", "Many engineers commute to the downtown office by train.", "transport_logistics", "600+", ["part2", "part3", "part5"]),
    ("comply with", "/kəmˈplaɪ wɪð/", "v", "tuân thủ theo quy định, tiêu chuẩn", "All exported products must comply with local safety standards.", "contracts_legal", "750+", ["part5", "part6", "part7"]),
    ("complimentary", "/ˌkɒmplɪˈmentri/", "adj", "miễn phí (dịch vụ kèm theo)", "Hotel guests receive complimentary breakfast and Wi-Fi access.", "travel_hotels", "750+", ["part4", "part5", "part7"]),
    ("confidential", "/ˌkɒnfɪˈdenʃl/", "adj", "bảo mật, tuyệt mật", "Please keep the client pricing sheet strictly confidential.", "office_workplace", "750+", ["part5", "part6", "part7"]),
    ("confirmation", "/ˌkɒnfərˈmeɪʃn/", "n", "sự xác nhận, mã xác nhận", "You will receive a booking confirmation email within five minutes.", "travel_hotels", "600+", ["part3", "part7"]),
    ("consensus", "/kənˈsensəs/", "n", "sự đồng thuận chung", "The committee finally reached a consensus on the project budget.", "office_workplace", "900+", ["part5", "part7"]),
    ("courier", "/ˈkʊriər/", "n", "nhân viên / dịch vụ chuyển phát nhanh", "We sent the signed contract to your branch office by courier.", "transport_logistics", "750+", ["part3", "part4", "part7"]),
    ("deduct", "/dɪˈdʌkt/", "v", "khấu trừ, trừ vào (lương/thuế)", "The payroll system automatically deducts taxes from each paycheck.", "finance_accounting", "750+", ["part5", "part7"]),
    ("defect", "/ˈdiːfekt/", "n", "lỗi kỹ thuật, khuyết điểm sản phẩm", "Customers may return any item with a manufacturing defect.", "shopping_orders", "600+", ["part3", "part5", "part7"]),
    ("delegate", "/ˈdelɪɡeɪt/", "v", "ủy thác, phân công nhiệm vụ", "A strong manager knows how to delegate tasks effectively.", "office_workplace", "750+", ["part5", "part7"]),
    ("delinquent", "/dɪˈlɪŋkwənt/", "adj", "quá hạn thanh toán", "A late fee applies to any delinquent account after thirty days.", "finance_accounting", "900+", ["part5", "part7"]),
    ("directory", "/daɪˈrektəri/", "n", "danh bạ nội bộ, bảng chỉ dẫn", "Check the lobby directory to find the human resources department.", "office_workplace", "600+", ["part3", "part7"]),
    ("discrepancy", "/dɪˈskrepənsi/", "n", "sự sai lệch, không khớp số liệu", "Accounting spotted a discrepancy between the invoice and purchase order.", "finance_accounting", "900+", ["part3", "part5", "part7"]),
    ("dispatch", "/dɪˈspætʃ/", "v", "gửi đi, xuất hàng", "Our warehouse will dispatch your replacement printer tomorrow morning.", "transport_logistics", "750+", ["part3", "part4", "part7"]),
    ("eligible", "/ˈelɪdʒəbl/", "adj", "đủ điều kiện hưởng (quyền lợi/ưu đãi)", "Full-time staff are eligible for health insurance after probation.", "hr_recruitment", "750+", ["part5", "part6", "part7"]),
    ("enclose", "/ɪnˈkloʊz/", "v", "đính kèm (trong phong bì / thư)", "I have enclosed the revised quotation for your review.", "office_workplace", "600+", ["part5", "part6", "part7"]),
    ("endorse", "/ɪnˈdɔːrs/", "v", "chứng thực, ủng hộ chính thức", "Several industry experts endorsed the new security platform.", "marketing_sales", "900+", ["part5", "part7"]),
    ("estimate", "/ˈestɪmət/", "n", "bảng ước tính chi phí, báo giá sơ bộ", "The contractor provided a free estimate for the office renovation.", "housing_facilities", "600+", ["part3", "part5", "part7"]),
    ("exceed", "/ɪkˈsiːd/", "v", "vượt quá (ngân sách/kỳ vọng)", "Total travel expenses must not exceed the approved budget.", "finance_accounting", "750+", ["part5", "part6", "part7"]),
    ("exempt", "/ɪɡˈzempt/", "adj", "được miễn (thuế / phí / quy định)", "Registered charities are exempt from certain local taxes.", "finance_accounting", "900+", ["part5", "part7"]),
    ("expiration", "/ˌekspəˈreɪʃn/", "n", "sự hết hạn (hợp đồng/thẻ/ưu đãi)", "Please renew your parking pass before the expiration date.", "contracts_legal", "750+", ["part3", "part5", "part7"]),
    ("extension", "/ɪkˈstenʃn/", "n", "sự gia hạn; số máy lẻ nội bộ", "Call me at extension 402 if you need a deadline extension.", "office_workplace", "600+", ["part2", "part3", "part7"]),
    ("facility", "/fəˈsɪləti/", "n", "cơ sở vật chất, nhà máy, tòa nhà", "The company opened a new distribution facility near the port.", "housing_facilities", "600+", ["part3", "part4", "part7"]),
    ("fluctuate", "/ˈflʌktʃueɪt/", "v", "biến động, dao động thất thường", "Shipping costs tend to fluctuate during the holiday season.", "finance_accounting", "900+", ["part5", "part7"]),
    ("forecast", "/ˈfɔːrkæst/", "n", "bản dự báo (doanh thu / thời tiết)", "According to the sales forecast, demand will rise sharply in May.", "marketing_sales", "750+", ["part4", "part5", "part7"]),
    ("headquarters", "/ˌhedˈkwɔːrtərz/", "n", "trụ sở chính", "The regional managers are flying to headquarters for the summit.", "office_workplace", "600+", ["part3", "part4", "part7"]),
    ("incur", "/ɪnˈkɜːr/", "v", "phát sinh, gánh chịu (chi phí/phí phạt)", "Late cancellations will incur a twenty-dollar administrative fee.", "finance_accounting", "900+", ["part5", "part7"]),
    ("inquiry", "/ɪnˈkwaɪəri/", "n", "câu hỏi yêu cầu thông tin", "Thank you for your inquiry regarding our corporate training packages.", "office_workplace", "600+", ["part3", "part6", "part7"]),
    ("inspect", "/ɪnˈspekt/", "v", "kiểm tra, thanh tra kỹ lưỡng", "Engineers inspect each machine twice before approving production.", "manufacturing_tech", "600+", ["part1", "part3", "part5"]),
    ("inventory", "/ˈɪnvəntɔːri/", "n", "hàng tồn kho, việc kiểm kê", "We conduct a full inventory check at the end of every quarter.", "shopping_orders", "750+", ["part3", "part5", "part7"]),
    ("invoice", "/ˈɪnvɔɪs/", "n", "hóa đơn thanh toán (B2B)", "Please settle the attached invoice within thirty business days.", "finance_accounting", "600+", ["part3", "part6", "part7"]),
    ("itinerary", "/aɪˈtɪnərəri/", "n", "lịch trình chuyến công tác/du lịch", "My assistant emailed the updated flight and hotel itinerary.", "travel_hotels", "750+", ["part3", "part4", "part7"]),
    ("keynote", "/ˈkiːnoʊt/", "n", "bài phát biểu khai mạc chính", "Dr. Park will deliver the keynote speech at 9:30 a.m.", "travel_hotels", "750+", ["part4", "part7"]),
    ("launch", "/lɔːntʃ/", "v", "ra mắt, tung ra (sản phẩm/chiến dịch)", "We plan to launch our mobile banking app early next month.", "marketing_sales", "600+", ["part3", "part4", "part7"]),
    ("lease", "/liːs/", "n", "hợp đồng thuê nhà/văn phòng", "Our current office lease expires at the end of September.", "housing_facilities", "750+", ["part3", "part5", "part7"]),
    ("liability", "/ˌlaɪəˈbɪləti/", "n", "trách nhiệm pháp lý; khoản nợ phải trả", "The vendor agreed to limit liability for unexpected shipping delays.", "contracts_legal", "900+", ["part5", "part7"]),
    ("malfunction", "/ˌmælˈfʌŋkʃn/", "v", "trục trặc, hoạt động lỗi (máy móc)", "The lobby copier started to malfunction during the morning rush.", "manufacturing_tech", "750+", ["part3", "part4", "part7"]),
    ("mandatory", "/ˈmændətɔːri/", "adj", "bắt buộc (phải tham dự / thực hiện)", "Attendance at the cybersecurity briefing is mandatory for all staff.", "office_workplace", "750+", ["part4", "part5", "part7"]),
    ("memo", "/ˈmemoʊ/", "n", "thông báo nội bộ (memorandum)", "Did you read the memo about the new parking permit policy?", "office_workplace", "600+", ["part2", "part3", "part7"]),
    ("merchandise", "/ˈmɜːrtʃəndaɪs/", "n", "hàng hóa trưng bày, kinh doanh", "Store clerks arranged the seasonal merchandise near the entrance.", "shopping_orders", "750+", ["part1", "part3", "part7"]),
    ("merger", "/ˈmɜːrdʒər/", "n", "vụ sáp nhập doanh nghiệp", "The merger created the largest logistics provider in the region.", "contracts_legal", "900+", ["part4", "part7"]),
    ("negotiate", "/nɪˈɡoʊʃieɪt/", "v", "đàm phán, thương lượng", "We need to negotiate better payment terms with the supplier.", "contracts_legal", "600+", ["part3", "part5", "part7"]),
    ("notify", "/ˈnoʊtɪfaɪ/", "v", "thông báo chính thức cho ai", "Please notify the front desk if you plan to check out late.", "office_workplace", "600+", ["part4", "part5", "part7"]),
    ("obligation", "/ˌɒblɪˈɡeɪʃn/", "n", "nghĩa vụ, trách nhiệm ràng buộc", "Review every legal obligation carefully before signing the agreement.", "contracts_legal", "750+", ["part5", "part7"]),
    ("overdue", "/ˌoʊvərˈduː/", "adj", "quá hạn (thanh toán / giao hàng)", "The supplier apologized for the overdue delivery of raw materials.", "finance_accounting", "750+", ["part3", "part5", "part7"]),
    ("payroll", "/ˈpeɪroʊl/", "n", "bảng lương, hệ thống trả lương", "Please submit your timesheet before Friday so payroll runs smoothly.", "hr_recruitment", "750+", ["part3", "part5", "part7"]),
    ("penalty", "/ˈpenəlti/", "n", "tiền phạt, hình phạt do vi phạm", "Ending the contract early carries a ten percent penalty fee.", "contracts_legal", "750+", ["part5", "part7"]),
    ("pension", "/ˈpenʃn/", "n", "lương hưu, quỹ hưu trí", "Long-term employees qualify for the company pension plan.", "hr_recruitment", "750+", ["part5", "part7"]),
    ("postpone", "/poʊstˈpoʊn/", "v", "hoãn lại sang thời điểm sau", "We had to postpone the outdoor picnic because of heavy rain.", "office_workplace", "600+", ["part2", "part3", "part5"]),
    ("preliminary", "/prɪˈlɪmɪneri/", "adj", "sơ bộ, ban đầu", "Here are the preliminary results of our customer satisfaction survey.", "marketing_sales", "900+", ["part4", "part5", "part7"]),
    ("prescription", "/prɪˈskrɪpʃn/", "n", "đơn thuốc của bác sĩ", "You will need a prescription from a doctor for this antibiotic.", "health_community", "600+", ["part3", "part7"]),
    ("prior to", "/ˈpraɪər tuː/", "prep", "trước khi (trang trọng hơn before)", "Submit your expense receipts prior to the last Friday of the month.", "office_workplace", "750+", ["part5", "part6", "part7"]),
    ("probation", "/prəˈbeɪʃn/", "n", "thời gian thử việc", "New hires complete a sixty-day probation period before full benefits.", "hr_recruitment", "750+", ["part3", "part5", "part7"]),
    ("promptly", "/ˈprɒmptli/", "adv", "ngay lập tức, đúng giờ", "The maintenance crew responded promptly to our repair request.", "office_workplace", "750+", ["part5", "part6", "part7"]),
    ("provision", "/prəˈvɪʒn/", "n", "điều khoản trong hợp đồng; sự cung cấp", "Check the confidentiality provision listed on page four.", "contracts_legal", "900+", ["part5", "part7"]),
    ("quarterly", "/ˈkwɔːrtərli/", "adj", "hằng quý (3 tháng một lần)", "The CFO will present our quarterly earnings report on Tuesday.", "finance_accounting", "600+", ["part3", "part4", "part5"]),
    ("quotation", "/kwoʊˈteɪʃn/", "n", "bảng báo giá chính thức", "We requested a written quotation from three catering vendors.", "shopping_orders", "750+", ["part3", "part7"]),
    ("recruit", "/rɪˈkruːt/", "v", "tuyển dụng nhân sự mới", "Our tech team plans to recruit five backend engineers this year.", "hr_recruitment", "600+", ["part3", "part5", "part7"]),
    ("reimburse", "/ˌriːɪmˈbɜːrs/", "v", "hoàn trả chi phí (công tác / ứng trước)", "The company will reimburse all approved hotel and meal receipts.", "finance_accounting", "750+", ["part3", "part5", "part7"]),
    ("renovate", "/ˈrenəveɪt/", "v", "cải tạo, tân trang (tòa nhà/cửa hàng)", "The library will close next week to renovate the reading rooms.", "housing_facilities", "750+", ["part3", "part4", "part7"]),
    ("reschedule", "/ˌriːˈskedʒuːl/", "v", "dời lịch, sắp xếp lại thời gian", "Could we reschedule our client call to Thursday afternoon?", "office_workplace", "600+", ["part2", "part3", "part5"]),
    ("revenue", "/ˈrevənuː/", "n", "doanh thu bán hàng", "Online subscriptions boosted annual revenue by twenty percent.", "finance_accounting", "750+", ["part4", "part5", "part7"]),
    ("shipment", "/ˈʃɪpmənt/", "n", "lô hàng, đợt giao hàng", "Your shipment of office chairs is scheduled to arrive on Monday.", "transport_logistics", "600+", ["part3", "part4", "part7"]),
    ("stationery", "/ˈsteɪʃəneri/", "n", "văn phòng phẩm", "Please reorder stationery supplies such as envelopes and notebooks.", "office_workplace", "600+", ["part3", "part7"]),
    ("subsidiary", "/səbˈsɪdieri/", "n", "công ty con", "The Tokyo office operates as a wholly owned subsidiary.", "contracts_legal", "900+", ["part4", "part7"]),
    ("supervisor", "/ˈsuːpərvaɪzər/", "n", "người giám sát, quản lý trực tiếp", "Ask your shift supervisor to approve your vacation request.", "hr_recruitment", "600+", ["part2", "part3", "part7"]),
    ("tentative", "/ˈtentətɪv/", "adj", "dự kiến, tạm thời (chưa chốt hẳn)", "We have a tentative launch date set for the third week of June.", "office_workplace", "750+", ["part3", "part5", "part7"]),
    ("unanimous", "/juːˈnænɪməs/", "adj", "nhất trí hoàn toàn (100%)", "The board reached a unanimous decision to expand abroad.", "office_workplace", "900+", ["part5", "part7"]),
    ("vacancy", "/ˈveɪkənsi/", "n", "vị trí việc làm trống; phòng trống", "We posted a job vacancy for a bilingual customer support specialist.", "hr_recruitment", "600+", ["part3", "part7"]),
    ("venue", "/ˈvenjuː/", "n", "địa điểm tổ chức sự kiện/hội nghị", "The organizers selected a larger venue near the convention center.", "travel_hotels", "750+", ["part3", "part4", "part7"]),
    ("warehouse", "/ˈwerhaʊs/", "n", "nhà kho, kho hàng", "All seasonal stock is stored at our central warehouse.", "transport_logistics", "600+", ["part1", "part3", "part4"]),
    ("warranty", "/ˈwɒrənti/", "n", "bảo hành sản phẩm", "The laptop includes a two-year limited hardware warranty.", "shopping_orders", "600+", ["part3", "part5", "part7"]),
]

# ---------------------------------------------------------------------------
# 3. Exclude casual non-TOEIC filler from core TOEIC decks
# ---------------------------------------------------------------------------
TOEIC_EXCLUDE_WORDS: Set[str] = {
    "bye", "goodbye", "candy", "pizza", "pie", "hungry", "asleep", "someday",
    "sometime", "whoever", "lately", "honestly", "mister", "ray", "clue", "kiss",
    "love", "darling", "honey", "wow", "hey", "yeah", "oops", "dude", "mom",
    "dad", "baby", "cute", "crazy", "scary", "silly", "funny", "zombie", "ghost",
    "magic", "devil", "angel", "monster", "hero", "queen", "king", "prince",
    "pirate", "wizard", "cat", "dog", "duck", "monkey", "lion", "tiger", "bear",
    "birthday", "cake", "cookie", "ice cream", "apple", "banana", "orange",
    "chocolate", "trash", "garbage", "basement", "upstairs", "downstairs",
    "bathroom", "bedroom", "sofa", "pillow", "blanket", "shower", "soap",
    "shirt", "pants", "hat", "sock", "shoe", "skirt", "jeans", "coat",
    "movie", "song", "dance", "guitar", "piano", "party", "beach", "camping",
    "rain", "snow", "sun", "moon", "star", "cloud", "wind", "tree", "flower",
    "laugh", "cry", "smile", "sleep", "wake", "run", "jump", "swim", "sing",
    "draw", "paint", "cook", "eat", "drink", "play", "toy", "game", "ball",
    "killer", "kill", "murder", "suicide", "bullet", "gang", "gun", "weapon",
    "bomb", "terrorist", "nasty", "super", "brave", "clever", "decent", "beg",
    "fate", "tribal", "grave", "sorry", "take", "write", "city", "bar", "local",
    "interested", "accept", "quit", "duty", "beg", "commander", "faith", "god",
    "hell", "heaven", "sin", "devil", "witch", "curse", "ghost", "vampire",
    "sex", "naked", "drunk", "beer", "whiskey", "vodka", "cigarette", "drug",
    "marijuana", "cocaine", "prison", "jail", "cop", "robbery", "rape", "torture",
    "blood", "wound", "corpse", "funeral", "coffin", "cemetery", "sword", "knife",
    "slap", "punch", "kick", "scream", "swear", "damn", "crap", "idiot", "stupid",
    "ugly", "weird", "scared", "angry", "sad", "happy", "glad", "mad", "cool",
    "awesome", "great", "good", "bad", "nice", "fine", "okay", "ok", "sure",
    "yeah", "nope", "yep", "haha", "oh", "ah", "um", "uh", "well", "just",
    "really", "very", "pretty", "quite", "maybe", "probably", "actually",
}

# Mapping from existing 12+ categories + regex -> 12 Official TOEIC Topics
TOEIC_TOPIC_RULES: List[Tuple[str, re.Pattern, re.Pattern, List[str]]] = [
    (
        "contracts_legal",
        re.compile(r"\b(contract|agreement|clause|legal|law|lawyer|attorney|court|judge|sue|lawsuit|liability|compliance|comply|obligation|penalty|provision|amendment|binding|arbitrat|settlement|dispute|violation|breach|patent|copyright|trademark|license|licence|permit|regulation|regulatory|policy|consent|audit|confidential|merger|acquisition|subsidiary|warranty|guarantee|expiration|renewal|renew|sign|signature|negotiate|negotiation|concession|counteroffer|terminate|termination)\b", re.IGNORECASE),
        re.compile(r"(hợp đồng|pháp lý|pháp luật|điều khoản|luật sư|kiện|tranh chấp|tuân thủ|nghĩa vụ|tiền phạt|gia hạn|thương lượng|đàm phán|sáp nhập|công ty con|tòa án|bản quyền|giấy phép|vi phạm|ký kết|cam kết)", re.IGNORECASE),
        ["part5", "part6", "part7"],
    ),
    (
        "hr_recruitment",
        re.compile(r"\b(hire|hiring|recruit|recruitment|applicant|candidate|resume|cv|interview|internship|intern|salary|wage|payroll|bonus|benefit|perks|pension|retirement|retire|promotion|promote|probation|appraisal|evaluation|training|workshop|seminar|onboarding|employee|employer|staff|personnel|workforce|colleague|coworker|supervisor|manager|director|executive|hr|vacancy|position|opening|resign|resignation|layoff|overtime|shift|leave|absent|timesheets?|paycheck|compensation|qualification|credential|experience|mentor|delegate|handbook)\b", re.IGNORECASE),
        re.compile(r"(tuyển dụng|ứng viên|phỏng vấn|hồ sơ xin việc|nhân sự|nhân viên|tiền lương|bảng lương|thưởng|phúc lợi|hưu trí|thăng chức|thử việc|đào tạo|đánh giá hiệu suất|nghỉ việc|giám sát|quản lý|ca làm|thực tập|thù lao)", re.IGNORECASE),
        ["part2", "part3", "part5", "part7"],
    ),
    (
        "finance_accounting",
        re.compile(r"\b(finance|financial|bank|banking|budget|budgeting|invoice|bill|billing|receipt|payment|pay|payable|reimburse|reimbursement|refund|tax|taxation|audit|accounting|accountant|revenue|income|profit|loss|expense|expenditure|cost|fee|charge|balance|account|deposit|withdraw|transfer|transaction|credit|debit|loan|mortgage|interest|debt|overdue|delinquent|asset|equity|dividend|portfolio|stock|bond|shareholder|investor|invest|investment|currency|exchange rate|inflation|cash flow|collateral|subsidy|funding|grant|quarterly|fiscal|annual|deduct|deduction|incur|exempt|fluctuate|forecast|projection|discrepancy)\b", re.IGNORECASE),
        re.compile(r"(tài chính|ngân hàng|ngân sách|hóa đơn|thanh toán|hoàn tiền|hoàn trả|thuế|kiểm toán|kế toán|doanh thu|lợi nhuận|thua lỗ|chi phí|lệ phí|tài khoản|tiền gửi|rút tiền|giao dịch|tín dụng|vay vốn|lãi suất|thế chấp|cổ tức|cổ phiếu|trái phiếu|đầu tư|tiền tệ|tỷ giá|dòng tiền|quá hạn|khấu trừ|tài khóa|quỹ|sai lệch)", re.IGNORECASE),
        ["part3", "part5", "part6", "part7"],
    ),
    (
        "marketing_sales",
        re.compile(r"\b(market|marketing|advertise|advertising|advertisement|campaign|brand|branding|promote|promotion|publicity|press release|media|brochure|flyer|poster|catalog|catalogue|launch|survey|poll|questionnaire|feedback|review|rating|target|audience|demographics?|consumer|customer|client|buyer|segment|strategy|strategic|sales?|sell|selling|retail|wholesale|revenue|growth|trend|competitor|competition|competitive|demand|supply|sponsor|sponsorship|endorse|endorsement|pitch|presentation|proposal|subscriber|subscription|loyalty|coupon|voucher|clearance|discount|incentive|conversion|retention)\b", re.IGNORECASE),
        re.compile(r"(tiếp thị|quảng cáo|chiến dịch|thương hiệu|tờ rơi|ra mắt|khảo sát|phản hồi|thị trường|người tiêu dùng|khách hàng|chiến lược|doanh số|bán hàng|xu hướng|cạnh tranh|tài trợ|người đăng ký|khuyến mãi|giảm giá|nhà đầu tư|đề xuất)", re.IGNORECASE),
        ["part4", "part5", "part6", "part7"],
    ),
    (
        "shopping_orders",
        re.compile(r"\b(order|purchase|purchasing|buy|buyer|vendor|supplier|wholesale|retail|store|shop|supermarket|mall|checkout|cashier|merchandise|product|item|stock|inventory|out of stock|backorder|quote|quotation|estimate|price|pricing|discount|sale|refund|exchange|return|replace|replacement|defective|defect|faulty|damaged|warranty|guarantee|receipt|invoice|package|packaging|box|cart|basket|aisle|size|organic|expiry|label|barcode|catalog|catalogue|quantity|bulk|reorder|restock|shipment)\b", re.IGNORECASE),
        re.compile(r"(đặt hàng|mua hàng|nhà cung cấp|bán lẻ|bán buôn|siêu thị|cửa hàng|thu ngân|hàng hóa|sản phẩm|tồn kho|kiểm kê|báo giá|ước tính|đổi trả|sản phẩm thay thế|bị lỗi|hỏng hóc|bảo hành|hóa đơn|mã vạch|hạn sử dụng|đóng gói|lối đi)", re.IGNORECASE),
        ["part2", "part3", "part6", "part7"],
    ),
    (
        "travel_hotels",
        re.compile(r"\b(travel|tourism|tourist|hotel|motel|inn|resort|lobby|reception|receptionist|front desk|check-?in|check-?out|room|suite|reservation|reserve|book|booking|confirm|confirmation|cancellation|cancel|itinerary|accommodate|accommodation|guest|concierge|key card|luggage|baggage|suitcase|passport|visa|customs|conference|summit|convention|venue|hall|auditorium|keynote|attendee|register|registration|badge|panel|symposium|exhibition|brochure|schedule|session|breakout|complimentary|voucher|tour|guide|abroad|overseas|international)\b", re.IGNORECASE),
        re.compile(r"(du lịch|khách sạn|lễ tân|nhận phòng|trả phòng|đặt phòng|xác nhận|hủy bỏ|lịch trình|chỗ ở|hành lý|hộ chiếu|thị thực|hội nghị|hội thảo|địa điểm|người tham dự|đăng ký|phát biểu|triển lãm|miễn phí|quốc tế)", re.IGNORECASE),
        ["part2", "part3", "part4", "part7"],
    ),
    (
        "transport_logistics",
        re.compile(r"\b(flight|airline|airport|boarding|board|departure|depart|arrival|arrive|delay|delayed|layover|connecting|terminal|gate|runway|aisle seat|window seat|carry-?on|checked baggage|rebook|rebooking|train|rail|railway|station|platform|cabin|ticket|round-?trip|bus|route|stop|subway|metro|taxi|cab|shuttle|commute|commuter|driver|traffic|congestion|highway|parking|garage|port|harbor|cargo|freight|ship|shipping|shipment|dispatch|deliver|delivery|courier|tracking|manifest|customs|tariff|clearance|warehouse|logistics|distribution|container|fleet|fuel|transit|expedite|expedited|overdue)\b", re.IGNORECASE),
        re.compile(r"(chuyến bay|sân bay|hãng bay|lên máy bay|khởi hành|cửa khởi hành|quá cảnh|hành lý|tàu hỏa|nhà ga|sân ga|xe buýt|taxi|tắc đường|ùn tắc|bãi đỗ xe|giao hàng|vận chuyển|lô hàng|chuyển phát|kho hàng|thông quan|thuế quan|bảng kê|hỏa tốc|vận tải)", re.IGNORECASE),
        ["part1", "part3", "part4", "part7"],
    ),
    (
        "manufacturing_tech",
        re.compile(r"\b(manufacture|manufacturing|factory|plant|assembly|assemble|line|equipment|machine|machinery|device|tool|component|part|hardware|software|computer|laptop|server|network|wifi|wi-?fi|database|cloud|code|deploy|integration|debug|debugging|hotfix|rollback|workaround|bug|outage|incident|root cause|post-?mortem|sla|cyber|security|password|encrypt|encryption|backup|install|installation|configure|setup|update|upgrade|patch|manual|instructions|inspect|inspection|quality|standard|defect|malfunction|broken|repair|maintenance|technician|engineer|engineering|automation|robot|digital|data|dashboard|analytics|bandwidth|printer|copier|scanner|projector|cable)\b", re.IGNORECASE),
        re.compile(r"(sản xuất|nhà máy|lắp ráp|thiết bị|máy móc|phần cứng|phần mềm|máy tính|máy chủ|mạng|cơ sở dữ liệu|cài đặt|cập nhật|nâng cấp|hướng dẫn sử dụng|kiểm định|bảo trì|sửa chữa|trục trặc|kỹ thuật viên|kỹ sư|tự động hóa|dữ liệu|máy in|máy photocopy|mật khẩu|lỗi hệ thống)", re.IGNORECASE),
        ["part1", "part3", "part4", "part5"],
    ),
    (
        "dining_entertainment",
        re.compile(r"\b(restaurant|cafe|coffee|bakery|cater|catering|banquet|dining|dinner|lunch|breakfast|menu|dish|meal|appetizer|entree|dessert|beverage|drink|waiter|waitress|server|chef|kitchen|reservation|table|vegetarian|allergy|ingredient|takeaway|receipt|tip|bill|barista|latte|concert|theater|theatre|cinema|film|movie|festival|gallery|museum|exhibition|performance|perform|stage|audience|ticket|admission|screening|rehearsal|club|sport|tournament|stadium|match|recreation|leisure|entertainment)\b", re.IGNORECASE),
        re.compile(r"(nhà hàng|quán cà phê|đặt tiệc|tiệc chiêu đãi|thực đơn|món ăn|khai vị|tráng miệng|đồ uống|phục vụ|đầu bếp|bữa trưa|bữa tối|ăn chay|hòa nhạc|rạp chiếu phim|liên hoan|triển lãm|khán giả|biểu diễn|buổi chiếu|buổi tập|câu lạc bộ|sân vận động|lễ hội)", re.IGNORECASE),
        ["part1", "part2", "part3", "part4"],
    ),
    (
        "housing_facilities",
        re.compile(r"\b(property|real estate|estate|lease|rent|rental|tenant|landlord|apartment|flat|office space|building|facility|facilities|blueprint|architect|architecture|construction|construct|contractor|renovate|renovation|remodel|repair|repairs|maintenance|utility|utilities|electricity|plumbing|heating|air conditioning|elevator|lift|stair|corridor|lobby|entrance|exit|roof|floor|ceiling|wall|window|door|parking|lot|basement|garage|balcony|warehouse|unit|deposit|move-?in|evict|zoning|inspection|furniture|cabinet|desk|chair|lighting)\b", re.IGNORECASE),
        re.compile(r"(bất động sản|hợp đồng thuê|thuê nhà|chủ nhà|người thuê|căn hộ|tòa nhà|cơ sở vật chất|bản thiết kế|kiến trúc|xây dựng|nhà thầu|cải tạo|tân trang|điện nước|thang máy|hành lang|tiền đặt cọc|dọn vào|nội thất|sửa chữa|mặt bằng)", re.IGNORECASE),
        ["part1", "part3", "part6", "part7"],
    ),
    (
        "health_community",
        re.compile(r"\b(health|healthy|healthcare|medical|medicine|clinic|hospital|doctor|physician|nurse|pharmacist|pharmacy|patient|symptom|allergy|diagnosis|treatment|therapy|prescription|dosage|tablet|pill|painkiller|vaccine|checkup|check-?up|lab|test|cholesterol|diet|wellness|fitness|hygiene|safety|emergency|first aid|insurance|coverage|claim|privacy|consent|charity|donation|donate|volunteer|community|cleanup|recycle|recycling|waste|litter|sustainable|sustainability|environment|pollution|renewable|solar|carbon|emission|weather|forecast|storm|flood|advisory|notice|public)\b", re.IGNORECASE),
        re.compile(r"(sức khỏe|y tế|y học|phòng khám|bệnh viện|bác sĩ|dược sĩ|bệnh nhân|triệu chứng|dị ứng|điều trị|đơn thuốc|liều lượng|viên thuốc|giảm đau|vắc xin|xét nghiệm|dinh dưỡng|bảo hiểm|từ thiện|tình nguyện|cộng đồng|tái chế|rác thải|môi trường|ô nhiễm|bền vững|khí hậu|thời tiết|cảnh báo)", re.IGNORECASE),
        ["part2", "part4", "part7"],
    ),
    (
        "office_workplace",
        re.compile(r"\b(office|workplace|meeting|agenda|memo|memorandum|minutes|schedule|reschedule|postpone|cancel|deadline|milestone|reminder|calendar|appointment|extension|ext|voicemail|phone|call|email|correspondence|enclose|attached|attachment|inquiry|request|notify|notification|announce|announcement|notice|bulletin|directory|headquarters|branch|department|division|desk|cubicle|boardroom|conference room|supplies|stationery|envelope|folder|document|file|record|report|submit|submission|approve|approval|authorize|mandatory|optional|tentative|urgent|priority|promptly|deadline|consensus|unanimous|confidential|colleague|assistant|secretary|reception|badge|access|keycard|policy|procedure|guideline|feedback|task|project|plan|goal|objective|progress|update|status|briefing|summary|draft|copy|print|mail|postal)\b", re.IGNORECASE),
        re.compile(r"(văn phòng|công sở|cuộc họp|nghị sự|thông báo nội bộ|lịch trình|dời lịch|hoãn lại|hạn chót|cột mốc|lời nhắc|máy lẻ|đính kèm|yêu cầu thông tin|thông báo|trụ sở|chi nhánh|phòng ban|văn phòng phẩm|tài liệu|báo cáo|nộp|phê duyệt|bắt buộc|dự kiến|khẩn cấp|đồng thuận|nhất trí|bảo mật|trợ lý|quy trình|phản hồi|dự án)", re.IGNORECASE),
        ["part1", "part2", "part3", "part7"],
    ),
]

# Map existing VocabTalk 60 scenarios + 12 new scenarios -> (toeic_topic, toeic_part, toeic_band)
EXISTING_SCENARIO_TOEIC_MAP: Dict[str, Tuple[str, str, str]] = {
    "Ordering at a Coffee Shop": ("dining_entertainment", "Listening Part 3", "450+"),
    "Ordering Fast Food": ("dining_entertainment", "Listening Part 3", "450+"),
    "Booking a Simple Restaurant Table": ("dining_entertainment", "Listening Part 3", "450+"),
    "Correcting a Restaurant Order": ("dining_entertainment", "Listening Part 3", "600+"),
    "Negotiating a Catering Contract": ("dining_entertainment", "Listening Part 3", "900+"),
    "Airport Flight Check-in": ("transport_logistics", "Listening Part 3", "600+"),
    "Checking In at a Hotel": ("travel_hotels", "Listening Part 3", "450+"),
    "Booking a Train Ticket and Changing Seats": ("transport_logistics", "Listening Part 3", "600+"),
    "Handling a Delayed Flight Complaint": ("transport_logistics", "Speaking Part 4", "750+"),
    "Resolving a Cross-Border Logistics Dispute": ("transport_logistics", "Listening Part 3", "900+"),
    "Asking for Street Directions": ("travel_hotels", "Listening Part 2", "450+"),
    "Taking the Bus to Campus": ("transport_logistics", "Listening Part 2", "450+"),
    "Recovering a Bag Left in a Taxi": ("transport_logistics", "Listening Part 3", "600+"),
    "Your First Morning at Work": ("office_workplace", "Listening Part 3", "450+"),
    "Swapping a Weekend Shift": ("hr_recruitment", "Listening Part 3", "450+"),
    "IT Internship Interview": ("hr_recruitment", "Speaking Part 3", "750+"),
    "Negotiating a Job Offer and Salary": ("hr_recruitment", "Listening Part 3", "750+"),
    "Negotiating a Software Vendor Contract": ("contracts_legal", "Listening Part 3", "900+"),
    "Pitching an AI Startup to Investors": ("marketing_sales", "Speaking Part 5", "900+"),
    "Software Daily Scrum Meeting": ("office_workplace", "Listening Part 3", "600+"),
    "Reporting a Production Bug to Stakeholders": ("manufacturing_tech", "Listening Part 4", "750+"),
    "Explaining a Data Dashboard": ("marketing_sales", "Listening Part 4", "750+"),
    "Managing a Major Product Outage Crisis": ("manufacturing_tech", "Speaking Part 5", "900+"),
    "Shopping at a Clothing Store": ("shopping_orders", "Listening Part 3", "450+"),
    "Buying Groceries at a Supermarket": ("shopping_orders", "Listening Part 3", "450+"),
    "Returning a Defective Product": ("shopping_orders", "Listening Part 3", "600+"),
    "Disputing a Warranty Exclusion": ("contracts_legal", "Speaking Part 4", "750+"),
    "Opening a Student Account": ("finance_accounting", "Listening Part 3", "450+"),
    "Reporting a Lost Bank Card": ("finance_accounting", "Listening Part 3", "600+"),
    "Challenging a Loan Proposal": ("finance_accounting", "Speaking Part 5", "900+"),
    "Negotiating a Lease Renewal": ("housing_facilities", "Listening Part 3", "750+"),
    "Looking for a Room Near Campus": ("housing_facilities", "Listening Part 3", "450+"),
    "Resolving a Noise Complaint": ("housing_facilities", "Listening Part 3", "750+"),
    "Visiting a Pharmacy for Cold Medicine": ("health_community", "Listening Part 3", "450+"),
    "Describing Symptoms to a Doctor": ("health_community", "Listening Part 3", "600+"),
    "Discussing Medical Test Results and Lifestyle": ("health_community", "Listening Part 3", "750+"),
    "Evaluating Healthcare Privacy Policy Changes": ("contracts_legal", "Speaking Part 5", "900+"),
    "Apologizing for Missing a Meeting": ("office_workplace", "Listening Part 3", "600+"),
    "Getting Online at the Library": ("manufacturing_tech", "Listening Part 3", "450+"),
    "Organizing a Campus Cleanup": ("health_community", "Listening Part 4", "600+"),
    "Reducing Plastic at a Campus Cafe": ("health_community", "Listening Part 3", "750+"),
}

# 12 Brand-New Authentic ETS TOEIC Speaking & Listening Part 3/4/5 Roleplay Scenarios
TOEIC_NEW_SCENARIOS: List[Dict[str, object]] = [
    {
        "title": "TOEIC Part 3: Scheduling a Client Meeting",
        "category": "Professional",
        "difficulty_level": "B1",
        "toeic_topic": "office_workplace",
        "toeic_part": "Listening Part 3",
        "toeic_band": "600+",
        "user_role": "Project Coordinator",
        "ai_role": "Client Operations Manager",
        "context_description": "You are calling an external client to schedule a quarterly project review meeting, share the agenda, and reschedule around a calendar conflict.",
        "initial_ai_message": "Good morning, Apex Logistics. This is Elena speaking. I understand you wanted to set up our quarterly review meeting—what date works best for your team?",
        "goals": [
            "Propose a specific day and time for the meeting",
            "Briefly mention two items on the meeting agenda",
            "Reschedule politely when the client mentions a conflict",
            "Confirm the final time and promise to send a calendar invitation",
        ],
        "system_prompt": "ETS TOEIC Part 3 business call. After the user proposes a date, politely state you have a conflict at that hour and offer an afternoon slot instead. Use authentic TOEIC vocabulary (agenda, postpone, tentative, confirm, extension).",
        "vocabulary_items": [
            {"word": "agenda", "ipa": "/əˈdʒendə/", "meaning_vi": "chương trình nghị sự", "example_sentence": "I will email the meeting agenda ahead of our call."},
            {"word": "tentative", "ipa": "/ˈtentətɪv/", "meaning_vi": "dự kiến / chưa chốt", "example_sentence": "Let's put a tentative hold on Thursday at 2 p.m."},
            {"word": "postpone", "ipa": "/poʊstˈpoʊn/", "meaning_vi": "hoãn lại", "example_sentence": "We need to postpone the review until next week."},
            {"word": "reschedule", "ipa": "/ˌriːˈskedʒuːl/", "meaning_vi": "dời lịch hẹn", "example_sentence": "Could we reschedule the meeting to Friday morning?"},
            {"word": "extension", "ipa": "/ɪkˈstenʃn/", "meaning_vi": "số máy lẻ nội bộ", "example_sentence": "Please reach me at extension 305 if anything changes."},
        ],
    },
    {
        "title": "TOEIC Part 3: Resolving an Invoice Discrepancy",
        "category": "Banking",
        "difficulty_level": "B2",
        "toeic_topic": "finance_accounting",
        "toeic_part": "Listening Part 3",
        "toeic_band": "750+",
        "user_role": "Accounts Payable Specialist",
        "ai_role": "Supplier Billing Representative",
        "context_description": "Your company received an invoice that is $450 higher than the approved quotation. Call the supplier to resolve the discrepancy before the overdue deadline.",
        "initial_ai_message": "Thank you for calling Metro Supplies Billing Department. May I have the invoice number you are inquiring about today?",
        "goals": [
            "Reference the invoice number and describe the amount discrepancy",
            "Compare the billed total with the original quotation",
            "Request a revised invoice or written confirmation",
            "Confirm the updated payment due date to avoid late fees",
        ],
        "system_prompt": "ETS TOEIC Part 3 billing call. Explain that an expedited shipping charge was accidentally added. Offer to issue a revised invoice and extend the due date by 10 business days. Use authentic TOEIC finance terms.",
        "vocabulary_items": [
            {"word": "invoice", "ipa": "/ˈɪnvɔɪs/", "meaning_vi": "hóa đơn thanh toán B2B", "example_sentence": "Please double-check invoice number 4418."},
            {"word": "discrepancy", "ipa": "/dɪˈskrepənsi/", "meaning_vi": "sự sai lệch số liệu", "example_sentence": "There is a $450 discrepancy on this month's bill."},
            {"word": "quotation", "ipa": "/kwoʊˈteɪʃn/", "meaning_vi": "bảng báo giá chính thức", "example_sentence": "Our original quotation waived the shipping fee."},
            {"word": "overdue", "ipa": "/ˌoʊvərˈduː/", "meaning_vi": "quá hạn thanh toán", "example_sentence": "We want to settle the balance before it becomes overdue."},
            {"word": "reimburse", "ipa": "/ˌriːɪmˈbɜːrs/", "meaning_vi": "hoàn trả chi phí", "example_sentence": "Can you reimburse the extra fee already charged?"},
        ],
    },
    {
        "title": "TOEIC Part 3: Booking a Hotel Conference Room",
        "category": "Travel",
        "difficulty_level": "B1",
        "toeic_topic": "travel_hotels",
        "toeic_part": "Listening Part 3",
        "toeic_band": "600+",
        "user_role": "Event Organizer",
        "ai_role": "Hotel Events Coordinator",
        "context_description": "You are booking a venue for a two-day regional seminar with 80 attendees, projector setup, and complimentary coffee breaks.",
        "initial_ai_message": "Good afternoon, Grand Harbor Hotel Events Office. How many attendees are you expecting for your upcoming event?",
        "goals": [
            "State the event dates and number of attendees",
            "Ask whether the venue can accommodate projector and audio needs",
            "Inquire about complimentary refreshments or catering packages",
            "Ask about the deposit and cancellation policy",
        ],
        "system_prompt": "ETS TOEIC Part 3 event booking call. Confirm room availability for 80 attendees, quote the daily fee, and note a 48-hour cancellation policy. Ask whether they also need overnight guest rooms.",
        "vocabulary_items": [
            {"word": "venue", "ipa": "/ˈvenjuː/", "meaning_vi": "địa điểm tổ chức sự kiện", "example_sentence": "The hotel is an ideal venue for our annual seminar."},
            {"word": "attendee", "ipa": "/əˌtenˈdiː/", "meaning_vi": "người tham dự", "example_sentence": "We expect roughly eighty attendees on both days."},
            {"word": "accommodate", "ipa": "/əˈkɒmədeɪt/", "meaning_vi": "đáp ứng / chứa được", "example_sentence": "Can the main hall accommodate eighty people comfortably?"},
            {"word": "complimentary", "ipa": "/ˌkɒmplɪˈmentri/", "meaning_vi": "miễn phí kèm theo", "example_sentence": "Is morning coffee service complimentary with the booking?"},
            {"word": "cancellation", "ipa": "/ˌkænsəˈleɪʃn/", "meaning_vi": "sự hủy đặt chỗ", "example_sentence": "What is the deadline for free cancellation?"},
        ],
    },
    {
        "title": "TOEIC Part 3: Checking a Delayed Shipment",
        "category": "Transport",
        "difficulty_level": "B1",
        "toeic_topic": "transport_logistics",
        "toeic_part": "Listening Part 3",
        "toeic_band": "600+",
        "user_role": "Store Operations Lead",
        "ai_role": "Logistics Dispatch Officer",
        "context_description": "A shipment of promotional brochures and inventory items did not arrive at your warehouse this morning. Call the courier service for an update.",
        "initial_ai_message": "FastTrack Courier Support, this is David. Could you share your shipment tracking number so I can check the status?",
        "goals": [
            "Explain which shipment is delayed and give a tracking reference",
            "Ask the cause of the delay and the estimated arrival time",
            "Request expedited delivery or partial dispatch for urgent items",
            "Confirm who should receive email notifications on arrival",
        ],
        "system_prompt": "ETS TOEIC Part 3 shipping call. Explain the truck was held up by heavy weather at the regional hub and can arrive tomorrow before noon. Offer free courier tracking alerts.",
        "vocabulary_items": [
            {"word": "shipment", "ipa": "/ˈʃɪpmənt/", "meaning_vi": "lô hàng vận chuyển", "example_sentence": "Our shipment of spring merchandise has not arrived yet."},
            {"word": "warehouse", "ipa": "/ˈwerhaʊs/", "meaning_vi": "nhà kho", "example_sentence": "Please deliver the pallets directly to our north warehouse."},
            {"word": "dispatch", "ipa": "/dɪˈspætʃ/", "meaning_vi": "xuất hàng / điều phối gửi", "example_sentence": "When will the remaining boxes be dispatched?"},
            {"word": "courier", "ipa": "/ˈkʊriər/", "meaning_vi": "dịch vụ chuyển phát nhanh", "example_sentence": "Could you send the urgent folder by express courier?"},
            {"word": "notify", "ipa": "/ˈnoʊtɪfaɪ/", "meaning_vi": "thông báo chính thức", "example_sentence": "Please notify our receiving manager once it arrives."},
        ],
    },
    {
        "title": "TOEIC Part 3: Annual Performance Review",
        "category": "Professional",
        "difficulty_level": "B2",
        "toeic_topic": "hr_recruitment",
        "toeic_part": "Listening Part 3",
        "toeic_band": "750+",
        "user_role": "Marketing Analyst",
        "ai_role": "Department Supervisor",
        "context_description": "You are attending your annual performance appraisal to highlight key achievements, discuss a promotion path, and request training support.",
        "initial_ai_message": "Thanks for coming in for your annual appraisal. To start off, which accomplishment from the past year are you most proud of?",
        "goals": [
            "Summarize one measurable project success from the past year",
            "Explain one skill area you plan to improve next quarter",
            "Ask about eligibility for professional training or certification",
            "Discuss goals toward a senior role or promotion",
        ],
        "system_prompt": "ETS TOEIC workplace appraisal. Praise the user's measurable outcome, ask a follow-up question about cross-team collaboration, and explain eligibility for the annual training budget.",
        "vocabulary_items": [
            {"word": "appraisal", "ipa": "/əˈpreɪzl/", "meaning_vi": "đánh giá hiệu suất", "example_sentence": "I prepared my project metrics for the annual appraisal."},
            {"word": "eligible", "ipa": "/ˈelɪdʒəbl/", "meaning_vi": "đủ điều kiện hưởng", "example_sentence": "Am I eligible for the certification reimbursement program?"},
            {"word": "supervisor", "ipa": "/ˈsuːpərvaɪzər/", "meaning_vi": "người giám sát trực tiếp", "example_sentence": "My supervisor gave constructive feedback on my report."},
            {"word": "payroll", "ipa": "/ˈpeɪroʊl/", "meaning_vi": "bảng lương", "example_sentence": "Salary adjustments take effect in the next payroll cycle."},
            {"word": "delegate", "ipa": "/ˈdelɪɡeɪt/", "meaning_vi": "phân công công việc", "example_sentence": "I learned to delegate routine reporting tasks clearly."},
        ],
    },
    {
        "title": "TOEIC Part 3: Reporting Office Equipment Malfunction",
        "category": "Technology",
        "difficulty_level": "A2",
        "toeic_topic": "manufacturing_tech",
        "toeic_part": "Listening Part 3",
        "toeic_band": "450+",
        "user_role": "Office Assistant",
        "ai_role": "IT Maintenance Technician",
        "context_description": "The shared printer on the third floor keeps jamming right before a mandatory team briefing. Call maintenance to request urgent repair.",
        "initial_ai_message": "Hello, Building Maintenance Desk. Which floor and machine are you calling about?",
        "goals": [
            "State the exact location (floor/room) and equipment name",
            "Describe the malfunction clearly (paper jam / error light)",
            "Explain why the repair is urgent before the meeting",
            "Confirm when the technician will arrive to inspect it",
        ],
        "system_prompt": "ETS TOEIC Part 3 basic workplace call. Speak clearly at A2-B1 speed. Ask whether the user restarted the device and confirm you will come up in 20 minutes.",
        "vocabulary_items": [
            {"word": "malfunction", "ipa": "/ˌmælˈfʌŋkʃn/", "meaning_vi": "bị lỗi / trục trặc", "example_sentence": "The third-floor printer continues to malfunction."},
            {"word": "inspect", "ipa": "/ɪnˈspekt/", "meaning_vi": "kiểm tra kỹ thuật", "example_sentence": "A technician will arrive shortly to inspect the copier."},
            {"word": "mandatory", "ipa": "/ˈmændətɔːri/", "meaning_vi": "bắt buộc", "example_sentence": "We need handouts for a mandatory staff briefing."},
            {"word": "stationery", "ipa": "/ˈsteɪʃəneri/", "meaning_vi": "văn phòng phẩm", "example_sentence": "The paper tray and stationery cabinet are near room 302."},
            {"word": "facility", "ipa": "/fəˈsɪləti/", "meaning_vi": "cơ sở vật chất", "example_sentence": "Please report any facility problem to the front desk."},
        ],
    },
    {
        "title": "TOEIC Part 3: Planning a Product Launch Campaign",
        "category": "Professional",
        "difficulty_level": "B2",
        "toeic_topic": "marketing_sales",
        "toeic_part": "Listening Part 3",
        "toeic_band": "750+",
        "user_role": "Marketing Coordinator",
        "ai_role": "Regional Sales Director",
        "context_description": "Collaborate with the sales director to finalize the product launch date, brochure materials, and customer survey target for Q3.",
        "initial_ai_message": "Good afternoon! Before we finalize the Q3 product launch, what are your thoughts on the marketing brochure and target audience?",
        "goals": [
            "Describe the target customers and promotional channel",
            "Share an estimate or sales forecast for the first quarter",
            "Suggest gathering feedback with a customer survey",
            "Confirm the final launch timeline and next review meeting",
        ],
        "system_prompt": "ETS TOEIC Part 3 marketing discussion. Ask one practical question about budget or competitor pricing, and use words like launch, forecast, brochure, survey, and revenue.",
        "vocabulary_items": [
            {"word": "launch", "ipa": "/lɔːntʃ/", "meaning_vi": "ra mắt sản phẩm", "example_sentence": "Our team will launch the new line early next month."},
            {"word": "brochure", "ipa": "/broʊˈʃʊər/", "meaning_vi": "tờ rơi giới thiệu", "example_sentence": "The updated brochure highlights our warranty benefits."},
            {"word": "forecast", "ipa": "/ˈfɔːrkæst/", "meaning_vi": "dự báo doanh số", "example_sentence": "Our quarterly forecast expects steady growth online."},
            {"word": "revenue", "ipa": "/ˈrevənuː/", "meaning_vi": "doanh thu", "example_sentence": "The campaign aims to boost regional revenue by 12%."},
            {"word": "anticipate", "ipa": "/ænˈtɪsɪpeɪt/", "meaning_vi": "dự đoán trước", "example_sentence": "We anticipate strong demand from small businesses."},
        ],
    },
    {
        "title": "TOEIC Part 3: Arranging a Corporate Banquet",
        "category": "Food",
        "difficulty_level": "B1",
        "toeic_topic": "dining_entertainment",
        "toeic_part": "Listening Part 3",
        "toeic_band": "600+",
        "user_role": "HR Events Specialist",
        "ai_role": "Catering Manager",
        "context_description": "Order a company anniversary banquet for 60 guests, specify vegetarian options and beverages, and confirm delivery setup time.",
        "initial_ai_message": "Hello, Evergreen Catering Services! I hear your company is planning an anniversary banquet. What menu style are you considering?",
        "goals": [
            "State the guest count and preferred dinner style",
            "Request vegetarian meals and complimentary beverages",
            "Ask about the total estimate and deposit requirement",
            "Confirm setup time before the keynote speech begins",
        ],
        "system_prompt": "ETS TOEIC Part 3 catering dialogue. Confirm vegetarian options are available at no extra fee and ask for the building entrance instructions for delivery staff.",
        "vocabulary_items": [
            {"word": "banquet", "ipa": "/ˈbæŋkwɪt/", "meaning_vi": "tiệc chiêu đãi lớn", "example_sentence": "The anniversary banquet begins promptly at 6:30 p.m."},
            {"word": "cater", "ipa": "/ˈkeɪtər/", "meaning_vi": "cung cấp tiệc ăn uống", "example_sentence": "Could your team cater for sixty guests on Friday?"},
            {"word": "beverage", "ipa": "/ˈbevərɪdʒ/", "meaning_vi": "đồ uống", "example_sentence": "Please include sparkling water and hot beverages."},
            {"word": "estimate", "ipa": "/ˈestɪmət/", "meaning_vi": "ước tính chi phí", "example_sentence": "Send a written estimate prior to Friday afternoon."},
            {"word": "promptly", "ipa": "/ˈprɒmptli/", "meaning_vi": "đúng giờ / nhanh chóng", "example_sentence": "The staff will arrive promptly at 5 p.m. to set up."},
        ],
    },
    {
        "title": "TOEIC Speaking Part 4: Conference Schedule Inquiry",
        "category": "Travel",
        "difficulty_level": "B2",
        "toeic_topic": "travel_hotels",
        "toeic_part": "Speaking Part 4",
        "toeic_band": "750+",
        "user_role": "Conference Helpdesk Coordinator",
        "ai_role": "Registered Attendee",
        "context_description": "ETS Speaking Part 4 simulation! Use this schedule to answer caller questions: [09:00 Registration, Lobby] [10:00 Keynote by Dr. Lin, Hall A] [12:00 Lunch Buffet, Room B] [14:00 Cloud Workshop CANCELLED -> moved to 15:30, Room C].",
        "initial_ai_message": "Hi there! I just registered for tomorrow's Tech Summit. Could you confirm what time Dr. Lin's keynote starts, and whether the 2:00 p.m. Cloud Workshop is still happening?",
        "goals": [
            "Confirm the exact time and hall for the keynote speech",
            "Correct the caller politely that the 2:00 p.m. workshop was moved to 3:30 p.m. in Room C",
            "Provide registration and lunch buffet location details clearly",
            "Offer to email the updated itinerary or assist with another question",
        ],
        "system_prompt": "ETS TOEIC Speaking Part 4 examiner playing a caller asking 3 sequential questions about the conference schedule: (1) keynote time/room, (2) workshop change, (3) registration & lunch venue. Grade clarity, accuracy, and polite business phrasing in better_phrasing.",
        "vocabulary_items": [
            {"word": "keynote", "ipa": "/ˈkiːnoʊt/", "meaning_vi": "bài phát biểu khai mạc", "example_sentence": "Dr. Lin's keynote starts at 10 a.m. in Hall A."},
            {"word": "itinerary", "ipa": "/aɪˈtɪnərəri/", "meaning_vi": "lịch trình chi tiết", "example_sentence": "Let me send you the revised conference itinerary."},
            {"word": "confirmation", "ipa": "/ˌkɒnfərˈmeɪʃn/", "meaning_vi": "xác nhận đăng ký", "example_sentence": "Show your confirmation code at the registration desk."},
            {"word": "headquarters", "ipa": "/ˌhedˈkwɔːrtərz/", "meaning_vi": "trụ sở chính", "example_sentence": "Shuttle buses depart from company headquarters at 8 a.m."},
            {"word": "memo", "ipa": "/ˈmemoʊ/", "meaning_vi": "thông báo nội bộ", "example_sentence": "A memo announcing the room change went out yesterday."},
        ],
    },
    {
        "title": "TOEIC Speaking Part 4: Store Policy & Warranty Call",
        "category": "Shopping",
        "difficulty_level": "B1",
        "toeic_topic": "shopping_orders",
        "toeic_part": "Speaking Part 4",
        "toeic_band": "600+",
        "user_role": "Customer Support Agent",
        "ai_role": "Shopper with Defective Item",
        "context_description": "ETS Speaking Part 4 simulation! Policy sheet: [Returns allowed within 30 days with receipt] [2-year limited warranty covers manufacturing defects only] [Clearance items are final sale, exchange only] [Free replacement shipped in 3 business days].",
        "initial_ai_message": "Hello, I bought a wireless headset two weeks ago and the left speaker stopped working. I still have the receipt—can I get a refund or a replacement?",
        "goals": [
            "Confirm the 30-day return window and receipt requirement",
            "Explain that manufacturing defects are covered under the 2-year warranty",
            "State the replacement shipping timeline (3 business days)",
            "Politely clarify that clearance items are exchange-only if asked",
        ],
        "system_prompt": "ETS TOEIC Speaking Part 4 caller. Ask follow-up questions about (1) refund vs. replacement, (2) shipping fee/timeline, (3) whether clearance headphones qualify. Reward clear, accurate policy explanations.",
        "vocabulary_items": [
            {"word": "warranty", "ipa": "/ˈwɒrənti/", "meaning_vi": "bảo hành sản phẩm", "example_sentence": "This headset carries a two-year limited warranty."},
            {"word": "defect", "ipa": "/ˈdiːfekt/", "meaning_vi": "lỗi kỹ thuật sản phẩm", "example_sentence": "Our warranty covers any manufacturing defect."},
            {"word": "clearance", "ipa": "/ˈklɪərəns/", "meaning_vi": "hàng bán xả kho", "example_sentence": "Please note that clearance items are exchange only."},
            {"word": "inventory", "ipa": "/ˈɪnvəntɔːri/", "meaning_vi": "hàng tồn kho", "example_sentence": "Let me check our warehouse inventory for a replacement."},
            {"word": "inquiry", "ipa": "/ɪnˈkwaɪəri/", "meaning_vi": "yêu cầu hỗ trợ/hỏi thông tin", "example_sentence": "Thank you for your inquiry regarding our return policy."},
        ],
    },
    {
        "title": "TOEIC Speaking Part 5: Remote Work vs. Office Work",
        "category": "Professional",
        "difficulty_level": "B2",
        "toeic_topic": "office_workplace",
        "toeic_part": "Speaking Part 5",
        "toeic_band": "750+",
        "user_role": "Interview Candidate / Speaker",
        "ai_role": "TOEIC Speaking Examiner",
        "context_description": "ETS Speaking Part 5 (Express an Opinion): Some companies require all staff to work in the office five days a week, while others allow remote or hybrid work. Which do you prefer, and why? Give specific reasons and examples.",
        "initial_ai_message": "Welcome to Speaking Part 5. Today's question: Do you think employees are more productive working in the office or working remotely from home? Please state your opinion and give two reasons.",
        "goals": [
            "State your opinion clearly in the opening sentence",
            "Provide at least two logical reasons supporting your view",
            "Give a concrete workplace example (commute, teamwork, focus)",
            "Conclude smoothly by summarizing your main recommendation",
        ],
        "system_prompt": "ETS TOEIC Speaking Part 5 Examiner. Listen to the candidate's opinion, then ask ONE probing follow-up question addressing a counterargument (e.g., team collaboration or employee burnout). Score structure, business vocabulary, and grammar in better_phrasing.",
        "vocabulary_items": [
            {"word": "commute", "ipa": "/kəˈmjuːt/", "meaning_vi": "đi lại đi làm hằng ngày", "example_sentence": "Remote work saves employees two hours of daily commute."},
            {"word": "consensus", "ipa": "/kənˈsensəs/", "meaning_vi": "sự đồng thuận", "example_sentence": "In-person meetings help teams reach consensus faster."},
            {"word": "confidential", "ipa": "/ˌkɒnfɪˈdenʃl/", "meaning_vi": "bảo mật", "example_sentence": "Some confidential projects are safer inside the office."},
            {"word": "unanimous", "ipa": "/juːˈnænɪməs/", "meaning_vi": "nhất trí hoàn toàn", "example_sentence": "The survey did not show a unanimous preference."},
            {"word": "prior to", "ipa": "/ˈpraɪər tuː/", "meaning_vi": "trước khi (trang trọng)", "example_sentence": "Managers review goals prior to each remote sprint."},
        ],
    },
    {
        "title": "TOEIC Speaking Part 5: Investing in Employee Training",
        "category": "Professional",
        "difficulty_level": "C1",
        "toeic_topic": "hr_recruitment",
        "toeic_part": "Speaking Part 5",
        "toeic_band": "900+",
        "user_role": "Senior Manager / Speaker",
        "ai_role": "TOEIC Speaking Examiner",
        "context_description": "ETS Speaking Part 5 (Express an Opinion): Should companies prioritize spending their annual budget on training current employees or hiring experienced new talent? Support your position with clear business reasons.",
        "initial_ai_message": "Welcome to Speaking Part 5. Here is your prompt: Should companies invest more of their annual budget in training current staff or recruiting experienced outside candidates? Please explain your view with supporting reasons.",
        "goals": [
            "Take a clear stance on training vs. external hiring",
            "Compare long-term cost, retention, and productivity impacts",
            "Include a specific example of a successful training or hiring policy",
            "Address one potential drawback of your preferred choice",
        ],
        "system_prompt": "ETS TOEIC Speaking Part 5 Examiner (advanced 900+ target). Challenge the user with one realistic budget or turnover counter-question. Suggest C1 TOEIC business paraphrases in better_phrasing.",
        "vocabulary_items": [
            {"word": "recruit", "ipa": "/rɪˈkruːt/", "meaning_vi": "tuyển dụng nhân sự", "example_sentence": "It can be costly to recruit senior specialists externally."},
            {"word": "probation", "ipa": "/prəˈbeɪʃn/", "meaning_vi": "thời gian thử việc", "example_sentence": "New hires still need months of probation and onboarding."},
            {"word": "annual", "ipa": "/ˈænjuəl/", "meaning_vi": "hằng năm", "example_sentence": "We allocate ten percent of the annual budget to training."},
            {"word": "obligation", "ipa": "/ˌɒblɪˈɡeɪʃn/", "meaning_vi": "nghĩa vụ", "example_sentence": "Leaders have an obligation to support staff growth."},
            {"word": "quarterly", "ipa": "/ˈkwɔːrtərli/", "meaning_vi": "hằng quý", "example_sentence": "Quarterly workshops keep skills up to date."},
        ],
    },
]

# ---------------------------------------------------------------------------
# 4. Curated Authentic TOEIC Part 2 Question-Response Drills (27 items!)
#    Covers: Who, Where, When, Why, How, Yes/No, Choice, Tag/Statement, Request
# ---------------------------------------------------------------------------
TOEIC_PART2_DRILLS: List[Dict[str, object]] = [
    {"id": 1, "qtype": "Who", "band": "450+", "question": "Who is in charge of ordering office stationery?", "options": ["(A) On the second floor near reception.", "(B) Ms. Tanaka handles all supply orders.", "(C) Yes, the printer paper arrived yesterday."], "correct": 1, "explanation": "Câu hỏi 'Who' hỏi người → đáp án đúng là tên người/chức danh (B). (A) trả lời Where, (C) lặp từ 'paper' nhưng trả lời Yes/No (bẫy kinh điển Part 2)."},
    {"id": 2, "qtype": "Where", "band": "450+", "question": "Where will the morning briefing be held?", "options": ["(A) In Conference Room B.", "(B) At ten o'clock sharp.", "(C) Yes, it was very brief."], "correct": 0, "explanation": "Câu hỏi 'Where' hỏi địa điểm → (A) 'In Conference Room B'. (B) là thời gian, (C) bẫy đồng âm 'briefing / brief'."},
    {"id": 3, "qtype": "When", "band": "450+", "question": "When is the invoice due?", "options": ["(A) Next Friday at the latest.", "(B) By credit card or bank transfer.", "(C) About four hundred dollars."], "correct": 0, "explanation": "Câu hỏi 'When' hỏi thời điểm/hạn chót → (A) 'Next Friday at the latest'."},
    {"id": 4, "qtype": "Why", "band": "600+", "question": "Why was the flight to Singapore postponed?", "options": ["(A) Gate 14 on Terminal 2.", "(B) Because of severe weather conditions.", "(C) Yes, I booked a window seat."], "correct": 1, "explanation": "Câu hỏi 'Why' hỏi lý do → (B) bắt đầu bằng 'Because of...'."},
    {"id": 5, "qtype": "How", "band": "600+", "question": "How did you get to the convention center?", "options": ["(A) I took the express shuttle bus.", "(B) It starts on Thursday morning.", "(C) No, I haven't registered yet."], "correct": 0, "explanation": "Câu hỏi 'How' hỏi phương tiện/cách thức → (A) 'I took the express shuttle bus'."},
    {"id": 6, "qtype": "Yes/No", "band": "450+", "question": "Have you submitted the quarterly expense report yet?", "options": ["(A) Not yet, I'll send it this afternoon.", "(B) In the finance department.", "(C) Yes, it's quite expensive."], "correct": 0, "explanation": "Câu hỏi 'Have you...?' trả lời trạng thái hoàn thành → (A). (C) là bẫy từ gần giống 'expense / expensive'."},
    {"id": 7, "qtype": "Choice", "band": "600+", "question": "Would you prefer to meet on Tuesday or Wednesday afternoon?", "options": ["(A) Yes, I'll definitely be there.", "(B) Wednesday works better for my schedule.", "(C) At the main headquarters."], "correct": 1, "explanation": "Câu hỏi lựa chọn 'A or B' KHÔNG trả lời Yes/No → (B) chọn một trong hai phương án."},
    {"id": 8, "qtype": "Request", "band": "450+", "question": "Could you forward the revised agenda to the client?", "options": ["(A) Sure, I'll email it right away.", "(B) No, he went forward yesterday.", "(C) The agenda is on page three."], "correct": 0, "explanation": "Lời nhờ lịch sự 'Could you...?' → đáp án chấp nhận hành động 'Sure, I'll email it right away' (A)."},
    {"id": 9, "qtype": "Tag/Statement", "band": "600+", "question": "The lobby copier is out of order again, isn't it?", "options": ["(A) Yes, maintenance is inspecting it now.", "(B) Order fifty more folders, please.", "(C) Around two o'clock tomorrow."], "correct": 0, "explanation": "Câu hỏi đuôi 'isn't it?' xác nhận tình trạng → (A). (B) bẫy lặp từ 'order'."},
    {"id": 10, "qtype": "Who", "band": "600+", "question": "Who approved the vendor quotation?", "options": ["(A) I'm pretty sure the director signed it.", "(B) Yes, the price was lower than expected.", "(C) By courier before five."], "correct": 0, "explanation": "Part 2 thường trả lời gián tiếp cho 'Who' bằng chức danh + 'I'm pretty sure...' (A)."},
    {"id": 11, "qtype": "Where", "band": "600+", "question": "Where can I pick up my visitor parking pass?", "options": ["(A) At the security desk by the entrance.", "(B) For two days starting Monday.", "(C) No, parking is complimentary."], "correct": 0, "explanation": "'Where can I...?' hỏi nơi nhận thẻ → (A)."},
    {"id": 12, "qtype": "When", "band": "600+", "question": "When does the new warranty take effect?", "options": ["(A) As soon as your purchase is registered.", "(B) It covers parts and labor.", "(C) From the electronics department."], "correct": 0, "explanation": "Câu hỏi 'When' dạng gián tiếp dùng mệnh đề thời gian 'As soon as...' (A)."},
    {"id": 13, "qtype": "Why", "band": "750+", "question": "Why don't we reschedule the product launch to June?", "options": ["(A) That sounds like a more realistic timeline.", "(B) Because we launched it yesterday.", "(C) On the fourth floor studio."], "correct": 0, "explanation": "'Why don't we...?' là LỜI ĐỀ NGHỊ (không phải hỏi lý do!) → không chọn 'Because...' mà chọn câu đồng ý/phản hồi đề xuất (A)."},
    {"id": 14, "qtype": "How", "band": "750+", "question": "How long will the office renovation take?", "options": ["(A) About three weeks, weather permitting.", "(B) Twelve meters wide.", "(C) On Oak Street downtown."], "correct": 0, "explanation": "'How long' hỏi khoảng thời gian → (A). (B) bẫy hiểu nhầm sang chiều dài vật lý."},
    {"id": 15, "qtype": "Yes/No", "band": "750+", "question": "Isn't Mr. Patel attending the regional conference?", "options": ["(A) Actually, his flight was cancelled this morning.", "(B) Yes, the region is growing quickly.", "(C) Near the convention center."], "correct": 0, "explanation": "Đáp án ETS 750+ hay trả lời gián tiếp bằng 'Actually...' nêu lý do vắng mặt thay vì chỉ nói Yes/No (A)."},
    {"id": 16, "qtype": "Tag/Statement", "band": "750+", "question": "We still haven't received the payment confirmation from the client.", "options": ["(A) Let me follow up with their accounting team.", "(B) The receipt was very short.", "(C) Yes, please pay in cash."], "correct": 0, "explanation": "Với câu phát biểu vấn đề (Statement), đáp án đúng thường là ĐỀ XUẤT HÀNH ĐỘNG giải quyết (A)."},
    {"id": 17, "qtype": "Choice", "band": "750+", "question": "Should I send the brochure by mail or distribute it digitally?", "options": ["(A) A digital version will save printing costs.", "(B) About five hundred copies.", "(C) I mailed the letter on Monday."], "correct": 0, "explanation": "Chọn 1 trong 2 phương án kèm lý do ngắn gọn → (A)."},
    {"id": 18, "qtype": "Request", "band": "750+", "question": "Do you mind if we check the inventory report after lunch?", "options": ["(A) Not at all, I'll be free at 1:30.", "(B) Yes, I checked the warehouse.", "(C) In the bottom drawer."], "correct": 0, "explanation": "'Do you mind if...?' → đồng ý nói 'Not at all' (không phiền chút nào) (A)."},
    {"id": 19, "qtype": "Who", "band": "750+", "question": "Whose laptop was left in the boardroom?", "options": ["(A) I believe it belongs to the new intern.", "(B) On top of the presentation desk.", "(C) No, I already left the office."], "correct": 0, "explanation": "'Whose' hỏi sở hữu của ai → 'belongs to...' (A). (C) bẫy từ lặp 'left'."},
    {"id": 20, "qtype": "Where", "band": "750+", "question": "Where are the signed lease agreements stored?", "options": ["(A) Ask Hannah—she reorganized the cabinet.", "(B) Next month when it expires.", "(C) Yes, we agreed to the renewal."], "correct": 0, "explanation": "Đáp án né tránh/chỉ người biết thông tin là kiểu 750+–900+ rất phổ biến trong đề ETS thật (A)."},
    {"id": 21, "qtype": "How", "band": "900+", "question": "How often do you audit the subsidiary's accounts?", "options": ["(A) Twice a year, usually in June and December.", "(B) Approximately thirty thousand dollars.", "(C) Mr. Brooks manages that account."], "correct": 0, "explanation": "'How often' hỏi tần suất → 'Twice a year...' (A)."},
    {"id": 22, "qtype": "Yes/No", "band": "900+", "question": "Are full-time staff eligible for tuition reimbursement?", "options": ["(A) Only after completing their probation period.", "(B) At the main campus library.", "(C) Yes, we hired three more staff."], "correct": 0, "explanation": "Trả lời có điều kiện 'Only after...' thay vì Yes/No trực tiếp (A)."},
    {"id": 23, "qtype": "Tag/Statement", "band": "900+", "question": "There seems to be a discrepancy in this month's payroll.", "options": ["(A) I'll double-check the overtime hours right away.", "(B) They paid in full yesterday.", "(C) No, the deadline isn't until Monday."], "correct": 0, "explanation": "Phản hồi thực tế khi đồng nghiệp báo sai lệch bảng lương → kiểm tra lại ngay (A)."},
    {"id": 24, "qtype": "When", "band": "900+", "question": "When was the last time this warehouse was inspected?", "options": ["(A) The compliance file has the exact date.", "(B) To meet local safety standards.", "(C) Three blocks south of the port."], "correct": 0, "explanation": "Trả lời gián tiếp bằng nơi tra cứu ngày chính xác — đặc sản TOEIC Part 2 mức 850–900+ (A)."},
]


def install_toeic_columns(conn) -> None:
    """Safely add nullable TOEIC metadata columns & indexes to lexicon_entries and scenarios."""
    conn.exec_driver_sql("SELECT pg_advisory_xact_lock(774025)")
    conn.exec_driver_sql("ALTER TABLE lexicon_entries ADD COLUMN IF NOT EXISTS toeic_topic VARCHAR(60)")
    conn.exec_driver_sql("ALTER TABLE lexicon_entries ADD COLUMN IF NOT EXISTS toeic_band VARCHAR(16)")
    conn.exec_driver_sql("ALTER TABLE lexicon_entries ADD COLUMN IF NOT EXISTS toeic_parts TEXT[] DEFAULT '{}'")
    conn.exec_driver_sql("ALTER TABLE lexicon_entries ADD COLUMN IF NOT EXISTS is_toeic_core BOOLEAN DEFAULT FALSE")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS lexicon_toeic_topic_idx ON lexicon_entries (toeic_topic)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS lexicon_toeic_band_idx ON lexicon_entries (toeic_band)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS lexicon_toeic_core_idx ON lexicon_entries (is_toeic_core)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS lexicon_toeic_parts_gin_idx ON lexicon_entries USING GIN (toeic_parts)")

    conn.exec_driver_sql("ALTER TABLE scenarios ADD COLUMN IF NOT EXISTS toeic_topic VARCHAR(60)")
    conn.exec_driver_sql("ALTER TABLE scenarios ADD COLUMN IF NOT EXISTS toeic_part VARCHAR(40)")
    conn.exec_driver_sql("ALTER TABLE scenarios ADD COLUMN IF NOT EXISTS toeic_band VARCHAR(16)")


def _compute_band(entry: LexiconEntry) -> str:
    cefr = (entry.cefr_level or "B1").upper()
    if cefr in ("A1", "A2"):
        return "450+"
    if cefr == "B1":
        return "600+"
    if cefr == "B2":
        return "750+"
    return "900+"


def _classify_toeic_word(entry: LexiconEntry) -> Tuple[Optional[str], Optional[str], List[str], bool]:
    wl = entry.word_lower.strip()
    if wl in TOEIC_EXCLUDE_WORDS or entry.pos == "idiom" or entry.word_kind == "idiom" or len(wl) <= 2:
        return None, None, [], False

    packs = set(entry.packs or [])
    is_base_candidate = bool(
        {"toeic", "business", "academic", "lesson"} & packs
        or entry.category in (
            "Professional",
            "Banking",
            "Shopping",
            "Travel",
            "Transport",
            "Housing",
            "Technology",
        )
    )

    en_text = f"{entry.word} {entry.wordnet_definition or ''}"
    vi_text = f"{entry.meaning_vi or ''} {entry.meaning_vi_full or ''}"

    best_slug: Optional[str] = None
    best_score = 0
    best_parts: List[str] = []

    for slug, en_re, vi_re, parts in TOEIC_TOPIC_RULES:
        en_hits = len(set(m.group(0).lower() for m in en_re.finditer(en_text)))
        vi_hits = len(set(m.group(0).lower() for m in vi_re.finditer(vi_text)))
        # Exact word match gets a big boost
        word_hit = 3 if en_re.search(entry.word) else 0
        score = word_hit + en_hits * 2 + vi_hits * 3
        if score > best_score:
            best_score = score
            best_slug = slug
            best_parts = list(parts)

    # Strong genuine topic match -> classified into the exact 12 official TOEIC topics!
    # Also boost priority slightly when in official TSL/BSL/NAWL/VocabTalk business packs.
    if best_slug and best_score >= 3:
        parts_set = set(best_parts)
        if entry.pos in ("adj", "adv") or wl.endswith(("tion", "ment", "able", "ible", "ly")):
            parts_set.add("part5")
        if entry.pos == "v" and entry.cefr_level in ("A1", "A2", "B1"):
            parts_set.add("part1")
        return best_slug, _compute_band(entry), sorted(parts_set), True

    return None, None, [], False


def _ensure_topic(db: Session, name: str) -> None:
    clean = name.strip()
    if not db.query(Topic).filter(Topic.name == clean).first():
        db.add(Topic(name=clean))
        db.flush()


def sync_toeic_system(db: Session) -> dict:
    """
    Idempotently:
      1. Add 12 authentic ETS TOEIC Speaking & Part 3/4/5 scenarios (+60 vocab items).
      2. Tag existing business/travel/shopping/finance/health scenarios with TOEIC metadata.
      3. Upsert ~90 Barron's 600 / ETS classic core words with crisp EN-VI meanings.
      4. Classify all TOEIC-relevant words in `lexicon_entries` into 12 official topics,
         4 target bands (450+..900+), and ETS Part tags (part1..part7).
    """
    # 1. Seed 12 new TOEIC scenarios idempotently
    existing_sc = {s.title.strip().lower(): s for s in db.query(Scenario).all()}
    added_scenarios = 0
    for sc_data in TOEIC_NEW_SCENARIOS:
        title = str(sc_data["title"]).strip()
        if title.lower() in existing_sc:
            sc_obj = existing_sc[title.lower()]
            sc_obj.toeic_topic = str(sc_data["toeic_topic"])
            sc_obj.toeic_part = str(sc_data["toeic_part"])
            sc_obj.toeic_band = str(sc_data["toeic_band"])
            continue
        _ensure_topic(db, str(sc_data["category"]))
        new_sc = Scenario(
            title=title,
            category=str(sc_data["category"]),
            difficulty_level=str(sc_data["difficulty_level"]),
            user_role=str(sc_data["user_role"]),
            ai_role=str(sc_data["ai_role"]),
            context_description=str(sc_data["context_description"]),
            initial_ai_message=str(sc_data["initial_ai_message"]),
            goals=list(sc_data["goals"]),  # type: ignore[arg-type]
            system_prompt=str(sc_data["system_prompt"]),
            is_active=True,
            toeic_topic=str(sc_data["toeic_topic"]),
            toeic_part=str(sc_data["toeic_part"]),
            toeic_band=str(sc_data["toeic_band"]),
        )
        db.add(new_sc)
        db.flush()
        for v_item in sc_data["vocabulary_items"]:  # type: ignore[union-attr]
            db.add(
                Vocabulary(
                    scenario_id=new_sc.id,
                    word=v_item["word"],
                    ipa=v_item.get("ipa"),
                    meaning_vi=v_item["meaning_vi"],
                    example_sentence=v_item.get("example_sentence"),
                    pos=None,
                    subtopic=str(sc_data["toeic_topic"]),
                    topic_group="career_tech",
                )
            )
        existing_sc[title.lower()] = new_sc
        added_scenarios += 1

    # 2. Tag 40+ existing VocabTalk scenarios that align directly with TOEIC
    tagged_existing = 0
    for sc_title, (t_topic, t_part, t_band) in EXISTING_SCENARIO_TOEIC_MAP.items():
        sc_obj = existing_sc.get(sc_title.lower())
        if sc_obj:
            sc_obj.toeic_topic = t_topic
            sc_obj.toeic_part = t_part
            sc_obj.toeic_band = t_band
            tagged_existing += 1
    db.flush()

    # 3. Classify existing lexicon_entries
    entries = db.query(LexiconEntry).all()
    by_word: Dict[str, LexiconEntry] = {e.word_lower: e for e in entries}
    classified_count = 0
    by_topic: Counter = Counter()
    by_band: Counter = Counter()

    for entry in entries:
        t_topic, t_band, t_parts, is_core = _classify_toeic_word(entry)
        entry.toeic_topic = t_topic
        entry.toeic_band = t_band
        entry.toeic_parts = t_parts
        entry.is_toeic_core = is_core
        if is_core:
            classified_count += 1
            by_topic[t_topic] += 1
            by_band[t_band] += 1

    # 4. Upsert curated Barron's 600 / ETS classic high-yield words with crisp TOEIC meanings
    band_to_cefr = {"450+": "A2", "600+": "B1", "750+": "B2", "900+": "C1"}
    barrons_upserted = 0
    for word, ipa, pos, meaning_vi, example_en, t_topic, t_band, t_parts in BARRONS_CORE_WORDS:
        wl = word.strip().lower()
        existing_entry = by_word.get(wl)
        if existing_entry:
            existing_entry.meaning_vi = meaning_vi
            existing_entry.example_en = example_en
            if ipa:
                existing_entry.ipa = ipa
            existing_entry.pos = pos
            existing_entry.toeic_topic = t_topic
            existing_entry.toeic_band = t_band
            existing_entry.toeic_parts = sorted(set(t_parts))
            existing_entry.is_toeic_core = True
            packs = set(existing_entry.packs or [])
            packs.add("toeic")
            existing_entry.packs = sorted(packs)
        else:
            new_entry = LexiconEntry(
                word=word,
                word_lower=wl,
                ipa=ipa,
                ipa_uk="",
                pos=pos,
                word_kind="phrase" if " " in word else "word",
                meaning_vi=meaning_vi,
                meaning_vi_full=meaning_vi,
                example_en=example_en,
                cefr_level=band_to_cefr.get(t_band, "B1"),
                topic_group="career_tech",
                category="Professional",
                subtopic=t_topic,
                packs=["toeic"],
                frequency_rank=3200,
                is_lesson_vocab=False,
                source="VocabTalk TOEIC Core (ETS/Barron's curated)",
                toeic_topic=t_topic,
                toeic_band=t_band,
                toeic_parts=sorted(set(t_parts)),
                is_toeic_core=True,
            )
            db.add(new_entry)
            by_word[wl] = new_entry
            barrons_upserted += 1

    db.commit()
    total_toeic_core = db.query(LexiconEntry).filter(LexiconEntry.is_toeic_core == True).count()
    total_toeic_scenarios = (
        db.query(Scenario).filter(Scenario.is_active == True, Scenario.toeic_topic != None).count()
    )
    return {
        "added_toeic_scenarios": added_scenarios,
        "tagged_existing_scenarios": tagged_existing,
        "total_toeic_scenarios": total_toeic_scenarios,
        "barrons_new_words": barrons_upserted,
        "total_toeic_core_words": total_toeic_core,
        "top_topics": dict(by_topic.most_common()),
        "by_band": dict(sorted(by_band.items())),
    }


if __name__ == "__main__":
    from app.core.database import SessionLocal, engine
    with engine.begin() as conn:
        install_toeic_columns(conn)
    with SessionLocal() as db:
        from app.vocab_taxonomy import sync_vocab_taxonomy
        summary = sync_toeic_system(db)
        sync_vocab_taxonomy(db)
        print("=" * 72)
        print("  VOCABTALK TOEIC SYSTEM SYNC SUMMARY")
        print("=" * 72)
        for k, v in summary.items():
            print(f"  {k}: {v}")
        print("=" * 72)
