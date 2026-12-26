import { vi } from "@/lib/scenarioGuide";
import { getApiBaseUrl, requestJson } from "@/lib/api/client";
import type { Workspace } from "../workspace/useWorkspace";
import { useState, useEffect } from "react";
import {
  Library, ArrowRight,
  ChevronDown,
  Sprout, Bike, Compass, Rocket, Trophy,
  Coffee,
  BriefcaseBusiness,
  Plane,
  Users,
  ShoppingBag,
  AudioLines,
  BookOpen,
  MessageCircle,
  History,
  Languages,
  Headphones,
} from "lucide-react";
import type { Scenario } from "@/types/chat";
import type { ActiveView } from "../workspace/Navigation";
import { ConversationPreview } from "../practice/ConversationPreview";
import { Gopher } from "@/sections/hero-and-navigation/App";
import "@/sections/hero-and-navigation/style.css";

interface Props {
  workspace: Workspace;
  scenarios: Scenario[];
  loading: boolean;
  error: string | null;
  retry: () => void;
  navigate: (target: ActiveView) => void;
  start: (scenario: Scenario, live: boolean) => void;
  live: boolean;
  byLevel: (level: string) => void;
}

const icons: Record<string, typeof Coffee> = {
  "Ordering at a Coffee Shop": Coffee,
  "IT Internship Interview": BriefcaseBusiness,
  "Airport Flight Check-in": Plane,
  "Software Daily Scrum Meeting": Users,
  "Shopping at a Clothing Store": ShoppingBag,
};
const levels = [
  { code: "A1", label: "Mới bắt đầu", Icon: Sprout },
  { code: "A2", label: "Sơ cấp", Icon: Bike },
  { code: "B1", label: "Trung cấp", Icon: Compass },
  { code: "B2", label: "Trên trung cấp", Icon: Rocket },
  { code: "C1", label: "Nâng cao", Icon: Trophy },
];

const features = [
  {
    icon: Headphones,
    name: "Hội thoại rảnh tay",
    text: "Bật mic một lần. AI nghe bạn nói, trả lời và chờ lượt tiếp theo.",
    example: "Would you like tea or coffee?",
    answer: "Coffee, please.",
  },
  {
    icon: Languages,
    name: "Hỗ trợ song ngữ",
    text: "Khi bí từ, cứ nói bằng tiếng Việt để được gợi ý cách diễn đạt.",
    example: "Mình muốn một ly cà phê ít đường.",
    answer: "I'd like a coffee with less sugar.",
  },
  {
    icon: MessageCircle,
    name: "Góp ý ngữ pháp",
    text: "So sánh câu bạn nói với cách diễn đạt tự nhiên hơn.",
    example: "How much it is?",
    answer: "How much is it?",
  },
  {
    icon: History,
    name: "Xem lại buổi học",
    text: "Mở lịch sử để xem lại lời thoại, từ đã dùng và góp ý.",
    example: "Could I have a receipt?",
    answer: "receipt · hóa đơn",
  },
];

