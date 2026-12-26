"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  Bus,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Download,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  HelpCircle,
  Home,
  Landmark,
  Layers,
  Leaf,
  Plane,
  RotateCcw,
  ShoppingBag,
  Shuffle,
  Sparkles,
  Sun,
  Users,
  Utensils,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import {
  getFlashcardDeck,
  getVocabularyExportUrl,
  getVocabularyList,
  getVocabularyOverview,
  getVocabularyProgress,
  getVocabularyQuiz,
  saveVocabularyProgress,
  type CardStatus,
  type ClassifiedVocabItem,
  type QuizQuestion,
  type VocabOverview,
  type VocabProgressRecord,
  type VocabTopicSummary,
} from "@/lib/api/vocabulary";
import { vi } from "@/lib/scenarioGuide";
import { toast } from "@/features/workspace/ToastProvider";
import { Dictionary } from "./Dictionary";
import "./vocabulary.css";

type HubTab = "topics" | "flashcards" | "quiz" | "dictionary";

const PAGE_SIZE = 36;
const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const POS_OPTIONS = [
  { code: "n", label: "Danh từ" },
  { code: "v", label: "Động từ" },
  { code: "adj", label: "Tính từ" },
  { code: "adv", label: "Trạng từ" },
  { code: "idiom", label: "Thành ngữ" },
  { code: "phrase", label: "Cụm từ" },
  { code: "prep", label: "Giới từ" },
  { code: "conj", label: "Liên từ" },
  { code: "pron", label: "Đại từ" },
  { code: "det", label: "Từ hạn định" },
  { code: "interj", label: "Thán từ" },
  { code: "abbr", label: "Từ viết tắt" },
];

const PACK_BADGE_LABELS: Record<string, string> = {
  lesson: "Bài học",
  ngsl: "NGSL",
  spoken: "Văn nói",
  toeic: "TOEIC",
  business: "Kinh doanh",
  academic: "Học thuật",
  idioms_phrasal: "Thành ngữ/Cụm ĐT",
  cefr: "CEFR",
};

const ICON_MAP: Record<string, LucideIcon> = {
  home: Home,
  sun: Sun,
  users: Users,
  utensils: Utensils,
  camera: Camera,
  plane: Plane,
  bus: Bus,
  "shopping-bag": ShoppingBag,
  landmark: Landmark,
  "graduation-cap": GraduationCap,
  briefcase: Briefcase,
  cpu: Cpu,
  "heart-pulse": HeartPulse,
  leaf: Leaf,
  flask: FlaskConical,
  sparkles: Sparkles,
  layers: Layers,
};

function speakEnglish(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    toast.warning("Trình duyệt không hỗ trợ đọc phát âm.");
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "en-US";
  utter.rate = 0.92;
  window.speechSynthesis.speak(utter);
}

function guestStorageKey() {
  return "vocabtalk.lexicon_progress.guest";
}

function loadGuestProgress(): Record<string, VocabProgressRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(guestStorageKey());
    return raw ? (JSON.parse(raw) as Record<string, VocabProgressRecord>) : {};
  } catch {
    return {};
  }
}

