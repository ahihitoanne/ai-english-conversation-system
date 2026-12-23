# VocabTalk Frontend

**Framework:** Next.js 14 (App Router) + TypeScript + Tailwind CSS

## Chạy ở máy local

1. Copy biến môi trường (nếu chưa có `.env.local`):
   ```powershell
   Copy-Item .env.example .env.local
   ```
2. Cài đặt dependencies:
   ```powershell
   npm install
   ```
3. Khởi động dev server ở cổng `3000`:
   ```powershell
   npm run dev
   ```

Mở trình duyệt tại `http://localhost:3000` (đảm bảo Backend FastAPI đang chạy ở `http://localhost:8000`).

## Cấu trúc frontend

| Thư mục | Trách nhiệm |
|---|---|
| `src/app/` | Next.js App Router, layout và CSS chung |
| `src/features/workspace/` | Điều hướng, trạng thái phiên trong useWorkspace, màu và bố cục chung |
| `src/features/home/` | Trang chủ VocabTalk, chọn tình huống và nghe mẫu |
| `src/features/library/` | Tìm kiếm, lọc trình độ và ôn từ |
| `src/features/practice/` | Phòng luyện, hội thoại rảnh tay, duyệt transcript, tiến độ và góp ý |
| `src/features/auth/`, `learning/`, `admin/` | Tài khoản, lịch sử và báo cáo, quản trị |
| `src/components/ui/` | Thành phần giao diện dùng lại |
| `src/hooks/`, `src/types/` | Thu âm và kiểu dữ liệu |
| `src/lib/api/` | Client HTTP và các nhóm API auth, catalog, conversation, admin. Import qua `@/lib/api` |
| `src/lib/` | Âm thanh Live, kiểm tra tiếng Anh và phân tích góp ý |
| `src/sections/`, `public/pocketbase/` | Bốn phần tham chiếu và tài nguyên từ gói 21st.dev do nhóm cung cấp |

Trang chính ở `/`. Trang `/pocketbase` dùng để đối chiếu mẫu, chứa liên kết ra bên ngoài. Các tệp main.jsx từ gói gốc không phải điểm khởi chạy của Next.js. Khi sửa giao diện app, ưu tiên các tệp trong features. Trang chủ dùng lại linh vật Gopher từ mẫu.

Kiểm tra trước khi tích hợp bằng `npm run typecheck` và `node --test tests/*.test.mjs` trên Node 24.

## Giao diện đăng nhập

Dự án dùng TypeScript, Tailwind 3 và cấu hình shadcn tại `components.json`. Thư mục `src/components/ui` là nơi đặt các thành phần dùng lại để CLI và các import `@/components/ui/*` cùng trỏ đến một chỗ. Dùng `npm ci` sau khi tải dự án. Để thêm thành phần mới, chạy `npx shadcn@latest add tên-thành-phần` từ thư mục frontend. Không cần khởi tạo lại cấu hình.

`src/components/ui/sign-in.tsx` phụ trách giao diện, `src/features/auth/AuthModal.tsx` kết nối API và chuyển sang đăng ký. Hiệu ứng và màu nằm trong `src/app/globals.css` và `tailwind.config.ts`. Ảnh minh họa Unsplash trong `public/signin-*.jpg` được phục vụ từ máy chủ ứng dụng.
