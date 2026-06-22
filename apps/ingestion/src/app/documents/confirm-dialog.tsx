"use client";

import { useEffect, useRef } from "react";

interface Props {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

// Modal de confirmación accesible y reutilizable (publicar / eliminar).
// Esc o clic en el fondo cancela; foco inicial en el botón seguro cuando es destructivo.
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    (danger ? cancelRef : okRef).current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, danger, busy, onCancel]);

  if (!open) return null;

  return (
    <div className="confirm-overlay" data-open>
      <div className="confirm-backdrop" onClick={() => !busy && onCancel()} />
      <div
        className={`confirm-card${danger ? " confirm--danger" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-msg"
      >
        <div className="confirm-icon" aria-hidden="true">{danger ? "!" : "?"}</div>
        <h2 id="confirm-title" className="confirm-title">{title}</h2>
        <p id="confirm-msg" className="confirm-message">{message}</p>
        <div className="confirm-actions">
          <button ref={cancelRef} type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            ref={okRef}
            type="button"
            className={`btn ${danger ? "btn-danger-solid" : "btn-primary"}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
