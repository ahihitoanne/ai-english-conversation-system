import type {
  AuthTokenResponse,
  ChatTurnResponse,
  HealthResponse,
  Scenario,
  SessionSummary,
  StartSessionResponse,
  TopicItem,
  TurnHistoryItem,
  UserProfile,
  VocabularyItem,
} from "@/types/chat";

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
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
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
          typeof item === "object" && item && "msg" in item ? String(item.msg) : String(item)
        )
        .join("; ");
      return firstMsg ? `${firstMsg} (HTTP ${response.status})` : fallback;
    }
    return text;
  } catch {
    return fallback;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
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

// ---------------- Auth & Profile (US01) ----------------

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

// ---------------- Scenarios & Topics (US02, US03) ----------------

export interface ScenarioFilterParams {
  category?: string;
  difficulty?: string;
  search?: string;
}

export async function fetchScenarios(filters?: ScenarioFilterParams): Promise<Scenario[]> {
  const params = new URLSearchParams();
  if (filters?.category) params.set("category", filters.category);
  if (filters?.difficulty) params.set("difficulty", filters.difficulty);
  if (filters?.search) params.set("search", filters.search);
  const qs = params.toString();
  return requestJson<Scenario[]>(`${getApiBaseUrl()}/scenarios${qs ? `?${qs}` : ""}`, {
    cache: "no-store",
  });
}

export async function fetchScenarioById(scenarioId: number): Promise<Scenario> {
  return requestJson<Scenario>(`${getApiBaseUrl()}/scenarios/${scenarioId}`, {
    cache: "no-store",
  });
}

export async function fetchTopics(): Promise<TopicItem[]> {
  return requestJson<TopicItem[]>(`${getApiBaseUrl()}/topics`, {
    cache: "no-store",
  });
}

// ---------------- Voice Chat, Sessions & Reports (US04, US05) ----------------

export async function createSession(scenarioId: number): Promise<StartSessionResponse> {
  return requestJson<StartSessionResponse>(`${getApiBaseUrl()}/chat/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario_id: scenarioId }),
  });
}

export interface VoiceTurnPayload {
  audio: Blob;
  filename: string;
  scenarioId: number;
  turnIndex: number;
  sessionId?: number | null;
  forceFallback?: boolean;
}

export async function sendVoiceTurn(payload: VoiceTurnPayload): Promise<ChatTurnResponse> {
  const formData = new FormData();
  formData.append("audio", payload.audio, payload.filename);
  formData.append("scenario_id", String(payload.scenarioId));
  formData.append("turn_index", String(payload.turnIndex));
  if (payload.sessionId !== undefined && payload.sessionId !== null) {
    formData.append("session_id", String(payload.sessionId));
  }
  if (payload.forceFallback) {
    formData.append("force_fallback", "true");
  }

  return requestJson<ChatTurnResponse>(`${getApiBaseUrl()}/chat/voice-turn`, {
    method: "POST",
    body: formData,
  });
}

export interface TextTurnPayload {
  userText: string;
  scenarioId: number;
  turnIndex: number;
  sessionId?: number | null;
  forceFallback?: boolean;
}

export async function sendTextTurn(payload: TextTurnPayload): Promise<ChatTurnResponse> {
  const formData = new FormData();
  formData.append("user_text", payload.userText);
  formData.append("scenario_id", String(payload.scenarioId));
  formData.append("turn_index", String(payload.turnIndex));
  if (payload.sessionId !== undefined && payload.sessionId !== null) {
    formData.append("session_id", String(payload.sessionId));
  }
  if (payload.forceFallback) {
    formData.append("force_fallback", "true");
  }

  return requestJson<ChatTurnResponse>(`${getApiBaseUrl()}/chat/text-turn`, {
    method: "POST",
    body: formData,
  });
}

export async function completeSession(
  sessionId: number,
  payload: {
    duration_seconds: number;
    feedback_summary?: string;
    target_vocab_used?: string[];
  }
): Promise<SessionSummary> {
  return requestJson<SessionSummary>(`${getApiBaseUrl()}/chat/sessions/${sessionId}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function fetchMySessions(): Promise<SessionSummary[]> {
  return requestJson<SessionSummary[]>(`${getApiBaseUrl()}/chat/sessions/my-sessions`, {
    cache: "no-store",
  });
}

export async function fetchSessionSummary(sessionId: number): Promise<SessionSummary> {
  return requestJson<SessionSummary>(`${getApiBaseUrl()}/chat/sessions/${sessionId}`, {
    cache: "no-store",
  });
}

export async function fetchSessionHistory(sessionId: number): Promise<TurnHistoryItem[]> {
  return requestJson<TurnHistoryItem[]>(`${getApiBaseUrl()}/chat/sessions/${sessionId}/history`, {
    cache: "no-store",
  });
}

// ---------------- Admin Content Management (US06 / PB26 & PB27) ----------------

export async function fetchAdminScenarios(filters?: {
  statusFilter?: "all" | "active" | "hidden";
  category?: string;
  difficulty?: string;
  search?: string;
}): Promise<Scenario[]> {
  const params = new URLSearchParams();
  if (filters?.statusFilter) params.set("status_filter", filters.statusFilter);
  if (filters?.category) params.set("category", filters.category);
  if (filters?.difficulty) params.set("difficulty", filters.difficulty);
  if (filters?.search) params.set("search", filters.search);
  const qs = params.toString();
  return requestJson<Scenario[]>(`${getApiBaseUrl()}/scenarios/admin${qs ? `?${qs}` : ""}`, {
    cache: "no-store",
  });
}

export async function createAdminScenario(payload: {
  title: string;
  category: string;
  difficulty_level: string;
  user_role: string;
  ai_role: string;
  context_description: string;
  initial_ai_message: string;
  goals: string[];
  system_prompt?: string | null;
  vocabulary_items?: Array<{
    word: string;
    ipa?: string | null;
    meaning_vi: string;
    example_sentence?: string | null;
  }>;
}): Promise<Scenario> {
  return requestJson<Scenario>(`${getApiBaseUrl()}/scenarios`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateAdminScenario(
  scenarioId: number,
  payload: Partial<{
    title: string;
    category: string;
    difficulty_level: string;
    user_role: string;
    ai_role: string;
    context_description: string;
    initial_ai_message: string;
    goals: string[];
    system_prompt: string | null;
    is_active: boolean;
  }>
): Promise<Scenario> {
  return requestJson<Scenario>(`${getApiBaseUrl()}/scenarios/${scenarioId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function softDeleteAdminScenario(scenarioId: number): Promise<{ message: string }> {
  return requestJson<{ message: string }>(`${getApiBaseUrl()}/scenarios/${scenarioId}`, {
    method: "DELETE",
  });
}

export async function restoreAdminScenario(scenarioId: number): Promise<Scenario> {
  return requestJson<Scenario>(`${getApiBaseUrl()}/scenarios/${scenarioId}/restore`, {
    method: "POST",
  });
}

export async function addScenarioVocabulary(
  scenarioId: number,
  payload: {
    word: string;
    ipa?: string | null;
    meaning_vi: string;
    example_sentence?: string | null;
  }
): Promise<VocabularyItem> {
  return requestJson<VocabularyItem>(`${getApiBaseUrl()}/scenarios/${scenarioId}/vocabularies`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateScenarioVocabulary(
  scenarioId: number,
  vocabId: number,
  payload: Partial<{
    word: string;
    ipa: string | null;
    meaning_vi: string;
    example_sentence: string | null;
  }>
): Promise<VocabularyItem> {
  return requestJson<VocabularyItem>(
    `${getApiBaseUrl()}/scenarios/${scenarioId}/vocabularies/${vocabId}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteScenarioVocabulary(
  scenarioId: number,
  vocabId: number
): Promise<{ message: string }> {
  return requestJson<{ message: string }>(
    `${getApiBaseUrl()}/scenarios/${scenarioId}/vocabularies/${vocabId}`,
    {
      method: "DELETE",
    }
  );
}

export async function createAdminTopic(payload: {
  name: string;
  description?: string | null;
}): Promise<TopicItem> {
  return requestJson<TopicItem>(`${getApiBaseUrl()}/topics`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateAdminTopic(
  topicId: number,
  payload: Partial<{ name: string; description: string | null }>
): Promise<TopicItem> {
  return requestJson<TopicItem>(`${getApiBaseUrl()}/topics/${topicId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function deleteAdminTopic(topicId: number): Promise<{ message: string }> {
  return requestJson<{ message: string }>(`${getApiBaseUrl()}/topics/${topicId}`, {
    method: "DELETE",
  });
}
