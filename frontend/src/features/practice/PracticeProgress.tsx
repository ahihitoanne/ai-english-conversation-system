import { vi } from "@/lib/scenarioGuide";
import type { Scenario } from "@/types/chat";

interface Props {
  activeScenario: Scenario;
  achievedGoalsSet: Set<string>;
  usedVocabWords: string[];
}

export function PracticeProgress({ activeScenario, achievedGoalsSet, usedVocabWords }: Props) {
  const totalGoals = activeScenario.goals?.length ?? 0;
  const pct = totalGoals > 0 ? Math.round((achievedGoalsSet.size / totalGoals) * 100) : 0;

  return (
    <div className="vt-progress-box" aria-label="Mục tiêu và phao từ vựng trong phiên">
      {totalGoals > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <strong style={{ fontSize: "14px", color: "#0f172a" }}>
              Nhiệm vụ ({achievedGoalsSet.size}/{totalGoals})
            </strong>
            <span
              className="vt-tool-badge"
              style={{ background: "#e0f2fe", color: "#0369a1", border: "1px solid #bae6fd" }}
            >
              {pct}%
            </span>
          </div>
          <div className="vt-progress-bar">
            <div className="vt-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <ul className="vt-goal-list">
            {activeScenario.goals.map((g) => {
              const done = achievedGoalsSet.has(g.trim().toLowerCase());
              return (
                <li key={g} className={done ? "vt-goal-item is-done" : "vt-goal-item"}>
                  <span style={{ fontWeight: 700 }}>{done ? "✓" : "○"}</span>
                  <span>{vi(g)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {activeScenario.vocabulary_items?.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            paddingTop: "12px",
            borderTop: "1.5px solid #e2e8f0",
          }}
        >
          <strong style={{ fontSize: "12.5px", color: "#0369a1", textTransform: "uppercase", letterSpacing: "0.02em" }}>
            Phao cứu sinh từ vựng ({usedVocabWords.length}/{activeScenario.vocabulary_items.length}{" "}
            đã dùng)
          </strong>
          <div className="vt-vocab-chips">
            {activeScenario.vocabulary_items.map((v) => {
              const used = usedVocabWords.some((u) => u.toLowerCase() === v.word.toLowerCase());
              return (
                <span
                  key={v.id ?? v.word}
                  title={`${v.ipa || ""} — ${v.meaning_vi}`}
                  className={used ? "vt-vocab-chip is-used" : "vt-vocab-chip"}
                >
                  {used ? "✓ " : ""}
                  <span lang="en" style={{ fontWeight: 700 }}>
                    {v.word}
                  </span>{" "}
                  ({v.meaning_vi})
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
