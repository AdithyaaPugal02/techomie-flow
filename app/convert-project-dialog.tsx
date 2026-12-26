"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { projectPanels } from "../lib/switch-panel-templates";

/** True when the quotation has at least one switch panel that takes icons. */
export function quoteHasSwitchPanels(snapshot: unknown): boolean {
  try {
    return projectPanels(typeof snapshot === "string" ? JSON.parse(snapshot) : snapshot).panels.length > 0;
  } catch {
    return false;
  }
}

/** Standard or customized icons on the switches. */
export function IconChoice({ custom, onChange, disabled }: { custom: boolean; onChange: (custom: boolean) => void; disabled?: boolean }) {
  const option = (value: boolean, title: string, text: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={custom === value}
      className={`sim-choice${custom === value ? " active" : ""}`}
      disabled={disabled}
      onClick={() => onChange(value)}
    >
      <b>{title}</b>
      <span>{text}</span>
    </button>
  );
  return (
    <div className="sim-choices" role="radiogroup" aria-label="Switch icons">
      {option(false, "Standard icons", "The switches come with the usual icons.")}
      {option(true, "Customized icons", "Choose an icon for every switch and fan in the project.")}
    </div>
  );
}

/** Asked when an accepted quotation with switches becomes a project. */
export default function ConvertProjectDialog({ onConvert, onClose }: { onConvert: (custom: boolean) => Promise<unknown>; onClose: () => void }) {
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, onClose]);

  const convert = async () => {
    setBusy(true);
    setError("");
    try {
      await onConvert(custom);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create the project");
    }
    setBusy(false);
  };

  return createPortal(
    <div className="sim-dialog-back">
      <div className="sim-dialog" role="dialog" aria-modal="true" aria-labelledby="sim-dialog-title">
        <h2 id="sim-dialog-title">Convert to project</h2>
        <p className="sim-muted">Which icons does the customer want on the switches? You can change this later in the project.</p>
        <IconChoice custom={custom} onChange={setCustom} disabled={busy} />
        {error && <p className="sim-error">{error}</p>}
        <div className="sim-dialog-actions">
          <button type="button" className="sim-btn" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="sim-btn primary" disabled={busy} onClick={convert}>
            {busy ? "Creating project…" : "Convert to project"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
