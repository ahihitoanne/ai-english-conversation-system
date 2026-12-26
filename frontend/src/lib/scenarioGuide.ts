import type { Scenario } from "@/types/chat";
import extensionLabels from "./extensionLabels.json";
import lessonCues from "./lessonCues.json";
import toeicLabels from "./toeicLabels.json";

const labels: Record<string, string> = {
  ...extensionLabels,
  ...toeicLabels,
  "Daily Life": "Đời sống",
  Professional: "Công việc",
  Travel: "Du lịch",
  Shopping: "Mua sắm",
  Academic: "Học tập",
  Healthcare: "Y tế",
  "Ordering at a Coffee Shop": "Gọi cà phê",
  "IT Internship Interview": "Phỏng vấn thực tập IT",
  "Airport Flight Check-in": "Làm thủ tục ở sân bay",
  "Software Daily Scrum Meeting": "Họp nhóm đầu ngày",
  "Shopping at a Clothing Store": "Mua quần áo",
  "Ordering Fast Food": "Gọi đồ ăn nhanh",
  "Asking for Street Directions": "Hỏi đường đi",
  "Introducing Yourself to a New Classmate": "Làm quen bạn cùng lớp",
  "Buying Fresh Fruit at a Market": "Mua trái cây ở chợ",
  "Booking a Simple Restaurant Table": "Đặt bàn nhà hàng",
  "Checking In at a Hotel": "Nhận phòng khách sạn",
  "Buying Groceries at a Supermarket": "Mua sắm ở siêu thị",
  "Visiting a Pharmacy for Cold Medicine": "Mua thuốc cảm ở hiệu thuốc",
  "Making a Weekend Plan with a Friend": "Lên kế hoạch cuối tuần",
  "Asking a Librarian for a Book": "Mượn sách tại thư viện",
  "Returning a Defective Product": "Đổi trả sản phẩm lỗi",
  "Describing Symptoms to a Doctor": "Khai triệu chứng với bác sĩ",
  "Booking a Train Ticket and Changing Seats": "Đặt vé tàu và đổi chỗ",
  "Discussing a Group Project Assignment": "Thảo luận bài tập nhóm",
  "Negotiating a Job Offer and Salary": "Thương lượng lương và offer",
  "Reporting a Production Bug to Stakeholders": "Báo cáo lỗi production",
  "Handling a Delayed Flight Complaint": "Khiếu nại chuyến bay trễ",
  "Explaining Your Thesis Proposal to an Advisor": "Trình bày đề cương khóa luận",
  "Discussing Medical Test Results and Lifestyle": "Trao đổi kết quả xét nghiệm",
  "Negotiating a Software Vendor Contract": "Đàm phán hợp đồng nhà cung cấp",
  "Pitching an AI Startup to Investors": "Gọi vốn startup AI",
  "Debating AI Ethics in University Education": "Tranh luận đạo đức AI giáo dục",
  "Managing a Major Product Outage Crisis": "Xử lý khủng hoảng sập hệ thống",
  "Evaluating Healthcare Privacy Policy Changes": "Đánh giá chính sách riêng tư y tế",
  "Resolving a Cross-Border Logistics Dispute": "Giải quyết tranh chấp hải quan",
  Customer: "Khách hàng",
  Barista: "Nhân viên pha chế",
  Cashier: "Thu ngân",
  Tourist: "Khách du lịch",
  "Local Resident": "Người dân địa phương",
  "New Student": "Sinh viên mới",
  Classmate: "Bạn cùng lớp",
  "Market Vendor": "Người bán hàng",
  Guest: "Khách",
  Host: "Nhân viên đón tiếp",
  "Hotel Receptionist": "Lễ tân khách sạn",
  "Store Clerk": "Nhân viên cửa hàng",
  Pharmacist: "Dược sĩ",
  Friend: "Bạn",
  "Close Friend": "Bạn thân",
  Student: "Sinh viên",
  Librarian: "Thủ thư",
  "Customer Service Representative": "Nhân viên CSKH",
  Patient: "Bệnh nhân",
  "General Practitioner": "Bác sĩ đa khoa",
  Traveler: "Hành khách",
  "Ticket Agent": "Nhân viên bán vé",
  "Team Member": "Thành viên nhóm",
  "Project Partner": "Bạn làm nhóm",
  Candidate: "Ứng viên",
  "HR Manager": "Quản lý nhân sự",
  "Software Engineer": "Kỹ sư phần mềm",
  "Product Manager": "Quản lý sản phẩm",
  Passenger: "Hành khách",
  "Airline Supervisor": "Giám sát hãng bay",
  "Final-Year Student": "Sinh viên năm cuối",
  "Thesis Advisor": "Giảng viên hướng dẫn",
  "Attending Physician": "Bác sĩ điều trị",
  "Engineering Director": "Giám đốc kỹ thuật",
  "Vendor Account Executive": "Đại diện nhà cung cấp",
  "Startup Founder": "Nhà sáng lập startup",
  "Venture Partner": "Nhà đầu tư quỹ",
  Panelist: "Diễn giả",
  "Symposium Moderator": "Người điều phối hội thảo",
  "Incident Commander": "Chỉ huy xử lý sự cố",
  "Executive VP": "Phó tổng giám đốc",
  "Compliance Officer": "Chuyên viên tuân thủ",
  "Hospital Director": "Giám đốc bệnh viện",
  "Operations Lead": "Trưởng bộ phận vận hành",
  "Customs Consultant": "Chuyên gia hải quan",
  "Intern Candidate (3rd-year CS student)": "Ứng viên thực tập",
  "Technical Lead Interviewer": "Người phỏng vấn",
  "International Traveler": "Hành khách",
  "Airline Check-in Agent": "Nhân viên sân bay",
  "Backend Developer": "Lập trình viên",
  "Scrum Master": "Người điều phối",
  Shopper: "Khách mua đồ",
  "Sales Assistant": "Nhân viên bán hàng",
  "You are ordering your favorite coffee drink, customizing sugar and size, and paying at the counter.":
    "Gọi cà phê, chọn cỡ ly và thanh toán tại quầy.",
  "You are interviewing for a Software Engineering Internship at a fast-growing tech startup.":
    "Bạn đang phỏng vấn thực tập lập trình tại một công ty công nghệ.",
  "You are checking in at the airline counter for your flight to Tokyo with carry-on and checked luggage.":
    "Bạn mang hành lý xách tay và ký gửi lên chuyến bay đi Tokyo.",
  "You are reporting your 3 daily standup points: yesterday's achievements, today's plan, and existing blockers.":
    "Kể việc đã làm hôm qua, kế hoạch hôm nay và khó khăn của bạn.",
  "You are browsing clothes, trying on a jacket, and asking for a different size or color.":
    "Bạn muốn thử áo khoác và hỏi xem còn cỡ hoặc màu khác không.",
};

