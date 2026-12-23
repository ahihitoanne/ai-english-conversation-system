import type { Scenario, TopicItem } from "@/types/chat";
import { getApiBaseUrl, requestJson } from "./client";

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
