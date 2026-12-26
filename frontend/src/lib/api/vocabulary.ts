import { getApiBaseUrl, requestJson } from "./client";

export interface VocabSubtopicSummary {
  slug: string;
  name_vi: string;
  total_count: number;
}

export interface VocabTopicSummary {
  name: string;
  name_vi: string;
  description: string;
  icon: string;
  group: string;
  scenario_count: number;
  total_vocab: number;
  unique_vocab: number;
  levels: Record<string, number>;
  subtopics: VocabSubtopicSummary[];
}

export interface VocabGroupSummary {
  slug: string;
  name_vi: string;
  description: string;
  icon: string;
  accent: string;
  bg: string;
  topic_count: number;
  total_vocab: number;
  unique_vocab: number;
  topics: VocabTopicSummary[];
}

export interface VocabPackSummary {
  slug: string;
  name_vi: string;
  description: string;
  color: string;
  bg: string;
  count: number;
}

export interface VocabOverview {
  summary: {
    total_words: number;
    unique_words: number;
    lesson_words: number;
    group_count: number;
    topic_count: number;
    subtopic_count: number;
    scenario_count: number;
    wordnet_senses: number;
    levels: Record<string, number>;
    pos: Array<{ code: string; label_vi: string; count: number }>;
    word_kinds: Array<{ code: string; label_vi: string; count: number }>;
  };
  packs: VocabPackSummary[];
  groups: VocabGroupSummary[];
}

export interface ClassifiedVocabItem {
  id: number;
  word: string;
  ipa: string;
  ipa_uk?: string;
  meaning_vi: string;
  meaning_vi_full?: string;
  example_sentence: string;
  wordnet_definition?: string | null;
  pos: string;
  pos_vi: string;
  word_kind: string;
  word_kind_vi: string;
  group: string;
  group_vi: string;
  category: string;
  category_vi: string;
  subtopic: string;
  subtopic_vi: string;
  difficulty_level: string;
  packs: string[];
  frequency_rank: number;
  scenario_id?: number | null;
  scenario_title?: string;
  is_lesson_vocab: boolean;
  source: string;
}

export interface VocabListResponse {
  total: number;
  offset: number;
  limit: number;
  page: number;
  total_pages: number;
  items: ClassifiedVocabItem[];
}

export interface FlashcardDeckResponse {
  deck_size: number;
  available_total: number;
  offset: number;
  only_due: boolean;
  cards: ClassifiedVocabItem[];
}

export interface QuizQuestion {
  id: number;
  word: string;
  ipa: string;
  pos: string;
  pos_vi: string;
  difficulty_level: string;
  category: string;
  category_vi: string;
  subtopic_vi: string;
  example_sentence: string;
  correct_answer: string;
  options: string[];
  scenario_id?: number | null;
}

export interface QuizResponse {
  total_questions: number;
  questions: QuizQuestion[];
  message?: string;
}

export type CardStatus = "again" | "learning" | "mastered";

export interface VocabProgressRecord {
  status: CardStatus;
  repetitions: number;
  interval_days: number;
  next_review_at: string | null;
}

export interface VocabProgressResponse {
  authenticated: boolean;
  summary: {
    mastered: number;
    learning: number;
    again: number;
    due_count: number;
    reviewed_total: number;
  };
  items: Record<string, VocabProgressRecord>;
}

export interface VocabFilters {
  pack?: string;
  group?: string;
  category?: string;
  subtopic?: string;
  difficulty?: string;
  pos?: string;
  word_kind?: string;
  search?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}

function buildParams(filters: Record<string, string | number | boolean | undefined>) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== null) {
      params.set(key, String(value));
    }
  });
  return params.toString();
}

export async function getVocabularyOverview(signal?: AbortSignal): Promise<VocabOverview> {
  return requestJson<VocabOverview>(`${getApiBaseUrl()}/vocabulary/overview`, { signal });
}

export async function getVocabularyList(
  filters: VocabFilters = {},
  signal?: AbortSignal,
): Promise<VocabListResponse> {
  const qs = buildParams({
    pack: filters.pack,
    group: filters.group,
    category: filters.category,
    subtopic: filters.subtopic,
    difficulty: filters.difficulty,
    pos: filters.pos,
    word_kind: filters.word_kind,
    search: filters.search,
    sort: filters.sort ?? "freq_asc",
    limit: filters.limit ?? 36,
    offset: filters.offset ?? 0,
  });
  return requestJson<VocabListResponse>(`${getApiBaseUrl()}/vocabulary?${qs}`, { signal });
}

export async function getFlashcardDeck(
  filters: Pick<VocabFilters, "pack" | "group" | "category" | "subtopic" | "difficulty" | "pos" | "limit" | "offset"> & {
    shuffle?: boolean;
    only_due?: boolean;
  },
  signal?: AbortSignal,
): Promise<FlashcardDeckResponse> {
  const qs = buildParams({
    pack: filters.pack,
    group: filters.group,
    category: filters.category,
    subtopic: filters.subtopic,
    difficulty: filters.difficulty,
    pos: filters.pos,
    limit: filters.limit ?? 25,
    offset: filters.offset ?? 0,
    shuffle: filters.shuffle ?? false,
    only_due: filters.only_due ?? false,
  });
  return requestJson<FlashcardDeckResponse>(`${getApiBaseUrl()}/vocabulary/flashcards?${qs}`, { signal });
}

export async function getVocabularyQuiz(
  filters: Pick<VocabFilters, "pack" | "group" | "category" | "subtopic" | "difficulty" | "pos"> & {
    count?: number;
  },
  signal?: AbortSignal,
): Promise<QuizResponse> {
  const qs = buildParams({
    pack: filters.pack,
    group: filters.group,
    category: filters.category,
    subtopic: filters.subtopic,
    difficulty: filters.difficulty,
    pos: filters.pos,
    count: filters.count ?? 10,
  });
  return requestJson<QuizResponse>(`${getApiBaseUrl()}/vocabulary/quiz?${qs}`, { signal });
}

export async function getVocabularyProgress(signal?: AbortSignal): Promise<VocabProgressResponse> {
  return requestJson<VocabProgressResponse>(`${getApiBaseUrl()}/vocabulary/progress`, { signal });
}

export async function saveVocabularyProgress(
  lexiconId: number,
  status: CardStatus,
): Promise<VocabProgressRecord & { lexicon_id: number }> {
  return requestJson<VocabProgressRecord & { lexicon_id: number }>(`${getApiBaseUrl()}/vocabulary/progress`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lexicon_id: lexiconId, status }),
  });
}

export function getVocabularyExportUrl(
  filters: Pick<VocabFilters, "pack" | "group" | "category" | "subtopic" | "difficulty" | "pos">,
  format: "csv" | "json" = "csv",
): string {
  const qs = buildParams({
    pack: filters.pack,
    group: filters.group,
    category: filters.category,
    subtopic: filters.subtopic,
    difficulty: filters.difficulty,
    pos: filters.pos,
    limit: 5000,
    format,
  });
  return `${getApiBaseUrl()}/vocabulary/export?${qs}`;
}
