"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Cpu,
  FileText,
  Headphones,
  HeartPulse,
  Home,
  Landmark,
  Layers,
  Megaphone,
  Mic,
  Plane,
  RotateCcw,
  ShoppingBag,
  Shuffle,
  Target,
  Truck,
  Users,
  Utensils,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import {
  getToeicDrill,
  getToeicFlashcards,
  getToeicOverview,
  getToeicScenarios,
  getToeicVocabulary,
  type ToeicOverview,
  type ToeicPart2Question,
  type ToeicPart5Question,
  type ToeicScenario,
  type ToeicWord,
} from "@/lib/api/toeic";
import { saveVocabularyProgress, type CardStatus } from "@/lib/api/vocabulary";
import { vi } from "@/lib/scenarioGuide";
import { toast } from "@/features/workspace/ToastProvider";
import type { Scenario } from "@/types/chat";
import "../library/vocabulary.css";
import "./toeic.css";

type ToeicTab = "roadmap" | "topics" | "speaking" | "drills" | "flashcards";
type DrillMode = "part5" | "part2" | "vocab";

const PAGE_SIZE = 36;
const ICON_MAP: Record<string, LucideIcon> = {
  building: Building2,
  users: Users,
  plane: Plane,
  truck: Truck,
  "shopping-bag": ShoppingBag,
  utensils: Utensils,
  landmark: Landmark,
  megaphone: Megaphone,
  "file-text": FileText,
  cpu: Cpu,
  home: Home,
  "heart-pulse": HeartPulse,
};

function speakText(text: string, rate = 0.92) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    toast.warning("Trình duyệt không hỗ trợ đọc phát âm.");
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "en-US";
  utter.rate = rate;
  window.speechSynthesis.speak(utter);
}

