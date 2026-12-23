"use client";
import React from "react";

const external = { target: "_blank", rel: "noopener noreferrer" };
const groups = [
  [
    { label: "FAQ", href: "https://pocketbase.io/faq" },
    {
      label: "Discussions",
      href: "https://github.com/pocketbase/pocketbase/discussions",
      external: true,
    },
    { label: "Documentation", href: "https://pocketbase.io/docs" },
  ],
  [
    { label: "JavaScript SDK", href: "https://github.com/pocketbase/js-sdk", external: true },
    { label: "Dart SDK", href: "https://github.com/pocketbase/dart-sdk", external: true },
  ],
];
export function Footer() {
  return (
    <footer className="page-footer">
      <div className="wrapper">
        <div className="primary-bar">
          {groups.map((links, i) => (
            <nav className="footer-col links" aria-label={i ? "SDKs" : "Resources"} key={i}>
              {links.map((link) => (
                <a
                  className="link-item"
                  key={link.label}
                  href={link.href}
                  {...(link.external ? external : {})}
                >
                  {link.label}
                </a>
              ))}
            </nav>
          ))}
          <div className="footer-col socials">
            <div className="watermark-logo">
              Pocket<strong>Base</strong>
            </div>
            <a
              className="social-item"
              href="mailto:support@pocketbase.io"
              aria-label="Contact support"
            >
              <i className="icon mail" aria-hidden="true" />
            </a>
            <a
              className="social-item"
              href="https://github.com/pocketbase/pocketbase"
              {...external}
              aria-label="Go to GitHub"
            >
              <i className="icon github" aria-hidden="true" />
            </a>
          </div>
        </div>
        <div className="secondary-bar">
          <div className="terms">
            <span className="txt">
              © 2023-2026 Pocket<strong>Base</strong>
            </span>{" "}
            <span className="gopher-credit">
              The Gopher artwork is from{" "}
              <a href="https://github.com/marcusolsson/gophers" {...external}>
                marcusolsson/gophers
              </a>
            </span>
          </div>
          <div className="flex-fill" />
          <div className="credit">
            Crafted by{" "}
            <a href="https://gani.bg" {...external}>
              <strong>Gani</strong>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
export default function App() {
  return <Footer />;
}
