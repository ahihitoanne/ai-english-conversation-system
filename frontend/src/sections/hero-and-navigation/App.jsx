"use client";
import React, { useState, useEffect, useRef } from "react";
const BASE = "https://pocketbase.io";
const Icon = ({ name }) => <i aria-hidden="true" className={"icon " + name} />;
const destination = (url, language) =>
  BASE + (language === "Go" ? url.replace("/docs/js-", "/docs/go-") : url);
function Highlight({ text, query }) {
  if (!query) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp("(\\S*" + escaped + "\\S*)", "ig"));
  return parts.map((p, i) =>
    p.toLowerCase().includes(query.toLowerCase()) ? <mark key={i}>{p}</mark> : p,
  );
}
function Search() {
  const [query, setQuery] = useState(""),
    [language, setLanguage] = useState("Go"),
    [index, setIndex] = useState({}),
    [limit, setLimit] = useState(15);
  const input = useRef(null),
    dropdown = useRef(null);
  useEffect(() => {
    fetch("/pocketbase/search-index.json")
      .then((r) => r.json())
      .then(setIndex);
  }, []);
  useEffect(() => {
    setLimit(15);
    if (dropdown.current) dropdown.current.scrollTop = 0;
  }, [query, language]);
  const q = query.trim().toLowerCase();
  let languageIndex = index[language] || {};
  let exact = languageIndex[q];
  let results = exact?.results?.filter((r) => r.url) || [];
  if (!exact && q) {
    let all = Object.values(languageIndex).flatMap((x) => x.results.filter((r) => r.url));
    let seen = new Set();
    results = all.filter((r) => {
      if (seen.has(r.url)) return false;
      seen.add(r.url);
      return (
        r.title +
        " " +
        r.excerpt +
        " " +
        r.nested.map((n) => n.title + " " + n.excerpt).join(" ")
      )
        .toLowerCase()
        .includes(q);
    });
  }
  const message =
    exact?.message ||
    (results.length ? `${results.length} results for ${query}` : `No results for ${query}`);
  return (
    <div className={"searchbar " + (q ? "filled" : "")}>
      <Icon name="search" />
      <input
        ref={input}
        className="searchbar-input"
        aria-label="Search documentation"
        placeholder="Search..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {q && (
        <button
          className="clear"
          onClick={() => {
            setQuery("");
            input.current.focus();
          }}
        >
          Clear
        </button>
      )}
      <div ref={dropdown} className="searchbar-dropdown">
        <div className="tabs">
          <div className="tab-buttons">
            {["Go", "JavaScript"].map((l) => (
              <button
                key={l}
                className={"tab-item " + (language === l ? "active" : "")}
                onClick={() => setLanguage(l)}
              >
                {l}
              </button>
            ))}
          </div>
          <span className="result-message">{message}</span>
        </div>
        <div className="results">
          {results.slice(0, limit).map((r) => (
            <article className="result" key={r.url}>
              <a className="result-title" href={destination(r.url, language)}>
                {r.title}
              </a>
              {r.excerpt && (
                <p>
                  <Highlight text={r.excerpt} query={q} />
                </p>
              )}
              {r.nested.map((n) => (
                <div className="nested" key={n.url}>
                  <span className="arrow">↳</span>
                  <a className="nested-title" href={destination(n.url, language)}>
                    {n.title}
                  </a>
                  <p>
                    <Highlight text={n.excerpt} query={q} />
                  </p>
                </div>
              ))}
            </article>
          ))}
          {results.length > limit && (
            <button className="load-more" onClick={() => setLimit(limit + 15)}>
              Load more results
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
function Header() {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    const close = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenu(false);
    };
    const key = (e) => {
      if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <header className="page-header">
      <div className="wrapper header-wrapper">
        <div className="header-section left">
          <a href="/" className="logo">
            <img src="/pocketbase/logo.svg" width="40" height="40" alt="PocketBase logo" />
            <span>
              Pocket<strong>Base</strong>
            </span>
            <span className="version">v0.40.5</span>
          </a>
        </div>
        <div className="header-section center">
          <Search />
        </div>
        <div className="header-section right">
          <nav className="main-menu">
            <a className="btn secondary" href={BASE + "/faq"}>
              FAQ
            </a>
            <a
              className="btn circle secondary"
              href="https://github.com/pocketbase/pocketbase"
              title="GitHub Repo"
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="github" />
            </a>
            <a className="btn outline" href={BASE + "/docs"}>
              Documentation
            </a>
          </nav>
          <div className="mobile-menu" ref={menuRef}>
            <button
              className="btn circle secondary"
              title="Menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Icon name="menu" />
            </button>
            {menu && (
              <nav className="menu-dropdown">
                <a href={BASE + "/faq"}>FAQ</a>
                <a
                  href="https://github.com/pocketbase/pocketbase/discussions"
                  target="_blank"
                  rel="noreferrer"
                >
                  Discussions
                </a>
                <hr />
                <a href={BASE + "/docs"}>Documentation</a>
              </nav>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
export function Gopher() {
  const eye = useRef(null),
    right = useRef(null);
  useEffect(() => {
    function look(e) {
      if (!eye.current) return;
      const b = eye.current.getBoundingClientRect();
      const angle =
        (-Math.atan2(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) * 180) /
          Math.PI +
        180;
      eye.current.style.transform = `rotate(${angle}deg)`;
      right.current.style.transform = `rotate(${angle}deg)`;
    }
    window.addEventListener("mousemove", look);
    return () => window.removeEventListener("mousemove", look);
  }, []);
  return (
    <>
      <div className="gopher-proximity-hover" aria-hidden="true" />
      <div className="gopher">
        <img src="/pocketbase/gopher.png" alt="Gopher" width="69" height="90" />
        <div className="eye-socket left">
          <div className="eye" ref={eye} />
        </div>
        <div className="eye-socket right">
          <div className="eye" ref={right} />
        </div>
      </div>
    </>
  );
}
export default function App() {
  return (
    <main className="reconstruction">
      <section className="landing-hero">
        <Header />
        <div className="wrapper">
          <div className="hero-content">
            <div className="content-row">Open Source backend</div>
            <div className="content-row highlight">
              <strong>in 1 file</strong>
            </div>
          </div>
          <div className="hero-checks">
            {["Realtime database", "Authentication", "File storage", "Admin dashboard"].map((t) => (
              <div className="check-item" key={t}>
                <Icon name="check" />
                <span>{t}</span>
              </div>
            ))}
          </div>
          <figure className="hero-preview">
            <Gopher />
            <img
              className="preview"
              src="/pocketbase/dashboard.png"
              width="1140"
              height="636"
              alt="PocketBase dashboard preview"
            />
            <div className="hero-actions">
              <a className="btn primary large" href={BASE + "/_/"} target="_blank" rel="noreferrer">
                Live demo
              </a>
              <a className="btn outline large" href={BASE + "/docs"}>
                Read the documentation
              </a>
            </div>
          </figure>
        </div>
      </section>
    </main>
  );
}