export const levelNames: Record<string, string> = {
  A1: "Mới bắt đầu",
  A2: "Sơ cấp",
  B1: "Trung cấp",
  B2: "Trên trung cấp",
  C1: "Nâng cao",
};

// Keep the original goal as the key so scoring and progress use the API's exact wording.
const prompts: Record<string, [task: string, example: string, meaning: string]> = {
  "Greet the barista and order a drink": [
    "Chào và gọi đồ uống",
    "Hi, I'd like a coffee, please.",
    "Chào bạn, cho mình một ly cà phê nhé.",
  ],
  "Specify size and temperature (iced or hot)": [
    "Chọn cỡ ly và nóng hay đá",
    "A small iced coffee, please.",
    "Cho mình một ly cà phê đá cỡ nhỏ.",
  ],
  "Request customization (less sweet / oat milk)": [
    "Nhờ pha theo ý bạn",
    "Could you make it less sweet?",
    "Bạn pha ít ngọt hơn được không?",
  ],
  "Ask for the price and ask for a receipt": [
    "Hỏi giá và xin hóa đơn",
    "How much is it? Can I have a receipt?",
    "Bao nhiêu tiền vậy? Cho mình xin hóa đơn nhé.",
  ],
  "Introduce yourself and your programming stack": [
    "Giới thiệu bản thân và công nghệ bạn dùng",
    "I'm a student. I use Python and React.",
    "Mình là sinh viên. Mình dùng Python và React.",
  ],
  "Discuss a challenging project you built": [
    "Kể về một dự án khó",
    "I built a chat app. Keeping it fast was hard.",
    "Mình làm ứng dụng trò chuyện. Giữ cho nó chạy nhanh khá khó.",
  ],
  "Explain how you handle team conflict and tight deadlines": [
    "Nói cách xử lý bất đồng khi sắp đến hạn",
    "I listen to both sides and prioritize urgent tasks.",
    "Mình lắng nghe hai bên và ưu tiên việc gấp.",
  ],
  "Ask an insightful question about team engineering culture": [
    "Hỏi về cách nhóm làm việc",
    "How does your team review code?",
    "Nhóm của anh chị đánh giá mã nguồn thế nào?",
  ],
  "Provide passport and flight destination": [
    "Đưa hộ chiếu và nói nơi đến",
    "Here's my passport. I'm flying to Tokyo.",
    "Đây là hộ chiếu của tôi. Tôi bay đến Tokyo.",
  ],
  "State baggage count (checked bag and carry-on)": [
    "Nói số kiện hành lý",
    "I have one checked bag and one carry-on.",
    "Tôi có một kiện ký gửi và một túi xách tay.",
  ],
  "Request a preferred seat (window or aisle)": [
    "Xin chỗ ngồi bạn thích",
    "Could I have a window seat?",
    "Cho tôi ngồi cạnh cửa sổ được không?",
  ],
  "Ask for the boarding gate number and departure time": [
    "Hỏi cửa ra máy bay và giờ bay",
    "Which gate do I need? What time do we leave?",
    "Tôi cần đến cửa nào? Mấy giờ máy bay khởi hành?",
  ],
  "Share tasks completed yesterday (API development)": [
    "Kể việc đã làm hôm qua",
    "I finished the login API yesterday.",
    "Hôm qua mình làm xong API đăng nhập.",
  ],
  "State goals for today (integration testing & review)": [
    "Nói kế hoạch hôm nay",
    "Today I'll run integration tests and review code.",
    "Hôm nay mình sẽ kiểm thử tích hợp và xem lại mã nguồn.",
  ],
  "Raise a blocker regarding 3rd party API rate limits": [
    "Nêu khó khăn do giới hạn lượt gọi API",
    "I can't test because we hit the API limit.",
    "Mình chưa kiểm thử được vì đã hết lượt gọi API.",
  ],
  "Ask for a jacket in a specific size or color": [
    "Hỏi mua áo khoác theo màu hoặc cỡ",
    "Do you have a blue jacket?",
    "Ở đây có áo khoác màu xanh dương không?",
  ],
  "Ask where the fitting room is": [
    "Hỏi phòng thử đồ",
    "Where is the fitting room?",
    "Phòng thử đồ ở đâu vậy?",
  ],
  "Inquire about discounts or payment methods": [
    "Hỏi giảm giá hoặc cách thanh toán",
    "Can I pay by card?",
    "Mình trả bằng thẻ được không?",
  ],
};

const additionalCues: Record<string, string[]> = lessonCues;
export function exampleFor(goal: string) {
  if (Object.hasOwn(prompts, goal)) return prompts[goal];
  return Object.hasOwn(additionalCues, goal) ? additionalCues[goal] : undefined;
}

export function vi(text: string) {
  return Object.hasOwn(labels, text) ? labels[text] : (exampleFor(text)?.[0] ?? text);
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

export function matchesScenario(s: Scenario, query: string) {
  const fields = [s.title, s.category, s.user_role, s.ai_role, s.context_description, ...s.goals,
    ...s.vocabulary_items.flatMap((v) => [v.word, v.meaning_vi])];
  const content = normalize([...fields, ...fields.map(vi)].join(" "));
  return normalize(query)
    .trim()
    .split(/\s+/)
    .every((word) => content.includes(word));
}
