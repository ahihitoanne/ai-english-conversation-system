import {
  AudioLines, Award, LogOut, Menu, Search, X, Home, Library, History, ChartColumn,
  BookOpen, ShieldCheck, UserRound, UserPlus, LogIn, type LucideIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { PracticeSettings } from "./PracticeSettings";
import type { Workspace } from "./useWorkspace";
import type { UserProfile } from "@/types/chat";

export type ActiveView = "home" | "lesson" | "dictionary" | "toeic" | "profile" | "library" | "practice" | "report" | "history" | "admin";

interface Props {
  settings: Workspace;
  view: ActiveView;
  navigate: (view: ActiveView) => void;
  user: UserProfile | null;
  auth: (mode: "login" | "register") => void;
  logout: () => void;
  hasReport: boolean;
  search: (query: string) => void;
}

export function Navigation({ settings, view, navigate, user, auth, logout, hasReport, search }: Props) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const close = () => drawer.current?.close();
  const go = (target: ActiveView) => {
    close();
    navigate(target);
  };
  const signIn = (mode: "login" | "register") => {
    close();
    auth(mode);
  };
  const link = (target: ActiveView, title: string, Icon: LucideIcon) => (
    <button aria-current={(view === target || (view === "lesson" && target === "library")) ? "page" : undefined} onClick={() => go(target)}>
      <Icon size={20} /> {title}
    </button>
  );
  return (
    <header className="vt-header">
      <div className="vt-bar">
        <button
          className="vt-icon"
          aria-label="Mở menu"
          aria-haspopup="dialog"
          aria-controls="vt-drawer"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu size={26} />
        </button>
        <button className="vt-brand" onClick={() => go("home")}>
          <AudioLines size={34} />
          <span>
            Vocab<strong>Talk</strong>
          </span>
        </button>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            search(query.trim());
            go("library");
            setQuery("");
          }}
        >
          <Search size={18} />
          <input
            type="search"
            aria-label="Tìm tình huống"
            placeholder="Tìm tình huống…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </form>
        {user ? (
          <>
            <button className="vt-icon vt-profile" aria-label="Hồ sơ" onClick={() => go("profile")}>
              <UserRound size={22} />
            </button>
            <button className="vt-btn" onClick={logout}>
              <LogOut size={17} /> Đăng xuất
            </button>
          </>
        ) : (
          <button className="vt-btn" onClick={() => signIn("login")}><LogIn size={17} /> Đăng nhập</button>
        )}
      </div>
      <nav className="vt-route-bar" aria-label="Khu vực học tập">
        {link("home", "Hôm nay", Home)}
        {link("library", "Thư viện", Library)}
        {link("dictionary", "Từ vựng", BookOpen)}
        {link("toeic", "TOEIC", Award)}
        {link("practice", "Luyện nói", AudioLines)}
        {link("history", "Lịch sử", History)}
        {hasReport && link("report", "Báo cáo", ChartColumn)}
        {user && link("profile", "Hồ sơ", UserRound)}
        {settings.isAdmin && link("admin", "Quản trị", ShieldCheck)}
      </nav>
      <dialog
        ref={drawer}
        id="vt-drawer"
        aria-label="Menu VocabTalk"
        onClick={(event) => {
          if (event.target === event.currentTarget && event.clientX >= event.currentTarget.getBoundingClientRect().right) close();
        }}
      >
        <div className="vt-drawer-top">
          <AudioLines size={24} /> VocabTalk
          <button className="vt-icon" aria-label="Đóng menu" onClick={close}><X /></button>
        </div>
        <nav aria-label="Điều hướng chính">
          {link("home", "Trang chủ", Home)}
          {link("library", "Thư viện", Library)}
          {link("practice", "Phòng luyện", AudioLines)}
          {hasReport && link("report", "Báo cáo", ChartColumn)}
          {link("dictionary", "Từ vựng & Từ điển", BookOpen)}
          {link("toeic", "Ôn thi TOEIC", Award)}
          {link("history", "Lịch sử học", History)}
          {link("profile", "Hồ sơ cá nhân", UserRound)}
          {user && (user.is_admin || user.role === "admin") && link("admin", "Quản trị", ShieldCheck)}
        </nav>
        <PracticeSettings workspace={settings} />
        <div className="vt-account">
          {user ? (
            <button onClick={() => { close(); logout(); }}><LogOut size={20} /> Đăng xuất</button>
          ) : (
            <>
              <button onClick={() => signIn("register")}><UserPlus size={20} /> Đăng ký</button>
              <button onClick={() => signIn("login")}><LogIn size={20} /> Đăng nhập</button>
            </>
          )}
        </div>
      </dialog>
    </header>
  );
}
