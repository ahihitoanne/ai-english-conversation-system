import type { Scenario } from "@/types/chat";
import { getApiBaseUrl, requestJson } from "./client";

export interface ToeicTopicMeta {
  slug: string;
  name_vi: string;
  name_en: string;
  description: string;
  icon: string;
  color: string;
  bg: string;
  recommended_phase: number;
  key_parts: string[];
  word_count: number;
  scenario_count: number;
  mastered_count: number;
  bands: Record<string, number>;
}

export interface ToeicBandMeta {
  code: string;
  label: string;
  desc: string;
  word_count: number;
  mastered_count: number;
}

export interface ToeicPartMeta {
  code: string;
  label: string;
  desc: string;
}

export interface ToeicRoadmapPhase {
  phase: number;
  weeks: string;
  band: string;
  title: string;
  goal: string;
  topics: string[];
  tasks: string[];
}

export interface ToeicOverview {
  summary: {
    total_core_words: number;
    topic_count: number;
    scenario_count: number;
    part2_drill_count: number;
    mastered_count: number;
    authenticated: boolean;
  };
  bands: ToeicBandMeta[];
  parts: ToeicPartMeta[];
  topics: ToeicTopicMeta[];
  roadmap: ToeicRoadmapPhase[];
}

export interface ToeicWord {
  id: number;
  word: string;
  ipa: string;
  ipa_uk?: string;
  pos: string;
  pos_vi: string;
  meaning_vi: string;
  meaning_vi_full?: string;
  example_sentence: string;
  toeic_topic: string;
  toeic_topic_vi: string;
  toeic_band: string;
  toeic_parts: string[];
  cefr_level: string;
  frequency_rank: number;
  scenario_id?: number | null;
}

export interface ToeicScenario extends Scenario {
  toeic_topic?: string | null;
  toeic_topic_vi?: string;
  toeic_part?: string | null;
  toeic_band?: string | null;
  is_ets_custom?: boolean;
}

export interface ToeicPart5Question {
  id: number;
  sentence?: string;
  word?: string;
  full_sentence?: string;
  correct_answer: string;
  options: string[];
  ipa: string;
  pos_vi: string;
  meaning_vi: string;
  toeic_band: string;
  toeic_topic_vi: string;
}

export interface ToeicPart2Question {
  id: number;
  qtype: string;
  band: string;
  question: string;
  options: string[];
  correct: number;
  explanation: string;
}

function qs(params: Record<string, string | number | boolean | undefined>) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "" && v !== null) sp.set(k, String(v));
  });
  return sp.toString();
}

export function getToeicOverview(signal?: AbortSignal) {
  return requestJson<ToeicOverview>(`${getApiBaseUrl()}/toeic/overview`, { signal });
}

export function getToeicVocabulary(
  filters: { topic?: string; band?: string; part?: string; pos?: string; search?: string; limit?: number; offset?: number },
  signal?: AbortSignal,
) {
  return requestJson<{ total: number; page: number; total_pages: number; limit: number; items: ToeicWord[] }>(
    `${getApiBaseUrl()}/toeic/vocabulary?${qs({ ...filters, limit: filters.limit ?? 36, offset: filters.offset ?? 0 })}`,
    { signal },
  );
}

export function getToeicFlashcards(
  filters: { topic?: string; band?: string; part?: string; limit?: number; offset?: number; shuffle?: boolean },
  signal?: AbortSignal,
) {
  return requestJson<{ deck_size: number; available_total: number; cards: ToeicWord[] }>(
    `${getApiBaseUrl()}/toeic/flashcards?${qs({ ...filters, limit: filters.limit ?? 25, offset: filters.offset ?? 0 })}`,
    { signal },
  );
}

export function getToeicScenarios(
  filters: { topic?: string; band?: string; part?: string } = {},
  signal?: AbortSignal,
) {
  return requestJson<ToeicScenario[]>(`${getApiBaseUrl()}/toeic/scenarios?${qs(filters)}`, { signal });
}

export function getToeicDrill(
  params: { mode: "part5" | "part2" | "vocab"; topic?: string; band?: string; count?: number },
  signal?: AbortSignal,
) {
  return requestJson<{
    mode: "part5" | "part2" | "vocab";
    total_questions: number;
    questions: Array<ToeicPart5Question | ToeicPart2Question>;
    message?: string;
  }>(`${getApiBaseUrl()}/toeic/drill?${qs({ ...params, count: params.count ?? 10 })}`, { signal });
}