export function VocabularyBank({
  open,
  userId,
}: {
  open: (scenarioId: number) => void;
  userId?: number | null;
}) {
  const [tab, setTab] = useState<HubTab>("topics");
  const [overview, setOverview] = useState<VocabOverview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [topicsExpanded, setTopicsExpanded] = useState(true);

  // Shared taxonomy filters
  const [selectedPack, setSelectedPack] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [selectedTopic, setSelectedTopic] = useState("");
  const [selectedSubtopic, setSelectedSubtopic] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [pos, setPos] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sort, setSort] = useState("freq_asc");
  const [page, setPage] = useState(1);

  // Debounce search for smooth typing across 15,000 words
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset page when any filter changes
  useEffect(() => {
    setPage(1);
  }, [selectedPack, selectedGroup, selectedTopic, selectedSubtopic, difficulty, pos, sort]);

  // Word list state (server-side paginated)
  const [items, setItems] = useState<ClassifiedVocabItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingList, setLoadingList] = useState(false);

  // SM-2 Progress state (DB synced when logged in, localStorage for guest)
  const [progressMap, setProgressMap] = useState<Record<string, VocabProgressRecord>>({});
  const [progressSummary, setProgressSummary] = useState({
    mastered: 0,
    learning: 0,
    again: 0,
    due_count: 0,
    reviewed_total: 0,
  });

  useEffect(() => {
    const controller = new AbortController();
    if (!userId) {
      const local = loadGuestProgress();
      setProgressMap(local);
      const vals = Object.values(local);
      setProgressSummary({
        mastered: vals.filter((v) => v.status === "mastered").length,
        learning: vals.filter((v) => v.status === "learning").length,
        again: vals.filter((v) => v.status === "again").length,
        due_count: vals.filter((v) => v.status === "again").length,
        reviewed_total: vals.length,
      });
      return () => controller.abort();
    }
    getVocabularyProgress(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setProgressMap(res.items);
        setProgressSummary(res.summary);
      })
      .catch(() => {
        // Keep silent if unauthenticated
      });
    return () => controller.abort();
  }, [userId]);

  const recordReview = useCallback(
    async (item: ClassifiedVocabItem, status: CardStatus) => {
      const key = String(item.id);
      if (userId) {
        try {
          const saved = await saveVocabularyProgress(item.id, status);
          setProgressMap((prev) => {
            const next = { ...prev, [key]: saved };
            const vals = Object.values(next);
            const nowMs = Date.now();
            setProgressSummary({
              mastered: vals.filter((v) => v.status === "mastered").length,
              learning: vals.filter((v) => v.status === "learning").length,
              again: vals.filter((v) => v.status === "again").length,
              due_count: vals.filter(
                (v) =>
                  v.status === "again" ||
                  (v.next_review_at ? new Date(v.next_review_at).getTime() <= nowMs : false),
              ).length,
              reviewed_total: vals.length,
            });
            return next;
          });
          return saved.interval_days;
        } catch {
          toast.error("Không lưu được tiến độ lên máy chủ.");
          return null;
        }
      } else {
        const localRecord: VocabProgressRecord = {
          status,
          repetitions: status === "mastered" ? 1 : 0,
          interval_days: status === "mastered" ? 3 : status === "learning" ? 1 : 0,
          next_review_at: null,
        };
        setProgressMap((prev) => {
          const next = { ...prev, [key]: localRecord };
          try {
            window.localStorage.setItem(guestStorageKey(), JSON.stringify(next));
          } catch {
            // ignore quota errors
          }
          const vals = Object.values(next);
          setProgressSummary({
            mastered: vals.filter((v) => v.status === "mastered").length,
            learning: vals.filter((v) => v.status === "learning").length,
            again: vals.filter((v) => v.status === "again").length,
            due_count: vals.filter((v) => v.status === "again").length,
            reviewed_total: vals.length,
          });
          return next;
        });
        return localRecord.interval_days;
      }
    },
    [userId],
  );

  // Flashcard deck state
  const [deckSize, setDeckSize] = useState(25);
  const [deckOffset, setDeckOffset] = useState(0);
  const [onlyDue, setOnlyDue] = useState(false);
  const [deck, setDeck] = useState<ClassifiedVocabItem[]>([]);
  const [deckAvailable, setDeckAvailable] = useState(0);
  const [deckLoading, setDeckLoading] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);

  // Quiz state
  const [quizCount, setQuizCount] = useState(10);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizMessage, setQuizMessage] = useState("");
  const [quizRunKey, setQuizRunKey] = useState(0);

  // Fetch overview once
  useEffect(() => {
    const controller = new AbortController();
    getVocabularyOverview(controller.signal)
      .then((data) => {
        setOverview(data);
        setOverviewError("");
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setOverviewError("Chưa tải được dữ liệu kho từ vựng. Hãy kiểm tra backend.");
        }
      });
    return () => controller.abort();
  }, []);

  // Fetch paginated vocabulary list
  useEffect(() => {
    if (tab !== "topics") return;
    const controller = new AbortController();
    setLoadingList(true);
    getVocabularyList(
      {
        pack: selectedPack || undefined,
        group: selectedGroup || undefined,
        category: selectedTopic || undefined,
        subtopic: selectedSubtopic || undefined,
        difficulty: difficulty || undefined,
        pos: pos || undefined,
        search: debouncedSearch || undefined,
        sort,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setItems(res.items);
        setTotalItems(res.total);
        setTotalPages(res.total_pages);
      })
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Không tải được danh sách từ vựng.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingList(false);
      });
    return () => controller.abort();
  }, [tab, selectedPack, selectedGroup, selectedTopic, selectedSubtopic, difficulty, pos, debouncedSearch, sort, page]);

  // Fetch flashcard deck
  useEffect(() => {
    if (tab !== "flashcards") return;
    const controller = new AbortController();
    setDeckLoading(true);
    getFlashcardDeck(
      {
        pack: selectedPack || undefined,
        group: selectedGroup || undefined,
        category: selectedTopic || undefined,
        subtopic: selectedSubtopic || undefined,
        difficulty: difficulty || undefined,
        pos: pos || undefined,
        limit: deckSize,
        offset: shuffleSeed > 0 ? 0 : deckOffset,
        shuffle: shuffleSeed > 0,
        only_due: onlyDue && Boolean(userId),
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setDeck(res.cards);
        setDeckAvailable(res.available_total);
        setCardIndex(0);
        setFlipped(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Không tải được bộ Flashcard.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setDeckLoading(false);
      });
    return () => controller.abort();
  }, [tab, selectedPack, selectedGroup, selectedTopic, selectedSubtopic, difficulty, pos, deckSize, deckOffset, shuffleSeed, onlyDue, userId]);

  // Fetch quiz
  useEffect(() => {
    if (tab !== "quiz") return;
    const controller = new AbortController();
    setQuizLoading(true);
    setQuizMessage("");
    setSelectedAnswer(null);
    setQuizIndex(0);
    setQuizScore(0);
    getVocabularyQuiz(
      {
        pack: selectedPack || undefined,
        group: selectedGroup || undefined,
        category: selectedTopic || undefined,
        subtopic: selectedSubtopic || undefined,
        difficulty: difficulty || undefined,
        pos: pos || undefined,
        count: quizCount,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setQuestions(res.questions);
        if (res.message) setQuizMessage(res.message);
      })
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Không tạo được bài trắc nghiệm.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setQuizLoading(false);
      });
    return () => controller.abort();
  }, [tab, selectedPack, selectedGroup, selectedTopic, selectedSubtopic, difficulty, pos, quizCount, quizRunKey]);

  const currentTopicMeta: VocabTopicSummary | undefined = useMemo(() => {
    if (!overview || !selectedTopic) return undefined;
    for (const g of overview.groups) {
      const found = g.topics.find((t) => t.name === selectedTopic);
      if (found) return found;
    }
    return undefined;
  }, [overview, selectedTopic]);

  const visibleTopics = useMemo(() => {
    if (!overview) return [];
    const groups = selectedGroup
      ? overview.groups.filter((g) => g.slug === selectedGroup)
      : overview.groups;
    return groups.flatMap((g) =>
      g.topics.map((t) => ({ ...t, accent: g.accent, bg: g.bg, groupName: g.name_vi })),
    );
  }, [overview, selectedGroup]);

  const scopeLabel = useMemo(() => {
    const parts: string[] = [];
    if (selectedPack && overview) {
      const pk = overview.packs.find((p) => p.slug === selectedPack);
      if (pk) parts.push(pk.name_vi);
    }
    if (currentTopicMeta) {
      parts.push(currentTopicMeta.name_vi);
      if (selectedSubtopic) {
        const st = currentTopicMeta.subtopics.find((s) => s.slug === selectedSubtopic);
        if (st) parts.push(st.name_vi);
      }
    } else if (selectedGroup && overview) {
      const g = overview.groups.find((x) => x.slug === selectedGroup);
      if (g) parts.push(g.name_vi);
    }
    if (difficulty) parts.push(difficulty);
    return parts.length ? parts.join(" · ") : "Toàn bộ kho 15.000 từ";
  }, [selectedPack, currentTopicMeta, selectedSubtopic, selectedGroup, difficulty, overview]);

  const currentCard = deck[cardIndex];
  const quizFinished = questions.length > 0 && quizIndex >= questions.length;
  const currentQuestion = !quizFinished ? questions[quizIndex] : undefined;

  const masteredInDeck = useMemo(
    () => deck.filter((c) => progressMap[String(c.id)]?.status === "mastered").length,
    [deck, progressMap],
  );

  const handleRateCard = async (status: CardStatus) => {
    if (!currentCard) return;
    const interval = await recordReview(currentCard, status);
    if (status === "mastered") {
      toast.success(
        interval
          ? `Đã thuộc "${currentCard.word}" · Nhắc ôn lại sau ${interval} ngày`
          : `Đã đánh dấu thuộc: ${currentCard.word}`,
      );
    }
    if (cardIndex < deck.length - 1) {
      setCardIndex((i) => i + 1);
      setFlipped(false);
    } else {
      setFlipped(true);
      toast.info("Hoàn thành lượt Flashcard này! Bấm 'Bộ tiếp theo' hoặc 'Trộn ngẫu nhiên' để học tiếp.");
    }
  };

  // Keyboard shortcuts for flashcards
  useEffect(() => {
    if (tab !== "flashcards" || !currentCard) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowRight") {
        setCardIndex((i) => Math.min(deck.length - 1, i + 1));
        setFlipped(false);
      } else if (e.key === "ArrowLeft") {
        setCardIndex((i) => Math.max(0, i - 1));
        setFlipped(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, currentCard, deck.length]);

  const handleSelectTopic = (topicName: string) => {
    setDeckOffset(0);
    if (selectedTopic === topicName) {
      setSelectedTopic("");
      setSelectedSubtopic("");
    } else {
      setSelectedTopic(topicName);
      setSelectedSubtopic("");
    }
  };

  const handleExportCsv = () => {
    const url = getVocabularyExportUrl(
      {
        pack: selectedPack || undefined,
        group: selectedGroup || undefined,
        category: selectedTopic || undefined,
        subtopic: selectedSubtopic || undefined,
        difficulty: difficulty || undefined,
        pos: pos || undefined,
      },
      "csv",
    );
    window.open(url, "_blank", "noopener,noreferrer");
    toast.success("Đang tải file CSV chuẩn Anki / Quizlet / Excel.");
  };

  const resetFilters = () => {
    setSelectedPack("");
    setSelectedGroup("");
    setSelectedTopic("");
    setSelectedSubtopic("");
    setDifficulty("");
    setPos("");
    setSearchInput("");
    setDebouncedSearch("");
    setDeckOffset(0);
    setPage(1);
  };

  return (
    <section className="vt-vhub">
      <div className="vt-vhub-head">
        <div>
          <h1>Kho từ vựng &amp; Từ điển</h1>
          <p className="vt-vhub-sub">
            {overview
              ? `${overview.summary.total_words.toLocaleString("vi-VN")} từ Anh–Việt có IPA & ví dụ, phân loại theo ${overview.summary.topic_count} chủ đề, ${overview.packs.length} bộ mục tiêu và chuẩn CEFR A1–C2.`
              : "Đang tải kho từ vựng phân loại theo chủ đề và CEFR…"}
          </p>
        </div>
        <div role="tablist" aria-label="Chế độ học từ vựng" className="vt-vhub-tabs">
          <button
            role="tab"
            type="button"
            aria-selected={tab === "topics"}
            className="vt-vhub-tab"
            onClick={() => setTab("topics")}
          >
            <BookOpen size={17} /> Kho từ vựng
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === "flashcards"}
            className="vt-vhub-tab"
            onClick={() => setTab("flashcards")}
          >
            <Layers size={17} /> Flashcard
            {progressSummary.due_count > 0 && ` (${progressSummary.due_count})`}
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === "quiz"}
            className="vt-vhub-tab"
            onClick={() => setTab("quiz")}
          >
            <HelpCircle size={17} /> Trắc nghiệm
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === "dictionary"}
            className="vt-vhub-tab"
            onClick={() => setTab("dictionary")}
          >
            <BookOpen size={17} /> Tra WordNet
          </button>
        </div>
      </div>

      {overviewError && tab !== "dictionary" && <p role="alert">{overviewError}</p>}

      {overview && tab !== "dictionary" && (
        <div className="vt-vhub-stats" aria-label="Thống kê kho từ vựng">
          <div className="vt-vhub-stat is-accent">
            <strong>{overview.summary.total_words.toLocaleString("vi-VN")}</strong>
            <span>Từ Anh–Việt (100% IPA &amp; ví dụ)</span>
          </div>
          <div className="vt-vhub-stat is-gold">
            <strong>{overview.summary.topic_count}</strong>
            <span>Chủ đề ({overview.summary.subtopic_count} nhánh con)</span>
          </div>
          <div className="vt-vhub-stat is-blue">
            <strong>{progressSummary.mastered}</strong>
            <span>
              Đã thuộc {userId ? "(đồng bộ DB)" : "(trình duyệt)"}
              {progressSummary.due_count > 0 ? ` · ${progressSummary.due_count} cần ôn` : ""}
            </span>
          </div>
          <div className="vt-vhub-stat is-purple">
            <strong>{overview.summary.lesson_words}</strong>
            <span>Từ mục tiêu (60 bài nói)</span>
          </div>
          <div className="vt-vhub-stat">
            <strong>{overview.summary.wordnet_senses.toLocaleString("vi-VN")}</strong>
            <span>Nghĩa Anh–Anh (WordNet)</span>
          </div>
        </div>
      )}

      {/* TAB 1: 15,000-WORD TOPIC & PACK BROWSER */}
      {tab === "topics" && (
        <div role="tabpanel" className="vt-vhub">
          {overview && (
            <>
              {/* 8 Learning Packs */}
              <div className="vt-pack-box">
                <div className="vt-section-label">
                  <span>Bộ từ theo mục tiêu học (Packs)</span>
                  {selectedPack && (
                    <button type="button" className="vt-word-link" onClick={() => setSelectedPack("")}>
                      Bỏ chọn bộ
                    </button>
                  )}
                </div>
                <div className="vt-pack-strip" aria-label="Bộ từ theo mục tiêu">
                  <button
                    type="button"
                    className="vt-pack-pill"
                    aria-pressed={!selectedPack}
                    onClick={() => {
                      setSelectedPack("");
                      setDeckOffset(0);
                    }}
                  >
                    Tất cả <small>{overview.summary.total_words.toLocaleString("vi-VN")}</small>
                  </button>
                  {overview.packs.map((pk) => (
                    <button
                      key={pk.slug}
                      type="button"
                      className="vt-pack-pill"
                      title={pk.description}
                      aria-pressed={selectedPack === pk.slug}
                      style={
                        {
                          "--pack-bg": pk.bg,
                          "--pack-color": pk.color,
                        } as React.CSSProperties
                      }
                      onClick={() => {
                        setSelectedPack(selectedPack === pk.slug ? "" : pk.slug);
                        setDeckOffset(0);
                      }}
                    >
                      {pk.name_vi} <small>{pk.count.toLocaleString("vi-VN")}</small>
                    </button>
                  ))}
                </div>
              </div>

              {/* 6 Macro Groups + Collapsible 17 Topic Cards */}
              <div className="vt-pack-box">
                <div className="vt-section-label">
                  <span>Phân loại theo {overview.summary.group_count} nhóm &amp; {overview.summary.topic_count} chủ đề</span>
                  <button
                    type="button"
                    className="vt-word-link"
                    onClick={() => setTopicsExpanded((v) => !v)}
                  >
                    {topicsExpanded ? (
                      <>
                        Thu gọn chủ đề <ChevronUp size={14} style={{ display: "inline" }} />
                      </>
                    ) : (
                      <>
                        Hiện {overview.summary.topic_count} chủ đề{" "}
                        <ChevronDown size={14} style={{ display: "inline" }} />
                      </>
                    )}
                  </button>
                </div>
                <div className="vt-group-strip" aria-label="Nhóm chủ đề lớn">
                  <button
                    type="button"
                    className="vt-group-pill"
                    aria-pressed={!selectedGroup}
                    onClick={() => {
                      setSelectedGroup("");
                      setSelectedTopic("");
                      setSelectedSubtopic("");
                    }}
                  >
                    Tất cả nhóm <small>{overview.summary.topic_count} chủ đề</small>
                  </button>
                  {overview.groups.map((g) => {
                    const Icon = ICON_MAP[g.icon] ?? BookOpen;
                    return (
                      <button
                        key={g.slug}
                        type="button"
                        className="vt-group-pill"
                        aria-pressed={selectedGroup === g.slug}
                        style={
                          {
                            "--pill-bg": g.bg,
                            "--pill-accent": g.accent,
                          } as React.CSSProperties
                        }
                        onClick={() => {
                          setSelectedGroup(selectedGroup === g.slug ? "" : g.slug);
                          setSelectedTopic("");
                          setSelectedSubtopic("");
                        }}
                      >
                        <Icon size={15} />
                        {g.name_vi} <small>{g.total_vocab.toLocaleString("vi-VN")}</small>
                      </button>
                    );
                  })}
                </div>

                {topicsExpanded && (
                  <div className="vt-topic-grid" aria-label="Danh sách chủ đề từ vựng">
                    {visibleTopics.map((topic) => {
                      const Icon = ICON_MAP[topic.icon] ?? BookOpen;
                      return (
                        <button
                          key={topic.name}
                          type="button"
                          className="vt-topic-card"
                          aria-pressed={selectedTopic === topic.name}
                          style={
                            {
                              "--topic-bg": topic.bg,
                              "--topic-accent": topic.accent,
                            } as React.CSSProperties
                          }
                          onClick={() => handleSelectTopic(topic.name)}
                        >
                          <div className="vt-topic-card-top">
                            <span className="vt-topic-icon">
                              <Icon size={19} />
                            </span>
                            <span className="vt-topic-badge">
                              {topic.total_vocab.toLocaleString("vi-VN")} từ · {topic.subtopics.length} nhánh
                            </span>
                          </div>
                          <div>
                            <h3>{topic.name_vi}</h3>
                            <p>{topic.description}</p>
                          </div>
                          <div className="vt-topic-levels">
                            {Object.entries(topic.levels).map(([lv, count]) => (
                              <span key={lv} className={`vt-mini-lv is-${lv}`}>
                                {lv}: {count}
                              </span>
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Server-side Paginated Word Browser */}
          <div className="vt-vocab-panel">
            <div className="vt-vocab-panel-head">
              <h2>
                {scopeLabel} · {totalItems.toLocaleString("vi-VN")} từ
              </h2>
              <div className="vt-vocab-quick-actions">
                <button
                  type="button"
                  className="vt-btn dark-btn"
                  onClick={() => setTab("flashcards")}
                >
                  <Layers size={16} /> Học Flashcard bộ này
                </button>
                <button type="button" className="vt-btn" onClick={() => setTab("quiz")}>
                  <HelpCircle size={16} /> Trắc nghiệm
                </button>
                <button type="button" className="vt-btn" onClick={handleExportCsv}>
                  <Download size={16} /> Xuất CSV
                </button>
              </div>
            </div>

            {currentTopicMeta && currentTopicMeta.subtopics.length > 1 && (
              <div className="vt-subtopic-strip" aria-label="Chủ đề con chi tiết">
                <button
                  type="button"
                  className="vt-subtopic-chip"
                  aria-pressed={!selectedSubtopic}
                  onClick={() => setSelectedSubtopic("")}
                >
                  Tất cả nhánh <small>({currentTopicMeta.total_vocab.toLocaleString("vi-VN")})</small>
                </button>
                {currentTopicMeta.subtopics.map((st) => (
                  <button
                    key={st.slug}
                    type="button"
                    className="vt-subtopic-chip"
                    aria-pressed={selectedSubtopic === st.slug}
                    onClick={() => setSelectedSubtopic(selectedSubtopic === st.slug ? "" : st.slug)}
                  >
                    {st.name_vi} <small>({st.total_count.toLocaleString("vi-VN")})</small>
                  </button>
                ))}
              </div>
            )}

            <div className="vt-vocab-filters">
              <input
                type="search"
                aria-label="Tìm trong 15.000 từ tiếng Anh hoặc nghĩa tiếng Việt"
                placeholder="Tìm nhanh trong 15.000 từ (Anh hoặc Việt)…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <select
                aria-label="Lọc trình độ CEFR"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
              >
                <option value="">Mọi trình độ (A1–C2)</option>
                {LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc từ loại"
                value={pos}
                onChange={(e) => setPos(e.target.value)}
              >
                <option value="">Mọi từ loại</option>
                {POS_OPTIONS.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.label}
                  </option>
                ))}
              </select>
              <select aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="freq_asc">Thông dụng nhất</option>
                <option value="level_asc">Trình độ A1 → C2</option>
                <option value="level_desc">Trình độ C2 → A1</option>
                <option value="alpha_asc">A → Z</option>
                <option value="lesson_first">Ưu tiên từ bài học</option>
              </select>
              {(selectedPack || selectedGroup || selectedTopic || difficulty || pos || searchInput) && (
                <button type="button" className="vt-btn" onClick={resetFilters}>
                  Xóa lọc
                </button>
              )}
            </div>

            {loadingList ? (
              <p role="status">Đang tải trang {page}…</p>
            ) : items.length === 0 ? (
              <div>
                <p>Không tìm thấy từ nào khớp bộ lọc hiện tại.</p>
                <button type="button" className="vt-btn" onClick={resetFilters}>
                  Đặt lại bộ lọc
                </button>
              </div>
            ) : (
              <>
                <div className="vt-word-grid">
                  {items.map((item) => {
                    const prog = progressMap[String(item.id)];
                    const hasExtraMeanings =
                      item.meaning_vi_full &&
                      item.meaning_vi_full.trim().toLowerCase() !== item.meaning_vi.trim().toLowerCase();
                    return (
                      <article
                        key={item.id}
                        className={`vt-word-card ${prog ? `is-${prog.status}` : ""}`}
                      >
                        <div className="vt-word-tags">
                          <span className={`vt-mini-lv is-${item.difficulty_level}`}>
                            {item.difficulty_level}
                          </span>
                          <span className={`vt-pos-tag is-${item.pos}`}>{item.pos_vi}</span>
                          <span className="vt-sub-tag">{item.subtopic_vi}</span>
                          {item.packs.slice(0, 2).map((pk) => (
                            <span key={pk} className={`vt-pack-tag ${pk === "lesson" ? "is-lesson" : ""}`}>
                              {PACK_BADGE_LABELS[pk] ?? pk}
                            </span>
                          ))}
                        </div>
                        <div className="vt-word-title">
                          <div>
                            <h3 lang="en">{item.word}</h3>
                            {(item.ipa || item.ipa_uk) && (
                              <span className="vt-word-ipa">
                                {item.ipa}
                                {item.ipa_uk ? ` · UK ${item.ipa_uk}` : ""}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="vt-speak-btn"
                            aria-label={`Nghe phát âm ${item.word}`}
                            onClick={() => speakEnglish(item.word)}
                          >
                            <Volume2 size={16} />
                          </button>
                        </div>
                        <p className="vt-word-meaning">{item.meaning_vi}</p>
                        {item.example_sentence && (
                          <blockquote className="vt-word-example" lang="en">
                            {item.example_sentence}
                          </blockquote>
                        )}
                        {(hasExtraMeanings || item.wordnet_definition) && (
                          <details className="vt-word-wn">
                            <summary>Xem thêm nghĩa &amp; giải thích</summary>
                            {hasExtraMeanings && <p>{item.meaning_vi_full}</p>}
                            {item.wordnet_definition && (
                              <p lang="en">
                                <strong>EN:</strong> {item.wordnet_definition}
                              </p>
                            )}
                          </details>
                        )}
                        <div className="vt-word-foot">
                          <span>{item.category_vi}</span>
                          {item.scenario_id && item.scenario_title ? (
                            <button
                              type="button"
                              className="vt-word-link"
                              onClick={() => open(item.scenario_id!)}
                            >
                              Bài: {vi(item.scenario_title)}
                            </button>
                          ) : prog?.status === "mastered" ? (
                            <span>✓ Đã thuộc</span>
                          ) : (
                            <span>Hạng #{item.frequency_rank < 50000 ? item.frequency_rank : "—"}</span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Server-side Pagination Controls */}
                <div className="vt-vocab-pager">
                  <span>
                    Hiển thị{" "}
                    <strong>
                      {((page - 1) * PAGE_SIZE + 1).toLocaleString("vi-VN")}–
                      {Math.min(page * PAGE_SIZE, totalItems).toLocaleString("vi-VN")}
                    </strong>{" "}
                    / {totalItems.toLocaleString("vi-VN")} từ · Trang <strong>{page}</strong> /{" "}
                    {totalPages.toLocaleString("vi-VN")}
                  </span>
                  <div className="vt-vocab-pager-btns">
                    <button
                      type="button"
                      className="vt-btn"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ArrowLeft size={16} /> Trang trước
                    </button>
                    <button
                      type="button"
                      className="vt-btn dark-btn"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Trang sau <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SM-2 FLASHCARD MODE */}
      {tab === "flashcards" && (
        <div role="tabpanel" className="vt-fc-wrap">
          <div className="vt-fc-progress">
            <div className="vt-fc-progress-row">
              <span>
                Bộ thẻ: <strong>{onlyDue ? "Thẻ đến hạn ôn (SRS)" : scopeLabel}</strong>
              </span>
              <span>
                Đã thuộc: {masteredInDeck}/{deck.length} · Thẻ{" "}
                {deck.length ? cardIndex + 1 : 0}/{deck.length} (Kho lọc:{" "}
                {deckAvailable.toLocaleString("vi-VN")} từ)
              </span>
            </div>
            <progress value={masteredInDeck} max={Math.max(deck.length, 1)} />
            <div className="vt-vocab-quick-actions">
              <select
                aria-label="Chọn bộ mục tiêu"
                value={selectedPack}
                onChange={(e) => {
                  setSelectedPack(e.target.value);
                  setDeckOffset(0);
                }}
              >
                <option value="">Tất cả gói từ</option>
                {overview?.packs.map((pk) => (
                  <option key={pk.slug} value={pk.slug}>
                    {pk.name_vi} ({pk.count.toLocaleString("vi-VN")})
                  </option>
                ))}
              </select>
              <select
                aria-label="Chọn chủ đề Flashcard"
                value={selectedTopic}
                onChange={(e) => {
                  setSelectedTopic(e.target.value);
                  setSelectedSubtopic("");
                  setDeckOffset(0);
                }}
              >
                <option value="">Tất cả chủ đề</option>
                {overview?.groups.flatMap((g) =>
                  g.topics.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name_vi} ({t.total_vocab.toLocaleString("vi-VN")})
                    </option>
                  )),
                )}
              </select>
              <select
                aria-label="Chọn trình độ Flashcard"
                value={difficulty}
                onChange={(e) => {
                  setDifficulty(e.target.value);
                  setDeckOffset(0);
                }}
              >
                <option value="">Mọi trình độ</option>
                {LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
              <select
                aria-label="Số thẻ mỗi lượt"
                value={deckSize}
                onChange={(e) => {
                  setDeckSize(Number(e.target.value));
                  setDeckOffset(0);
                }}
              >
                <option value={20}>20 thẻ</option>
                <option value={25}>25 thẻ</option>
                <option value={40}>40 thẻ</option>
                <option value={60}>60 thẻ</option>
              </select>
              <button
                type="button"
                className="vt-btn"
                onClick={() => setShuffleSeed((n) => n + 1)}
              >
                <Shuffle size={15} /> Trộn ngẫu nhiên
              </button>
              {userId && (
                <button
                  type="button"
                  className={`vt-btn ${onlyDue ? "dark-btn" : ""}`}
                  onClick={() => {
                    setOnlyDue((d) => !d);
                    setDeckOffset(0);
                  }}
                >
                  <Clock size={15} /> Cần ôn ({progressSummary.due_count})
                </button>
              )}
            </div>
          </div>

          {deckLoading ? (
            <p role="status">Đang chuẩn bị bộ Flashcard…</p>
          ) : !currentCard ? (
            <div className="vt-quiz-result">
              <p>
                {onlyDue
                  ? "Tuyệt vời! Bạn chưa có thẻ nào đến hạn ôn tập."
                  : "Không có thẻ nào cho bộ lọc hiện tại."}
              </p>
              {onlyDue && (
                <button type="button" className="vt-btn dark-btn" onClick={() => setOnlyDue(false)}>
                  Học bộ thẻ mới
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="vt-fc-stage">
                <div
                  role="button"
                  tabIndex={0}
                  className={`vt-fc-card ${flipped ? "is-back" : ""}`}
                  aria-label={
                    flipped ? "Mặt sau Flashcard, bấm để lật lại" : "Mặt trước Flashcard, bấm để xem nghĩa"
                  }
                  onClick={() => setFlipped((f) => !f)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFlipped((f) => !f);
                    }
                  }}
                >
                  <div className="vt-fc-top">
                    <div className="vt-word-tags">
                      <span className={`vt-mini-lv is-${currentCard.difficulty_level}`}>
                        {currentCard.difficulty_level}
                      </span>
                      <span className={`vt-pos-tag is-${currentCard.pos}`}>{currentCard.pos_vi}</span>
                      <span className="vt-sub-tag">{currentCard.subtopic_vi}</span>
                    </div>
                    <button
                      type="button"
                      className="vt-speak-btn"
                      aria-label={`Nghe phát âm ${currentCard.word}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        speakEnglish(currentCard.word);
                      }}
                    >
                      <Volume2 size={17} />
                    </button>
                  </div>

                  {!flipped ? (
                    <div className="vt-fc-center">
                      <h2 className="vt-fc-word" lang="en">
                        {currentCard.word}
                      </h2>
                      {currentCard.ipa && (
                        <span className="vt-fc-ipa">
                          {currentCard.ipa}
                          {currentCard.ipa_uk ? ` · UK ${currentCard.ipa_uk}` : ""}
                        </span>
                      )}
                      <span className="vt-fc-hint">Bấm vào thẻ hoặc nhấn Space để lật xem nghĩa</span>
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
                      {currentCard.wordnet_definition && (
                        <small lang="en" className="vt-fc-hint">
                          EN: {currentCard.wordnet_definition}
                        </small>
                      )}
                    </div>
                  )}

                  <span className="vt-fc-hint">
                    Chủ đề: {currentCard.category_vi}
                    {currentCard.scenario_title ? ` · Bài: ${vi(currentCard.scenario_title)}` : ""}
                  </span>
                </div>
              </div>

              <div className="vt-fc-rating">
                <button
                  type="button"
                  className="vt-fc-rate-btn is-again"
                  onClick={() => handleRateCard("again")}
                >
                  <span>Chưa nhớ</span>
                  <small>Ôn lại ngay</small>
                </button>
                <button
                  type="button"
                  className="vt-fc-rate-btn is-learning"
                  onClick={() => handleRateCard("learning")}
                >
                  <span>Đang học</span>
                  <small>Hẹn 1 ngày</small>
                </button>
                <button
                  type="button"
                  className="vt-fc-rate-btn is-mastered"
                  onClick={() => handleRateCard("mastered")}
                >
                  <span>
                    <CheckCircle2 size={15} style={{ display: "inline", marginRight: 4 }} />
                    Đã thuộc
                  </span>
                  <small>Lịch SM-2 (3+ ngày)</small>
                </button>
              </div>

              <div className="vt-fc-nav">
                <button
                  type="button"
                  className="vt-btn"
                  disabled={cardIndex === 0}
                  onClick={() => {
                    setCardIndex((i) => Math.max(0, i - 1));
                    setFlipped(false);
                  }}
                >
                  <ArrowLeft size={16} /> Thẻ trước
                </button>
                {currentCard.scenario_id ? (
                  <button
                    type="button"
                    className="vt-btn"
                    onClick={() => open(currentCard.scenario_id!)}
                  >
                    Luyện nói bài này
                  </button>
                ) : (
                  deckAvailable > deckOffset + deckSize && (
                    <button
                      type="button"
                      className="vt-btn"
                      onClick={() => {
                        setShuffleSeed(0);
                        setDeckOffset((o) => o + deckSize);
                      }}
                    >
                      Nạp {deckSize} thẻ tiếp theo
                    </button>
                  )
                )}
                <button
                  type="button"
                  className="vt-btn dark-btn"
                  disabled={cardIndex >= deck.length - 1}
                  onClick={() => {
                    setCardIndex((i) => Math.min(deck.length - 1, i + 1));
                    setFlipped(false);
                  }}
                >
                  Thẻ tiếp <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: QUICK MULTIPLE-CHOICE QUIZ */}
      {tab === "quiz" && (
        <div role="tabpanel" className="vt-quiz-wrap">
          <div className="vt-fc-progress">
            <div className="vt-fc-progress-row">
              <span>
                Kiểm tra nhanh: <strong>{scopeLabel}</strong>
              </span>
              <span>
                Điểm: {quizScore}/{questions.length}
              </span>
            </div>
            <div className="vt-vocab-quick-actions">
              <select
                aria-label="Chọn bộ Quiz"
                value={selectedPack}
                onChange={(e) => setSelectedPack(e.target.value)}
              >
                <option value="">Tất cả gói từ</option>
                {overview?.packs.map((pk) => (
                  <option key={pk.slug} value={pk.slug}>
                    {pk.name_vi} ({pk.count.toLocaleString("vi-VN")})
                  </option>
                ))}
              </select>
              <select
                aria-label="Chọn chủ đề Quiz"
                value={selectedTopic}
                onChange={(e) => {
                  setSelectedTopic(e.target.value);
                  setSelectedSubtopic("");
                }}
              >
                <option value="">Tất cả chủ đề</option>
                {overview?.groups.flatMap((g) =>
                  g.topics.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name_vi} ({t.total_vocab.toLocaleString("vi-VN")})
                    </option>
                  )),
                )}
              </select>
              <select
                aria-label="Chọn trình độ Quiz"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
              >
                <option value="">Mọi trình độ</option>
                {LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
              <select
                aria-label="Số câu hỏi"
                value={quizCount}
                onChange={(e) => setQuizCount(Number(e.target.value))}
              >
                <option value={5}>5 câu</option>
                <option value={10}>10 câu</option>
                <option value={15}>15 câu</option>
                <option value={20}>20 câu</option>
              </select>
              <button
                type="button"
                className="vt-btn"
                onClick={() => setQuizRunKey((k) => k + 1)}
              >
                <RotateCcw size={15} /> Đề mới
              </button>
            </div>
          </div>

          {quizLoading ? (
            <p role="status">Đang tạo câu hỏi…</p>
          ) : quizMessage ? (
            <p>{quizMessage}</p>
          ) : quizFinished ? (
            <div className="vt-quiz-result">
              <h2>Hoàn thành bài kiểm tra!</h2>
              <p>
                Bạn trả lời đúng <strong>{quizScore}/{questions.length}</strong> câu (
                {Math.round((quizScore / questions.length) * 100)}%).
              </p>
              <button
                type="button"
                className="vt-btn dark-btn"
                onClick={() => setQuizRunKey((k) => k + 1)}
              >
                <RotateCcw size={16} /> Làm bộ câu hỏi mới
              </button>
            </div>
          ) : currentQuestion ? (
            <div className="vt-quiz-card">
              <div className="vt-fc-top">
                <div className="vt-word-tags">
                  <span className={`vt-mini-lv is-${currentQuestion.difficulty_level}`}>
                    {currentQuestion.difficulty_level}
                  </span>
                  <span className={`vt-pos-tag is-${currentQuestion.pos}`}>{currentQuestion.pos_vi}</span>
                  <span className="vt-sub-tag">{currentQuestion.category_vi}</span>
                </div>
                <span>
                  Câu {quizIndex + 1}/{questions.length}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  <h2 lang="en" style={{ margin: 0, fontSize: 30 }}>
                    {currentQuestion.word}
                  </h2>
                  {currentQuestion.ipa && <span className="vt-word-ipa">{currentQuestion.ipa}</span>}
                </div>
                <button
                  type="button"
                  className="vt-speak-btn"
                  aria-label={`Nghe phát âm ${currentQuestion.word}`}
                  onClick={() => speakEnglish(currentQuestion.word)}
                >
                  <Volume2 size={18} />
                </button>
              </div>
              <div className="vt-quiz-options">
                {currentQuestion.options.map((opt) => {
                  const isChosen = selectedAnswer === opt;
                  const isCorrect = opt === currentQuestion.correct_answer;
                  const cls = selectedAnswer
                    ? isCorrect
                      ? "is-correct"
                      : isChosen
                        ? "is-wrong"
                        : ""
                    : "";
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={selectedAnswer !== null}
                      className={`vt-quiz-opt ${cls}`}
                      onClick={() => {
                        setSelectedAnswer(opt);
                        const stubItem = {
                          id: currentQuestion.id,
                          word: currentQuestion.word,
                        } as ClassifiedVocabItem;
                        if (opt === currentQuestion.correct_answer) {
                          setQuizScore((s) => s + 1);
                          void recordReview(stubItem, "mastered");
                        } else {
                          void recordReview(stubItem, "again");
                        }
                      }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {selectedAnswer && (
                <>
                  {currentQuestion.example_sentence && (
                    <blockquote className="vt-word-example" lang="en">
                      {currentQuestion.example_sentence}
                    </blockquote>
                  )}
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="vt-btn dark-btn"
                      onClick={() => {
                        setSelectedAnswer(null);
                        setQuizIndex((i) => i + 1);
                      }}
                    >
                      {quizIndex + 1 >= questions.length ? "Xem kết quả" : "Câu tiếp theo"}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 4: OPEN ENGLISH WORDNET SEARCH */}
      {tab === "dictionary" && (
        <div role="tabpanel">
          <Dictionary open={open} />
        </div>
      )}

      {/* Open-license attribution notice */}
      {tab !== "dictionary" && (
        <footer className="vt-vhub-attribution">
          <strong>Nguồn dữ liệu mở (CC BY-SA 4.0 / CC BY 4.0):</strong> Nghĩa tiếng Việt, IPA &amp; ví dụ từ{" "}
          <a href="https://github.com/skypediacode/english-vietnamese-dictionary" target="_blank" rel="noreferrer">
            Skypedia / MinhQND English–Vietnamese Dictionary
          </a>{" "}
          (CC BY-SA 4.0); phân bậc CEFR từ{" "}
          <a href="https://github.com/openlanguageprofiles/olp-en-cefrj" target="_blank" rel="noreferrer">
            CEFR-J &amp; Octanove Profiles
          </a>{" "}
          (Tono Lab / CC BY-SA 4.0); các bộ NGSL/NAWL/TSL/BSL từ{" "}
          <a href="https://www.newgeneralservicelist.com" target="_blank" rel="noreferrer">
            NGSL Project
          </a>{" "}
          (CC BY-SA 4.0); định nghĩa Anh–Anh từ{" "}
          <a href="https://github.com/globalwordnet/english-wordnet/releases/tag/2026-edition" target="_blank" rel="noreferrer">
            Open English WordNet 2026
          </a>{" "}
          (CC BY 4.0).
        </footer>
      )}
    </section>
  );
}