export function ToeicHubView({
  userId,
  onStartScenario,
  onOpenLesson,
}: {
  userId?: number | null;
  onStartScenario: (scenario: Scenario, live: boolean) => void;
  onOpenLesson: (scenarioId: number) => void;
}) {
  const [tab, setTab] = useState<ToeicTab>("roadmap");
  const [overview, setOverview] = useState<ToeicOverview | null>(null);
  const [loadingOv, setLoadingOv] = useState(true);
  const [ovError, setOvError] = useState("");

  // Shared TOEIC filters
  const [targetBand, setTargetBand] = useState<string>("");
  const [selectedTopic, setSelectedTopic] = useState<string>("");
  const [selectedPart, setSelectedPart] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [targetBand, selectedTopic, selectedPart]);

  // Vocabulary browser state
  const [words, setWords] = useState<ToeicWord[]>([]);
  const [wordTotal, setWordTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingWords, setLoadingWords] = useState(false);

  // Speaking scenarios state
  const [scenarios, setScenarios] = useState<ToeicScenario[]>([]);
  const [partFilter, setPartFilter] = useState("");
  const [loadingScenarios, setLoadingScenarios] = useState(false);

  // Drill state (Part 5 / Part 2 / Vocab)
  const [drillMode, setDrillMode] = useState<DrillMode>("part5");
  const [drillQuestions, setDrillQuestions] = useState<Array<ToeicPart5Question | ToeicPart2Question>>([]);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillIndex, setDrillIndex] = useState(0);
  const [drillChoice, setDrillChoice] = useState<number | string | null>(null);
  const [drillScore, setDrillScore] = useState(0);
  const [drillMsg, setDrillMsg] = useState("");
  const [drillKey, setDrillKey] = useState(0);
  const [revealPart2Script, setRevealPart2Script] = useState(false);

  // Flashcard state
  const [deck, setDeck] = useState<ToeicWord[]>([]);
  const [deckAvail, setDeckAvail] = useState(0);
  const [deckLoading, setDeckLoading] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);

  const loadOverview = useCallback((signal?: AbortSignal) => {
    setLoadingOv(true);
    getToeicOverview(signal)
      .then((data) => {
        setOverview(data);
        setOvError("");
      })
      .catch(() => {
        if (!signal?.aborted) setOvError("Chưa tải được dữ liệu TOEIC. Hãy kiểm tra backend.");
      })
      .finally(() => {
        if (!signal?.aborted) setLoadingOv(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadOverview(controller.signal);
    return () => controller.abort();
  }, [loadOverview, userId]);

  useEffect(() => {
    if (tab !== "topics") return;
    const controller = new AbortController();
    setLoadingWords(true);
    getToeicVocabulary(
      {
        topic: selectedTopic || undefined,
        band: targetBand || undefined,
        part: selectedPart || undefined,
        search: debouncedSearch || undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setWords(res.items);
        setWordTotal(res.total);
        setTotalPages(res.total_pages);
      })
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Không tải được từ vựng TOEIC.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingWords(false);
      });
    return () => controller.abort();
  }, [tab, selectedTopic, targetBand, selectedPart, debouncedSearch, page]);

  useEffect(() => {
    if (tab !== "speaking") return;
    const controller = new AbortController();
    setLoadingScenarios(true);
    getToeicScenarios(
      {
        topic: selectedTopic || undefined,
        band: targetBand || undefined,
        part: partFilter || undefined,
      },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setScenarios(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Không tải được kịch bản giao tiếp TOEIC.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingScenarios(false);
      });
    return () => controller.abort();
  }, [tab, selectedTopic, targetBand, partFilter]);

  useEffect(() => {
    if (tab !== "drills") return;
    const controller = new AbortController();
    setDrillLoading(true);
    setDrillIndex(0);
    setDrillChoice(null);
    setDrillScore(0);
    setDrillMsg("");
    setRevealPart2Script(false);
    getToeicDrill(
      {
        mode: drillMode,
        topic: selectedTopic || undefined,
        band: targetBand || undefined,
        count: 10,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setDrillQuestions(res.questions);
        if (res.message) setDrillMsg(res.message);
      })
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Không tạo được đề luyện TOEIC.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setDrillLoading(false);
      });
    return () => controller.abort();
  }, [tab, drillMode, selectedTopic, targetBand, drillKey]);

  useEffect(() => {
    if (tab !== "flashcards") return;
    const controller = new AbortController();
    setDeckLoading(true);
    getToeicFlashcards(
      {
        topic: selectedTopic || undefined,
        band: targetBand || undefined,
        part: selectedPart || undefined,
        limit: 25,
        shuffle: shuffleSeed > 0,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setDeck(res.cards);
        setDeckAvail(res.available_total);
        setCardIndex(0);
        setFlipped(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Không tải được bộ Flashcard TOEIC.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setDeckLoading(false);
      });
    return () => controller.abort();
  }, [tab, selectedTopic, targetBand, selectedPart, shuffleSeed]);

  const recordSrs = useCallback(
    async (lexiconId: number, status: CardStatus) => {
      if (!userId) return;
      try {
        await saveVocabularyProgress(lexiconId, status);
      } catch {
        // Silent background sync
      }
    },
    [userId],
  );

  const topicNameBySlug = useMemo(() => {
    const map: Record<string, string> = {};
    overview?.topics.forEach((t) => {
      map[t.slug] = t.name_vi;
    });
    return map;
  }, [overview]);

  const activeTopicObj = overview?.topics.find((t) => t.slug === selectedTopic);
  const currentCard = deck[cardIndex];
  const drillFinished = drillQuestions.length > 0 && drillIndex >= drillQuestions.length;
  const currentQ = !drillFinished ? drillQuestions[drillIndex] : undefined;

  const isPart2Q = (q: ToeicPart5Question | ToeicPart2Question): q is ToeicPart2Question =>
    "qtype" in q && "correct" in q;

  const openTopicIn = (slug: string, dest: ToeicTab) => {
    setSelectedTopic(slug);
    setSelectedPart("");
    setTab(dest);
  };

  return (
    <section className="vt-toeic">
      {/* Hero Banner */}
      <div className="vt-toeic-hero">
        <div className="vt-toeic-hero-top">
          <div>
            <span className="vt-toeic-badge-pill">
              <Award size={14} /> Chế độ Luyện thi TOEIC chuẩn ETS
            </span>
            <h1>Trung tâm Ôn thi TOEIC</h1>
            <p>
              Từ vựng phân chuẩn <strong>12 chủ đề Barron’s/ETS</strong>, gắn band điểm{" "}
              <strong>450+ → 900+</strong>, luyện đề <strong>Part 2 &amp; Part 5</strong> và{" "}
              <strong>hội thoại AI mô phỏng đề thi thật</strong>.
            </p>
          </div>
          <div className="vt-toeic-tabs" role="tablist" aria-label="Khu vực luyện thi TOEIC">
            <button role="tab" type="button" aria-selected={tab === "roadmap"} className="vt-toeic-tab" onClick={() => setTab("roadmap")}>
              <Target size={16} /> Lộ trình
            </button>
            <button role="tab" type="button" aria-selected={tab === "topics"} className="vt-toeic-tab" onClick={() => setTab("topics")}>
              <BookOpen size={16} /> 12 Chủ đề
            </button>
            <button role="tab" type="button" aria-selected={tab === "speaking"} className="vt-toeic-tab" onClick={() => setTab("speaking")}>
              <Mic size={16} /> Giao tiếp TOEIC
            </button>
            <button role="tab" type="button" aria-selected={tab === "drills"} className="vt-toeic-tab" onClick={() => setTab("drills")}>
              <Headphones size={16} /> Luyện Part 2 &amp; 5
            </button>
            <button role="tab" type="button" aria-selected={tab === "flashcards"} className="vt-toeic-tab" onClick={() => setTab("flashcards")}>
              <Layers size={16} /> Flashcard
            </button>
          </div>
        </div>

        {overview && (
          <div className="vt-toeic-stats">
            <div className="vt-toeic-stat">
              <strong>{overview.summary.total_core_words.toLocaleString("vi-VN")}</strong>
              <span>Từ vựng trọng tâm TOEIC</span>
            </div>
            <div className="vt-toeic-stat">
              <strong>{overview.summary.topic_count}</strong>
              <span>Chủ đề chuẩn ETS / Barron’s</span>
            </div>
            <div className="vt-toeic-stat">
              <strong>{overview.summary.scenario_count}</strong>
              <span>Bài luyện nói chuẩn công sở</span>
            </div>
            <div className="vt-toeic-stat">
              <strong>
                {overview.summary.authenticated ? overview.summary.mastered_count : "Đăng nhập"}
              </strong>
              <span>
                {overview.summary.authenticated ? "Từ TOEIC đã thuộc (SM-2)" : "để đồng bộ tiến độ SM-2"}
              </span>
            </div>
          </div>
        )}
      </div>

      {ovError && <p role="alert">{ovError}</p>}
      {loadingOv && !overview && <p role="status">Đang tải chương trình TOEIC…</p>}

      {/* TAB 1: STUDY ROADMAP */}
      {tab === "roadmap" && overview && (
        <div role="tabpanel" className="vt-toeic">
          <div>
            <h2 style={{ margin: "0 0 10px", fontSize: 20 }}>Chọn band điểm mục tiêu</h2>
            <div className="vt-band-grid">
              {overview.bands.map((b) => (
                <button
                  key={b.code}
                  type="button"
                  className="vt-band-card"
                  aria-pressed={targetBand === b.code}
                  onClick={() => setTargetBand(targetBand === b.code ? "" : b.code)}
                >
                  <strong>{b.label}</strong>
                  <span>{b.desc}</span>
                  <small>
                    {b.word_count.toLocaleString("vi-VN")} từ
                    {overview.summary.authenticated ? ` · Đã thuộc ${b.mastered_count}` : ""}
                  </small>
                  {overview.summary.authenticated && (
                    <progress value={b.mastered_count} max={Math.max(b.word_count, 1)} />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 style={{ margin: "0 0 10px", fontSize: 20 }}>
              Lộ trình 8 tuần bám sát khóa học TOEIC thực chiến
            </h2>
            <div className="vt-roadmap-grid">
              {overview.roadmap.map((phase) => {
                const active = !targetBand || targetBand === phase.band;
                return (
                  <article key={phase.phase} className={`vt-phase-card ${active ? "is-active" : ""}`}>
                    <div className="vt-phase-head">
                      <span className="vt-phase-week">{phase.weeks}</span>
                      <span className={`vt-band-chip is-${phase.band}`}>{phase.band}</span>
                    </div>
                    <h3>
                      Giai đoạn {phase.phase}: {phase.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>{phase.goal}</p>
                    <ul>
                      {phase.tasks.map((task) => (
                        <li key={task}>{task}</li>
                      ))}
                    </ul>
                    <div className="vt-phase-actions">
                      {phase.topics.map((slug) => (
                        <button
                          key={slug}
                          type="button"
                          className="vt-subtopic-chip"
                          onClick={() => openTopicIn(slug, "topics")}
                        >
                          {topicNameBySlug[slug] ?? slug}
                        </button>
                      ))}
                    </div>
                    <div className="vt-vocab-quick-actions">
                      <button
                        type="button"
                        className="vt-btn dark-btn"
                        onClick={() => {
                          setTargetBand(phase.band);
                          setSelectedTopic(phase.topics[0] ?? "");
                          setTab("flashcards");
                        }}
                      >
                        <Layers size={15} /> Học Flashcard {phase.band}
                      </button>
                      <button
                        type="button"
                        className="vt-btn"
                        onClick={() => {
                          setTargetBand(phase.band);
                          setDrillMode(phase.phase === 1 ? "part2" : "part5");
                          setTab("drills");
                        }}
                      >
                        <Headphones size={15} /> Luyện đề
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 12 OFFICIAL TOEIC TOPICS */}
      {tab === "topics" && overview && (
        <div role="tabpanel" className="vt-toeic">
          <div className="vt-topic-grid">
            {overview.topics.map((t) => {
              const Icon = ICON_MAP[t.icon] ?? BookOpen;
              return (
                <button
                  key={t.slug}
                  type="button"
                  className="vt-topic-card"
                  aria-pressed={selectedTopic === t.slug}
                  style={{ "--topic-bg": t.bg, "--topic-accent": t.color } as React.CSSProperties}
                  onClick={() => setSelectedTopic(selectedTopic === t.slug ? "" : t.slug)}
                >
                  <div className="vt-topic-card-top">
                    <span className="vt-topic-icon">
                      <Icon size={19} />
                    </span>
                    <span className="vt-topic-badge">
                      {t.word_count} từ · {t.scenario_count} bài nói
                    </span>
                  </div>
                  <div>
                    <h3>{t.name_vi}</h3>
                    <p>{t.description}</p>
                  </div>
                  <div className="vt-topic-levels">
                    {Object.entries(t.bands).map(([b, cnt]) =>
                      cnt > 0 ? (
                        <span key={b} className={`vt-band-chip is-${b}`}>
                          {b}: {cnt}
                        </span>
                      ) : null,
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="vt-vocab-panel">
            <div className="vt-vocab-panel-head">
              <h2>
                {activeTopicObj ? activeTopicObj.name_vi : "Toàn bộ 12 chủ đề TOEIC"} ·{" "}
                {wordTotal.toLocaleString("vi-VN")} từ
              </h2>
              <div className="vt-vocab-quick-actions">
                <button type="button" className="vt-btn dark-btn" onClick={() => setTab("flashcards")}>
                  <Layers size={15} /> Flashcard bộ này
                </button>
                <button
                  type="button"
                  className="vt-btn"
                  onClick={() => {
                    setDrillMode("part5");
                    setTab("drills");
                  }}
                >
                  <FileText size={15} /> Luyện Part 5
                </button>
                <button type="button" className="vt-btn" onClick={() => setTab("speaking")}>
                  <Mic size={15} /> Bài nói chủ đề này
                </button>
              </div>
            </div>

            <div className="vt-part-chip-row" aria-label="Lọc theo Part đề thi">
              <button type="button" className="vt-part-chip" aria-pressed={!selectedPart} onClick={() => setSelectedPart("")}>
                Tất cả Part
              </button>
              {overview.parts.map((pt) => (
                <button
                  key={pt.code}
                  type="button"
                  className="vt-part-chip"
                  title={pt.desc}
                  aria-pressed={selectedPart === pt.code}
                  onClick={() => setSelectedPart(selectedPart === pt.code ? "" : pt.code)}
                >
                  {pt.label}
                </button>
              ))}
            </div>

            <div className="vt-vocab-filters">
              <input
                type="search"
                aria-label="Tìm từ TOEIC"
                placeholder="Tìm từ tiếng Anh hoặc nghĩa tiếng Việt…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <select
                aria-label="Lọc band điểm"
                value={targetBand}
                onChange={(e) => setTargetBand(e.target.value)}
              >
                <option value="">Mọi band (450–900+)</option>
                {overview.bands.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.label}
                  </option>
                ))}
              </select>
              {(selectedTopic || targetBand || selectedPart || searchInput) && (
                <button
                  type="button"
                  className="vt-btn"
                  onClick={() => {
                    setSelectedTopic("");
                    setTargetBand("");
                    setSelectedPart("");
                    setSearchInput("");
                  }}
                >
                  Xóa lọc
                </button>
              )}
            </div>

            {loadingWords ? (
              <p role="status">Đang tải từ vựng TOEIC…</p>
            ) : words.length === 0 ? (
              <p>Không có từ nào khớp bộ lọc hiện tại.</p>
            ) : (
              <>
                <div className="vt-word-grid">
                  {words.map((w) => (
                    <article key={w.id} className="vt-word-card">
                      <div className="vt-word-tags">
                        <span className={`vt-band-chip is-${w.toeic_band}`}>{w.toeic_band}</span>
                        <span className={`vt-pos-tag is-${w.pos}`}>{w.pos_vi}</span>
                        <span className="vt-sub-tag">{w.toeic_topic_vi}</span>
                      </div>
                      <div className="vt-word-title">
                        <div>
                          <h3 lang="en">{w.word}</h3>
                          {w.ipa && <span className="vt-word-ipa">{w.ipa}</span>}
                        </div>
                        <button
                          type="button"
                          className="vt-speak-btn"
                          aria-label={`Nghe phát âm ${w.word}`}
                          onClick={() => speakText(w.word)}
                        >
                          <Volume2 size={16} />
                        </button>
                      </div>
                      <p className="vt-word-meaning">{w.meaning_vi}</p>
                      {w.example_sentence && (
                        <blockquote className="vt-word-example" lang="en">
                          {w.example_sentence}
                        </blockquote>
                      )}
                      <div className="vt-word-foot">
                        <span>{w.toeic_parts.map((p) => p.toUpperCase()).join(" · ")}</span>
                        {w.scenario_id ? (
                          <button type="button" className="vt-word-link" onClick={() => onOpenLesson(w.scenario_id!)}>
                            Mở bài nói
                          </button>
                        ) : (
                          <span>{w.cefr_level}</span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
                <div className="vt-vocab-pager">
                  <span>
                    Trang <strong>{page}</strong> / {totalPages} · {wordTotal.toLocaleString("vi-VN")} từ
                  </span>
                  <div className="vt-vocab-pager-btns">
                    <button type="button" className="vt-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                      <ArrowLeft size={15} /> Trước
                    </button>
                    <button type="button" className="vt-btn dark-btn" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                      Sau <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TOEIC SPEAKING & PART 3/4/5 ROLEPLAY */}
      {tab === "speaking" && overview && (
        <div role="tabpanel" className="vt-toeic">
          <div className="vt-fc-progress">
            <div className="vt-fc-progress-row">
              <span>
                Phòng luyện nói tự động kích hoạt <strong>ETS TOEIC Examiner Mode</strong> (sửa sang văn phong công sở &amp; paraphrase chuẩn đề).
              </span>
              <strong>{scenarios.length} bài nói</strong>
            </div>
            <div className="vt-vocab-quick-actions">
              <select aria-label="Lọc chủ đề giao tiếp" value={selectedTopic} onChange={(e) => setSelectedTopic(e.target.value)}>
                <option value="">Tất cả 12 chủ đề</option>
                {overview.topics.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name_vi} ({t.scenario_count})
                  </option>
                ))}
              </select>
              <select aria-label="Lọc band" value={targetBand} onChange={(e) => setTargetBand(e.target.value)}>
                <option value="">Mọi band điểm</option>
                {overview.bands.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.label}
                  </option>
                ))}
              </select>
              <select aria-label="Lọc dạng bài ETS" value={partFilter} onChange={(e) => setPartFilter(e.target.value)}>
                <option value="">Mọi dạng bài</option>
                <option value="Speaking Part 3">Speaking Part 3 (Hỏi đáp)</option>
                <option value="Speaking Part 4">Speaking Part 4 (Dựa trên thông tin)</option>
                <option value="Speaking Part 5">Speaking Part 5 (Nêu quan điểm)</option>
                <option value="Listening Part 3">Listening Part 3 (Hội thoại công sở)</option>
                <option value="Listening Part 4">Listening Part 4 (Bài nói/Báo cáo)</option>
                <option value="Listening Part 2">Listening Part 2 (Phản xạ nhanh)</option>
              </select>
            </div>
          </div>

          {loadingScenarios ? (
            <p role="status">Đang tải kịch bản TOEIC…</p>
          ) : scenarios.length === 0 ? (
            <p>Không có kịch bản nào khớp bộ lọc hiện tại.</p>
          ) : (
            <div className="vt-toeic-sc-grid">
              {scenarios.map((sc) => (
                <article key={sc.id} className={`vt-toeic-sc-card ${sc.is_ets_custom ? "is-ets" : ""}`}>
                  <div className="vt-word-tags">
                    {sc.is_ets_custom && <span className="vt-toeic-badge-pill" style={{ margin: 0 }}>ETS Chuẩn</span>}
                    {sc.toeic_band && <span className={`vt-band-chip is-${sc.toeic_band}`}>{sc.toeic_band}</span>}
                    {sc.toeic_part && (
                      <span className={`vt-part-tag ${sc.toeic_part.includes("Speaking") ? "is-speaking" : ""}`}>
                        {sc.toeic_part}
                      </span>
                    )}
                    <span className="vt-sub-tag">{sc.toeic_topic_vi}</span>
                  </div>
                  <h3>{vi(sc.title)}</h3>
                  <p>
                    Vai của bạn: <strong>{vi(sc.user_role)}</strong> · AI: <strong>{vi(sc.ai_role)}</strong>
                  </p>
                  <p>{vi(sc.context_description)}</p>
                  <div className="vt-vocab-quick-actions" style={{ marginTop: "auto" }}>
                    <button type="button" className="vt-btn dark-btn" onClick={() => onStartScenario(sc, true)}>
                      <Mic size={15} /> Luyện nói ngay
                    </button>
                    <button type="button" className="vt-btn" onClick={() => onOpenLesson(sc.id)}>
                      Xem từ &amp; gợi ý
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PART 2 & PART 5 INTERACTIVE DRILLS */}
      {tab === "drills" && overview && (
        <div role="tabpanel" className="vt-quiz-wrap">
          <div className="vt-fc-progress">
            <div className="vt-fc-progress-row">
              <div className="vt-drill-modes">
                <button type="button" className="vt-drill-mode-btn" aria-pressed={drillMode === "part5"} onClick={() => setDrillMode("part5")}>
                  Part 5 · Điền câu
                </button>
                <button type="button" className="vt-drill-mode-btn" aria-pressed={drillMode === "part2"} onClick={() => setDrillMode("part2")}>
                  Part 2 · Nghe &amp; Phản hồi
                </button>
                <button type="button" className="vt-drill-mode-btn" aria-pressed={drillMode === "vocab"} onClick={() => setDrillMode("vocab")}>
                  Từ vựng EN → VI
                </button>
              </div>
              <span>
                Điểm: <strong>{drillScore}/{drillQuestions.length}</strong>
              </span>
            </div>
            <div className="vt-vocab-quick-actions">
              {drillMode !== "part2" && (
                <select aria-label="Chủ đề luyện đề" value={selectedTopic} onChange={(e) => setSelectedTopic(e.target.value)}>
                  <option value="">Tất cả 12 chủ đề</option>
                  {overview.topics.map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name_vi}
                    </option>
                  ))}
                </select>
              )}
              <select aria-label="Band điểm luyện đề" value={targetBand} onChange={(e) => setTargetBand(e.target.value)}>
                <option value="">Mọi band (450–900+)</option>
                {overview.bands.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.label}
                  </option>
                ))}
              </select>
              <button type="button" className="vt-btn" onClick={() => setDrillKey((k) => k + 1)}>
                <RotateCcw size={15} /> Đề mới
              </button>
            </div>
          </div>

          {drillLoading ? (
            <p role="status">Đang tạo đề luyện TOEIC…</p>
          ) : drillMsg ? (
            <p>{drillMsg}</p>
          ) : drillFinished ? (
            <div className="vt-quiz-result">
              <h2>Hoàn thành bài luyện {drillMode === "part2" ? "Part 2" : drillMode === "part5" ? "Part 5" : "Từ vựng"}!</h2>
              <p>
                Kết quả: <strong>{drillScore}/{drillQuestions.length}</strong> câu đúng (
                {Math.round((drillScore / drillQuestions.length) * 100)}%).
              </p>
              <button type="button" className="vt-btn dark-btn" onClick={() => setDrillKey((k) => k + 1)}>
                <RotateCcw size={15} /> Làm bộ đề mới
              </button>
            </div>
          ) : currentQ && isPart2Q(currentQ) ? (
            <div className="vt-quiz-card">
              <div className="vt-fc-top">
                <div className="vt-word-tags">
                  <span className={`vt-band-chip is-${currentQ.band}`}>{currentQ.band}</span>
                  <span className="vt-part-tag is-speaking">Dạng: {currentQ.qtype}</span>
                </div>
                <span>Câu {drillIndex + 1}/{drillQuestions.length}</span>
              </div>
              <div className="vt-vocab-quick-actions">
                <button type="button" className="vt-btn dark-btn" onClick={() => speakText(currentQ.question, 0.94)}>
                  <Volume2 size={17} /> Nghe câu hỏi
                </button>
                <button type="button" className="vt-btn" onClick={() => speakText(currentQ.options.join(". "), 0.94)}>
                  <Headphones size={16} /> Nghe cả A / B / C
                </button>
                <button type="button" className="vt-btn" onClick={() => setRevealPart2Script((s) => !s)}>
                  {revealPart2Script ? "Ẩn script" : "Hiện script"}
                </button>
              </div>
              {(revealPart2Script || drillChoice !== null) && (
                <p className="vt-drill-sentence" lang="en">{currentQ.question}</p>
              )}
              <div className="vt-quiz-options">
                {currentQ.options.map((opt, idx) => {
                  const chosen = drillChoice === idx;
                  const isCorrect = idx === currentQ.correct;
                  const cls = drillChoice !== null ? (isCorrect ? "is-correct" : chosen ? "is-wrong" : "") : "";
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={drillChoice !== null}
                      className={`vt-quiz-opt ${cls}`}
                      onClick={() => {
                        setDrillChoice(idx);
                        if (isCorrect) setDrillScore((s) => s + 1);
                      }}
                    >
                      {drillChoice !== null || revealPart2Script ? opt : `Đáp án (${String.fromCharCode(65 + idx)})`}
                    </button>
                  );
                })}
              </div>
              {drillChoice !== null && (
                <>
                  <div className="vt-drill-explain">
                    <strong>Giải thích bẫy ETS:</strong> {currentQ.explanation}
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="vt-btn dark-btn"
                      onClick={() => {
                        setDrillChoice(null);
                        setRevealPart2Script(false);
                        setDrillIndex((i) => i + 1);
                      }}
                    >
                      {drillIndex + 1 >= drillQuestions.length ? "Xem điểm" : "Câu tiếp theo"} <ArrowRight size={15} />
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : currentQ ? (
            <div className="vt-quiz-card">
              <div className="vt-fc-top">
                <div className="vt-word-tags">
                  <span className={`vt-band-chip is-${currentQ.toeic_band}`}>{currentQ.toeic_band}</span>
                  <span className="vt-part-tag">{currentQ.pos_vi}</span>
                  <span className="vt-sub-tag">{currentQ.toeic_topic_vi}</span>
                </div>
                <span>Câu {drillIndex + 1}/{drillQuestions.length}</span>
              </div>
              {drillMode === "part5" ? (
                <p className="vt-drill-sentence" lang="en">{currentQ.sentence}</p>
              ) : (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <h2 lang="en" style={{ margin: 0, fontSize: 30 }}>{currentQ.word}</h2>
                    {currentQ.ipa && <span className="vt-word-ipa">{currentQ.ipa}</span>}
                  </div>
                  <button type="button" className="vt-speak-btn" onClick={() => speakText(currentQ.word || "")}>
                    <Volume2 size={18} />
                  </button>
                </div>
              )}
              <div className="vt-quiz-options">
                {currentQ.options.map((opt) => {
                  const chosen = drillChoice === opt;
                  const isCorrect = opt === currentQ.correct_answer;
                  const cls = drillChoice !== null ? (isCorrect ? "is-correct" : chosen ? "is-wrong" : "") : "";
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={drillChoice !== null}
                      className={`vt-quiz-opt ${cls}`}
                      onClick={() => {
                        setDrillChoice(opt);
                        if (isCorrect) {
                          setDrillScore((s) => s + 1);
                          void recordSrs(currentQ.id, "mastered");
                        } else {
                          void recordSrs(currentQ.id, "again");
                        }
                      }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {drillChoice !== null && (
                <>
                  <div className="vt-drill-explain">
                    <strong>Đáp án đúng:</strong> {currentQ.correct_answer} ({currentQ.meaning_vi})
                    {currentQ.full_sentence && (
                      <div lang="en" style={{ marginTop: 4, fontStyle: "italic" }}>
                        {currentQ.full_sentence}
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="vt-btn dark-btn"
                      onClick={() => {
                        setDrillChoice(null);
                        setDrillIndex((i) => i + 1);
                      }}
                    >
                      {drillIndex + 1 >= drillQuestions.length ? "Xem điểm" : "Câu tiếp theo"} <ArrowRight size={15} />
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 5: TOEIC FLASHCARDS */}
      {tab === "flashcards" && overview && (
        <div role="tabpanel" className="vt-fc-wrap">
          <div className="vt-fc-progress">
            <div className="vt-fc-progress-row">
              <span>
                Flashcard TOEIC: <strong>{activeTopicObj?.name_vi ?? "Tất cả 12 chủ đề"}</strong>{" "}
                {targetBand && `· ${targetBand}`}
              </span>
              <span>
                Thẻ {deck.length ? cardIndex + 1 : 0}/{deck.length} (Kho: {deckAvail.toLocaleString("vi-VN")} từ)
              </span>
            </div>
            <div className="vt-vocab-quick-actions">
              <select aria-label="Chủ đề Flashcard TOEIC" value={selectedTopic} onChange={(e) => setSelectedTopic(e.target.value)}>
                <option value="">Tất cả 12 chủ đề</option>
                {overview.topics.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name_vi} ({t.word_count})
                  </option>
                ))}
              </select>
              <select aria-label="Band Flashcard TOEIC" value={targetBand} onChange={(e) => setTargetBand(e.target.value)}>
                <option value="">Mọi band</option>
                {overview.bands.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.label}
                  </option>
                ))}
              </select>
              <button type="button" className="vt-btn" onClick={() => setShuffleSeed((n) => n + 1)}>
                <Shuffle size={15} /> Trộn bộ 25 thẻ
              </button>
            </div>
          </div>

          {deckLoading ? (
            <p role="status">Đang tải bộ Flashcard TOEIC…</p>
          ) : !currentCard ? (
            <p>Không có thẻ nào cho bộ lọc hiện tại.</p>
          ) : (
            <>
              <div className="vt-fc-stage">
                <div
                  role="button"
                  tabIndex={0}
                  className={`vt-fc-card ${flipped ? "is-back" : ""}`}
                  onClick={() => setFlipped((f) => !f)}
                  onKeyDown={(e) => {
                    if (e.key === "Space" || e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFlipped((f) => !f);
                    }
                  }}
                >
                  <div className="vt-fc-top">
                    <div className="vt-word-tags">
                      <span className={`vt-band-chip is-${currentCard.toeic_band}`}>{currentCard.toeic_band}</span>
                      <span className={`vt-pos-tag is-${currentCard.pos}`}>{currentCard.pos_vi}</span>
                      <span className="vt-sub-tag">{currentCard.toeic_topic_vi}</span>
                    </div>
                    <button
                      type="button"
                      className="vt-speak-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakText(currentCard.word);
                      }}
                    >
                      <Volume2 size={17} />
                    </button>
                  </div>
                  {!flipped ? (
                    <div className="vt-fc-center">
                      <h2 className="vt-fc-word" lang="en">{currentCard.word}</h2>
                      {currentCard.ipa && <span className="vt-fc-ipa">{currentCard.ipa}</span>}
                      <span className="vt-fc-hint">Bấm để lật xem nghĩa &amp; câu ngữ cảnh TOEIC</span>
                    </div>
                  ) : (
                    <div className="vt-fc-center">
                      <h2 className="vt-fc-meaning">{currentCard.meaning_vi}</h2>
                      <strong lang="en">{currentCard.word}</strong>
                      {currentCard.example_sentence && (
                        <blockquote className="vt-word-example" lang="en">
                          {currentCard.example_sentence}
                        </blockquote>
                      )}
                    </div>
                  )}
                  <span className="vt-fc-hint">
                    Xuất hiện nhiều ở: {currentCard.toeic_parts.map((p) => p.toUpperCase()).join(" · ")}
                  </span>
                </div>
              </div>
              <div className="vt-fc-rating">
                <button
                  type="button"
                  className="vt-fc-rate-btn is-again"
                  onClick={() => {
                    void recordSrs(currentCard.id, "again");
                    if (cardIndex < deck.length - 1) {
                      setCardIndex((i) => i + 1);
                      setFlipped(false);
                    }
                  }}
                >
                  <span>Chưa nhớ</span>
                  <small>Ôn lại ngay</small>
                </button>
                <button
                  type="button"
                  className="vt-fc-rate-btn is-learning"
                  onClick={() => {
                    void recordSrs(currentCard.id, "learning");
                    if (cardIndex < deck.length - 1) {
                      setCardIndex((i) => i + 1);
                      setFlipped(false);
                    }
                  }}
                >
                  <span>Đang học</span>
                  <small>Nhắc sau 1 ngày</small>
                </button>
                <button
                  type="button"
                  className="vt-fc-rate-btn is-mastered"
                  onClick={() => {
                    void recordSrs(currentCard.id, "mastered");
                    toast.success(`Đã thuộc: ${currentCard.word}`);
                    if (cardIndex < deck.length - 1) {
                      setCardIndex((i) => i + 1);
                      setFlipped(false);
                    }
                  }}
                >
                  <span>
                    <CheckCircle2 size={15} style={{ display: "inline", marginRight: 4 }} />
                    Đã thuộc
                  </span>
                  <small>Lịch SM-2 (3+ ngày)</small>
                </button>
              </div>
              <div className="vt-fc-nav">
                <button type="button" className="vt-btn" disabled={cardIndex === 0} onClick={() => { setCardIndex((i) => i - 1); setFlipped(false); }}>
                  <ArrowLeft size={16} /> Thẻ trước
                </button>
                <button type="button" className="vt-btn dark-btn" disabled={cardIndex >= deck.length - 1} onClick={() => { setCardIndex((i) => i + 1); setFlipped(false); }}>
                  Thẻ tiếp <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
