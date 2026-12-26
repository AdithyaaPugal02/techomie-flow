"use client";

/* eslint-disable @next/next/no-img-element -- tiny static icon PNGs */
import { useMemo, useState } from "react";
import { SWITCH_ICON_CATEGORIES, SWITCH_ICONS, switchIconCategory, switchIconSrc } from "./switch-icon-catalog";
import { layoutBoard, type MarkedBoard, type Slot } from "./switch-panel-layout";
import type { PanelTemplate } from "../lib/switch-panel-templates";

/* ------------------------------------------------------------------ */
/* Panel drawing                                                      */
/* ------------------------------------------------------------------ */

export function Panel({
  board,
  selected,
  onPick,
  compact,
}: {
  board: MarkedBoard;
  selected?: string | null;
  onPick?: (slotId: string) => void;
  compact?: boolean;
}) {
  const L = layoutBoard(board);
  const key = (s: Slot) => {
    const icon = board.icons[s.id];
    return (
      <button
        key={s.id}
        type="button"
        className={`sim-key kind-${s.kind}${selected === s.id ? " selected" : ""}${icon ? " marked" : ""}`}
        onClick={() => onPick?.(s.id)}
        disabled={!onPick}
        title={icon ? `${s.label}: icon #${icon}` : `${s.label}: tap to choose an icon`}
      >
        {icon ? <img src={switchIconSrc(icon)} alt={`Icon ${icon}`} draggable={false} /> : <span className="sim-key-label">{s.label}</span>}
        {icon ? <small className="sim-key-num">#{icon}</small> : null}
      </button>
    );
  };
  return (
    <div
      className={`sim-plate${compact ? " compact" : ""}`}
      style={{
        aspectRatio: `${L.plateW} / ${L.plateH}`,
        gridTemplateColumns: [L.fanCols ? `${L.fanCols}fr` : "", `${L.keyCols}fr`, L.socketCols ? `${L.socketCols}fr` : ""]
          .filter(Boolean)
          .join(" "),
      }}
    >
      {L.fanCols > 0 && (
        <div className="sim-fanstrip">
          {L.fanSlots.map((s) => (
            <div key={s.id} className="sim-fanblock">
              {key(s)}
              <span className="sim-dots" aria-hidden>
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>
          ))}
        </div>
      )}
      <div
        className="sim-keys"
        style={{ gridTemplateColumns: `repeat(${L.cols}, 1fr)`, gridTemplateRows: `repeat(${L.rows}, 1fr)` }}
      >
        {L.grid.flatMap((row, r) =>
          row.map((s, c) => (s ? key(s) : <span key={`e-${r}-${c}`} className="sim-key empty" />))
        )}
        {L.grid.flat().every((s) => !s) && <span className="sim-nokeys">No keys</span>}
      </div>
      {L.socketCols > 0 && (
        <div className="sim-sockets">
          {Array.from({ length: board.sockets }, (_, i) => (
            <span key={i} className="sim-socket" title="Socket (not marked)">
              <i />
              <i />
              <i />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** A panel drawn exactly as in the switch list: every box sits where the key is on the real panel. */
export function TemplatePanel({
  template: t,
  icons,
  selected,
  onPick,
}: {
  template: PanelTemplate;
  icons: Record<string, number>;
  selected?: string | null;
  onPick?: (slotId: string) => void;
}) {
  return (
    <div className="sim-tplate" style={{ aspectRatio: `${t.w} / ${t.h}`, "--ratio": t.w / t.h } as React.CSSProperties}>
      {t.sockets.map((s, i) => (
        <span
          key={`s${i}`}
          className={`sim-tsocket${s.heavy ? " heavy" : ""}`}
          style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${(t.h * (s.heavy ? 26 : 22)) / t.w}%` }}
          title={`${s.heavy ? "16A" : "6A"} socket (no icon)`}
        >
          <i />
          <i />
          <i />
        </span>
      ))}
      {t.dots.flatMap((d, i) =>
        [0, 1, 2, 3].map((n) => (
          <i key={`d${i}-${n}`} className="sim-tdot" style={{ left: `${d.x}%`, top: `${d.top + ((d.bottom - d.top) * n) / 3}%` }} aria-hidden />
        ))
      )}
      {t.slots.map((s) => {
        const icon = icons[s.id];
        return (
          <button
            key={s.id}
            type="button"
            className={`sim-key sim-tkey kind-${s.kind}${selected === s.id ? " selected" : ""}${icon ? " marked" : ""}`}
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${t.box}%` }}
            onClick={() => onPick?.(s.id)}
            disabled={!onPick}
            aria-label={icon ? `${s.label}: icon ${icon}` : `${s.label}: no icon`}
            title={icon ? `${s.label}: icon #${icon}` : `${s.label}: tap to choose an icon`}
          >
            {icon ? <img src={switchIconSrc(icon)} alt="" draggable={false} /> : <span className="sim-key-label">{s.short}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Icon palette                                                       */
/* ------------------------------------------------------------------ */

export function IconPalette({
  current,
  recent,
  onChoose,
  onClear,
  onClose,
  slotLabel,
}: {
  current?: number;
  recent: number[];
  onChoose: (n: number) => void;
  onClear: () => void;
  onClose: () => void;
  slotLabel: string;
}) {
  const [cat, setCat] = useState<string>("Lamp");
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const query = q.trim();
    if (query) {
      const asNum = Number(query);
      return SWITCH_ICONS.filter((i) =>
        Number.isFinite(asNum) && asNum > 0 ? String(i.n).startsWith(query) : i.category.toLowerCase().includes(query.toLowerCase())
      ).map((i) => i.n);
    }
    if (cat === "Recent") return recent;
    const c = SWITCH_ICON_CATEGORIES.find((x) => x.name === cat);
    return c ? SWITCH_ICONS.filter((i) => i.category === c.name).map((i) => i.n) : [];
  }, [cat, q, recent]);

  return (
    <aside className="sim-palette" aria-label="Icon list">
      <div className="sim-palette-head">
        <div>
          <small>Choose icon for</small>
          <b>{slotLabel}</b>
        </div>
        <div className="sim-palette-actions">
          {current ? (
            <button type="button" className="sim-btn ghost" onClick={onClear}>
              Clear
            </button>
          ) : null}
          <button type="button" className="sim-btn ghost sim-palette-close" onClick={onClose} aria-label="Close icon list">
            Done
          </button>
        </div>
      </div>
      <input
        className="sim-search"
        placeholder="Search icon number or category"
        value={q}
        inputMode="search"
        onChange={(e) => setQ(e.target.value)}
      />
      {!q && (
        <div className="sim-cats" role="tablist">
          {(recent.length ? ["Recent"] : []).concat(SWITCH_ICON_CATEGORIES.map((c) => c.name)).map((c) => (
            <button key={c} type="button" role="tab" aria-selected={cat === c} className={cat === c ? "active" : ""} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
      <div className="sim-icon-grid">
        {list.map((n) => (
          <button
            key={n}
            type="button"
            className={`sim-icon${current === n ? " active" : ""}`}
            onClick={() => onChoose(n)}
            title={`Icon #${n} · ${switchIconCategory(n)}`}
          >
            <img src={switchIconSrc(n)} alt="" loading="lazy" draggable={false} />
            <small>{n}</small>
          </button>
        ))}
        {list.length === 0 && <p className="sim-muted">No icons match.</p>}
      </div>
    </aside>
  );
}
