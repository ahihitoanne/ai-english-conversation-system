"use client";
import { SupportEditor } from "../library/LessonSupport";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  addScenarioVocabulary,
  createAdminScenario,
  createAdminTopic,
  deleteAdminTopic,
  deleteScenarioVocabulary,
  fetchAdminScenarios,
  fetchTopics,
  restoreAdminScenario,
  softDeleteAdminScenario,
  updateAdminScenario,
  updateAdminTopic,
  updateScenarioVocabulary,
} from "@/lib/api";
import type { CefrLevel, Scenario, TopicItem, UserProfile, VocabularyItem } from "@/types/chat";
import { toast } from "../workspace/ToastProvider";

interface AdminPortalViewProps {
  currentUser: UserProfile | null;
  onRequireAdminLogin: () => void;
  onCatalogMutated: () => void;
}

const LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1"];

export function AdminPortalView({
  currentUser,
  onRequireAdminLogin,
  onCatalogMutated,
}: AdminPortalViewProps) {
  const isAdmin = Boolean(currentUser && (currentUser.is_admin || currentUser.role === "admin"));
  const [adminTab, setAdminTab] = useState<"scenarios" | "topics" | "vocab">("scenarios");

  // Shared Admin state
  const [adminScenarios, setAdminScenarios] = useState<Scenario[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "hidden">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Scenario form modal
  const scenarioDialogRef = useRef<HTMLDialogElement | null>(null);
  const [editingScenario, setEditingScenario] = useState<Scenario | null>(null);
  const [scTitle, setScTitle] = useState("");
  const [scCategory, setScCategory] = useState("Daily Life");
  const [scDifficulty, setScDifficulty] = useState<CefrLevel>("B1");
  const [scUserRole, setScUserRole] = useState("");
  const [scAiRole, setScAiRole] = useState("");
  const [scContext, setScContext] = useState("");
  const [scInitialMsg, setScInitialMsg] = useState("");
  const [scGoalsText, setScGoalsText] = useState("");
  const [scSystemPrompt, setScSystemPrompt] = useState("");
  const [savingScenario, setSavingScenario] = useState(false);

  // Topic form state
  const [editingTopic, setEditingTopic] = useState<TopicItem | null>(null);
  const [topicName, setTopicName] = useState("");
  const [topicDesc, setTopicDesc] = useState("");
  const [savingTopic, setSavingTopic] = useState(false);

  // Vocabulary management state
  const [vocabScenarioId, setVocabScenarioId] = useState<number | null>(null);
  const [editingVocab, setEditingVocab] = useState<VocabularyItem | null>(null);
  const [vWord, setVWord] = useState("");
  const [vIpa, setVIpa] = useState("");
  const [vMeaning, setVMeaning] = useState("");
  const [vExample, setVExample] = useState("");
  const [savingVocab, setSavingVocab] = useState(false);

  // Confirmation dialog
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [order, setOrder] = useState("level");
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(adminScenarios.length / 10));
  const current = Math.min(page, pages);
  const sorted = [...adminScenarios].sort((a,b) => order === "title" ? a.title.localeCompare(b.title)
    : order === "latest" ? b.id-a.id : (a.difficulty_level ?? "").localeCompare(b.difficulty_level ?? "") || a.id-b.id);
  useEffect(() => { setPage(1); },[searchQuery,statusFilter,order]);
  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setBannerError(null);
    try {
      const [scList, topicList] = await Promise.all([
        fetchAdminScenarios({
          statusFilter,
          search: searchQuery.trim() || undefined,
        }),
        fetchTopics(),
      ]);
      setAdminScenarios(scList);
      setTopics(topicList);
      setVocabScenarioId((prev) =>
        prev !== null && scList.some((s) => s.id === prev) ? prev : scList[0]?.id ?? null
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, statusFilter, searchQuery]);

  useEffect(() => {
    if (isAdmin) {
      loadAdminData();
    }
  }, [isAdmin, loadAdminData]);

  const openConfirm = (cfg: {
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  }) => {
    setConfirmAction(cfg);
    const dlg = confirmDialogRef.current;
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
  };

  const closeConfirm = () => {
    const dlg = confirmDialogRef.current;
    if (dlg && dlg.open) {
      dlg.close();
    }
    setConfirmAction(null);
  };

  const openCreateScenarioModal = () => {
    setEditingScenario(null);
    setScTitle("");
    setScCategory(topics[0]?.name || "Daily Life");
    setScDifficulty("B1");
    setScUserRole("");
    setScAiRole("");
    setScContext("");
    setScInitialMsg("");
    setScGoalsText("");
    setScSystemPrompt("");
    scenarioDialogRef.current?.showModal();
  };

  const openEditScenarioModal = (sc: Scenario) => {
    setEditingScenario(sc);
    setScTitle(sc.title);
    setScCategory(sc.category);
    setScDifficulty((sc.difficulty_level as CefrLevel) || "B1");
    setScUserRole(sc.user_role);
    setScAiRole(sc.ai_role);
    setScContext(sc.context_description);
    setScInitialMsg(sc.initial_ai_message);
    setScGoalsText((sc.goals || []).join("\n"));
    setScSystemPrompt(sc.system_prompt || "");
    scenarioDialogRef.current?.showModal();
  };

  const closeScenarioModal = () => {
    if (scenarioDialogRef.current?.open) {
      scenarioDialogRef.current.close();
    }
    setEditingScenario(null);
  };

  const handleSaveScenario = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);

    const goals = scGoalsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    setSavingScenario(true);
    try {
      if (editingScenario) {
        await updateAdminScenario(editingScenario.id, {
          title: scTitle.trim(),
          category: scCategory.trim(),
          difficulty_level: scDifficulty,
          user_role: scUserRole.trim(),
          ai_role: scAiRole.trim(),
          context_description: scContext.trim(),
          initial_ai_message: scInitialMsg.trim(),
          goals,
          system_prompt: scSystemPrompt.trim() || null,
        });
        setBannerSuccess(`Đã cập nhật kịch bản "${scTitle.trim()}" thành công!`);
        toast.success("Đã cập nhật kịch bản", scTitle.trim());
      } else {
        await createAdminScenario({
          title: scTitle.trim(),
          category: scCategory.trim(),
          difficulty_level: scDifficulty,
          user_role: scUserRole.trim(),
          ai_role: scAiRole.trim(),
          context_description: scContext.trim(),
          initial_ai_message: scInitialMsg.trim(),
          goals,
          system_prompt: scSystemPrompt.trim() || null,
        });
        setBannerSuccess(`Đã thêm kịch bản mới "${scTitle.trim()}" thành công!`);
        toast.success("Đã thêm kịch bản mới", scTitle.trim());
      }
      closeScenarioModal();
      await loadAdminData();
      onCatalogMutated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBannerError(msg);
      toast.error("Lưu kịch bản thất bại", msg);
    } finally {
      setSavingScenario(false);
    }
  };

  const handleSoftDeleteScenario = (sc: Scenario) => {
    openConfirm({
      title: `Ẩn kịch bản "${sc.title}"?`,
      description:
        "Kịch bản sẽ chuyển sang trạng thái 'Đã ẩn' (không hiển thị ở thư viện học viên), nhưng lịch sử các phiên đã học vẫn được bảo toàn nguyên vẹn.",
      confirmLabel: "Xác nhận Ẩn kịch bản",
      onConfirm: async () => {
        setBannerError(null);
        setBannerSuccess(null);
        try {
          await softDeleteAdminScenario(sc.id);
          setBannerSuccess(`Đã chuyển kịch bản "${sc.title}" sang trạng thái Đã ẩn.`);
          toast.info("Đã ẩn kịch bản", sc.title);
          await loadAdminData();
          onCatalogMutated();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setBannerError(msg);
          toast.error("Ẩn kịch bản thất bại", msg);
        }
      },
    });
  };

  const handleRestoreScenario = async (sc: Scenario) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await restoreAdminScenario(sc.id);
      setBannerSuccess(`Đã khôi phục hiển thị cho kịch bản "${sc.title}".`);
      toast.success("Đã khôi phục kịch bản", sc.title);
      await loadAdminData();
      onCatalogMutated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBannerError(msg);
      toast.error("Khôi phục kịch bản thất bại", msg);
    }
  };

  const handleSaveTopic = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);
    if (!topicName.trim()) {
      setBannerError("Tên chủ đề không được để trống.");
      return;
    }
    setSavingTopic(true);
    try {
      if (editingTopic) {
        await updateAdminTopic(editingTopic.id, {
          name: topicName.trim(),
          description: topicDesc.trim() || null,
        });
        setBannerSuccess(`Đã cập nhật chủ đề "${topicName.trim()}"!`);
        toast.success("Đã cập nhật chủ đề", topicName.trim());
      } else {
        await createAdminTopic({
          name: topicName.trim(),
          description: topicDesc.trim() || null,
        });
        setBannerSuccess(`Đã tạo chủ đề "${topicName.trim()}"!`);
        toast.success("Đã tạo chủ đề mới", topicName.trim());
      }
      setEditingTopic(null);
      setTopicName("");
      setTopicDesc("");
      await loadAdminData();
      onCatalogMutated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBannerError(msg);
      toast.error("Lưu chủ đề thất bại", msg);
    } finally {
      setSavingTopic(false);
    }
  };

  const handleDeleteTopic = (topic: TopicItem) => {
    openConfirm({
      title: `Xóa chủ đề "${topic.name}"?`,
      description:
        topic.scenario_count > 0
          ? `Chủ đề này hiện có ${topic.scenario_count} kịch bản liên kết (kể cả đã ẩn). Hãy chuyển các bài sang chủ đề khác trước khi xóa.`
          : "Chủ đề này chưa chứa kịch bản nào và sẽ được xóa khỏi hệ thống.",
      confirmLabel: "Thực hiện xóa chủ đề",
      onConfirm: async () => {
        setBannerError(null);
        setBannerSuccess(null);
        try {
          await deleteAdminTopic(topic.id);
          setBannerSuccess(`Đã xóa chủ đề "${topic.name}".`);
          toast.success("Đã xóa chủ đề", topic.name);
          await loadAdminData();
          onCatalogMutated();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setBannerError(msg);
          toast.error("Không thể xóa chủ đề", msg);
        }
      },
    });
  };

  const selectedVocabScenario =
    adminScenarios.find((s) => s.id === vocabScenarioId) ?? adminScenarios[0] ?? null;

  const handleSaveVocab = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedVocabScenario) return;
    setBannerError(null);
    setBannerSuccess(null);

    if (!vWord.trim() || !vMeaning.trim()) {
      setBannerError("Từ vựng tiếng Anh và nghĩa tiếng Việt là bắt buộc.");
      return;
    }

    setSavingVocab(true);
    try {
      if (editingVocab && editingVocab.id) {
        await updateScenarioVocabulary(selectedVocabScenario.id, editingVocab.id, {
          word: vWord.trim(),
          ipa: vIpa.trim() || null,
          meaning_vi: vMeaning.trim(),
          example_sentence: vExample.trim() || null,
        });
        setBannerSuccess(`Đã cập nhật từ vựng "${vWord.trim()}".`);
        toast.success("Đã cập nhật từ vựng", vWord.trim());
      } else {
        await addScenarioVocabulary(selectedVocabScenario.id, {
          word: vWord.trim(),
          ipa: vIpa.trim() || null,
          meaning_vi: vMeaning.trim(),
          example_sentence: vExample.trim() || null,
        });
        setBannerSuccess(`Đã thêm từ vựng "${vWord.trim()}" vào kịch bản "${selectedVocabScenario.title}".`);
        toast.success("Đã thêm từ vựng mới", `${vWord.trim()} → ${selectedVocabScenario.title}`);
      }
      setEditingVocab(null);
      setVWord("");
      setVIpa("");
      setVMeaning("");
      setVExample("");
      await loadAdminData();
      onCatalogMutated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBannerError(msg);
      toast.error("Lưu từ vựng thất bại", msg);
    } finally {
      setSavingVocab(false);
    }
  };

  const handleDeleteVocab = (vocab: VocabularyItem) => {
    if (!selectedVocabScenario || !vocab.id) return;
    const targetVocabId = vocab.id;
    openConfirm({
      title: `Xóa hẳn từ vựng "${vocab.word}"?`,
      description:
        "Từ này sẽ được xóa khỏi bài học sau khi xác nhận.",
      confirmLabel: "Xóa từ vựng",
      onConfirm: async () => {
        setBannerError(null);
        setBannerSuccess(null);
        try {
          await deleteScenarioVocabulary(selectedVocabScenario.id, targetVocabId);
          setBannerSuccess(`Đã xóa từ vựng "${vocab.word}".`);
          toast.success("Đã xóa từ vựng", vocab.word);
          await loadAdminData();
          onCatalogMutated();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setBannerError(msg);
          toast.error("Xóa từ vựng thất bại", msg);
        }
      },
    });
  };

  if (!isAdmin) {
    return (
      <section className="surface-card p-6 sm:p-8 text-center space-y-4">
        <span
          className="inline-block rounded-md px-3 py-1 text-xs font-bold"
          style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
        >
          YÊU CẦU QUYỀN QUẢN TRỊ VIÊN (RBAC 403)
        </span>
        <h2 className="text-xl font-bold">Cổng Quản trị Nội dung VocabTalk (Admin Portal)</h2>
        <p className="text-sm max-w-xl mx-auto" style={{ color: "var(--text-muted)" }}>
          Chỉ tài khoản có vai trò <strong>Quản trị viên (Admin)</strong> mới được phép thêm, sửa, ẩn/khôi phục kịch bản, chủ đề và ngân hàng từ vựng.
        </p>
        <button
          type="button"
          onClick={onRequireAdminLogin}
          className="tap-target rounded-md px-5 py-2.5 text-sm font-semibold"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
        >
          Đăng nhập bằng tài khoản Quản trị viên
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section className="surface-card p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Quản trị nội dung</h2>
            <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
              Quản lý kịch bản (xóa mềm bảo toàn lịch sử), chủ đề và bộ từ vựng theo tình huống.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Phân khu quản trị nội dung"
            className="flex flex-wrap border-b"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              role="tab"
              id="admin-tab-scenarios"
              aria-selected={adminTab === "scenarios"}
              onClick={() => setAdminTab("scenarios")}
              className="tab-btn tap-target px-4 py-2 text-sm font-semibold"
            >
              Kịch bản ({adminScenarios.length})
            </button>
            <button
              type="button"
              role="tab"
              id="admin-tab-topics"
              aria-selected={adminTab === "topics"}
              onClick={() => setAdminTab("topics")}
              className="tab-btn tap-target px-4 py-2 text-sm font-semibold"
            >
              Chủ đề ({topics.length})
            </button>
            <button
              type="button"
              role="tab"
              id="admin-tab-vocab"
              aria-selected={adminTab === "vocab"}
              onClick={() => setAdminTab("vocab")}
              className="tab-btn tap-target px-4 py-2 text-sm font-semibold"
            >
              Từ vựng & hội thoại mẫu
            </button>
          </div>
        </div>

        {bannerError && (
          <div
            role="alert"
            className="rounded-md p-3.5 text-sm font-medium"
            style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
          >
            {bannerError}
          </div>
        )}
        {bannerSuccess && (
          <div
            role="status"
            className="rounded-md p-3.5 text-sm font-medium"
            style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
          >
            {bannerSuccess}
          </div>
        )}

        {/* TAB 1: SCENARIOS (MH07) */}
        <div role="tabpanel" aria-labelledby="admin-tab-scenarios" hidden={adminTab !== "scenarios"}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  loadAdminData();
                }}
                className="flex flex-wrap items-end gap-3 flex-1"
              >
                <div className="space-y-1 min-w-[220px] flex-1">
                  <label htmlFor="admin-sc-search" className="block text-sm font-medium">
                    Tìm kiếm kịch bản
                  </label>
                  <input
                    id="admin-sc-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tên hoặc bối cảnh..."
                    className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="admin-sc-status" className="block text-sm font-medium">
                    Trạng thái hiển thị
                  </label>
                  <select
                    id="admin-sc-status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "hidden")}
                    className="tap-target rounded-md border px-3 py-2 text-sm surface-muted"
                  >
                    <option value="all">Tất cả trạng thái</option>
                    <option value="active">Đang hiển thị</option>
                    <option value="hidden">Đã ẩn (Xóa mềm)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="tap-target rounded-md border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: "var(--border)" }}
                >
                  Tìm
                </button>
              </form>

              <button
                type="button"
                onClick={openCreateScenarioModal}
                className="tap-target rounded-md px-4 py-2 text-sm font-semibold"
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
              >
                + Thêm kịch bản mới
              </button>
            </div>

            <div className="vt-pager">
              <select aria-label="Sắp xếp kịch bản" value={order} onChange={e => setOrder(e.target.value)}>
                <option value="level">Theo trình độ</option><option value="title">Theo tiêu đề</option><option value="latest">Mới nhất</option>
              </select>
              <button className="vt-btn" disabled={current===1} onClick={() => setPage(current-1)}>Trước</button>
              <span>{current}/{pages}</span>
              <button className="vt-btn" disabled={current===pages} onClick={() => setPage(current+1)}>Sau</button>
            </div>
            <div
              className="table-wrapper"
              tabIndex={0}
              role="region"
              aria-labelledby="admin-scenarios-caption"
            >
              <table className="text-sm">
                <caption id="admin-scenarios-caption" className="text-left font-semibold p-3">
                  Danh sách kịch bản trong hệ thống ({adminScenarios.length})
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="p-3 text-left">
                      ID &amp; Tiêu đề
                    </th>
                    <th scope="col" className="p-3 text-left">
                      Chủ đề / CEFR
                    </th>
                    <th scope="col" className="p-3 text-left">
                      Vai diễn &amp; Từ vựng
                    </th>
                    <th scope="col" className="p-3 text-left">
                      Trạng thái
                    </th>
                    <th scope="col" className="p-3 text-left">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.slice((current-1)*10,current*10).map((sc) => (
                    <tr key={sc.id}>
                      <th
                        scope="row"
                        className="p-3 text-left font-semibold border-t align-top"
                        style={{ borderColor: "var(--border)" }}
                      >
                        #{sc.id} — {sc.title}
                      </th>
                      <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                        <div>{sc.category}</div>
                        <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                          CEFR {sc.difficulty_level || "B1"}
                        </div>
                      </td>
                      <td className="p-3 border-t align-top text-xs" style={{ borderColor: "var(--border)" }}>
                        <div>
                          {sc.user_role} ↔ {sc.ai_role}
                        </div>
                        <div style={{ color: "var(--text-muted)" }}>
                          {sc.goals?.length ?? 0} mục tiêu · {sc.vocabulary_items?.length ?? 0} từ vựng
                        </div>
                      </td>
                      <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                        <span
                          className="rounded px-2.5 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor:
                              sc.is_active !== false ? "var(--ok-bg)" : "var(--danger-bg)",
                            color: sc.is_active !== false ? "var(--ok-text)" : "var(--danger-text)",
                          }}
                        >
                          {sc.is_active !== false ? "Hiển thị" : "Đã ẩn"}
                        </span>
                      </td>
                      <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditScenarioModal(sc)}
                            className="rounded-md border px-2.5 py-1 text-xs font-semibold"
                            style={{ borderColor: "var(--border)" }}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVocabScenarioId(sc.id);
                              setAdminTab("vocab");
                            }}
                            className="rounded-md border px-2.5 py-1 text-xs font-semibold"
                            style={{ borderColor: "var(--border)" }}
                          >
                            Từ vựng
                          </button>
                          {sc.is_active !== false ? (
                            <button
                              type="button"
                              onClick={() => handleSoftDeleteScenario(sc)}
                              className="rounded-md px-2.5 py-1 text-xs font-semibold"
                              style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
                            >
                              Ẩn
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRestoreScenario(sc)}
                              className="rounded-md px-2.5 py-1 text-xs font-semibold"
                              style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                            >
                              Khôi phục
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* TAB 2: TOPICS (MH08 - U013) */}
        <div role="tabpanel" aria-labelledby="admin-tab-topics" hidden={adminTab !== "topics"}>
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <form
              onSubmit={handleSaveTopic}
              aria-labelledby="topic-form-heading"
              className="lg:col-span-4 surface-muted p-4 space-y-3"
            >
              <h3 id="topic-form-heading" className="text-base font-bold">
                {editingTopic ? `Sửa chủ đề #${editingTopic.id}` : "Thêm Chủ đề mới"}
              </h3>

              <div className="space-y-1">
                <label htmlFor="topic-name" className="block text-sm font-medium">
                  Tên chủ đề <span aria-hidden="true">*</span>
                </label>
                <input
                  id="topic-name"
                  name="name"
                  type="text"
                  required
                  value={topicName}
                  onChange={(e) => setTopicName(e.target.value)}
                  placeholder="Ví dụ: Academic Campus"
                  className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-card"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="topic-desc" className="block text-sm font-medium">
                  Mô tả ngắn
                </label>
                <textarea
                  id="topic-desc"
                  name="description"
                  rows={3}
                  value={topicDesc}
                  onChange={(e) => setTopicDesc(e.target.value)}
                  placeholder="Mô tả nhóm tình huống giao tiếp..."
                  className="w-full rounded-md border p-2.5 text-sm surface-card"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={savingTopic}
                  className="tap-target rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                >
                  {savingTopic ? "Đang lưu..." : editingTopic ? "Cập nhật chủ đề" : "Tạo chủ đề"}
                </button>
                {editingTopic && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTopic(null);
                      setTopicName("");
                      setTopicDesc("");
                    }}
                    className="tap-target rounded-md border px-3 py-2 text-sm font-medium"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Hủy
                  </button>
                )}
              </div>
            </form>

            <div className="lg:col-span-8">
              <div
                className="table-wrapper"
                tabIndex={0}
                role="region"
                aria-labelledby="topics-table-caption"
              >
                <table className="text-sm">
                  <caption id="topics-table-caption" className="text-left font-semibold p-3">
                    Danh sách Chủ đề &amp; Số lượng kịch bản tham chiếu
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="p-3 text-left">
                        Tên chủ đề
                      </th>
                      <th scope="col" className="p-3 text-left">
                        Số kịch bản
                      </th>
                      <th scope="col" className="p-3 text-left">
                        Mô tả
                      </th>
                      <th scope="col" className="p-3 text-left">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {topics.map((t) => (
                      <tr key={t.id}>
                        <th
                          scope="row"
                          className="p-3 text-left font-semibold border-t align-top"
                          style={{ borderColor: "var(--border)" }}
                        >
                          {t.name}
                        </th>
                        <td className="p-3 border-t align-top text-xs" style={{ borderColor: "var(--border)" }}>
                          <div>
                            Tổng: <strong>{t.scenario_count}</strong> kịch bản
                          </div>
                          <div style={{ color: "var(--text-muted)" }}>
                            ({t.active_scenario_count} đang hiển thị)
                          </div>
                        </td>
                        <td className="p-3 border-t align-top text-xs" style={{ borderColor: "var(--border)" }}>
                          {t.description || "—"}
                        </td>
                        <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTopic(t);
                                setTopicName(t.name);
                                setTopicDesc(t.description || "");
                              }}
                              className="rounded-md border px-2.5 py-1 text-xs font-semibold"
                              style={{ borderColor: "var(--border)" }}
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTopic(t)}
                              className="rounded-md px-2.5 py-1 text-xs font-semibold"
                              style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
                            >
                              Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* TAB 3: VOCABULARY BANK (MH08 - U014 / PB27) */}
        <div role="tabpanel" aria-labelledby="admin-tab-vocab" hidden={adminTab !== "vocab"}>
          <div className="space-y-4">
            <div className="max-w-md space-y-1">
              <label htmlFor="admin-vocab-scenario" className="block text-sm font-medium">
                Chọn bài để quản lý từ vựng và mẫu câu
              </label>
              <select
                id="admin-vocab-scenario"
                value={selectedVocabScenario?.id ?? ""}
                onChange={(e) => {
                  setVocabScenarioId(Number(e.target.value));
                  setEditingVocab(null);
                  setVWord("");
                  setVIpa("");
                  setVMeaning("");
                  setVExample("");
                }}
                className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
              >
                {adminScenarios.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    #{sc.id} — {sc.title} ({sc.vocabulary_items?.length ?? 0} từ)
                  </option>
                ))}
              </select>
            </div>

            {adminTab === "vocab" && selectedVocabScenario && <SupportEditor key={selectedVocabScenario.id} scenario={selectedVocabScenario}/>}
            {selectedVocabScenario && (
              <div className="grid gap-6 lg:grid-cols-12 items-start">
                <form
                  onSubmit={handleSaveVocab}
                  aria-labelledby="vocab-form-heading"
                  className="lg:col-span-4 surface-muted p-4 space-y-3"
                >
                  <h3 id="vocab-form-heading" className="text-base font-bold">
                    {editingVocab ? `Sửa từ "${editingVocab.word}"` : "Thêm Từ vựng mới"}
                  </h3>

                  <div className="space-y-1">
                    <label htmlFor="v-word" className="block text-sm font-medium">
                      Từ / cụm từ tiếng Anh <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="v-word"
                      type="text"
                      required
                      value={vWord}
                      onChange={(e) => setVWord(e.target.value)}
                      placeholder="Ví dụ: iced latte"
                      className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-card"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="v-ipa" className="block text-sm font-medium">
                      Phiên âm IPA
                    </label>
                    <input
                      id="v-ipa"
                      type="text"
                      value={vIpa}
                      onChange={(e) => setVIpa(e.target.value)}
                      placeholder="Ví dụ: /aɪst ˈlɑːteɪ/"
                      className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-card"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="v-meaning" className="block text-sm font-medium">
                      Nghĩa tiếng Việt <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="v-meaning"
                      type="text"
                      required
                      value={vMeaning}
                      onChange={(e) => setVMeaning(e.target.value)}
                      placeholder="Ví dụ: cà phê latte đá"
                      className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-card"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="v-example" className="block text-sm font-medium">
                      Câu ví dụ ngữ cảnh
                    </label>
                    <textarea
                      id="v-example"
                      rows={2}
                      value={vExample}
                      onChange={(e) => setVExample(e.target.value)}
                      placeholder="I'd like a medium iced latte, please."
                      className="w-full rounded-md border p-2.5 text-sm surface-card"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={savingVocab}
                      className="tap-target rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60"
                      style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                    >
                      {savingVocab ? "Đang lưu..." : editingVocab ? "Lưu từ vựng" : "Thêm từ vựng"}
                    </button>
                    {editingVocab && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVocab(null);
                          setVWord("");
                          setVIpa("");
                          setVMeaning("");
                          setVExample("");
                        }}
                        className="tap-target rounded-md border px-3 py-2 text-sm font-medium"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </form>

                <div className="lg:col-span-8">
                  <div
                    className="table-wrapper"
                    tabIndex={0}
                    role="region"
                    aria-labelledby="vocab-table-caption"
                  >
                    <table className="text-sm">
                      <caption id="vocab-table-caption" className="text-left font-semibold p-3">
                        Từ vựng của kịch bản &ldquo;{selectedVocabScenario.title}&rdquo; (
                        {selectedVocabScenario.vocabulary_items?.length ?? 0})
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col" className="p-3 text-left">
                            Từ vựng &amp; IPA
                          </th>
                          <th scope="col" className="p-3 text-left">
                            Nghĩa tiếng Việt
                          </th>
                          <th scope="col" className="p-3 text-left">
                            Câu ví dụ
                          </th>
                          <th scope="col" className="p-3 text-left">
                            Thao tác
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedVocabScenario.vocabulary_items || []).map((item) => (
                          <tr key={item.id ?? item.word}>
                            <th
                              scope="row"
                              className="p-3 text-left font-semibold border-t align-top"
                              style={{ borderColor: "var(--border)" }}
                              lang="en"
                            >
                              <div>{item.word}</div>
                              {item.ipa && (
                                <div className="text-xs font-mono font-normal" style={{ color: "var(--text-muted)" }}>
                                  {item.ipa}
                                </div>
                              )}
                            </th>
                            <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                              {item.meaning_vi}
                            </td>
                            <td
                              className="p-3 border-t align-top text-xs italic"
                              style={{ borderColor: "var(--border)" }}
                              lang="en"
                            >
                              {item.example_sentence || "—"}
                            </td>
                            <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingVocab(item);
                                    setVWord(item.word);
                                    setVIpa(item.ipa || "");
                                    setVMeaning(item.meaning_vi);
                                    setVExample(item.example_sentence || "");
                                  }}
                                  className="rounded-md border px-2.5 py-1 text-xs font-semibold"
                                  style={{ borderColor: "var(--border)" }}
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVocab(item)}
                                  className="rounded-md px-2.5 py-1 text-xs font-semibold"
                                  style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
                                >
                                  Xóa
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Scenario Create / Edit Native Modal */}
      <dialog ref={scenarioDialogRef} aria-labelledby="sc-modal-title">
        <form onSubmit={handleSaveScenario} className="p-5 sm:p-6 space-y-4 max-h-[85vh] overflow-y-auto">
          <div className="flex items-center justify-between gap-2 border-b pb-3" style={{ borderColor: "var(--border)" }}>
            <h1 id="sc-modal-title" className="text-lg font-bold">
              {editingScenario ? `Chỉnh sửa Kịch bản #${editingScenario.id}` : "Thêm Kịch bản mới"}
            </h1>
            <button
              type="button"
              onClick={closeScenarioModal}
              className="rounded-md border px-3 py-1.5 text-sm font-medium"
              style={{ borderColor: "var(--border)" }}
            >
              Đóng
            </button>
          </div>

          <div className="space-y-1">
            <label htmlFor="sc-title" className="block text-sm font-medium">
              Tên kịch bản <span aria-hidden="true">*</span>
            </label>
            <input
              id="sc-title"
              type="text"
              required
              autoFocus
              value={scTitle}
              onChange={(e) => setScTitle(e.target.value)}
              className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="sc-cat" className="block text-sm font-medium">
                Chủ đề
              </label>
              <select
                id="sc-cat"
                value={scCategory}
                onChange={(e) => setScCategory(e.target.value)}
                className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
              >
                {topics.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
                {!topics.some((t) => t.name === scCategory) && (
                  <option value={scCategory}>{scCategory}</option>
                )}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="sc-diff" className="block text-sm font-medium">
                Độ khó CEFR
              </label>
              <select
                id="sc-diff"
                value={scDifficulty}
                onChange={(e) => setScDifficulty(e.target.value as CefrLevel)}
                className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
              >
                {LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="sc-user-role" className="block text-sm font-medium">
                Vai người học <span aria-hidden="true">*</span>
              </label>
              <input
                id="sc-user-role"
                type="text"
                required
                value={scUserRole}
                onChange={(e) => setScUserRole(e.target.value)}
                placeholder="Customer"
                className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="sc-ai-role" className="block text-sm font-medium">
                Vai Trợ lý AI <span aria-hidden="true">*</span>
              </label>
              <input
                id="sc-ai-role"
                type="text"
                required
                value={scAiRole}
                onChange={(e) => setScAiRole(e.target.value)}
                placeholder="Barista"
                className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="sc-context" className="block text-sm font-medium">
              Mô tả bối cảnh <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="sc-context"
              rows={2}
              required
              value={scContext}
              onChange={(e) => setScContext(e.target.value)}
              className="w-full rounded-md border p-2.5 text-sm surface-muted"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="sc-init-msg" className="block text-sm font-medium">
              Câu mở đầu của AI <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="sc-init-msg"
              rows={2}
              required
              value={scInitialMsg}
              onChange={(e) => setScInitialMsg(e.target.value)}
              className="w-full rounded-md border p-2.5 text-sm surface-muted"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="sc-goals" className="block text-sm font-medium">
              Danh sách mục tiêu giao tiếp (mỗi dòng 1 mục tiêu)
            </label>
            <textarea
              id="sc-goals"
              rows={3}
              value={scGoalsText}
              onChange={(e) => setScGoalsText(e.target.value)}
              placeholder={"Greet the barista and order a drink\nAsk for the price"}
              className="w-full rounded-md border p-2.5 text-sm surface-muted"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="sc-sys" className="block text-sm font-medium">
              Hướng dẫn AI bổ sung (System Prompt tùy chọn)
            </label>
            <textarea
              id="sc-sys"
              rows={2}
              value={scSystemPrompt}
              onChange={(e) => setScSystemPrompt(e.target.value)}
              className="w-full rounded-md border p-2.5 text-sm surface-muted"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeScenarioModal}
              className="tap-target rounded-md border px-4 py-2 text-sm font-medium"
              style={{ borderColor: "var(--border)" }}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingScenario}
              className="tap-target rounded-md px-5 py-2 text-sm font-semibold disabled:opacity-60"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
            >
              {savingScenario ? "Đang lưu..." : "Lưu kịch bản"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Destructive / Soft-delete Confirmation Modal */}
      <dialog ref={confirmDialogRef} aria-labelledby="confirm-modal-title">
        <div className="p-5 sm:p-6 space-y-4">
          <h1 id="confirm-modal-title" className="text-lg font-bold">
            {confirmAction?.title}
          </h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {confirmAction?.description}
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={closeConfirm}
              className="tap-target rounded-md border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--border)" }}
            >
              Giữ lại / Hủy
            </button>
            <button
              type="button"
              onClick={async () => {
                const fn = confirmAction?.onConfirm;
                closeConfirm();
                if (fn) {
                  await fn();
                }
              }}
              className="tap-target rounded-md px-4 py-2 text-sm font-semibold"
              style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
            >
              {confirmAction?.confirmLabel || "Xác nhận"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
