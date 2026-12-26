"use client";

import { useEffect, useRef, useState } from "react";

interface GoogleCredentialResponse {
  credential?: string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with";
              shape?: "rectangular" | "pill" | "circle" | "square";
              width?: number;
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

const GOOGLE_SCRIPT_ID = "google-identity-services-script";
const PLACEHOLDER_ID = "your_google_oauth_client_id.apps.googleusercontent.com";

function getClientId(): string {
  const raw = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").trim();
  if (!raw || raw === PLACEHOLDER_ID) return "";
  return raw;
}

const GoogleLogo = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path
      fill="#FFC107"
      d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s12-5.373 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-2.641-.21-5.236-.611-7.743z"
    />
    <path
      fill="#FF3D00"
      d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
    />
    <path
      fill="#4CAF50"
      d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
    />
    <path
      fill="#1976D2"
      d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l6.19 5.238C42.022 35.026 44 30.038 44 24c0-2.641-.21-5.236-.611-7.743z"
    />
  </svg>
);

interface GoogleSignInButtonProps {
  mode: "login" | "register";
  disabled?: boolean;
  onCredential: (credential: string) => void;
  onError: (message: string) => void;
}

export function GoogleSignInButton({
  mode,
  disabled = false,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onCredential);
  const errorRef = useRef(onError);
  callbackRef.current = onCredential;
  errorRef.current = onError;

  const clientId = getClientId();
  const [scriptFailed, setScriptFailed] = useState(false);

  useEffect(() => {
    if (!clientId || disabled) return;

    const render = () => {
      const api = window.google?.accounts?.id;
      const target = containerRef.current;
      if (!api || !target) return;
      target.innerHTML = "";
      api.initialize({
        client_id: clientId,
        callback: (res) => {
          if (res.credential) {
            callbackRef.current(res.credential);
          } else {
            errorRef.current("Không nhận được mã xác thực từ Google. Vui lòng thử lại.");
          }
        },
      });
      api.renderButton(target, {
        theme: "outline",
        size: "large",
        text: mode === "register" ? "signup_with" : "signin_with",
        shape: "pill",
        width: Math.min(360, target.clientWidth || 340),
        locale: "vi",
      });
    };

    if (window.google?.accounts?.id) {
      render();
      return;
    }

    let script = document.getElementById(GOOGLE_SCRIPT_ID) as HTMLScriptElement | null;
    const onLoad = () => {
      setScriptFailed(false);
      render();
    };
    const onScriptError = () => {
      setScriptFailed(true);
    };

    if (!script) {
      script = document.createElement("script");
      script.id = GOOGLE_SCRIPT_ID;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.addEventListener("load", onLoad);
    script.addEventListener("error", onScriptError);
    return () => {
      script?.removeEventListener("load", onLoad);
      script?.removeEventListener("error", onScriptError);
    };
  }, [clientId, mode, disabled]);

  if (!clientId || scriptFailed) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          errorRef.current(
            scriptFailed
              ? "Không tải được Google Identity Services. Kiểm tra kết nối mạng."
              : "Chưa cấu hình Google OAuth Client ID. Thêm GOOGLE_CLIENT_ID vào core_backend/.env và NEXT_PUBLIC_GOOGLE_CLIENT_ID vào frontend/.env.local rồi khởi động lại.",
          )
        }
        className="w-full flex items-center justify-center gap-3 border border-border rounded-2xl py-3.5 px-4 text-sm font-semibold hover:bg-secondary transition-colors disabled:opacity-60"
      >
        <GoogleLogo />
        <span>{mode === "register" ? "Đăng ký bằng Google" : "Tiếp tục với Google"}</span>
      </button>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full flex justify-center min-h-[44px]"
      aria-label={mode === "register" ? "Đăng ký bằng Google" : "Đăng nhập bằng Google"}
    />
  );
}