export function HomePage({
  workspace: w,
  scenarios,
  loading,
  error,
  retry,
  navigate,
  start,
  live,
  byLevel,
}: Props) {
  const [id, setId] = useState<number>();
  const [selectedLevel, setSelectedLevel] = useState<string>("ALL");
  const [practiced, setPracticed] = useState<number[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    if (w.currentUser) requestJson<number[]>(getApiBaseUrl()+"/chat/practiced",{signal:controller.signal})
      .then(setPracticed).catch(() => setPracticed(null));
    return () => controller.abort();
  }, [w.currentUser?.id]);
  const done = new Set(practiced);
  const [feature, setFeature] = useState(0);
  const filteredScenarios =
    selectedLevel === "ALL"
      ? scenarios
      : scenarios.filter((s) => s.difficulty_level === selectedLevel);
  const selected =
    filteredScenarios.find((s) => s.id === id)
    ?? filteredScenarios.find(s => s.difficulty_level === (w.currentUser?.level || "A1") && !done.has(s.id))
    ?? filteredScenarios.find(s => !done.has(s.id)) ?? filteredScenarios[0];
  const demo = features[feature];

  return (
    <main className="vt-home">
      <section className="vt-sky">
        <div className="vt-hero-head">
          <h1>{w.currentUser ? "Hôm nay bạn luyện gì?" : "Luyện nói cùng AI"}</h1>
          <div className="vt-today">
            <button onClick={() => byLevel(selectedLevel === "ALL" ? "" : selectedLevel)}>
              <Library size={20}/><span><strong>Chọn tình huống</strong>{scenarios.length} bài · {new Set(scenarios.map(s=>s.category)).size} chủ đề</span>
            </button>
            <button disabled={!selected && !w.sessionIdInput} onClick={() => w.sessionIdInput ? navigate("practice") : selected && w.setActiveView("lesson",selected.id)}>
              <AudioLines size={20}/><span><strong>{w.sessionIdInput ? "Tiếp tục luyện" : "Chuẩn bị bài gợi ý"}</strong>{vi((w.sessionIdInput ? w.activeScenario : selected)?.title || "…")}</span>
            </button>
            <button onClick={() => navigate(w.latestSummary ? "report" : "history")}>
              <History size={20}/><span><strong>{w.latestSummary ? "Báo cáo vừa xem" : "Xem tiến độ"}</strong>
                {practiced ? "Đã luyện " + scenarios.filter(s=>done.has(s.id)).length + "/" + scenarios.length + " bài" : "Lịch sử và góp ý"}</span>
            </button>
          </div>
        </div>
        <div className="vt-levels vt-levels-top" aria-label="Chọn trình độ">
          <div className="vt-levels-grid">
            <button
              type="button"
              aria-pressed={selectedLevel === "ALL"}
              onClick={() => setSelectedLevel("ALL")}
            >
              <span className="vt-level-icon vt-level-all">
                <BookOpen size={18} strokeWidth={2} />
              </span>
              <span className="vt-level-copy">
                <strong>Tất cả</strong>
                <span>{scenarios.length} bài</span>
              </span>
            </button>
            {levels.map(({ code, label, Icon }) => {
              const count = scenarios.filter((s) => s.difficulty_level === code).length;
              return (
                <button
                  type="button"
                  key={code}
                  aria-pressed={selectedLevel === code}
                  onClick={() => setSelectedLevel(code)}
                >
                  <span className="vt-level-icon">
                    <Icon size={18} strokeWidth={2} />
                  </span>
                  <span className="vt-level-copy">
                    <strong>{code}</strong>
                    <span>{count > 0 ? `${label} · ${count}` : label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="vt-frame">
          <div className="vt-board vt-board-split">
            {loading || error || !selected ? (
              <div className="vt-pane-single">
                <div className="hero-and-navigation-root">
                  <Gopher />
                </div>
                <div className="vt-title">
                  <AudioLines size={19} /> Phòng luyện nói
                  <button onClick={() => navigate("library")}>
                    Thư viện <ArrowRight size={16} />
                  </button>
                </div>
                <div className="p-10 text-center" role="status">
                  {loading ? (
                    "Đang tải tình huống…"
                  ) : error ? (
                    <>
                      {error}{" "}
                      <button className="underline" onClick={retry}>
                        Tải lại
                      </button>
                    </>
                  ) : selectedLevel !== "ALL" ? (
                    <>
                      Chưa có bài ở trình độ <b>{selectedLevel}</b>.{" "}
                      <button
                        type="button"
                        className="underline font-semibold"
                        onClick={() => setSelectedLevel("ALL")}
                      >
                        Xem tất cả
                      </button>{" "}
                      hoặc{" "}
                      <button
                        type="button"
                        className="underline font-semibold"
                        onClick={() => byLevel(selectedLevel)}
                      >
                        mở Thư viện
                      </button>
                      .
                    </>
                  ) : (
                    <>
                      Chưa có tình huống.{" "}
                      <button className="underline" onClick={retry}>
                        Tải lại
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="vt-room-split">
                <div className="vt-pane-left">
                  <div className="hero-and-navigation-root">
                    <Gopher />
                  </div>
                  <div className="vt-pane-left-inner">
                    <div className="vt-title">
                      <AudioLines size={19} /> Luyện nhanh
                    </div>
                    <aside aria-label="Chọn bài">
                      {filteredScenarios.map((s) => {
                        const Icon = icons[s.title] || BookOpen;
                        return (
                          <button
                            key={s.id}
                            aria-pressed={s.id === selected.id}
                            onClick={() => {
                              setId(s.id);
                            }}
                          >
                            <Icon size={22} />
                            <span>{vi(s.title)}</span>
                            <small>{s.difficulty_level}</small>
                          </button>
                        );
                      })}
                    </aside>
                  </div>
                </div>
                <div className="vt-pane-right">
                  <div className="vt-title">
                    <button onClick={() => w.setActiveView("lesson",selected.id)}>
                      Xem chi tiết bài <ArrowRight size={16} />
                    </button>
                  </div>
                  <ConversationPreview
                    key={selected.id}
                    scenario={selected}
                    live={live}
                    onLive={() => start(selected, true)}
                    onManual={() => start(selected, false)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      <details className="vt-guide">
        <summary>Hướng dẫn <ChevronDown size={18} /></summary>
        <div className="vt-examples">
          <div>
            {features.map(({ name, icon: Icon, text }, i) => (
              <button key={name} aria-pressed={feature === i} onClick={() => setFeature(i)}>
                <strong>
                  <Icon size={20} />
                  {name}
                </strong>
                {text}
              </button>
            ))}
          </div>
          <article aria-live="polite">
            <small>VÍ DỤ · {demo.name}</small>
            <p>{demo.example}</p>
            <p>{demo.answer}</p>
            <button
              className="vt-btn"
              onClick={() => navigate(feature === 3 ? "history" : "practice")}
            >
              {feature === 3 ? "Xem lịch sử" : "Vào phòng luyện"} <ArrowRight size={16} />
            </button>
          </article>
        </div>
      </details>
    </main>
  );
}
