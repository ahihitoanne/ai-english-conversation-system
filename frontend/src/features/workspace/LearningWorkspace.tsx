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
import { VocabularyBank } from "../library/VocabularyBank";
import { ToeicHubView } from "../toeic/ToeicHubView";
import { ToastHost } from "./ToastProvider";
import { ConfirmDialogHost } from "./ConfirmDialog";
import "./theme.css";
import "./routes.css";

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
    setLibraryFilters,
    scenariosLoading,
    scenariosError,
    manualFallbackMode,
    isSubmitting,
    latestSummary,
    setLatestSummary,
    loadBackendData,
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
        search={(search) => {workspace.setLibraryPage(1); setLibraryFilters({ category: "", difficulty: "", search });}}
      />
      {activeView === "home" && (
        <HomePage key={currentUser?.id ?? "guest"} workspace={workspace}
          scenarios={scenarios}
          error={scenariosError}
          loading={scenariosLoading}
          retry={() => loadBackendData()}
          navigate={navigate}
          live={!manualFallbackMode && !isSubmitting}
          byLevel={(difficulty) => {
            workspace.setLibraryPage(1);
            setLibraryFilters({ category: "", difficulty, search: "" });
            navigate("library");
          }}
          start={handleStartPracticeFromLibrary}
        />
      )}
      <div className={activeView === "home" ? "" : "vt-content space-y-6"}>
        {/* VIEW 1: SCENARIO LIBRARY & VOCAB WARM-UP (MH02 & MH03) */}
        {(activeView === "library" || activeView === "lesson") &&
          <ScenarioLibraryView key={currentUser?.id ?? "guest"} workspace={workspace}/>}
        {activeView === "dictionary" && <main className="vt-library">
          <VocabularyBank open={id => setActiveView("lesson", id)} userId={currentUser?.id} />
        </main>}
        {activeView === "toeic" && <main className="vt-library">
          <ToeicHubView
            userId={currentUser?.id}
            onStartScenario={(sc, live) => handleStartPracticeFromLibrary(sc, live)}
            onOpenLesson={(id) => setActiveView("lesson", id)}
          />
        </main>}
        {activeView === "report" && !latestSummary && <div className="vt-brief">
          <h2>Chưa mở báo cáo</h2>
          <button className="vt-btn" onClick={() => navigate("history")}>Chọn phiên trong lịch sử</button>
        </div>}

        {/* VIEW 2: VOICE PRACTICE ROOM (MH04) */}
        {activeView === "practice" && <PracticeRoom workspace={workspace} />}

        {/* VIEW 3: SESSION SUMMARY REPORT (MH05 - PB24) */}
        {activeView === "report" && latestSummary && (
          <SessionReportView
            summary={latestSummary}
            lesson={scenarios.find(s => s.id === latestSummary.scenario_id)}
            streakCount={currentUser?.streak_count}
            onRetryScenario={() => {
              const target =
                scenarios.find((s) => s.id === latestSummary.scenario_id);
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
        {(activeView === "history" || activeView === "profile") && (
          <HistoryAndProfileView subTab={activeView} setSubTab={navigate}
            currentUser={currentUser}
            onRequireLogin={() => {
              setAuthModalMode("login");
              setAuthModalOpen(true);
            }}
            onUserUpdated={setCurrentUser}
            onOpenReport={(summary) => {
              setLatestSummary(summary);
              setActiveView("report", summary.session_id);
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
          {isAdmin && <button onClick={() => navigate("admin")}>Quản trị nội dung</button>}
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
      <ToastHost />
      <ConfirmDialogHost />
    </div>
  );
}
