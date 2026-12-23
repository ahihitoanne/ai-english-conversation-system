"use client";
import { useState } from "react";
import examples from "./examples.json";
const features = [
  {
    title: "Realtime database",
    icon: "\uec16",
    description:
      "Embedded performant database with schema builder, data validations, realtime subscriptions and easy to use REST api.",
  },
  {
    title: "Authentication",
    icon: "\uede3",
    description:
      "Manage your app users and handle email/password and OAuth2 sign ups (Google, Facebook, GitHub, GitLab) without the hassle.",
  },
  {
    title: "File storage",
    icon: "\uedf9",
    description:
      "Safely store files locally or in a S3 storage. Easily attach media to your database records and generate thumbs on the fly.",
  },
  {
    title: "Extendable",
    icon: "\uf1f8",
    description:
      "Use as a standalone app OR as a framework, that you can extend via Go and JavaScript hooks to create your own custom portable backend.",
  },
];
// Editable lexer: the examples remain ordinary, selectable text.
function Highlight({ text }) {
  const pattern =
    /(\/\/[^\n]*|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\b\d+\b|[a-zA-Z_$][\w$]*|=>|[=:+*!<>-]|\.{3})/g;
  const nodes = [];
  let start = 0,
    match;
  while ((match = pattern.exec(text))) {
    if (match.index > start) nodes.push(text.slice(start, match.index));
    const token = match[0],
      after = text.slice(pattern.lastIndex);
    let type = "";
    if (token.startsWith("//")) type = "comment";
    else if (/^['"]/.test(token)) type = "string";
    else if (/^\d/.test(token)) type = "number";
    else if (
      /^(import|from|const|new|await|function|null|return|final|as|func|error)$/.test(token) ||
      /^[=:+*!<>-]|^\.\.\./.test(token)
    )
      type = "keyword";
    else if (/^\s*\(/.test(after))
      type = token === "PocketBase" || token === "File" ? "class-name" : "function";
    else if (/^\s*:/.test(after) || token === "e") type = "property";
    nodes.push(
      type ? (
        <span key={match.index} className={"token " + type}>
          {token}
        </span>
      ) : (
        token
      ),
    );
    start = pattern.lastIndex;
  }
  nodes.push(text.slice(start));
  return nodes;
}
export default function App() {
  const [feature, setFeature] = useState(0);
  const [language, setLanguage] = useState("JavaScript");
  const languages = feature === 3 ? ["Go", "JavaScript"] : ["JavaScript", "Dart"];
  function selectFeature(index) {
    setFeature(index);
    if ((index === 3 && language === "Dart") || (index !== 3 && language === "Go"))
      setLanguage("JavaScript");
  }
  const example = examples.find((item) => item.feature === feature && item.language === language);
  return (
    <main>
      <section className="backend-section" aria-labelledby="section-title">
        <h2 id="section-title">Ready to use out of the box</h2>
        <div className="features-section">
          <nav className="features-tabs" aria-label="Backend features">
            {features.map((item, index) => (
              <button
                type="button"
                key={item.title}
                className={"tab-item" + (feature === index ? " active" : "")}
                aria-pressed={feature === index}
                onClick={() => selectFeature(index)}
              >
                <h4>
                  <i aria-hidden="true">{item.icon}</i>
                  <span>{item.title}</span>
                </h4>
                <p>{item.description}</p>
              </button>
            ))}
            <a className="explore" href="https://pocketbase.io/docs/">
              Explore all features <i aria-hidden="true">{"\uea6c"}</i>
            </a>
          </nav>
          <div className="code-preview">
            <div className="sdk-btns" aria-label="Example language">
              {languages.map((lang) => (
                <button
                  type="button"
                  key={lang}
                  aria-pressed={lang === language}
                  className={lang === language ? "selected" : ""}
                  onClick={() => setLanguage(lang)}
                >
                  {lang}
                </button>
              ))}
            </div>
            <code>
              <Highlight text={example.code} />
            </code>
          </div>
        </div>
      </section>
    </main>
  );
}
