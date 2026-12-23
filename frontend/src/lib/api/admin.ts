import type { Scenario, TopicItem, VocabularyItem } from "@/types/chat";
import { getApiBaseUrl, requestJson } from "./client";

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
  }>,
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
  },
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
  }>,
): Promise<VocabularyItem> {
  return requestJson<VocabularyItem>(
    `${getApiBaseUrl()}/scenarios/${scenarioId}/vocabularies/${vocabId}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteScenarioVocabulary(
  scenarioId: number,
  vocabId: number,
): Promise<{ message: string }> {
  return requestJson<{ message: string }>(
    `${getApiBaseUrl()}/scenarios/${scenarioId}/vocabularies/${vocabId}`,
    {
      method: "DELETE",
    },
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
  payload: Partial<{ name: string; description: string | null }>,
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
