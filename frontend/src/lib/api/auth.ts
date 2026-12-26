import type { AuthTokenResponse, UserProfile } from "@/types/chat";
import { getApiBaseUrl, requestJson, setStoredToken } from "./client";

export async function registerUser(payload: {
  email: string;
  password: string;
  full_name?: string;
  level?: string;
}): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>(`${getApiBaseUrl()}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>(`${getApiBaseUrl()}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function googleAuthUser(payload: {
  credential: string;
  level?: string;
}): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>(`${getApiBaseUrl()}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function logoutUser(): Promise<void> {
  try {
    await requestJson<{ message: string }>(`${getApiBaseUrl()}/auth/logout`, {
      method: "POST",
    });
  } finally {
    setStoredToken(null);
  }
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  return requestJson<UserProfile>(`${getApiBaseUrl()}/auth/me`, {
    cache: "no-store",
  });
}

export async function updateUserProfile(payload: {
  full_name?: string;
  level?: string;
}): Promise<UserProfile> {
  return requestJson<UserProfile>(`${getApiBaseUrl()}/auth/profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function changeUserPassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<{ message: string }> {
  return requestJson<{ message: string }>(`${getApiBaseUrl()}/auth/change-password`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
