"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, LogOut, X } from "lucide-react";

export type ConfirmTone = "danger" | "warning" | "primary" | "success";

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  tone?: ConfirmTone;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

type Listener = (item: PendingConfirm | null) => void;

let current: PendingConfirm | null = null;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((fn) => fn(current));
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  // If another confirm was somehow open, cancel it cleanly first.
  if (current) {
    current.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    current = { ...options, resolve };
    emit();
  });
}

function settle(accepted: boolean) {
  if (!current) return;
  const target = current;
  current = null;
  emit();
  target.resolve(accepted);
}

const TONE_ICON: Record<ConfirmTone, typeof AlertTriangle> = {
  danger: LogOut,
  warning: AlertTriangle,
  primary: AlertTriangle,
  success: CheckCircle2,
};

export function ConfirmDialogHost() {
  const [item, setItem] = useState<PendingConfirm | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    listeners.add(setItem);
    setItem(current);
    return () => {
      listeners.delete(setItem);
    };
  }, []);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (item && !dlg.open) {
      dlg.showModal();
    } else if (!item && dlg.open) {
      dlg.close();
    }
  }, [item]);

  const tone: ConfirmTone = item?.tone ?? "warning";
  const Icon = TONE_ICON[tone];

  return (
    <dialog
      ref={dialogRef}
      className="vt-confirm-dialog"
      aria-labelledby="vt-confirm-title"
      aria-describedby="vt-confirm-desc"
      onCancel={(e) => {
        e.preventDefault();
        settle(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) settle(false);
      }}
    >
      {item && (
        <div className="vt-confirm-card">
          <div className="vt-confirm-top">
            <span className={`vt-confirm-icon is-${tone}`} aria-hidden="true">
              <Icon size={22} strokeWidth={2.2} />
            </span>
            <button
              type="button"
              className="vt-confirm-x"
              aria-label="Đóng hộp thoại"
              onClick={() => settle(false)}
            >
              <X size={18} />
            </button>
          </div>
          <div className="vt-confirm-body">
            <h2 id="vt-confirm-title">{item.title}</h2>
            <p id="vt-confirm-desc">{item.description}</p>
          </div>
          <div className="vt-confirm-actions">
            <button
              type="button"
              className="vt-confirm-btn is-cancel"
              onClick={() => settle(false)}
            >
              {item.cancelText ?? "Hủy"}
            </button>
            <button
              type="button"
              autoFocus
              className={`vt-confirm-btn is-${tone}`}
              onClick={() => settle(true)}
            >
              {item.confirmText ?? "Xác nhận"}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
