"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastKind = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

type Listener = (items: ToastItem[]) => void;

let nextId = 1;
let items: ToastItem[] = [];
const listeners = new Set<Listener>();
const timers = new Map<number, number>();

function emit() {
  const snapshot = [...items];
  listeners.forEach((fn) => fn(snapshot));
}

function dismissToast(id: number) {
  const timer = timers.get(id);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    timers.delete(id);
  }
  const prevLen = items.length;
  items = items.filter((t) => t.id !== id);
  if (items.length !== prevLen) emit();
}

function pushToast(kind: ToastKind, title: string, message?: string, durationMs?: number) {
  if (typeof window === "undefined") return;
  const id = nextId++;
  const timeout = durationMs ?? (kind === "error" || kind === "warning" ? 5000 : 3500);
  // Keep at most 4 visible popups so the screen never gets cluttered.
  const next = [...items, { id, kind, title, message }];
  if (next.length > 4) {
    const dropped = next.shift();
    if (dropped) {
      const oldTimer = timers.get(dropped.id);
      if (oldTimer !== undefined) {
        window.clearTimeout(oldTimer);
        timers.delete(dropped.id);
      }
    }
  }
  items = next;
  emit();
  const handle = window.setTimeout(() => dismissToast(id), timeout);
  timers.set(id, handle);
}

export const toast = {
  success: (title: string, message?: string) => pushToast("success", title, message),
  error: (title: string, message?: string) => pushToast("error", title, message),
  warning: (title: string, message?: string) => pushToast("warning", title, message),
  info: (title: string, message?: string) => pushToast("info", title, message),
  dismiss: dismissToast,
};

const ICON_MAP = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

export function ToastHost() {
  const [list, setList] = useState<ToastItem[]>([]);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listeners.add(setList);
    setList([...items]);
    return () => {
      listeners.delete(setList);
    };
  }, []);

  // Use the Popover top layer when available so toasts appear above open <dialog> modals.
  useEffect(() => {
    const el = hostRef.current as (HTMLDivElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    }) | null;
    if (!el || typeof el.showPopover !== "function") return;
    try {
      if (list.length > 0 && !el.matches(":popover-open")) {
        el.showPopover();
      } else if (list.length === 0 && el.matches(":popover-open")) {
        el.hidePopover?.();
      }
    } catch {
      /* Fallback to standard fixed z-index positioning. */
    }
  }, [list.length]);

  return (
    <div
      ref={hostRef}
      {...({ popover: "manual" } as Record<string, string>)}
      className="vt-toast-host"
      aria-live="polite"
      aria-label="Thông báo hệ thống"
    >
      {list.map((item) => {
        const Icon = ICON_MAP[item.kind];
        return (
          <div
            key={item.id}
            role={item.kind === "error" || item.kind === "warning" ? "alert" : "status"}
            className={`vt-toast is-${item.kind}`}
          >
            <span className="vt-toast-icon" aria-hidden="true">
              <Icon size={20} strokeWidth={2.2} />
            </span>
            <div className="vt-toast-body">
              <strong className="vt-toast-title">{item.title}</strong>
              {item.message && <p className="vt-toast-msg">{item.message}</p>}
            </div>
            <button
              type="button"
              className="vt-toast-close"
              aria-label="Đóng thông báo"
              onClick={() => dismissToast(item.id)}
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
