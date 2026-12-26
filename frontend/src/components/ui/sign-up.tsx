"use client";

import React, { useState } from "react";
import { AudioLines, Check, Eye, EyeOff, X } from "lucide-react";
import { EmailSuggestions } from "./email-suggestions";
import type { CefrLevel } from "@/types/chat";
import type { Testimonial } from "./sign-in";

const LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1"];
const EMAIL_REGEX = /^[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;

export function validateIdentifier(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "Vui lòng nhập tên đăng nhập hoặc email.";
  if (!EMAIL_REGEX.test(clean) && !USERNAME_REGEX.test(clean)) {
    return "Nhập tên đăng nhập (3–50 ký tự chữ/số/._-) hoặc email hợp lệ.";
  }
  return null;
}

export function validateFullName(raw: string): string | null {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (clean.length < 1) return "Vui lòng nhập họ và tên.";
  if (clean.length > 100) return "Họ và tên tối đa 100 ký tự.";
  return null;
}

export function validatePasswordPA02(password: string): string | null {
  if (password.length < 8) return "Mật khẩu phải có ít nhất 8 ký tự.";
  if (password.length > 128) return "Mật khẩu tối đa 128 ký tự.";
  return null;
}

interface SignUpPageProps {
  busy?: boolean;
  error?: string | null;
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  level: CefrLevel;
  onFullNameChange: (v: string) => void;
  onEmailChange: (v: string) => void;
  onPasswordChange: (v: string) => void;
  onConfirmPasswordChange: (v: string) => void;
  onLevelChange: (v: CefrLevel) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onClose?: () => void;
  onSwitchToLogin: () => void;
  googleButton?: React.ReactNode;
  heroImageSrc?: string;
  testimonials?: Testimonial[];
}

const GlassInputWrapper = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-2xl border border-border bg-secondary backdrop-blur-sm transition-colors focus-within:border-violet-400/70 focus-within:bg-violet-500/10">
    {children}
  </div>
);

const TestimonialCard = ({ testimonial, delay }: { testimonial: Testimonial; delay: string }) => (
  <div
    className={`animate-testimonial ${delay} flex items-start gap-3 rounded-3xl bg-card/60 text-white backdrop-blur-xl border border-white/10 p-4 w-56`}
  >
    <img src={testimonial.avatarSrc} className="h-10 w-10 object-cover rounded-2xl" alt="" />
    <div className="text-sm leading-snug">
      <p className="flex items-center gap-1 font-medium">{testimonial.name}</p>
      <p className="text-white/75">{testimonial.handle}</p>
      <p className="mt-1 text-white/90">{testimonial.text}</p>
    </div>
  </div>
);

const DEFAULT_EXAMPLES: Testimonial[] = [
  { name: "Mia", handle: "Gọi món", avatarSrc: "/signin-1.jpg", text: "I'd like an iced latte, please." },
  { name: "James", handle: "Sân bay", avatarSrc: "/signin-2.jpg", text: "Can I have a window seat?" },
  { name: "Ava", handle: "Phỏng vấn", avatarSrc: "/signin-3.jpg", text: "Tell me about yourself." },
];

