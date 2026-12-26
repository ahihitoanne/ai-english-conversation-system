"use client";

import VocabTalkSignIn from "@/components/ui/demo";
import {
  SignUpPage,
  validateFullName,
  validateIdentifier,
  validatePasswordPA02,
} from "@/components/ui/sign-up";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { toast } from "../workspace/ToastProvider";
import { useEffect, useRef, useState } from "react";
import { fetchCurrentUser, googleAuthUser, loginUser, registerUser, setStoredToken } from "@/lib/api";
import type { CefrLevel, UserProfile } from "@/types/chat";

interface AuthModalProps {
  open: boolean;
  initialMode?: "login" | "register";
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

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
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [level, setLevel] = useState<CefrLevel>("B1");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setPassword("");
    setConfirmPassword("");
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
    if (mode === "register") {
      const nameError = validateFullName(fullName);
      if (nameError) {
        setErrorMsg(nameError);
        return;
      }
      const idError = validateIdentifier(cleanEmail);
      if (idError) {
        setErrorMsg(idError);
        return;
      }
      const pwdError = validatePasswordPA02(password);
      if (pwdError) {
        setErrorMsg(pwdError);
        return;
      }
      if (confirmPassword !== password) {
        setErrorMsg("Hai mật khẩu chưa trùng nhau.");
        return;
      }
    }
    if (!secret) {
      setErrorMsg("Vui lòng nhập mật khẩu.");
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedName = fullName.trim().replace(/\s+/g, " ");
      const tokenRes =
        mode === "login"
          ? await loginUser({ email: cleanEmail, password: secret })
          : await registerUser({
              email: cleanEmail,
              password,
              full_name: normalizedName || undefined,
              level,
            });
      setStoredToken(tokenRes.access_token, mode === "register" || data.has("rememberMe"));
      const profile = await fetchCurrentUser();
      setPassword("");
      setConfirmPassword("");
      onAuthenticated(profile);
      toast.success(
        mode === "login" ? "Đăng nhập thành công!" : "Tạo tài khoản thành công!",
        `Chào mừng ${profile.full_name || profile.email}.`,
      );
      onClose();
    } catch (err) {
      setStoredToken(null);
      const message = err instanceof Error ? err.message : String(err);
      setErrorMsg(message);
      toast.error(
        mode === "login" ? "Đăng nhập thất bại" : "Đăng ký thất bại",
        message,
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const tokenRes = await googleAuthUser({
        credential,
        level: mode === "register" ? level : "B1",
      });
      setStoredToken(tokenRes.access_token, true);
      const profile = await fetchCurrentUser();
      setPassword("");
      setConfirmPassword("");
      onAuthenticated(profile);
      toast.success(
        "Đăng nhập Google thành công!",
        `Chào mừng ${profile.full_name || profile.email}.`,
      );
      onClose();
    } catch (err) {
      setStoredToken(null);
      const message = err instanceof Error ? err.message : String(err);
      setErrorMsg(message);
      toast.error("Đăng nhập Google thất bại", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="signin-modal"
      aria-labelledby="auth-dialog-title"
      onClose={onClose}
    >
      {mode === "login" && open && (
        <VocabTalkSignIn
          onSignIn={handleSubmit}
          onClose={onClose}
          error={errorMsg}
          busy={isSubmitting}
          googleButton={
            <GoogleSignInButton
              mode="login"
              disabled={isSubmitting}
              onCredential={handleGoogleCredential}
              onError={setErrorMsg}
            />
          }
          onCreateAccount={() => {
            setErrorMsg(null);
            setPassword("");
            setConfirmPassword("");
            setMode("register");
          }}
          demo={
            <div className="flex justify-center gap-4 text-sm text-muted-foreground">
              {(["learner", "admin"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="hover:underline"
                  disabled={isSubmitting}
                  onClick={() => {
                    const form = dialogRef.current?.querySelector("form");
                    if (form) {
                      const emailEl = form.elements.namedItem("email") as HTMLInputElement;
                      const passEl = form.elements.namedItem("password") as HTMLInputElement;
                      const nextEmail =
                        kind === "admin"
                          ? "admin@vocabtalk.edu.vn"
                          : "learner@vocabtalk.edu.vn";
                      const setter = Object.getOwnPropertyDescriptor(
                        HTMLInputElement.prototype,
                        "value",
                      )?.set;
                      setter?.call(emailEl, nextEmail);
                      emailEl.dispatchEvent(new Event("input", { bubbles: true }));
                      passEl.value =
                        kind === "admin" ? "AdminPass2026!" : "LearnerPass2026!";
                    }
                  }}
                >
                  Demo {kind === "admin" ? "quản trị" : "học viên"}
                </button>
              ))}
            </div>
          }
        />
      )}
      {mode === "register" && open && (
        <SignUpPage
          busy={isSubmitting}
          error={errorMsg}
          fullName={fullName}
          email={email}
          password={password}
          confirmPassword={confirmPassword}
          level={level}
          onFullNameChange={(v) => {
            setFullName(v);
            if (errorMsg) setErrorMsg(null);
          }}
          onEmailChange={(v) => {
            setEmail(v);
            if (errorMsg) setErrorMsg(null);
          }}
          onPasswordChange={(v) => {
            setPassword(v);
            if (errorMsg) setErrorMsg(null);
          }}
          onConfirmPasswordChange={(v) => {
            setConfirmPassword(v);
            if (errorMsg) setErrorMsg(null);
          }}
          onLevelChange={setLevel}
          onSubmit={handleSubmit}
          onClose={onClose}
          onSwitchToLogin={() => {
            setErrorMsg(null);
            setPassword("");
            setConfirmPassword("");
            setMode("login");
          }}
          googleButton={
            <GoogleSignInButton
              mode="register"
              disabled={isSubmitting}
              onCredential={handleGoogleCredential}
              onError={setErrorMsg}
            />
          }
        />
      )}
    </dialog>
  );
}
