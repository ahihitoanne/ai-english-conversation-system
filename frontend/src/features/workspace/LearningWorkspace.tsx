"use client";

import { PracticeRoom } from "../practice/PracticeRoom";
import { useWorkspace } from "./useWorkspace";
import { AdminPortalView } from "@/features/admin/AdminPortalView";
import { AuthModal } from "@/features/auth/AuthModal";
import { HistoryAndProfileView } from "@/features/learning/HistoryAndProfileView";
import { ScenarioLibraryView } from "@/features/library/ScenarioLibraryView";
import { SessionReportView } from "@/features/learning/SessionReportView";

import { Navigation } from "./Navigation";
import { HomePage } from "../home/HomePage";
import "./theme.css";

export function LearningWorkspace() {
  const workspace = useWorkspace();
  const {
    activeView,
    setActiveView,
    currentUser,
    setCurrentUser,
    authModalOpen,
    setAuthModalOpen,
    authModalMode,
    setAuthModalMode,
    health,
    healthError,
    scenarios,
    topics,
    libraryFilters,
    setLibraryFilters,
    selectedScenarioId,
    setSelectedScenarioId,
    scenariosLoading,
    scenariosError,
    manualFallbackMode,
    isSubmitting,
    latestSummary,
    setLatestSummary,
    loadBackendData,
    activeScenario,
    handleLogout,
    handleStartPracticeFromLibrary,
    isAdmin,
    navigate,
  } = workspace;

  return (
    <div className="vt-app">
      <Navigation
        settings={workspace}
        view={activeView}
        navigate={navigate}
        user={currentUser}
        auth={(mode) => {
          setAuthModalMode(mode);
          setAuthModalOpen(true);
        }}
        logout={handleLogout}
        hasReport={!!latestSummary}
        search={(search) => setLibraryFilters({ category: "", difficulty: "", search })}
      />
      {activeView === "home" && (
        <HomePage
          scenarios={scenarios}
          error={scenariosError}
          loading={scenariosLoading}
          retry={() => loadBackendData()}
          navigate={navigate}
          live={!manualFallbackMode && !isSubmitting}
          byLevel={(difficulty) => {
            setLibraryFilters({ category: "", difficulty, search: "" });
            navigate("library");
          }}
          start={handleStartPracticeFromLibrary}
        />
      )}
      <div className={activeView === "home" ? "" : "vt-content space-y-6"}>
        {/* VIEW 1: SCENARIO LIBRARY & VOCAB WARM-UP (MH02 & MH03) */}
        {activeView === "library" && (
          <ScenarioLibraryView
            key={JSON.stringify(libraryFilters)}
            scenarios={scenarios}
            topics={topics}
            selectedScenarioId={selectedScenarioId}
            isLoading={scenariosLoading}
            loadError={scenariosError}
            filters={libraryFilters}
            onApplyFilters={setLibraryFilters}
            onSelectScenario={setSelectedScenarioId}
            onStartPractice={handleStartPracticeFromLibrary}
            handsFreeAvailable={!manualFallbackMode && !isSubmitting}
          />
        )}

        {/* VIEW 2: VOICE PRACTICE ROOM (MH04) */}
        {activeView === "practice" && <PracticeRoom workspace={workspace} />}

        {/* VIEW 3: SESSION SUMMARY REPORT (MH05 - PB24) */}
        {activeView === "report" && latestSummary && (
          <SessionReportView
            summary={latestSummary}
            streakCount={currentUser?.streak_count}
            onRetryScenario={() => {
              const target =
                scenarios.find((s) => s.id === latestSummary.scenario_id) ?? activeScenario;
              if (target) {
                handleStartPracticeFromLibrary(target);
              } else {
                setActiveView("library");
              }
            }}
            onBackToLibrary={() => setActiveView("library")}
            onViewHistory={() => setActiveView("history")}
          />
        )}

        {/* VIEW 4: LEARNING HISTORY & PROFILE (MH06 - PB25) */}
        {activeView === "history" && (
          <HistoryAndProfileView
            currentUser={currentUser}
            onRequireLogin={() => {
              setAuthModalMode("login");
              setAuthModalOpen(true);
            }}
            onUserUpdated={setCurrentUser}
            onOpenReport={(summary) => {
              setLatestSummary(summary);
              setActiveView("report");
            }}
          />
        )}

        {/* VIEW 5: ADMIN CONTENT MANAGEMENT PORTAL (MH07 & MH08 - PB26 & PB27) */}
        {activeView === "admin" && (
          <AdminPortalView
            currentUser={currentUser}
            onRequireAdminLogin={() => {
              setAuthModalMode("login");
              setAuthModalOpen(true);
            }}
            onCatalogMutated={() => loadBackendData()}
          />
        )}
      </div>
      <footer className="vt-footer">
        <div>
          <strong>VocabTalk</strong>
          <button onClick={() => navigate("home")}>Trang chủ</button>
          <button onClick={() => navigate("library")}>Thư viện</button>
          <button onClick={() => navigate("history")}>Lịch sử và hồ sơ</button>
          <button onClick={() => navigate("admin")}>
            {isAdmin ? "Quản trị nội dung" : "Cổng quản trị"}
          </button>
        </div>
        <div>
          <small>© 2026 VocabTalk</small>
          <small>
            {health
              ? "Hệ thống đang hoạt động"
              : healthError
                ? "Chưa kết nối máy chủ"
                : "Đang kết nối…"}
          </small>
        </div>
      </footer>
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
        }}
      />
    </div>
  );
}