export const SignUpPage: React.FC<SignUpPageProps> = ({
  busy,
  error,
  fullName,
  email,
  password,
  confirmPassword,
  level,
  onFullNameChange,
  onEmailChange,
  onPasswordChange,
  onConfirmPasswordChange,
  onLevelChange,
  onSubmit,
  onClose,
  onSwitchToLogin,
  googleButton,
  heroImageSrc = "/signin-0.jpg",
  testimonials = DEFAULT_EXAMPLES,
}) => {
  const [showPassword, setShowPassword] = useState(false);

  const lengthOk = password.length >= 8;
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== password;
  const confirmMatched = confirmPassword.length > 0 && confirmPassword === password;

  return (
    <div className="signin-page min-h-[100dvh] flex flex-col md:flex-row bg-background text-foreground w-full">
      {/* Left column: sign-up form */}
      <section className="relative flex-1 flex items-center justify-center px-6 py-12 md:px-10 overflow-y-auto">
        {onClose && (
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            disabled={busy}
            className="absolute top-5 left-5 rounded-full p-2 hover:bg-secondary"
          >
            <X size={22} />
          </button>
        )}
        <div className="w-full max-w-md py-4">
          <div className="mb-6 flex items-center gap-3 font-bold text-xl tracking-tight">
            <AudioLines className="bg-primary text-white p-2 rounded-xl" size={40} /> VocabTalk
          </div>
          <div className="flex flex-col gap-5">
            <div>
              <h1 id="auth-dialog-title" className="animate-element animate-delay-100 text-3xl md:text-4xl font-semibold leading-tight">
                Tạo tài khoản
              </h1>
              <p className="animate-element animate-delay-200 text-sm text-muted-foreground mt-1.5">
                Bắt đầu luyện nói tiếng Anh cùng AI theo đúng trình độ của bạn.
              </p>
            </div>

            <form className="space-y-4" onSubmit={onSubmit}>
              <div className="animate-element animate-delay-300">
                <label htmlFor="signup-fullname" className="block mb-1.5 text-sm font-medium">
                  Họ và tên <span aria-hidden="true">*</span>
                </label>
                <GlassInputWrapper>
                  <input
                    id="signup-fullname"
                    name="full_name"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => onFullNameChange(e.target.value)}
                    placeholder="Ví dụ: Phạm Đức Toàn"
                    className="w-full bg-transparent text-sm p-3.5 rounded-2xl focus:outline-none"
                  />
                </GlassInputWrapper>
              </div>

              <div className="animate-element animate-delay-400">
                <label htmlFor="signup-email" className="block mb-1.5 text-sm font-medium">
                  Tên đăng nhập hoặc Email <span aria-hidden="true">*</span>
                </label>
                <GlassInputWrapper>
                  <input
                    id="signup-email"
                    name="email"
                    type="text"
                    autoComplete="username"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(e) => onEmailChange(e.target.value)}
                    placeholder="vd: toan123 hoặc ban@example.edu.vn"
                    className="w-full bg-transparent text-sm p-3.5 rounded-2xl focus:outline-none"
                  />
                </GlassInputWrapper>
                <EmailSuggestions value={email} onSelect={onEmailChange} />
                <p className="mt-1 text-xs text-muted-foreground">
                  Dùng tên đăng nhập ngắn (3–50 ký tự) hoặc email đều được.
                </p>
              </div>

              <div className="animate-element animate-delay-500 space-y-1.5">
                <label htmlFor="signup-password" className="block text-sm font-medium">
                  Mật khẩu <span aria-hidden="true">*</span>
                </label>
                <GlassInputWrapper>
                  <div className="relative">
                    <input
                      id="signup-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={password}
                      onChange={(e) => onPasswordChange(e.target.value)}
                      placeholder="Tối thiểu 8 ký tự"
                      className="w-full bg-transparent text-sm p-3.5 pr-12 rounded-2xl focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-3 flex items-center"
                    >
                      {showPassword ? (
                        <EyeOff className="w-5 h-5 text-muted-foreground hover:text-foreground transition-colors" />
                      ) : (
                        <Eye className="w-5 h-5 text-muted-foreground hover:text-foreground transition-colors" />
                      )}
                    </button>
                  </div>
                </GlassInputWrapper>
                <p
                  className="flex items-center gap-1.5 text-xs"
                  style={{ color: lengthOk ? "#059669" : "var(--text-muted)" }}
                >
                  <Check size={13} strokeWidth={lengthOk ? 2.8 : 1.6} />
                  <span className={lengthOk ? "font-semibold" : ""}>
                    Tối thiểu 8 ký tự (cho phép dán từ trình quản lý mật khẩu).
                  </span>
                </p>
              </div>

              <div className="animate-element animate-delay-600">
                <label htmlFor="signup-confirm" className="block mb-1.5 text-sm font-medium">
                  Xác nhận mật khẩu <span aria-hidden="true">*</span>
                </label>
                <GlassInputWrapper>
                  <input
                    id="signup-confirm"
                    name="confirm"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => onConfirmPasswordChange(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    className="w-full bg-transparent text-sm p-3.5 rounded-2xl focus:outline-none"
                  />
                </GlassInputWrapper>
                {confirmMismatch && (
                  <p className="mt-1 text-xs font-medium" style={{ color: "var(--danger-text)" }}>
                    Mật khẩu xác nhận chưa trùng khớp.
                  </p>
                )}
                {confirmMatched && (
                  <p className="mt-1 text-xs font-semibold" style={{ color: "#059669" }}>
                    ✓ Mật khẩu trùng khớp.
                  </p>
                )}
              </div>

              <fieldset className="animate-element animate-delay-700 space-y-1.5">
                <legend className="text-sm font-medium">Trình độ tiếng Anh hiện tại (CEFR)</legend>
                <div className="grid grid-cols-5 gap-2 pt-0.5">
                  {LEVELS.map((lvl) => {
                    const active = level === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onLevelChange(lvl)}
                        className={`rounded-xl border py-2 text-sm font-semibold transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground border-transparent shadow-sm"
                            : "border-border bg-secondary text-foreground hover:bg-border/50"
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {error && (
                <p role="alert" className="text-sm font-medium" style={{ color: "var(--danger-text)" }}>
                  {error}
                </p>
              )}

              <button
                disabled={busy}
                type="submit"
                className="animate-element animate-delay-800 w-full rounded-2xl bg-primary py-3.5 font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                {busy ? "Đang tạo tài khoản…" : "Tạo tài khoản"}
              </button>
            </form>

            {googleButton && (
              <>
                <div className="animate-element animate-delay-900 relative flex items-center justify-center">
                  <span className="w-full border-t border-border"></span>
                  <span className="px-4 text-xs text-muted-foreground bg-background absolute">
                    Hoặc đăng ký với trình độ {level}
                  </span>
                </div>
                <div className="animate-element animate-delay-1000">{googleButton}</div>
              </>
            )}

            <p className="animate-element animate-delay-1000 text-center text-sm text-muted-foreground">
              Đã có tài khoản?{" "}
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  onSwitchToLogin();
                }}
                className="font-semibold text-violet-600 dark:text-violet-300 hover:underline transition-colors"
              >
                Đăng nhập ngay
              </a>
            </p>
          </div>
        </div>
      </section>

      {/* Right column: hero image + testimonials */}
      {heroImageSrc && (
        <section className="hidden md:block flex-1 relative p-4">
          <div
            className="animate-slide-right animate-delay-300 absolute inset-4 rounded-3xl bg-cover bg-center"
            style={{ backgroundImage: `url(${heroImageSrc})` }}
          ></div>
          <div className="absolute inset-4 rounded-3xl bg-gradient-to-b from-black/45 via-transparent to-black/50" />
          <div className="absolute top-16 left-12 right-10 text-white">
            <p className="text-xs tracking-[.22em] font-semibold uppercase">VocabTalk · English practice</p>
            <p className="mt-5 max-w-lg text-3xl lg:text-5xl leading-tight font-medium">
              Bắt đầu hành trình nói tiếng Anh tự nhiên.
            </p>
          </div>
          {testimonials.length > 0 && (
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex gap-4 px-8 w-full justify-center">
              <TestimonialCard testimonial={testimonials[0]} delay="animate-delay-1000" />
              {testimonials[1] && (
                <div className="hidden xl:flex">
                  <TestimonialCard testimonial={testimonials[1]} delay="animate-delay-1200" />
                </div>
              )}
              {testimonials[2] && (
                <div className="hidden min-[1500px]:flex">
                  <TestimonialCard testimonial={testimonials[2]} delay="animate-delay-1400" />
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
