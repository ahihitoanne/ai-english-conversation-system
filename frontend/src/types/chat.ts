export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1";

export interface UserProfile {
  id: number;
  email: string;
  full_name?: string | null;
  role: string;
  level: string;
  is_active: boolean;
  is_admin: boolean;
  streak_count: number;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user_id: number;
  email: string;
  full_name?: string | null;
  role: string;
  level: string;
}

export interface TopicItem {
  id: number;
  name: string;
  description?: string | null;
  scenario_count: number;
  active_scenario_count: number;
  created_at?: string | null;
}

export interface VocabularyItem {
  id?: number | null;
  scenario_id?: number | null;
  word: string;
  ipa?: string | null;
  meaning_vi: string;
  example_sentence?: string | null;
}

export interface Scenario {
  id: number;
  title: string;
  category: string;
  difficulty_level?: string;
  user_role: string;
  ai_role: string;
  context_description: string;
  initial_ai_message: string;
  goals: string[];
  system_prompt?: string | null;
  toeic_topic?: string | null;
  toeic_part?: string | null;
  toeic_band?: string | null;
  is_active?: boolean;
  vocabulary_items: VocabularyItem[];
}

export interface ChatTurnResponse {
  user_text: string;
  ai_reply: string;
  better_phrasing?: string | null;
  suggested_hints: string[];
  goals_achieved?: string[];
  is_mock: boolean;
  is_fallback?: boolean;
  model_used?: string | null;
  stt_ms?: number | null;
  llm_ms?: number | null;
  total_ms?: number | null;
  error_type?: string | null;
  user_message?: string | null;
  error_detail?: string | null;
}

export interface HealthResponse {
  status: string;
  database: string;
}

export interface StartSessionResponse {
  session_id: number;
  scenario_id: number;
  user_id?: number | null;
  scenario_title?: string | null;
  initial_ai_message?: string | null;
  goals?: string[];
  privacy_notice?: string;
  created_at: string;
}

export interface CorrectedTurnItem {
  turn_index: number;
  user_text: string;
  better_phrasing: string;
  ai_reply: string;
}

export interface SessionSummary {
  session_id: number;
  scenario_id?: number | null;
  scenario_title?: string | null;
  user_id?: number | null;
  status: string;
  duration_seconds: number;
  turn_count: number;
  completion_rate: number;
  vocabulary_score: number;
  grammar_score: number;
  fluency_score: number;
  feedback_summary?: string | null;
  target_vocab_used: string[];
  goals_total: number;
  goals_achieved_count: number;
  corrected_turns: CorrectedTurnItem[];
  created_at?: string | null;
  completed_at?: string | null;
}

export interface TurnHistoryItem {
  id: number;
  turn_index: number;
  user_text: string;
  ai_reply: string;
  better_phrasing?: string | null;
  suggested_hints?: string[] | null;
  latency_ms?: number | null;
  created_at: string;
}

export interface TurnLogItem {
  id: string;
  source: "mic" | "file" | "text";
  turnIndex: number;
  scenarioTitle: string;
  response: ChatTurnResponse;
}
