"""
Build and import a clean 15,000-word English-Vietnamese Lexicon into PostgreSQL
(`lexicon_entries`) from open CC BY-SA 4.0 datasets:
  - Skypedia / MinhQND English-Vietnamese SQLite Dictionary (CC BY-SA 4.0)
  - CEFR-J Vocabulary Profile v1.5 + Octanove C1-C2 Profile (CC BY-SA 4.0)
  - NGSL / NGSL-Spoken / NAWL / TSL (TOEIC) / BSL (Business) (CC BY-SA 4.0)
  - OpenSubtitles en_50k Spoken Frequency List
  - Open English WordNet 2026 (already in PostgreSQL `dictionary_senses`)
  - VocabTalk's 60 active speaking scenarios (always preserved with priority)

Usage inside Docker:
    docker exec -i vocabtalk_backend python -m app.lexicon_15k --src /tmp/vt-lexicon-src --target 15000 --reset
"""
from __future__ import annotations

import argparse
import csv
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

CORE_DIR = Path(__file__).resolve().parent
ROOT_DIR = CORE_DIR.parent
for p in (str(ROOT_DIR), str(CORE_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from psycopg2.extras import execute_values
from sqlalchemy import text

from app.core.database import SessionLocal, engine
from app.models.lexicon import install_lexicon_tables
from app.models.scenario import Scenario, Vocabulary
from app.vocab_taxonomy import (
    TOPIC_META,
    classify_word_kind,
    detect_pos,
    get_subtopic_for_scenario,
)

LEVEL_ORDER = {"A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5, "C2": 6}

SQLITE_POS_MAP = {
    "N": "n",
    "noun": "n",
    "n": "n",
    "V": "v",
    "verb": "v",
    "A": "adj",
    "adj": "adj",
    "D": "adv",
    "adv": "adv",
    "P": "prep",
    "C": "conj",
    "O": "pron",
    "pron": "pron",
    "E": "interj",
    "X": "det",
    "S": "prep",
    "M": "v",
    "idiom": "idiom",
    "phrase": "phrase",
    "abbrev": "abbr",
}

CEFR_POS_MAP = {
    "noun": "n",
    "verb": "v",
    "adjective": "adj",
    "adverb": "adv",
    "preposition": "prep",
    "conjunction": "conj",
    "pronoun": "pron",
    "determiner": "det",
    "interjection": "interj",
    "be-verb": "v",
    "do-verb": "v",
    "have-verb": "v",
    "modal auxiliary": "v",
    "number": "n",
}

# High-frequency grammar/function/core words with curated Vietnamese primary meanings
# so ambiguous SQLite homographs (e.g. "can" = đóng hộp, "who" = WHO) never leak in.
CORE_WORD_OVERRIDES: Dict[str, Tuple[str, str, str]] = {
    "the": ("det", "cái, con, người (mạo từ xác định)", "The sun rises in the east."),
    "a": ("det", "một (mạo từ bất định)", "She bought a new notebook."),
    "an": ("det", "một (mạo từ bất định trước nguyên âm)", "He ate an apple for lunch."),
    "to": ("prep", "đến, tới, để", "I walk to school every morning."),
    "of": ("prep", "của, về", "A cup of hot tea helps me relax."),
    "in": ("prep", "trong, ở trong, vào", "She lives in Ho Chi Minh City."),
    "for": ("prep", "cho, dành cho, trong khoảng", "This gift is for you."),
    "on": ("prep", "trên, ở trên, vào ngày", "The book is on the desk."),
    "at": ("prep", "tại, ở, vào lúc", "Let's meet at seven o'clock."),
    "by": ("prep", "bởi, bằng, bên cạnh", "She goes to work by bus."),
    "with": ("prep", "với, cùng với", "I had coffee with my friend."),
    "from": ("prep", "từ, xuất phát từ", "This train comes from Hanoi."),
    "you": ("pron", "bạn, anh, chị, các bạn", "Thank you for helping me today."),
    "i": ("pron", "tôi, mình", "I enjoy practicing English every day."),
    "we": ("pron", "chúng tôi, chúng ta", "We finished the project on time."),
    "they": ("pron", "họ, chúng", "They are studying in the library."),
    "he": ("pron", "anh ấy, ông ấy", "He works as a software engineer."),
    "she": ("pron", "cô ấy, bà ấy", "She speaks English very clearly."),
    "it": ("pron", "nó, điều đó", "It looks like rain this afternoon."),
    "who": ("pron", "ai, người mà", "Who is leading the meeting today?"),
    "what": ("pron", "cái gì, điều gì", "What would you like to order?"),
    "which": ("pron", "nào, cái nào", "Which bus goes to the university?"),
    "that": ("det", "đó, kia, rằng", "That idea sounds very practical."),
    "this": ("det", "này, đây", "This coffee shop is quiet and bright."),
    "can": ("v", "có thể, biết làm (động từ khuyết thiếu)", "Can you help me check this form?"),
    "could": ("v", "có thể, đã có thể (lịch sự / quá khứ của can)", "Could you speak a little more slowly?"),
    "will": ("v", "sẽ (trợ động từ tương lai)", "I will send you the report tonight."),
    "would": ("v", "sẽ, muốn (lịch sự / điều kiện)", "I would like a cup of iced tea."),
    "should": ("v", "nên, cần phải", "You should review these words daily."),
    "must": ("v", "phải, bắt buộc phải", "Passengers must show their passports."),
    "may": ("v", "có thể, được phép", "May I ask a quick question?"),
    "might": ("v", "có lẽ, có thể xảy ra", "It might rain later this evening."),
    "do": ("v", "làm, thực hiện", "What do you usually do on weekends?"),
    "does": ("v", "làm (ngôi thứ ba số ít của do)", "Does this bus stop near the campus?"),
    "did": ("v", "đã làm (quá khứ của do)", "Did you finish your homework?"),
    "be": ("v", "thì, là, ở", "Please be on time for the interview."),
    "have": ("v", "có, sở hữu; đã (trợ động từ)", "I have two classes this afternoon."),
    "table": ("n", "cái bàn; bảng biểu dữ liệu", "We booked a table near the window."),
    "well": ("adv", "tốt, giỏi, khỏe mạnh", "She speaks English very well."),
    "good": ("adj", "tốt, hay, giỏi", "That is a very good suggestion."),
    "get": ("v", "nhận được, lấy, trở nên", "Did you get my message?"),
    "make": ("v", "làm, tạo ra, chế tạo", "Let's make a plan for the weekend."),
    "take": ("v", "lấy, mang theo, mất (thời gian)", "It takes twenty minutes by bus."),
    "put": ("v", "đặt, để, bỏ vào", "Please put your bag under the seat."),
    "keep": ("v", "giữ, duy trì, tiếp tục", "Please keep your receipt for warranty."),
    "give": ("v", "đưa, tặng, cung cấp", "Could you give me an example?"),
    "run": ("v", "chạy; vận hành, điều hành", "I run in the park every morning."),
    "book": ("n", "quyển sách; đặt chỗ trước (động từ)", "I borrowed a book from the library."),
    "right": ("adj", "đúng, chính xác; bên phải; quyền lợi", "Turn right at the next traffic light."),
    "left": ("adj", "bên trái; còn lại", "The library is on your left."),
    "time": ("n", "thời gian, giờ giấc, lần", "What time does the class start?"),
    "help": ("v", "giúp đỡ, hỗ trợ", "Can I help you find anything?"),
    "remember": ("v", "nhớ, ghi nhớ", "Please remember to bring your student ID."),
    "mean": ("v", "có nghĩa là, định nói", "What does this word mean?"),
    "like": ("v", "thích; giống như", "I like practicing English with AI."),
    "just": ("adv", "chỉ, vừa mới; công bằng", "I just arrived five minutes ago."),
    "also": ("adv", "cũng, ngoài ra", "She speaks English and also French."),
    "very": ("adv", "rất, lắm", "The explanation was very clear."),
    "more": ("det", "nhiều hơn, thêm nữa", "Could you give me more details?"),
    "most": ("det", "hầu hết, nhiều nhất", "Most students commute by bus."),
    "some": ("det", "một vài, một ít", "Would you like some water?"),
    "any": ("det", "bất kỳ, nào", "Do you have any questions?"),
    "all": ("det", "tất cả, toàn bộ", "All team members attended the standup."),
    "not": ("adv", "không, chẳng", "I am not sure about that detail."),
    "no": ("det", "không, không có", "There is no extra fee for students."),
    "yes": ("interj", "vâng, có, đúng vậy", "Yes, that works well for me."),
    "but": ("conj", "nhưng, tuy nhiên", "It is small, but very comfortable."),
    "and": ("conj", "và, cùng với", "I brought my laptop and charger."),
    "or": ("conj", "hoặc, hay là", "Would you prefer tea or coffee?"),
    "if": ("conj", "nếu, giá như", "Let me know if you need help."),
    "because": ("conj", "bởi vì, do", "I took the bus because it was raining."),
    "so": ("conj", "vì vậy, cho nên; rất", "It was late, so we went home."),
    "as": ("conj", "như là, khi, bởi vì", "She works as a data analyst."),
    "about": ("prep", "về, khoảng chừng", "Tell me about your recent project."),
    "into": ("prep", "vào trong, thành", "Please step into the meeting room."),
    "over": ("prep", "phía trên, qua, hơn", "We talked over a cup of coffee."),
    "after": ("prep", "sau, sau khi", "Let's grab lunch after class."),
    "before": ("prep", "trước, trước khi", "Review the checklist before starting."),
    "between": ("prep", "ở giữa (hai vật/người)", "The cafe is between the bank and bookstore."),
    "through": ("prep", "xuyên qua, thông qua", "Walk through the main gate."),
    "during": ("prep", "trong suốt, trong khi", "Please silence your phone during the exam."),
    "without": ("prep", "không có, thiếu", "Don't leave without your boarding pass."),
    "under": ("prep", "ở dưới, theo", "Place your backpack under the seat."),
    "up": ("adv", "lên, ở trên", "Please stand up and introduce yourself."),
    "out": ("adv", "ra ngoài, hết", "Let's eat out tonight."),
    "down": ("adv", "xuống, ở dưới", "Please write down the key words."),
    "here": ("adv", "ở đây, tại đây", "Is this seat taken here?"),
    "there": ("adv", "ở đó, kia", "There is a pharmacy across the street."),
    "now": ("adv", "bây giờ, hiện tại", "I am ready to begin now."),
    "then": ("adv", "sau đó, lúc đó", "Go straight, then turn left."),
    "when": ("conj", "khi, khi nào", "Call me when you arrive."),
    "where": ("adv", "ở đâu, nơi nào", "Where is the nearest bus stop?"),
    "why": ("adv", "tại sao, vì sao", "Why was the flight delayed?"),
    "how": ("adv", "như thế nào, bằng cách nào", "How much does this jacket cost?"),
}

# Ultra-common general/abstract words that must stay in Core & General (unless VocabTalk lesson words)
FORCE_CORE_WORDS: Set[str] = set(CORE_WORD_OVERRIDES.keys()) | {
    "able", "again", "against", "almost", "already", "always", "among", "another",
    "answer", "appear", "around", "ask", "away", "back", "bad", "become", "begin",
    "behind", "believe", "below", "best", "better", "big", "both", "bring", "build",
    "call", "carry", "case", "cause", "certain", "change", "clear", "close", "come",
    "common", "complete", "consider", "continue", "control", "couple", "create",
    "cut", "day", "decide", "describe", "develop", "different", "difficult", "early",
    "easy", "effect", "either", "else", "end", "enough", "even", "ever", "every",
    "everyone", "everything", "example", "expect", "experience", "explain", "fact",
    "fall", "far", "fast", "feel", "few", "fill", "final", "find", "fine", "first",
    "follow", "form", "found", "full", "general", "go", "great", "group", "grow",
    "guess", "happen", "hard", "hear", "high", "hold", "hope", "hour", "however",
    "idea", "important", "include", "increase", "indeed", "instead", "issue", "item",
    "join", "kind", "know", "large", "last", "late", "later", "lead", "learn", "least",
    "leave", "less", "let", "level", "life", "likely", "line", "list", "little", "live",
    "local", "long", "look", "lose", "lot", "low", "main", "major", "man", "many",
    "matter", "maybe", "meet", "member", "might", "mind", "minute", "miss", "moment",
    "month", "move", "much", "name", "near", "nearly", "necessary", "need", "neither",
    "never", "new", "next", "nice", "nothing", "notice", "number", "occur", "offer",
    "often", "old", "once", "one", "only", "open", "option", "order", "other", "others",
    "our", "outside", "own", "part", "particular", "pass", "past", "people", "perhaps",
    "period", "person", "place", "plan", "play", "point", "possible", "power", "prepare",
    "present", "pretty", "probably", "problem", "process", "produce", "program", "provide",
    "public", "pull", "purpose", "push", "question", "quick", "quickly", "quite", "raise",
    "range", "rate", "rather", "reach", "read", "ready", "real", "realize", "really",
    "reason", "receive", "recent", "record", "reduce", "remain", "remove", "report",
    "require", "result", "return", "rise", "role", "rule", "same", "save", "say",
    "second", "see", "seem", "select", "send", "sense", "series", "serious", "serve",
    "service", "set", "several", "share", "short", "show", "side", "sign", "similar",
    "simple", "simply", "since", "single", "sit", "situation", "size", "small", "someone",
    "something", "sometimes", "soon", "sort", "sound", "source", "speak", "special",
    "specific", "spend", "stage", "stand", "standard", "start", "state", "stay", "step",
    "still", "stop", "story", "strong", "stuff", "style", "subject", "success", "such",
    "suddenly", "suggest", "support", "sure", "system", "talk", "tell", "term", "test",
    "than", "thank", "their", "them", "themselves", "therefore", "these", "thing", "think",
    "third", "those", "though", "thought", "three", "thus", "today", "together", "too",
    "top", "total", "touch", "toward", "towards", "true", "try", "turn", "two", "type",
    "understand", "unit", "until", "upon", "us", "use", "used", "useful", "usually",
    "value", "various", "view", "visit", "voice", "wait", "walk", "want", "watch", "way",
    "week", "whatever", "whether", "while", "whole", "whose", "wide", "within", "woman",
    "wonder", "word", "work", "world", "worry", "worse", "worst", "worth", "write",
    "wrong", "year", "yet", "young", "your",
}

STUB_DEF_RE = re.compile(
    r"^(dạng\s+(phân từ|quá khứ|số nhiều|so sánh|viết tắt|ngôi thứ)|"
    r"số nhiều của|quá khứ của|phân từ\s+(hiện tại|quá khứ)\s+của|"
    r"ngôi thứ ba số ít|biến thể của|cách viết khác của|xem\s+[a-z])",
    re.IGNORECASE,
)

ARCHAIC_DEF_RE = re.compile(
    r"\((từ cổ|nghĩa cổ|cổ|hiếm|từ hiếm|thơ ca|văn cổ|phương ngữ|từ địa phương)\b",
    re.IGNORECASE,
)

JARGON_PAREN_RE = re.compile(
    r"\((trong cơ sở dữ liệu|toán học|vật lý|hóa học|hoá học|sinh học|y học|giải phẫu|"
    r"quân sự|hàng hải|thiên văn|địa chất|kiến trúc|tôn giáo|triết học|ngôn ngữ học|kế toán)\)",
    re.IGNORECASE,
)

BRACKET_HIST_RE = re.compile(r"\s*\[[^\]]{2,40}\]")
MULTI_SPACE_RE = re.compile(r"\s+")

CORE_PHRASAL_VERBS = {
    "be", "break", "bring", "call", "carry", "catch", "check", "clear", "close",
    "come", "cut", "do", "draw", "drop", "end", "fall", "figure", "fill", "find",
    "follow", "get", "give", "go", "grow", "hand", "hang", "hold", "keep", "kick",
    "knock", "lay", "lead", "leave", "let", "line", "live", "lock", "look", "make",
    "move", "open", "pass", "pay", "pick", "play", "point", "pull", "push", "put",
    "reach", "read", "ring", "roll", "run", "save", "see", "send", "set", "settle",
    "show", "shut", "sign", "sit", "slip", "slow", "sort", "speak", "speed", "split",
    "stand", "start", "stay", "step", "stick", "stop", "switch", "take", "talk",
    "tear", "tell", "think", "throw", "tie", "try", "turn", "use", "wait", "wake",
    "walk", "warm", "wash", "watch", "wear", "wind", "wipe", "work", "wrap", "write",
}

# Tight, high-precision bilingual domain rules (scored on PRIMARY meaning + WordNet primary gloss)
DOMAIN_RULES: List[Tuple[str, str, re.Pattern, re.Pattern, int]] = [
    (
        "Food",
        "general_food",
        re.compile(
            r"(món ăn|thức ăn|đồ ăn|đồ uống|ẩm thực|nhà hàng|quán ăn|bữa sáng|bữa trưa|bữa tối|"
            r"trái cây|hoa quả|rau củ|thịt bò|thịt lợn|thịt gà|hải sản|bánh mì|cà phê|trà|rượu vang|bia|"
            r"gia vị|nấu ăn|nướng bánh|thực đơn|đầu bếp|bánh ngọt|sữa chua|phô mai|sô cô la|hương vị|nguyên liệu nấu)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(food|dish|meal|cook|cooking|bake|roast|restaurant|cafe|coffee|tea|beverage|cuisine|"
            r"fruit|vegetable|meat|seafood|bread|cake|pastry|cheese|butter|sugar|spice|flavor|flavour|"
            r"chef|menu|recipe|edible|dining|breakfast|lunch|dinner|wine|beer|dairy|pasta|soup|salad)\b",
            re.IGNORECASE,
        ),
        3,
    ),
    (
        "Healthcare",
        "general_healthcare",
        re.compile(
            r"(y học|y tế|giải phẫu|bệnh viện|bác sĩ|y tá|dược sĩ|thuốc uống|viên thuốc|căn bệnh|chứng bệnh|"
            r"triệu chứng|nhiễm trùng|phẫu thuật|chẩn đoán|điều trị|chữa bệnh|sức khỏe|tim mạch|huyết áp|"
            r"dị ứng|viêm nhiễm|kháng sinh|vắc xin|tiêm phòng|khám bệnh|tâm thần|chấn thương|vết thương|bệnh nhân|đơn thuốc)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(medical|medicine|doctor|physician|surgeon|nurse|hospital|clinic|pharmacy|drug|pill|tablet|"
            r"disease|illness|disorder|symptom|fever|infection|surgery|diagnosis|treatment|therapy|patient|"
            r"anatomy|blood|heart|lung|liver|kidney|allergy|vaccine|antibiotic|injury|wound|prescription|clinical)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Technology",
        "general_technology",
        re.compile(
            r"(tin học|công nghệ thông tin|máy tính|phần mềm|phần cứng|lập trình|mạng máy tính|internet|"
            r"thuật toán|điện tử|kỹ thuật số|điện thoại thông minh|máy chủ|ứng dụng di động|robot|vi mạch|"
            r"băng thông|mã hóa|cơ sở dữ liệu|điện toán|trình duyệt|tệp tin|tải xuống|mật khẩu|mạng không dây)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(computer|computing|software|hardware|programming|algorithm|digital|electronic|smartphone|"
            r"server|microchip|cyber|encryption|wireless|wifi|processor|browser|database|internet|robotics|"
            r"semiconductor|bandwidth|download|upload|automation|silicon|satellite|telecommunication)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Banking",
        "general_banking",
        re.compile(
            r"(tài chính|ngân hàng|kinh tế học|tiền tệ|tín dụng|vay vốn|lãi suất|thuế suất|chứng khoán|cổ phiếu|"
            r"trái phiếu|đầu tư|lợi nhuận|thua lỗ|ngân sách|kế toán|kiểm toán|thanh toán|giao dịch|tài sản|"
            r"khoản nợ|thế chấp|bảo hiểm|doanh thu|lạm phát|tỷ giá|tiền gửi|rút tiền|cổ tức|tài khoản ngân hàng)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(bank|banking|finance|financial|currency|credit|loan|interest rate|tax|taxation|stock market|"
            r"bond|invest|investment|profit|budget|accounting|audit|payment|transaction|asset|debt|mortgage|"
            r"insurance|revenue|inflation|exchange rate|deposit|withdraw|dividend|equity|portfolio|tariff)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Travel",
        "general_travel",
        re.compile(
            r"(du lịch|hàng không|sân bay|chuyến bay|hộ chiếu|thị thực|khách sạn|nhà nghỉ|khu nghỉ dưỡng|"
            r"hành lý|đặt phòng|hành khách|lịch trình|điểm đến|hải quan|nhập cảnh|xuất cảnh|kỳ nghỉ|"
            r"tham quan|hướng dẫn viên|hành trình|lữ hành|quá cảnh|thẻ lên máy bay)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(travel|tourism|tourist|airport|flight|airline|passport|visa|hotel|resort|luggage|baggage|"
            r"reservation|passenger|itinerary|destination|customs|vacation|sightseeing|voyage|excursion|"
            r"expedition|abroad|overseas|boarding pass|layover|souvenir|backpacker|hostel)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Transport",
        "general_transport",
        re.compile(
            r"(giao thông|hàng hải|xe buýt|xe lửa|tàu hỏa|tàu điện|xe hơi|ô tô|xe máy|xe đạp|taxi|"
            r"tàu thủy|thuyền buồm|lái xe|đường bộ|đường sắt|đường cao tốc|ngã tư|đèn giao thông|bến xe|nhà ga|"
            r"sân ga|vận tải|vận chuyển|phương tiện|lốp xe|động cơ|nhiên liệu|tắc đường|ùn tắc|vé xe|bến cảng)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(transport|transportation|traffic|vehicle|bus|train|railway|subway|metro|automobile|"
            r"truck|motorcycle|bicycle|taxi|ferry|highway|commute|freight|cargo|fuel|engine|tire|brake|"
            r"congestion|transit|locomotive|harbor|harbour|pedestrian|crosswalk|roundabout|parking)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Shopping",
        "general_shopping",
        re.compile(
            r"(mua sắm|cửa hàng|siêu thị|bán lẻ|quần áo|trang phục|giày dép|thời trang|áo khoác|váy|quần dài|"
            r"vải vóc|kích cỡ|giảm giá|khuyến mãi|hóa đơn|biên lai|bảo hành|đổi trả|hoàn tiền|người tiêu dùng|"
            r"hàng hóa|nhãn hiệu|thương hiệu|quầy thu ngân|giỏ mua hàng|phòng thử đồ)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(shopping|supermarket|retail|mall|clothing|clothes|garment|shirt|jacket|dress|trousers|"
            r"shoes|fashion|fabric|textile|discount|coupon|receipt|warranty|refund|consumer|merchandise|"
            r"checkout|cashier|boutique|apparel|wardrobe|fitting room|bargain|wholesale)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Professional",
        "general_professional",
        re.compile(
            r"(nghề nghiệp|doanh nghiệp|công ty|văn phòng|nhân viên|quản lý|giám đốc|lãnh đạo|đồng nghiệp|"
            r"tiền lương|tuyển dụng|phỏng vấn|thực tập|hợp đồng|cuộc họp|đàm phán|thương lượng|chiến lược|"
            r"tiếp thị|bán hàng|khởi nghiệp|năng suất|hiệu suất|thăng tiến|sa thải|nghỉ hưu|công đoàn|nhân sự|đối tác)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(career|profession|occupation|corporation|enterprise|office|employee|employer|executive|"
            r"colleague|salary|wage|bonus|recruit|interview|internship|contract|negotiate|marketing|"
            r"startup|productivity|promotion|resign|retire|deadline|stakeholder|consultant|entrepreneur|leadership)\b",
            re.IGNORECASE,
        ),
        3,
    ),
    (
        "Academic",
        "general_academic",
        re.compile(
            r"(giáo dục|trường học|đại học|sinh viên|học sinh|giáo viên|giảng viên|giáo sư|bài giảng|lớp học|"
            r"khóa học|chương trình học|kỳ thi|học bổng|bằng cấp|luận văn|khóa luận|nghiên cứu khoa học|"
            r"thư viện|sách giáo khoa|bài tập|thuyết trình|hội thảo|học thuật|sư phạm|tốt nghiệp|tuyển sinh)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(education|educational|school|university|college|campus|student|pupil|teacher|lecturer|"
            r"professor|lecture|classroom|curriculum|examination|scholarship|diploma|thesis|dissertation|"
            r"library|textbook|homework|assignment|seminar|academic|pedagogy|graduate|tuition|faculty|syllabus)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Housing",
        "general_housing",
        re.compile(
            r"(nhà ở|kiến trúc|căn hộ|phòng ngủ|phòng khách|nhà bếp|phòng tắm|cửa sổ|mái nhà|cầu thang|"
            r"ban công|sân vườn|nội thất|bàn ghế|giường ngủ|tủ quần áo|thuê nhà|chủ nhà|người thuê|tiền thuê|"
            r"hợp đồng thuê|bất động sản|khu dân cư|biệt thự|chung cư|ngôi nhà)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(housing|apartment|flat|bedroom|kitchen|bathroom|living room|roof|ceiling|stairs|balcony|"
            r"furniture|sofa|cabinet|wardrobe|landlord|tenant|lease|architecture|real estate|residence|"
            r"dwelling|bungalow|cottage|mansion|suburb|chimney|attic|basement|garage)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Hobbies",
        "general_hobbies",
        re.compile(
            r"(thể thao|bóng đá|bóng rổ|bơi lội|quần vợt|chạy bộ|thể dục|vận động viên|trận đấu|giải đấu|"
            r"huấn luyện viên|sân vận động|âm nhạc|nhạc cụ|ca hát|bài hát|ban nhạc|hòa nhạc|điện ảnh|"
            r"rạp chiếu phim|sân khấu|diễn viên|nhiếp ảnh|máy ảnh|hội họa|trò chơi|cờ vua|giải trí|sở thích|câu lạc bộ|lễ hội|triển lãm|vũ đạo)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(sport|sports|football|soccer|basketball|tennis|swimming|athlete|tournament|coach|stadium|"
            r"gym|fitness|music|musical|instrument|singer|band|concert|cinema|theater|theatre|actor|actress|"
            r"photography|camera|painting|hobby|leisure|entertainment|festival|exhibition|sculpture|choreography|chess)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Social",
        "general_social",
        re.compile(
            r"(gia đình|bố mẹ|cha mẹ|anh chị em|vợ chồng|con cái|họ hàng|ông bà|bạn bè|tình bạn|tình yêu|"
            r"hôn nhân|đám cưới|sinh nhật|bữa tiệc|lời mời|hàng xóm|xin lỗi|khen ngợi|chúc mừng|tranh cãi|"
            r"hòa giải|hạnh phúc|đồng cảm|lịch sự|thân thiện|mối quan hệ|xã giao|ly hôn|chú rể|cô dâu)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(family|parent|mother|father|sister|brother|sibling|husband|wife|spouse|relative|cousin|"
            r"friendship|marriage|wedding|divorce|birthday|party|invitation|neighbor|neighbour|apologize|"
            r"apology|congratulate|empathy|polite|courtesy|relationship|bride|groom|funeral|hospitality)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Environment",
        "general_environment",
        re.compile(
            r"(môi trường|sinh thái|thiên nhiên|khí hậu|thời tiết|ô nhiễm|tái chế|rác thải|rừng rậm|"
            r"đại dương|động vật|thực vật|loài chim|côn trùng|bảo tồn|tài nguyên thiên nhiên|năng lượng mặt trời|"
            r"bão tố|lũ lụt|hạn hán|động đất|bền vững|khí thải|nông nghiệp|núi lửa|sông băng|hệ sinh thái)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(environment|environmental|ecology|ecological|climate|weather|pollution|recycle|recycling|"
            r"forest|jungle|ocean|wildlife|mammal|reptile|amphibian|bird|insect|species|habitat|conservation|"
            r"renewable|solar|hurricane|flood|drought|earthquake|volcano|glacier|sustainable|carbon|emission|agriculture|botany|zoology)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Science & Humanities",
        "natural_sciences",
        re.compile(
            r"(vật lý|hóa học|hoá học|sinh học|toán học|hình học|đại số|thống kê|thiên văn|địa chất|"
            r"nguyên tử|phân tử|tế bào|di truyền|từ trường|phản ứng hóa|axit|kim loại|khoáng sản|hành tinh|vũ trụ|"
            r"pháp luật|pháp lý|luật sư|tòa án|thẩm phán|tội phạm|hiến pháp|chính trị|chính phủ|quốc hội|bầu cử|"
            r"ngoại giao|quân sự|lịch sử|chiến tranh|triết học|tâm lý học|xã hội học|địa lý|tôn giáo|ngôn ngữ học|văn học|khảo cổ)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(physics|chemistry|chemical|biology|biological|mathematics|geometry|algebra|statistics|"
            r"astronomy|geology|atom|atomic|molecule|chromosome|gene|genetic|gravity|magnetic|quantum|"
            r"acid|mineral|planet|universe|galaxy|law|legal|lawyer|attorney|court|judge|crime|criminal|"
            r"constitution|politics|political|parliament|election|diplomacy|military|history|historical|"
            r"philosophy|psychology|sociology|geography|religion|theology|linguistics|literature|archaeology)\b",
            re.IGNORECASE,
        ),
        4,
    ),
    (
        "Daily Life",
        "general_daily",
        re.compile(
            r"(việc nhà|giặt giũ|dọn dẹp|thói quen hằng ngày|cuối tuần|đồng hồ báo thức|tắm rửa|bưu điện|"
            r"cắt tóc|lời nhắc|sinh hoạt hằng ngày|đồ dùng gia đình|dụng cụ nhà bếp|máy giặt|tủ lạnh)",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(chore|chores|laundry|housework|errand|post office|haircut|toothbrush|toothpaste|shampoo|"
            r"alarm clock|refrigerator|washing machine|vacuum cleaner|umbrella|backpack|wallet|calendar|routine)\b",
            re.IGNORECASE,
        ),
        4,
    ),
]


def clean_definition(raw: str) -> str:
    text_s = (raw or "").strip()
    if not text_s:
        return ""
    text_s = BRACKET_HIST_RE.sub("", text_s)
    text_s = MULTI_SPACE_RE.sub(" ", text_s).strip()
    text_s = text_s.strip(" .;,")
    return text_s


def shorten_meaning(defn: str, max_len: int = 135) -> str:
    s = clean_definition(defn)
    if len(s) <= max_len:
        return s
    parts = [p.strip() for p in s.split(";") if p.strip()]
    acc = ""
    for part in parts:
        candidate = f"{acc}; {part}" if acc else part
        if len(candidate) <= max_len:
            acc = candidate
        else:
            break
    if acc and len(acc) >= 6:
        return acc
    cparts = [p.strip() for p in s.split(",") if p.strip()]
    acc = ""
    for part in cparts:
        candidate = f"{acc}, {part}" if acc else part
        if len(candidate) <= max_len:
            acc = candidate
        else:
            break
    if acc and len(acc) >= 6:
        return acc
    cut = s[: max_len - 1].rsplit(" ", 1)[0].rstrip(" ,;:-(")
    return (cut or s[: max_len - 1]) + "…"


def format_ipa(raw: Optional[str], word: str = "") -> str:
    s = (raw or "").strip()
    if not s:
        return ""
    bare = s.strip("/").strip()
    # Reject placeholder IPAs that literally repeat the English word with hyphen
    if word and bare.lower() == word.lower() and ("-" in bare or " " in bare):
        return ""
    return f"/{bare}/"


def load_wordlists(src_dir: Path):
    cefr_map: Dict[str, Tuple[str, Optional[str]]] = {}

    def register_cefr(path: Path):
        with open(path, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                lv = (row.get("CEFR") or "").strip().upper()
                if lv not in LEVEL_ORDER:
                    continue
                pos_raw = (row.get("pos") or "").strip().lower()
                mapped_pos = CEFR_POS_MAP.get(pos_raw)
                for part in (row.get("headword") or "").split("/"):
                    w = part.strip().lower()
                    if not w or len(w) < 2:
                        continue
                    prev = cefr_map.get(w)
                    if not prev or LEVEL_ORDER[lv] < LEVEL_ORDER[prev[0]]:
                        cefr_map[w] = (lv, mapped_pos)

    register_cefr(src_dir / "cefrj-vocabulary-profile-1.5.csv")
    register_cefr(src_dir / "octanove-vocabulary-profile-c1c2-1.0.csv")

    def load_set(fn: str) -> Set[str]:
        p = src_dir / fn
        if not p.exists():
            return set()
        out = set()
        for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
            w = line.strip().lower()
            if w and len(w) >= 2:
                out.add(w)
        return out

    packs_sets = {
        "ngsl": load_set("ngsl.txt"),
        "spoken": load_set("ngsl_spoken.txt"),
        "academic": load_set("nawl.txt"),
        "toeic": load_set("tsl_toeic.txt"),
        "business": load_set("bsl_business.txt"),
    }

    freq_rank: Dict[str, int] = {}
    en50_order: List[str] = []
    en50_path = src_dir / "en_50k.txt"
    if en50_path.exists():
        for idx, line in enumerate(en50_path.read_text(encoding="utf-8", errors="ignore").splitlines(), start=1):
            parts = line.strip().split()
            if not parts:
                continue
            w = parts[0].lower()
            if w not in freq_rank:
                freq_rank[w] = idx
                en50_order.append(w)

    return cefr_map, packs_sets, freq_rank, en50_order


def load_sqlite_index(db_path: Path):
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    word_id_to_word: Dict[int, str] = {}
    lower_to_ids: Dict[str, List[int]] = defaultdict(list)

    for wid, word in con.execute("SELECT id, word FROM words ORDER BY id ASC"):
        clean = (word or "").strip()
        if not clean:
            continue
        word_id_to_word[wid] = clean
        lower_to_ids[clean.lower()].append(wid)

    ipas: Dict[int, Dict[str, str]] = defaultdict(dict)
    for wid, ipa, region in con.execute("SELECT word_id, ipa, region FROM pronunciations ORDER BY id ASC"):
        if not ipa or not ipa.strip():
            continue
        reg = (region or "").strip().lower()
        bucket = ipas[wid]
        if reg in ("us", "name", "general-american"):
            bucket.setdefault("us", ipa.strip())
        elif reg in ("uk", "bre", "received-pronunciation"):
            bucket.setdefault("uk", ipa.strip())
        else:
            bucket.setdefault("default", ipa.strip())

    # Preserve wd.id ordering so primary dictionary senses stay first!
    defs_by_wid: Dict[int, List[Tuple[int, str, str, str]]] = defaultdict(list)
    for wd_id, wid, pos, defn, example in con.execute(
        """
        SELECT wd.id, wd.word_id, coalesce(d.pos, ''), d.definition, coalesce(wd.example, '')
        FROM word_definitions wd
        JOIN definitions d ON d.id = wd.definition_id
        ORDER BY wd.id ASC
        """
    ):
        defs_by_wid[wid].append((wd_id, pos or "", defn or "", example or ""))

    con.close()
    return word_id_to_word, lower_to_ids, ipas, defs_by_wid


def pick_best_sqlite_entry(
    word_lower: str,
    lower_to_ids: Dict[str, List[int]],
    word_id_to_word: Dict[int, str],
    ipas: Dict[int, Dict[str, str]],
    defs_by_wid: Dict[int, List[Tuple[int, str, str, str]]],
    preferred_pos: Optional[str] = None,
    cefr_hint: Optional[str] = None,
    allow_stub: bool = False,
) -> Optional[dict]:
    wids = lower_to_ids.get(word_lower)
    if not wids:
        return None

    # Prefer exact lowercase headword; filter out ALL-CAPS acronym entries when lowercase exists
    lowercase_wids = [wid for wid in wids if word_id_to_word[wid] == word_lower]
    active_wids = lowercase_wids if lowercase_wids else [
        wid for wid in wids if not (word_id_to_word[wid].isupper() and len(word_id_to_word[wid]) >= 2)
    ]
    if not active_wids:
        return None

    display_word = word_id_to_word[active_wids[0]]
    # Lowercase leading capital for idioms/phrases unless proper noun
    if display_word[0].isupper() and not display_word.isupper() and " " in display_word:
        display_word = display_word[0].lower() + display_word[1:]

    ipa_us = ""
    ipa_uk = ""
    candidates = []

    for wid in active_wids:
        p = ipas.get(wid, {})
        if not ipa_us:
            ipa_us = format_ipa(p.get("us") or p.get("default") or p.get("uk") or "", display_word)
        if not ipa_uk:
            cand_uk = format_ipa(p.get("uk") or "", display_word)
            if cand_uk and cand_uk != ipa_us:
                ipa_uk = cand_uk

        sense_list = defs_by_wid.get(wid, [])
        for idx, (_wd_id, raw_pos, raw_def, raw_ex) in enumerate(sense_list):
            cleaned = clean_definition(raw_def)
            if not cleaned or len(cleaned) < 2:
                continue
            is_stub = bool(STUB_DEF_RE.match(cleaned))
            if is_stub and not allow_stub:
                continue
            if raw_pos == "name":
                continue
            mapped_pos = SQLITE_POS_MAP.get(raw_pos, "n")
            score = 100
            # Primary senses appear early in dictionary order
            score += max(0, 22 - idx * 4)
            # Standard MinhQND POS codes ('N','V','A','D') represent general everyday senses
            if raw_pos in ("N", "V", "A", "D", "P", "C", "O", "E", "idiom", "phrase"):
                score += 14
            if preferred_pos and mapped_pos == preferred_pos:
                score += 32
            if is_stub:
                score -= 90
            if ARCHAIC_DEF_RE.search(cleaned):
                score -= 60
            # For beginner/intermediate words, avoid narrow jargon senses like "(trong cơ sở dữ liệu)"
            if cefr_hint in ("A1", "A2", "B1") and JARGON_PAREN_RE.search(cleaned):
                score -= 45
            if "(từ lóng" in cleaned.lower():
                score -= 22
            if raw_ex.strip() and 12 <= len(raw_ex.strip()) <= 160:
                score += 12
            if 5 <= len(cleaned) <= 90:
                score += 10
            elif len(cleaned) > 180:
                score -= 10
            candidates.append((score, mapped_pos, cleaned, raw_ex.strip()))

    # Apply curated core overrides for top ~90 ultra-common function/core words
    if word_lower in CORE_WORD_OVERRIDES:
        ov_pos, ov_meaning, ov_ex = CORE_WORD_OVERRIDES[word_lower]
        full_parts = [ov_meaning]
        if candidates:
            candidates.sort(key=lambda x: -x[0])
            for _, _, d_txt, _ in candidates[:3]:
                sd = shorten_meaning(d_txt, 140)
                if sd.lower() != ov_meaning.lower():
                    full_parts.append(sd)
        return {
            "word": word_lower,
            "pos": ov_pos,
            "meaning_vi": ov_meaning,
            "meaning_vi_full": " · ".join(full_parts)[:600],
            "example_en": ov_ex,
            "ipa": ipa_us,
            "ipa_uk": ipa_uk,
            "score": 999,
        }

    if not candidates or not ipa_us:
        return None

    candidates.sort(key=lambda x: -x[0])
    best_score, best_pos, best_def, best_ex = candidates[0]

    seen_short = set()
    full_parts = []
    for _, _, d_txt, _ in candidates:
        short_d = shorten_meaning(d_txt, 145)
        key = short_d.lower()
        if key in seen_short:
            continue
        seen_short.add(key)
        full_parts.append(short_d)
        if len(full_parts) >= 4:
            break

    if not best_ex:
        for _, _, _, ex in candidates:
            if ex:
                best_ex = ex
                break

    if not best_ex:
        return None

    return {
        "word": display_word,
        "pos": best_pos,
        "meaning_vi": shorten_meaning(best_def, 130),
        "meaning_vi_full": " · ".join(full_parts)[:600],
        "example_en": best_ex[:350],
        "ipa": ipa_us,
        "ipa_uk": ipa_uk,
        "score": best_score,
    }


def estimate_cefr(word_lower: str, cefr_map: dict, packs: Set[str], rank: int, pos: str) -> str:
    if word_lower in cefr_map:
        return cefr_map[word_lower][0]
    if "spoken" in packs:
        return "A2" if rank <= 1500 else "B1"
    if "ngsl" in packs:
        if rank <= 1000:
            return "A1"
        if rank <= 2500:
            return "A2"
        return "B1"
    if "toeic" in packs or "business" in packs:
        return "B2" if rank > 5000 else "B1"
    if "academic" in packs:
        return "C1" if rank > 10000 else "B2"
    if pos == "idiom":
        return "B2"
    if "idioms_phrasal" in packs:
        return "B1"
    if rank <= 1800:
        return "A2"
    if rank <= 5500:
        return "B1"
    if rank <= 12000:
        return "B2"
    if rank <= 25000:
        return "C1"
    return "C2"


def classify_topic(
    word: str,
    pos: str,
    word_kind: str,
    cefr: str,
    primary_meaning_vi: str,
    wordnet_def: str,
    packs: Set[str],
) -> Tuple[str, str, str]:
    wl = word.strip().lower()
    if pos == "idiom" or word_kind == "idiom":
        return "core_general", "Phrasal Verbs & Idioms", "idioms"
    if word_kind == "phrasal_verb":
        return "core_general", "Phrasal Verbs & Idioms", "phrasal_verbs"

    # Grammar/function words & ultra-general core words always stay in Core & General
    if pos in ("pron", "det", "prep", "conj", "interj") or wl in FORCE_CORE_WORDS:
        if pos in ("conj", "prep", "adv", "det", "pron", "interj"):
            return "core_general", "Core & General", "core_connectors"
        if pos == "v":
            return "core_general", "Core & General", "core_verbs"
        if pos == "adj":
            return "core_general", "Core & General", "core_adjectives"
        if cefr in ("A1", "A2"):
            return "core_general", "Core & General", "core_a1_a2"
        if cefr in ("B1", "B2"):
            return "core_general", "Core & General", "core_b1_b2"
        return "core_general", "Core & General", "core_c1_c2"

    vi_text = primary_meaning_vi or ""
    en_text = f"{word} {wordnet_def or ''}"

    scores: Dict[str, Tuple[int, str]] = {}
    for cat, subtopic, vi_re, en_re, weight in DOMAIN_RULES:
        vi_hits = len(set(m.group(0).lower() for m in vi_re.finditer(vi_text)))
        en_hits = len(set(m.group(0).lower() for m in en_re.finditer(en_text)))
        score = vi_hits * (weight + 2) + en_hits * weight
        if cat == "Banking" and "business" in packs and score > 0:
            score += 2
        if cat == "Professional" and ("toeic" in packs or "business" in packs) and score > 0:
            score += 2
        if cat in ("Academic", "Science & Humanities") and "academic" in packs and score > 0:
            score += 2
        if score > 0:
            scores[cat] = (score, subtopic)

    if scores:
        best_cat, (best_score, best_sub) = max(scores.items(), key=lambda kv: kv[1][0])
        if best_score >= 4:
            if best_cat == "Science & Humanities":
                low_all = f"{vi_text} {en_text}".lower()
                if any(k in low_all for k in ("luật", "tòa án", "chính trị", "chính phủ", "hiến pháp", "legal", "court", "law", "politic", "government", "election")):
                    best_sub = "law_politics"
                elif any(k in low_all for k in ("lịch sử", "địa lý", "văn học", "khảo cổ", "tôn giáo", "history", "geography", "literature", "religion", "archaeology")):
                    best_sub = "history_culture"
                elif any(k in low_all for k in ("tâm lý", "xã hội học", "triết học", "psychology", "sociology", "philosophy")):
                    best_sub = "psychology_society"
            group_slug = TOPIC_META.get(best_cat, {}).get("group", "core_general")
            return group_slug, best_cat, best_sub

    if "business" in packs and pos == "n":
        return "career_tech", "Professional", "general_professional"
    if "academic" in packs and pos == "n":
        return "career_tech", "Academic", "general_academic"

    if pos in ("conj", "prep", "adv", "det", "pron"):
        sub = "core_connectors"
    elif pos == "v":
        sub = "core_verbs"
    elif pos == "adj":
        sub = "core_adjectives"
    elif cefr in ("A1", "A2"):
        sub = "core_a1_a2"
    elif cefr in ("B1", "B2"):
        sub = "core_b1_b2"
    else:
        sub = "core_c1_c2"
    return "core_general", "Core & General", sub


def fetch_wordnet_map(db) -> Dict[str, str]:
    rows = db.execute(
        text(
            """
            SELECT DISTINCT ON (lower(lemma)) lower(lemma) AS k, definition
            FROM dictionary_senses
            WHERE source = 'Open English WordNet 2026'
            ORDER BY lower(lemma), id
            """
        )
    ).mappings().all()
    return {r["k"]: r["definition"] for r in rows}


def run_import(src_dir: Path, target: int = 15000, reset: bool = False) -> dict:
    print("[ETL] Ensuring lexicon_entries & user_vocab_progress tables...")
    with engine.begin() as conn:
        install_lexicon_tables(conn)
        if reset:
            conn.exec_driver_sql("DELETE FROM lexicon_entries")

    print(f"[ETL] Loading wordlists from {src_dir}...")
    cefr_map, packs_sets, freq_rank, en50_order = load_wordlists(src_dir)

    print("[ETL] Loading Skypedia EN-VI SQLite dictionary...")
    word_id_to_word, lower_to_ids, ipas, defs_by_wid = load_sqlite_index(src_dir / "dictionary_en_vi.db")

    db = SessionLocal()
    try:
        print("[ETL] Loading WordNet English gloss index from PostgreSQL...")
        wn_map = fetch_wordnet_map(db)

        records: Dict[str, dict] = {}

        def packs_for(wl: str, extra: Optional[List[str]] = None) -> List[str]:
            p: Set[str] = set(extra or [])
            if wl in cefr_map:
                p.add("cefr")
            for pname, pset in packs_sets.items():
                if wl in pset:
                    p.add(pname)
            return sorted(p)

        # TIER 0: VocabTalk active 60-scenario vocabulary
        lesson_rows = (
            db.query(Vocabulary, Scenario)
            .join(Scenario, Vocabulary.scenario_id == Scenario.id)
            .filter(Scenario.is_active == True)
            .order_by(Scenario.difficulty_level, Scenario.id, Vocabulary.id)
            .all()
        )
        for v, s in lesson_rows:
            wl = v.word.strip().lower()
            if not wl or wl in records:
                continue
            pos = v.pos or detect_pos(v.word, db=db)
            wk = v.word_kind or classify_word_kind(v.word, pos)
            subtopic_slug, _ = get_subtopic_for_scenario(s.title, s.category)
            group_slug = v.topic_group or TOPIC_META.get(s.category, {}).get("group", "everyday")
            sq = pick_best_sqlite_entry(
                wl, lower_to_ids, word_id_to_word, ipas, defs_by_wid,
                preferred_pos=pos, cefr_hint=s.difficulty_level.upper(),
            )
            p_list = packs_for(wl, extra=["lesson"])
            records[wl] = {
                "word": v.word.strip(),
                "word_lower": wl,
                "ipa": format_ipa(v.ipa) or (sq["ipa"] if sq else ""),
                "ipa_uk": (sq["ipa_uk"] if sq else ""),
                "pos": pos,
                "word_kind": wk,
                "meaning_vi": v.meaning_vi.strip(),
                "meaning_vi_full": (sq["meaning_vi_full"] if sq else v.meaning_vi.strip()),
                "example_en": (v.example_sentence or (sq["example_en"] if sq else "")).strip(),
                "wordnet_definition": wn_map.get(wl),
                "cefr_level": s.difficulty_level.upper(),
                "topic_group": group_slug,
                "category": s.category,
                "subtopic": v.subtopic or subtopic_slug,
                "packs": p_list,
                "frequency_rank": freq_rank.get(wl, 4500),
                "scenario_id": s.id,
                "is_lesson_vocab": True,
                "source": "VocabTalk Lessons",
            }
        print(f"[ETL] Tier 0 (VocabTalk Lessons): {len(records)} entries")

        def add_from_sqlite(
            wl: str,
            preferred_pos: Optional[str] = None,
            cefr_hint: Optional[str] = None,
            extra_packs: Optional[List[str]] = None,
            force_kind: Optional[str] = None,
        ) -> bool:
            if wl in records:
                return False
            sq = pick_best_sqlite_entry(
                wl, lower_to_ids, word_id_to_word, ipas, defs_by_wid,
                preferred_pos=preferred_pos, cefr_hint=cefr_hint,
            )
            if not sq:
                return False
            p_set = set(packs_for(wl, extra=extra_packs))
            pos = sq["pos"]
            if force_kind == "idiom":
                pos = "idiom"
                wk = "idiom"
                p_set.add("idioms_phrasal")
            elif force_kind == "phrasal_verb":
                pos = "v"
                wk = "phrasal_verb"
                p_set.add("idioms_phrasal")
            elif pos == "idiom" and " " in sq["word"]:
                wk = "idiom"
                p_set.add("idioms_phrasal")
            elif " " in sq["word"] and pos == "v":
                wk = "phrasal_verb"
                p_set.add("idioms_phrasal")
            elif " " in sq["word"]:
                wk = "phrase"
            else:
                if pos == "idiom":
                    pos = "adj"
                wk = "word"

            rank = freq_rank.get(wl, 40000 if wk in ("idiom", "phrasal_verb") else 55000)
            cefr = estimate_cefr(wl, cefr_map, p_set, rank, pos)
            wn_def = wn_map.get(wl)
            group_slug, category, subtopic = classify_topic(
                sq["word"], pos, wk, cefr, sq["meaning_vi"], wn_def or "", p_set
            )
            records[wl] = {
                "word": sq["word"],
                "word_lower": wl,
                "ipa": sq["ipa"],
                "ipa_uk": sq["ipa_uk"],
                "pos": pos,
                "word_kind": wk,
                "meaning_vi": sq["meaning_vi"],
                "meaning_vi_full": sq["meaning_vi_full"],
                "example_en": sq["example_en"],
                "wordnet_definition": wn_def,
                "cefr_level": cefr,
                "topic_group": group_slug,
                "category": category,
                "subtopic": subtopic,
                "packs": sorted(p_set),
                "frequency_rank": rank,
                "scenario_id": None,
                "is_lesson_vocab": False,
                "source": "Skypedia EN-VI (CC BY-SA 4.0)",
            }
            return True

        # TIER 1: CEFR-J (A1-B2) + Octanove (C1-C2)
        cefr_ordered = sorted(
            cefr_map.items(),
            key=lambda kv: (LEVEL_ORDER[kv[1][0]], freq_rank.get(kv[0], 99999), kv[0]),
        )
        t1_added = 0
        for wl, (lv, pref_pos) in cefr_ordered:
            if not re.fullmatch(r"[a-z][a-z' -]{1,36}", wl):
                continue
            if add_from_sqlite(wl, preferred_pos=pref_pos, cefr_hint=lv):
                t1_added += 1
        print(f"[ETL] Tier 1 (CEFR-J + Octanove A1-C2): +{t1_added} (total {len(records)})")

        # TIER 2: NGSL / NGSL Spoken / TOEIC / BSL / NAWL
        t2_added = 0
        for pname in ("spoken", "ngsl", "toeic", "business", "academic"):
            for wl in sorted(packs_sets[pname], key=lambda w: (freq_rank.get(w, 99999), w)):
                if not re.fullmatch(r"[a-z][a-z' -]{1,36}", wl):
                    continue
                hint = "A2" if pname in ("spoken", "ngsl") else "B2"
                if add_from_sqlite(wl, cefr_hint=hint):
                    t2_added += 1
        print(f"[ETL] Tier 2 (NGSL/Spoken/TOEIC/BSL/NAWL): +{t2_added} (total {len(records)})")

        # TIER 3: Curated multi-word Idioms (up to 900) & Phrasal Verbs (up to 1,200)
        idiom_candidates = []
        phrasal_candidates = []
        for wl, wids in lower_to_ids.items():
            if wl in records or " " not in wl or len(wl) > 42 or not re.fullmatch(r"[a-z][a-z' -]{3,41}", wl):
                continue
            has_idiom = False
            has_phrasal = False
            for wid in wids:
                for _wd_id, pos, defn, ex in defs_by_wid.get(wid, []):
                    if pos == "idiom" and ex and defn and not STUB_DEF_RE.match(defn):
                        has_idiom = True
                        break
                    if pos == "V" and ex and defn and not STUB_DEF_RE.match(defn):
                        first_tok = wl.split()[0]
                        if first_tok in CORE_PHRASAL_VERBS and len(wl.split()) <= 3:
                            has_phrasal = True
                            break
                if has_idiom or has_phrasal:
                    break
            if has_idiom:
                idiom_candidates.append(wl)
            elif has_phrasal:
                phrasal_candidates.append(wl)

        idiom_candidates.sort(key=lambda w: (len(w), w))
        phrasal_candidates.sort(key=lambda w: (len(w.split()), len(w), w))

        t3_idioms = 0
        for wl in idiom_candidates:
            if t3_idioms >= 900 or len(records) >= target:
                break
            if add_from_sqlite(wl, preferred_pos="idiom", cefr_hint="B2", extra_packs=["idioms_phrasal"], force_kind="idiom"):
                t3_idioms += 1

        t3_phrasal = 0
        for wl in phrasal_candidates:
            if t3_phrasal >= 1200 or len(records) >= target:
                break
            if add_from_sqlite(wl, preferred_pos="v", cefr_hint="B1", extra_packs=["idioms_phrasal"], force_kind="phrasal_verb"):
                t3_phrasal += 1
        print(f"[ETL] Tier 3 (Idioms +{t3_idioms}, Phrasal Verbs +{t3_phrasal}): total {len(records)}")

        # TIER 4: High-frequency spoken English words from en_50k up to target
        # Skip simple inflections (-s/-es/-ed/-ing) of words already in records + common first names
        first_names = {
            "joe", "bob", "tom", "sam", "max", "ben", "dan", "tim", "jim", "jack",
            "john", "paul", "mike", "dave", "nick", "alex", "adam", "eric", "ryan",
            "anna", "mary", "lisa", "jane", "kate", "sara", "emma", "lucy", "amy",
            "tony", "carl", "fred", "gary", "greg", "jeff", "josh", "kyle", "luke",
            "matt", "pete", "rick", "sean", "brad", "chad", "cole", "drew", "evan",
            "jake", "joey", "kyle", "liam", "noah", "owen", "ross", "seth", "todd",
            "troy", "wade", "zach", "beth", "cara", "dana", "ella", "erin", "gina",
            "jade", "jill", "joan", "jody", "judy", "kara", "lana", "leah", "lena",
            "lily", "lola", "lynn", "maya", "mona", "nina", "nora", "olga", "rita",
            "rosa", "ruth", "tina", "vera", "zoe",
        }
        irregular_forms = {
            "paid", "wrote", "spoke", "took", "gave", "went", "came", "made",
            "said", "told", "knew", "thought", "found", "bought", "brought",
            "caught", "taught", "fought", "felt", "kept", "left", "met", "sent",
            "spent", "built", "heard", "held", "stood", "understood", "began",
            "drank", "sang", "swam", "ran", "sat", "ate", "fell", "grew", "threw",
            "blew", "flew", "drew", "drove", "rode", "rose", "chose", "broke",
            "stole", "woke", "wore", "tore", "swore", "bore", "forgot", "gotten",
            "spoken", "written", "taken", "given", "driven", "broken", "chosen",
            "stolen", "frozen", "hidden", "bitten", "eaten", "fallen", "forgotten",
            "children", "men", "women", "feet", "teeth", "mice", "geese",
        }
        t4_added = 0
        for wl in en50_order:
            if len(records) >= target:
                break
            if wl in records or wl in first_names or wl in irregular_forms or not re.fullmatch(r"[a-z]{3,22}", wl):
                continue
            if (
                (wl.endswith("s") and len(wl) >= 4 and wl[:-1] in records)
                or (wl.endswith("es") and len(wl) >= 5 and wl[:-2] in records)
                or (wl.endswith("ies") and len(wl) >= 5 and (wl[:-3] + "y") in records)
                or (wl.endswith("ed") and len(wl) >= 5 and (wl[:-2] in records or wl[:-1] in records))
                or (wl.endswith("ing") and len(wl) >= 6 and (wl[:-3] in records or (wl[:-3] + "e") in records))
            ):
                continue
            if add_from_sqlite(wl, cefr_hint="B2"):
                t4_added += 1
        print(f"[ETL] Tier 4 (en_50k frequency fill): +{t4_added} (total {len(records)})")

        print(f"[ETL] Bulk upserting {len(records)} rows into PostgreSQL lexicon_entries...")
        rows_to_insert = [
            (
                r["word"],
                r["word_lower"],
                r["ipa"],
                r["ipa_uk"],
                r["pos"],
                r["word_kind"],
                r["meaning_vi"],
                r["meaning_vi_full"],
                r["example_en"],
                r["wordnet_definition"],
                r["cefr_level"],
                r["topic_group"],
                r["category"],
                r["subtopic"],
                r["packs"],
                r["frequency_rank"],
                r["scenario_id"],
                r["is_lesson_vocab"],
                r["source"],
            )
            for r in records.values()
        ]

        upsert_sql = """
            INSERT INTO lexicon_entries (
                word, word_lower, ipa, ipa_uk, pos, word_kind,
                meaning_vi, meaning_vi_full, example_en, wordnet_definition,
                cefr_level, topic_group, category, subtopic, packs,
                frequency_rank, scenario_id, is_lesson_vocab, source
            ) VALUES %s
            ON CONFLICT (word_lower) DO UPDATE SET
                word = EXCLUDED.word,
                ipa = EXCLUDED.ipa,
                ipa_uk = EXCLUDED.ipa_uk,
                pos = EXCLUDED.pos,
                word_kind = EXCLUDED.word_kind,
                meaning_vi = EXCLUDED.meaning_vi,
                meaning_vi_full = EXCLUDED.meaning_vi_full,
                example_en = EXCLUDED.example_en,
                wordnet_definition = EXCLUDED.wordnet_definition,
                cefr_level = EXCLUDED.cefr_level,
                topic_group = EXCLUDED.topic_group,
                category = EXCLUDED.category,
                subtopic = EXCLUDED.subtopic,
                packs = EXCLUDED.packs,
                frequency_rank = EXCLUDED.frequency_rank,
                scenario_id = EXCLUDED.scenario_id,
                is_lesson_vocab = EXCLUDED.is_lesson_vocab,
                source = EXCLUDED.source
        """
        raw_conn = engine.raw_connection()
        try:
            with raw_conn.cursor() as cur:
                execute_values(cur, upsert_sql, rows_to_insert, page_size=1000)
                cur.execute("ANALYZE lexicon_entries")
            raw_conn.commit()
        finally:
            raw_conn.close()

        by_cat = Counter(r["category"] for r in records.values())
        by_level = Counter(r["cefr_level"] for r in records.values())
        by_pos = Counter(r["pos"] for r in records.values())
        by_pack = Counter(p for r in records.values() for p in r["packs"])
        missing_ipa = sum(1 for r in records.values() if not r["ipa"])
        missing_ex = sum(1 for r in records.values() if not r["example_en"])

        return {
            "total_imported": len(records),
            "missing_ipa": missing_ipa,
            "missing_example": missing_ex,
            "by_level": dict(sorted(by_level.items(), key=lambda kv: LEVEL_ORDER.get(kv[0], 9))),
            "by_pos": dict(by_pos.most_common()),
            "by_pack": dict(by_pack.most_common()),
            "by_category": dict(by_cat.most_common()),
        }
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", type=Path, default=Path("/tmp/vt-lexicon-src"))
    parser.add_argument("--target", type=int, default=15000)
    parser.add_argument("--reset", action="store_true")
    args = parser.parse_args()
    result = run_import(args.src, args.target, reset=args.reset)
    print("=" * 72)
    print("  VOCABTALK 15K LEXICON ETL SUMMARY")
    print("=" * 72)
    for k, v in result.items():
        print(f"  {k}: {v}")
    print("=" * 72)
