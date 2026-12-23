"use client";

import { useEffect, useRef, useState } from "react";
import { fetchCurrentUser, loginUser, registerUser, setStoredToken } from "@/lib/api";
import type { CefrLevel, UserProfile } from "@/types/chat";

interface AuthModalProps {
  open: boolean;
  initialMode?: "login" | "register";
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

const LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1"];

export function AuthModal({
  open,
  initialMode = "login",
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [level, setLevel] = useState<CefrLevel>("B1");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg(null);
  }, [initialMode, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleFillDemo = (kind: "learner" | "admin") => {
    setMode("login");
    setErrorMsg(null);
    if (kind === "admin") {
      setEmail("admin@vocabtalk.edu.vn");
      setPassword("AdminPass2026!");
    } else {
      setEmail("learner@vocabtalk.edu.vn");
      setPassword("LearnerPass2026!");
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg("Vui lòng nhập địa chỉ email.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      setErrorMsg("Mật khẩu đăng ký phải có ít nhất 8 ký tự (theo chuẩn PA02).");
      return;
    }
    if (!password) {
      setErrorMsg("Vui lòng nhập mật khẩu.");
      return;
    }

    setIsSubmitting(true);
    try {
      const tokenRes =
        mode === "login"
          ? await loginUser({ email: cleanEmail, password })
          : await registerUser({
              email: cleanEmail,
              password,
              full_name: fullName.trim() || undefined,
              level,
            });
      setStoredToken(tokenRes.access_token);
      const profile = await fetchCurrentUser();
      setPassword("");
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="auth-dialog-title"
      onClose={onClose}
    >
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 id="auth-dialog-title" className="text-xl font-bold">
              {mode === "login" ? "Đăng nhập VocabTalk" : "Đăng ký tài khoản Học viên"}
            </h1>
            <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--text-muted)" }}>
              {mode === "login"
                ? "Đăng nhập để lưu lịch sử luyện nói, chuỗi Streak và truy cập phân quyền."
                : "Tạo tài khoản mới (mật khẩu tối thiểu 8 ký tự, băm an toàn bằng bcrypt)."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại đăng nhập"
            className="tap-target rounded-md border px-3 py-1.5 text-sm font-medium"
            style={{ borderColor: "var(--border)" }}
          >
            Đóng
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Chọn chế độ xác thực"
          className="flex border-b"
          style={{ borderColor: "var(--border)" }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => {
              setMode("login");
              setErrorMsg(null);
            }}
            className="tab-btn tap-target flex-1 px-4 py-2.5 text-sm font-semibold"
          >
            Đăng nhập
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => {
              setMode("register");
              setErrorMsg(null);
            }}
            className="tab-btn tap-target flex-1 px-4 py-2.5 text-sm font-semibold"
          >
            Đăng ký mới
          </button>
        </div>

        {mode === "login" && (
          <div className="surface-muted p-3 space-y-2 text-xs">
            <p className="font-semibold">Tài khoản mẫu có sẵn để kiểm thử nhanh:</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleFillDemo("learner")}
                className="rounded-md border px-2.5 py-1.5 font-medium"
                style={{ borderColor: "var(--border)" }}
              >
                Điền Học viên mẫu (B1)
              </button>
              <button
                type="button"
                onClick={() => handleFillDemo("admin")}
                className="rounded-md border px-2.5 py-1.5 font-medium"
                style={{ borderColor: "var(--border)" }}
              >
                Điền Quản trị viên (Admin)
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div className="space-y-1">
              <label htmlFor="auth-fullname" className="block text-sm font-medium">
                Họ và tên
              </label>
              <input
                id="auth-fullname"
                name="full_name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ví dụ: Phạm Đức Toàn"
                className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
              />
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="auth-email" className="block text-sm font-medium">
              Email <span aria-hidden="true">*</span>
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              required
              autoFocus
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="ban@example.edu.vn"
              className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="auth-password" className="block text-sm font-medium">
                Mật khẩu <span aria-hidden="true">*</span>
              </label>
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                className="text-xs font-medium underline"
                style={{ color: "var(--accent)" }}
              >
                {showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              </button>
            </div>
            <input
              id="auth-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 8 : undefined}
              required
              aria-describedby="auth-password-help"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
            />
            <span id="auth-password-help" className="block text-xs" style={{ color: "var(--text-muted)" }}>
              {mode === "register"
                ? "Tối thiểu 8 ký tự. Cho phép dán mật khẩu từ trình quản lý mật khẩu."
                : "Thời hạn phiên JWT: 60 phút."}
            </span>
          </div>

          {mode === "register" && (
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">Trình độ tiếng Anh hiện tại (CEFR)</legend>
              <div className="flex flex-wrap gap-2">
                {LEVELS.map((lvl) => (
                  <label
                    key={lvl}
                    htmlFor={`auth-level-${lvl}`}
                    className="surface-muted flex items-center gap-1.5 px-3 py-2 text-sm cursor-pointer"
                  >
                    <input
                      id={`auth-level-${lvl}`}
                      type="radio"
                      name="level"
                      value={lvl}
                      checked={level === lvl}
                      onChange={() => setLevel(lvl)}
                    />
                    <span className="font-semibold">{lvl}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-md p-3 text-sm font-medium"
              style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="tap-target rounded-md border px-4 py-2 text-sm font-medium"
              style={{ borderColor: "var(--border)" }}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="tap-target rounded-md px-5 py-2 text-sm font-semibold disabled:opacity-60"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
            >
              {isSubmitting
                ? "Đang xử lý..."
                : mode === "login"
                ? "Đăng nhập"
                : "Tạo tài khoản"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
