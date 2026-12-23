import type { HealthResponse } from "@/types/chat";

const DEFAULT_API_URL = "http://localhost:8000/api/v1";
const AUTH_TOKEN_KEY = "vocabtalk_access_token";

export function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/+$/, "");
}

function getBackendRootUrl(): string {
  const apiBase = getApiBaseUrl();
  try {
    return new URL(apiBase).origin;
  } catch {
    return apiBase.replace(/\/api\/v1$/, "");
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      window.sessionStorage.getItem(AUTH_TOKEN_KEY) || window.localStorage.getItem(AUTH_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null, remember = true): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(AUTH_TOKEN_KEY);
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    if (token)
      (remember ? window.localStorage : window.sessionStorage).setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore storage errors in private browsing
  }
}

function buildAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const token = getStoredToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return headers;
}

async function extractErrorMessage(response: Response): Promise<string> {
  const fallback = `Yêu cầu thất bại (HTTP ${response.status})`;
  try {
    const text = await response.text();
    if (!text) return fallback;
    const parsed = JSON.parse(text) as { detail?: unknown };
    if (typeof parsed.detail === "string") {
      return `${parsed.detail} (HTTP ${response.status})`;
    }
    if (Array.isArray(parsed.detail)) {
      const firstMsg = parsed.detail
        .map((item) =>
          typeof item === "object" && item && "msg" in item ? String(item.msg) : String(item),
        )
        .join("; ");
      return firstMsg ? `${firstMsg} (HTTP ${response.status})` : fallback;
    }
    return text;
  } catch {
    return fallback;
  }
}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = buildAuthHeaders(init?.headers);
  const response = await fetch(url, {
    ...init,
    headers,
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as T;
}

// ---------------- System ----------------

export async function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>(`${getBackendRootUrl()}/health`, {
    cache: "no-store",
  });
}
