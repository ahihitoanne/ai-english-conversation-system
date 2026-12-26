# Thư viện VocabTalk

## Cài trên máy mới

Dùng PostgreSQL 16 theo Docker Compose của dự án. Khi backend khởi động, năm bài gốc được tạo trên database trống. Bản nâng cấp `course-60-v1` bổ sung dữ liệu từ `core_backend/data/seed_scenarios_25.json` và `core_backend/app/extension.json` trong một giao dịch. Giữ cả hai tệp trong bản bàn giao cùng với `frontend/src/lib/extensionLabels.json` và `frontend/src/lib/lessonCues.json`. Các lần khởi động sau đọc bảng `catalog_releases` để tránh ghi đè nội dung quản trị viên đã sửa.

Từ điển mở rộng chỉ cần nhập một lần cho mỗi database. Dùng PowerShell ở thư mục gốc sau khi backend đã khởi động.

```powershell
curl.exe -fLsS https://github.com/globalwordnet/english-wordnet/releases/download/2026-edition/english-wordnet-2026-json.zip -o "$env:TEMP\vt-oewn26.zip"
docker compose cp "$env:TEMP\vt-oewn26.zip" backend:/tmp/oewn.zip
docker compose exec -T backend python -m app.lexicon /tmp/oewn.zip
```

Lệnh trên kiểm tra SHA-256 của phiên bản đã chọn và khóa trùng trên bảng tạm. Lần nhập đầu cần thấy 185181 nghĩa, 128063 mục từ, 185181 khóa riêng biệt. Nếu bản này đã có trong `dictionary_imports`, lệnh sẽ báo `Already imported`. Để ghi và kiểm tra kết quả trên bộ dữ liệu gốc, chạy tiếp hai lệnh sau.

```powershell
docker compose exec -T backend python -m app.lexicon /tmp/oewn.zip --apply
docker compose exec -T backend python -m app.check_catalog
```

## Nguồn và phạm vi sử dụng

Dữ liệu tiếng Anh được trích từ [Open English WordNet 2026 của cộng đồng Global WordNet](https://github.com/globalwordnet/english-wordnet/releases/tag/2026-edition), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). VocabTalk chuyển JSON thành bản ghi theo nghĩa, chọn định nghĩa đầu tiên và ví dụ, phiên âm đầu tiên nếu có. Không dùng các mục này làm từ bắt buộc hay gán tự động trình độ CEFR. Khi phân phối bản sao cần giữ thông tin ghi nguồn.

Bảng `vocabulary` giữ nguyên ID, câu ví dụ và phiên âm trong bài. Trigger liên kết từ với nghĩa tiếng Việt theo cặp cách viết và bản dịch. Nhiều bài có thể chia sẻ nghĩa. Chỉ nghĩa có bài đang hiển thị mới xuất hiện trong phần tra cứu VocabTalk. Các khóa của WordNet độc lập với nghĩa do người soạn bài chọn.

Điểm từ vựng là tỷ lệ mục tiêu khác nhau xuất hiện trong lời người học, so khớp nguyên từ và cụm từ trong từng lượt. Điểm không xác nhận ngữ nghĩa, phát âm hay tất cả biến thể chia động từ. Tiến độ đã luyện tính theo phiên hoàn tất có ít nhất một lượt. Các nhãn trình độ là đề xuất biên soạn.

## Kho từ vựng mở rộng 15.000 từ Anh–Việt (`lexicon_entries`)

Kho từ vựng học Flashcard / Trắc nghiệm 15.000 từ được tổng hợp tự động bằng script `core_backend/app/lexicon_15k.py` từ các nguồn mở (không lưu file SQLite/CSV thô trong Git):

1. **Skypedia / MinhQND English–Vietnamese Dictionary** (`CC BY-SA 4.0`) — nghĩa tiếng Việt, IPA US/UK, câu ví dụ, thành ngữ và cụm động từ.
2. **CEFR-J Vocabulary Profile v1.5 & Octanove C1–C2** (Tono Laboratory / `CC BY-SA 4.0`) — phân bậc A1–C2.
3. **NGSL / NGSL-Spoken / NAWL / TSL (TOEIC) / BSL (Business)** (`CC BY-SA 4.0`) — các gói từ theo mục tiêu học.
4. **OpenSubtitles `en_50k`** — xếp hạng tần suất giao tiếp thực tế để chọn lọc đủ 15.000 từ gốc thông dụng.

Để tái tạo trên máy mới sau khi backend đã khởi động, tải các bộ nguồn về `$env:TEMP\vt-lexicon-src`, sao chép vào container và chạy:

```powershell
docker cp "$env:TEMP\vt-lexicon-src" vocabtalk_backend:/tmp/vt-lexicon-src
docker compose exec -T backend python -m app.lexicon_15k --src /tmp/vt-lexicon-src --target 15000
```

Tiến độ ôn tập ngắt quãng (SM-2) của người dùng đăng nhập được lưu tại bảng `user_vocab_progress`.

## Thay đổi dữ liệu

Trước khi nhập bản mới, dùng pg_dump định dạng custom, kiểm tra pg_restore vào database riêng và chạy thử trên bản sao. Tránh đưa bản sao chứa dữ liệu cá nhân vào Git. Giữ nguyên ID tình huống đã có lịch sử. Viết bản nâng cấp riêng cho thay đổi tiếp theo, không xóa lịch sử nhập để chạy lại seed cũ. Nếu cần phục hồi, khôi phục vào database mới và đối chiếu dữ liệu phát sinh trước khi đổi kết nối.
