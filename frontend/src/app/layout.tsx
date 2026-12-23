import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VocabTalk | Luyện Hội thoại Tiếng Anh Nhập vai với Trợ lý AI",
  description:
    "Ứng dụng luyện nói tiếng Anh nhập vai theo ngữ cảnh tích hợp Groq Whisper STT, Google Gemini, Better Phrasing, Báo cáo năng lực và Quản trị nội dung.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

