"use client";

import VocabTalkSignIn from "@/components/ui/demo";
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
    setPassword("");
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

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);

    const data = new FormData(e.currentTarget);
    const cleanEmail = mode === "login" ? String(data.get("email") || "").trim() : email.trim();
    const secret = mode === "login" ? String(data.get("password") || "") : password;
    if (!cleanEmail) {
      setErrorMsg("Vui lòng nhập địa chỉ email.");
      return;
    }
    if (mode === "register" && (!fullName.trim() || fullName.trim().length > 100)) {
      setErrorMsg("Nhập họ tên từ 1 đến 100 ký tự.");
      return;
    }
    if (mode === "register" && data.get("confirm") !== password) {
      setErrorMsg("Hai mật khẩu chưa trùng nhau.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      setErrorMsg("Mật khẩu đăng ký phải có ít nhất 8 ký tự.");
      return;
    }
    if (!secret) {
      setErrorMsg("Vui lòng nhập mật khẩu.");
      return;
    }

    setIsSubmitting(true);
    try {
      const tokenRes =
        mode === "login"
          ? await loginUser({ email: cleanEmail, password: secret })
          : await registerUser({
              email: cleanEmail,
              password,
              full_name: fullName.trim() || undefined,
              level,
            });
      setStoredToken(tokenRes.access_token, mode === "register" || data.has("rememberMe"));
      const profile = await fetchCurrentUser();
      setPassword("");
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setStoredToken(null);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={mode === "login" ? "signin-modal" : undefined}
      aria-labelledby="auth-dialog-title"
      onClose={onClose}
    >
      {mode === "login" && open && <VocabTalkSignIn
        onSignIn={handleSubmit} onClose={onClose} error={errorMsg} busy={isSubmitting}
        onCreateAccount={() => { setErrorMsg(null); setMode("register"); }}
        demo={<div className="flex justify-center gap-4 text-sm text-muted-foreground">
          {(["learner","admin"] as const).map(kind => <button key={kind} type="button"
            className="hover:underline" disabled={isSubmitting}
            onClick={() => {
              const form = dialogRef.current?.querySelector("form");
              if (form) {
                (form.elements.namedItem("email") as HTMLInputElement).value = kind === "admin" ? "admin@vocabtalk.edu.vn" : "learner@vocabtalk.edu.vn";
                (form.elements.namedItem("password") as HTMLInputElement).value = kind === "admin" ? "AdminPass2026!" : "LearnerPass2026!";
              }
            }}>Demo {kind === "admin" ? "quản trị" : "học viên"}</button>)}
        </div>}
      />}
      {mode === "register" && <div className="p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 id="auth-dialog-title" className="text-xl font-bold">
              Tạo tài khoản VocabTalk
            </h1>
            <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--text-muted)" }}>
              Chọn trình độ để bắt đầu luyện nói.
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

        <button type="button" className="text-sm underline" onClick={() => {
          setMode("login");
          setErrorMsg(null);
          setPassword("");
        }}>Đã có tài khoản? Đăng nhập</button>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div className="space-y-1">
              <label htmlFor="auth-fullname" className="block text-sm font-medium">
                Họ và tên
              </label>
              <input
                id="auth-fullname" required maxLength={100}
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
              autoComplete="new-password"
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
            <label className="block text-sm font-medium pt-3" htmlFor="auth-confirm">Xác nhận mật khẩu</label>
            <input id="auth-confirm" name="confirm" type={showPassword ? "text" : "password"}
              autoComplete="new-password" required className="w-full rounded-lg border p-3" />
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
                : "Tạo tài khoản"}
            </button>
          </div>
        </form>
      </div>}
    </dialog>
  );
}
