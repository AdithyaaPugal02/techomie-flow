"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  SMART_SWITCH_EDGE_COLORS,
  SMART_SWITCH_MATERIALS,
  SMART_SWITCH_PANEL_COLORS,
  SMART_SWITCH_SERIES,
  SMART_SWITCH_TECHNOLOGIES,
} from "../lib/switch-config";
import {
  applySwitchPlan,
  planSwitchChange,
  toSwitchRecords,
  type SwitchFind,
  type SwitchPlanLine,
  type SwitchRecord,
  type SwitchTarget,
} from "../lib/quote-bulk";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- snapshots are untyped JSON
type R = Record<string, any>;

const money = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);

const qtyOf = (item: R) => Math.max(1, Math.round(Number(item.qty) || 1));
const spec = (x: { series: string; technology: string; material: string }) => [x.series, x.technology, x.material].filter(Boolean).join(" · ");

/** Quotation "Change all switches" window: pick the new options, check every line, then apply. */
export default function BulkSwitchModal({ snap, resolveImage, close, apply }: {
  snap: R;
  resolveImage: (v?: string | null) => string;
  close: () => void;
  apply: (next: R, count: number) => void;
}) {
  const [records, setRecords] = useState<SwitchRecord[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [find, setFind] = useState<SwitchFind>({});
  const [target, setTarget] = useState<SwitchTarget>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/products?category=${encodeURIComponent("Smart switches")}&page=1&limit=3500&active=active`);
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Unable to load the switch price list");
        if (!cancelled) setRecords(toSwitchRecords(d.items || [], resolveImage));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load the switch price list");
      }
    })();
    return () => { cancelled = true; };
  }, [attempt, resolveImage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const plan = useMemo(() => planSwitchChange(snap, records || [], target, find), [snap, records, target, find]);
  const everySwitch = useMemo(() => planSwitchChange(snap, records || [], {}), [snap, records]);
  const finding = Object.values(find).some(Boolean);
  const picked = Object.values(target).some(Boolean);
  const changes = plan.filter((p) => p.status === "change");
  const chosen = changes.filter((p) => !skipped.has(p.path));
  const unavailable = plan.filter((p) => p.status === "unavailable");
  const difference = chosen.reduce(
    (sum, p) => sum + (p.record ? (p.record.price - Number(p.item.price || 0)) * qtyOf(p.item) * (1 - Number(p.item.discount || 0) / 100) : 0),
    0,
  );

  // Only offer choices that exist for the options already picked.
  const offered = (key: "series" | "technology" | "material", known: { id: string }[]) => {
    const values = new Set(
      (records || [])
        .filter((r) => (["series", "technology", "material"] as const).every((k) => k === key || !target[k] || r[k] === target[k]))
        .map((r) => r[key])
        .filter(Boolean),
    );
    const order = known.map((k) => k.id);
    if (key === "series") return order.filter((id) => values.has(id));
    // Without a model, "Wired" would only find the hotel panels.
    const inModels = new Set((records || []).filter((r) => SMART_SWITCH_SERIES.some((s) => s.id === r.series)).map((r) => r[key]));
    return [...order.filter((id) => values.has(id)), ...[...values].filter((v) => !order.includes(v) && inModels.has(v)).sort()];
  };

  // "Find" lists only what this quotation actually has.
  const inQuote = (key: keyof SwitchFind) => {
    const counts = new Map<string, number>();
    for (const { own } of everySwitch) if (own[key]) counts.set(own[key], (counts.get(own[key]) || 0) + 1);
    return [...counts].sort((x, y) => x[0].localeCompare(y[0])).map(([id, n]) => ({ id, label: `${id} (${n})` }));
  };

  const findSelect = (key: keyof SwitchFind, label: string) => (
    <label>
      <span>{label}</span>
      <select aria-label={`Find ${label.toLowerCase()}`} value={find[key] || ""} disabled={!records} onChange={(e) => setFind({ ...find, [key]: e.target.value })}>
        <option value="">Any</option>
        {inQuote(key).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );

  const select = (key: keyof SwitchTarget, label: string, options: string[]) => (
    <label>
      <span>{label}</span>
      <select aria-label={`Replace ${label.toLowerCase()} with`} value={target[key] || ""} disabled={!records} onChange={(e) => setTarget({ ...target, [key]: e.target.value })}>
        <option value="">Keep as it is</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );

  const toggle = (path: string) => {
    const next = new Set(skipped);
    if (!next.delete(path)) next.add(path);
    setSkipped(next);
  };

  const row = (p: SwitchPlanLine) => {
    const qty = qtyOf(p.item);
    const changing = p.status === "change";
    const colours = [
      p.edgeColor && p.edgeColor !== p.item.edgeColor && p.edgeColor,
      target.panelColor && target.panelColor !== p.item.panelColor && target.panelColor,
    ].filter(Boolean).join(" · ");
    return (
      <li key={p.path} className={`qbs-${p.status}`}>
        <label>
          <input
            type="checkbox"
            disabled={!changing}
            checked={changing && !skipped.has(p.path)}
            onChange={() => toggle(p.path)}
            aria-label={`Change ${p.item.name} in ${p.place}`}
          />
          <span className="qbs-text">
            <b>{p.item.name}</b>
            <small>{[p.place, `Qty ${qty}`, `${p.layout.modules.join("/") || "?"} module: ${p.layout.label}`].join(" · ")}</small>
            <span>
              {spec(p.own)}
              {changing && (
                <strong> → {[p.record ? spec(p.record) : "", colours].filter(Boolean).join(" · ")}</strong>
              )}
            </span>
            {changing && p.notes.length > 0 && (
              <em>{p.record?.series} has no match in the current option, so also: {p.notes.join(", ")}</em>
            )}
            {p.status === "unavailable" && (
              <em>
                No {[target.series || p.own.series, target.technology, target.material].filter(Boolean).join(" · ")} panel with these switches and this size. Stays as it is.
              </em>
            )}
            {p.status === "same" && picked && <em>Already matches</em>}
          </span>
        </label>
        <span className="qbs-price">
          {p.record ? (
            <>
              <s>{money(Number(p.item.price))}</s>
              <b>{money(p.record.price)}</b>
            </>
          ) : (
            <b>{money(Number(p.item.price))}</b>
          )}
        </span>
      </li>
    );
  };

  const body = (
    <div className="qie-back" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="qie qbs" role="dialog" aria-modal="true" aria-label="Find and replace switches">
        <header className="qie-head">
          <div>
            <h2>Find and replace switches</h2>
            <p>Module size, number of switches, fans and sockets stay the same.</p>
          </div>
          <button type="button" className="qie-x" onClick={close} aria-label="Close">×</button>
        </header>
        <div className="qie-body">
          <section className="qie-section">
            <h4>Find switches with</h4>
            <div className="qie-grid qbs-grid">
              {findSelect("series", "Model")}
              {findSelect("technology", "Technology")}
              {findSelect("material", "Material")}
              {findSelect("edgeColor", "Edge colour")}
              {findSelect("panelColor", "Panel colour")}
            </div>
            <h4>Replace with</h4>
            <div className="qie-grid qbs-grid">
              {select("series", "Model", offered("series", SMART_SWITCH_SERIES))}
              {select("technology", "Technology", offered("technology", SMART_SWITCH_TECHNOLOGIES))}
              {select("material", "Material", offered("material", SMART_SWITCH_MATERIALS))}
              {select("edgeColor", "Edge colour", SMART_SWITCH_EDGE_COLORS.map((c) => c.id))}
              {select("panelColor", "Panel colour", SMART_SWITCH_PANEL_COLORS.map((c) => c.id))}
            </div>
          </section>
          <section className="qie-section">
            {error ? (
              <p className="qie-hint" role="alert">
                {error}{" "}
                <button type="button" className="qbs-retry" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>Try again</button>
              </p>
            ) : !records ? (
              <p className="qie-hint">Loading the switch price list…</p>
            ) : (
              <>
                <p className="qie-hint" aria-live="polite">
                  {finding && `${plan.length} of ${everySwitch.length} switch items found; the others stay as they are. `}
                  {!plan.length
                    ? ""
                    : !picked
                    ? "Choose what to replace. You can untick any switch before applying."
                    : `${changes.length} of ${plan.length} can change${unavailable.length ? `, ${unavailable.length} not available` : ""}. New rates come from the price list; discounts are kept.`}
                </p>
                <ul className="qbs-list">{plan.map(row)}</ul>
              </>
            )}
          </section>
        </div>
        <footer className="qie-foot">
          <span className="qie-total">
            {chosen.length > 0 && `${difference < 0 ? "−" : "+"} ${money(Math.abs(difference))} before GST`}
          </span>
          <button type="button" onClick={close}>Cancel</button>
          <button
            type="button"
            className="primary"
            disabled={!records || !chosen.length}
            onClick={() => apply(applySwitchPlan(snap, records || [], chosen, target), chosen.length)}
          >
            {chosen.length ? `Change ${chosen.length} item${chosen.length === 1 ? "" : "s"}` : "Change switches"}
          </button>
        </footer>
      </div>
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(body, document.body);
}
