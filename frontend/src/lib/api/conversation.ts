import type {
  ChatTurnResponse,
  SessionSummary,
  StartSessionResponse,
  TurnHistoryItem,
} from "@/types/chat";
import { getApiBaseUrl, requestJson } from "./client";

export async function createSession(scenarioId: number): Promise<StartSessionResponse> {
  return requestJson<StartSessionResponse>(`${getApiBaseUrl()}/chat/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario_id: scenarioId }),
  });
}

export interface GrammarMatch {
  offset: number;
  length: number;
  message: string;
  replacement: string;
}

export function checkGrammar(text: string, signal: AbortSignal) {
  return requestJson<GrammarMatch[]>(getApiBaseUrl() + "/grammar/check", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
}

export interface Transcription {
  user_text: string;
  stt_ms: number;
  is_fallback: boolean;
  error_type?: string | null;
  user_message?: string | null;
}

export function checkSpeaker(audio: Blob, profile: number[] | null, signal: AbortSignal) {
  const body = new FormData();
  body.append("audio", audio, "speaker.wav");
  if (profile) body.append("profile", JSON.stringify(profile));
  return requestJson<{ accepted: boolean; profile?: number[]; reason?: string }>(
    getApiBaseUrl() + "/speaker/check",
    { method: "POST", body, signal },
  );
}

export async function transcribeAudio(payload: {
  guided?: boolean;
  signal?: AbortSignal;
  audio: Blob;
  filename: string;
  scenarioId: number;
  turnIndex: number;
}): Promise<Transcription> {
  const formData = new FormData();
  formData.append("audio", payload.audio, payload.filename);
  if (payload.guided) formData.append("guided", "true");
  formData.append("scenario_id", String(payload.scenarioId));
  formData.append("turn_index", String(payload.turnIndex));
  return requestJson<Transcription>(`${getApiBaseUrl()}/chat/stt`, {
    signal: payload.signal,
    method: "POST",
    body: formData,
  });
}

export interface TextTurnPayload {
  liveQuestion?: string;
  preferFlash?: boolean;
  guided?: boolean;
  userText: string;
  scenarioId: number;
  turnIndex: number;
  sessionId?: number | null;
  forceFallback?: boolean;
}

export async function sendTextTurn(payload: TextTurnPayload): Promise<ChatTurnResponse> {
  const formData = new FormData();
  formData.append("user_text", payload.userText);
  if (payload.liveQuestion) formData.append("live_question", payload.liveQuestion.slice(0, 600));
  if (payload.preferFlash) formData.append("prefer_flash", "true");
  if (payload.guided) formData.append("guided", "true");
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
  },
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
