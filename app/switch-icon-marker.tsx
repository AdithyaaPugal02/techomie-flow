"use client";

import { useMemo, useRef, useState } from "react";
/* eslint-disable @next/next/no-img-element -- tiny static icon PNGs, also reused in the print window */
import {
  SWITCH_ICON_CATEGORIES,
  SWITCH_ICONS,
  switchIconCategory,
  switchIconSrc,
} from "./switch-icon-catalog";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- survey / quotation JSON is untyped
type R = Record<string, any>;

/* ------------------------------------------------------------------ */
/* Data model (saved in site_visits.survey.iconMarking)               */
/* ------------------------------------------------------------------ */

export type MarkedBoard = {
  id: string;
  source: "survey" | "quote" | "manual";
  sourceRef?: string;
  floor?: string;
  room: string;
  name: string;
  product?: string;
  moduleSize: string;
  lights: number; // ordinary touch keys (also scene / curtain / bell keys)
  twoWay: number; // fixed: top-right
  fans: number; // fixed: centre-left, next to the 4 speed dots
  hv: number; // fixed: bottom-right
  sockets: number; // not markable, drawn on the right
  keyRows?: number; // override of the automatic key grid rows
  icons: Record<string, number>; // slot id -> icon number
  notes?: string;
};

export type IconMarking = { boards: MarkedBoard[]; updatedAt?: string };

export const MODULE_SIZES = ["2M", "3M", "4M", "6M", "8M Horizontal", "8M Square", "12M", "16M", "18M"];

/** Module rows x modules per row for each plate size. */
export function plateGeometry(moduleSize: string) {
  const s = String(moduleSize || "").toUpperCase();
  const n = parseInt(s, 10) || 8;
  if (/SQ/.test(s) && n === 8) return { rows: 2, cols: 4 };
  if (n <= 6) return { rows: 1, cols: Math.max(2, n) };
  if (n === 8) return { rows: 1, cols: 8 };
  if (n === 12) return { rows: 2, cols: 6 };
  if (n === 16) return { rows: 2, cols: 8 };
  if (n === 18) return { rows: 3, cols: 6 };
  return { rows: Math.ceil(n / 6), cols: Math.min(n, 6) };
}

/** Normalise "8", "8 SQ.", "6/8M", "4M" etc. to one of MODULE_SIZES. */
export function normaliseModule(raw: string) {
  const s = String(raw || "").toUpperCase();
  const n = parseInt(s, 10);
  if (!n) return "8M Horizontal";
  if (/SQ/.test(s) && n === 8) return "8M Square";
  if (n === 8) return "8M Horizontal";
  const m = `${n}M`;
  return MODULE_SIZES.includes(m) ? m : "8M Horizontal";
}

type Slot = { id: string; kind: "light" | "twoWay" | "hv" | "fan"; label: string; r?: number; c?: number };

/**
 * Lays out the keys of a board.
 * Fixed positions (Noviq panels): two-way switch top-right, HV switch bottom-right,
 * fan switch centre-left next to the 4 speed dots. Ordinary keys fill the rest
 * left-to-right, top-to-bottom.
 */
export function layoutBoard(b: MarkedBoard) {
  const geo = plateGeometry(b.moduleSize);
  const lights = Math.max(0, b.lights | 0);
  const twoWay = Math.max(0, b.twoWay | 0);
  const hv = Math.max(0, b.hv | 0);
  const fans = Math.max(0, b.fans | 0);
  const gridKeys = lights + twoWay + hv;

  // Plate split in module widths: fan strip | keys | sockets
  const socketCols = b.sockets > 0 ? 2 * Math.ceil(b.sockets / geo.rows) : 0;
  const fanCols = fans > 0 ? Math.max(1, Math.ceil(fans / (2 * geo.rows))) : 0;
  const keyCols = Math.max(1, geo.cols - socketCols - fanCols);

  // Automatic key rows: the arrangement whose keys come closest to square,
  // with a small penalty for blank cells (module = 30 mm wide, module row = 60 mm high).
  let rows = b.keyRows || 0;
  if (!rows) {
    const minRows = twoWay > 0 && hv > 0 ? 2 : 1;
    let best = Infinity;
    for (let r = minRows; r <= Math.max(minRows, 2 * geo.rows); r++) {
      const c = Math.max(1, Math.ceil(gridKeys / r));
      const aspect = (keyCols * 30) / c / ((geo.rows * 60) / r);
      const score = Math.abs(Math.log(aspect)) + 0.15 * (r * c - gridKeys);
      if (score < best - 1e-9) {
        best = score;
        rows = r;
      }
    }
  }
  rows = Math.max(1, rows);
  const cols = Math.max(1, Math.ceil(gridKeys / rows), Math.ceil(twoWay), Math.ceil(hv));

  const grid: (Slot | null)[][] = Array.from({ length: rows }, () => Array(cols).fill(null));
  // two-way keys: top row from the right
  for (let i = 0; i < twoWay; i++) {
    const c = cols - 1 - i;
    if (c >= 0) grid[0][c] = { id: `T${i + 1}`, kind: "twoWay", label: twoWay > 1 ? `2-way ${i + 1}` : "2-way" };
  }
  // HV keys: bottom row from the right
  for (let i = 0; i < hv; i++) {
    const c = cols - 1 - i;
    const r = rows - 1;
    if (c >= 0 && !grid[r][c]) grid[r][c] = { id: `H${i + 1}`, kind: "hv", label: hv > 1 ? `HV ${i + 1}` : "HV" };
  }
  // ordinary keys in reading order
  let n = 0;
  for (let r = 0; r < rows && n < lights; r++) {
    for (let c = 0; c < cols && n < lights; c++) {
      if (!grid[r][c]) {
        n++;
        grid[r][c] = { id: `L${n}`, kind: "light", label: `L${n}` };
      }
    }
  }
  const fanSlots: Slot[] = Array.from({ length: fans }, (_, i) => ({
    id: `F${i + 1}`,
    kind: "fan",
    label: fans > 1 ? `Fan ${i + 1}` : "Fan",
  }));
  const gridSlots = grid.flat().filter(Boolean) as Slot[];
  return {
    geo,
    rows,
    cols,
    grid,
    fanSlots,
    slots: [...fanSlots, ...gridSlots],
    socketCols,
    fanCols,
    keyCols,
    // plate size in mm, approximately: 2M = 86 x 86, every extra module +30, every extra row +60
    plateW: 26 + 30 * geo.cols,
    plateH: 26 + 60 * geo.rows,
  };
}

/** Parse a Noviq product name such as "Royal Edge Touch 6 Switch 1 Fan 1 Socket (6A)". */
export function boardFromProduct(name: string, module: string) {
  const s = String(name || "");
  const num = (re: RegExp) => {
    const m = s.match(re);
    return m ? parseInt(m[1], 10) : 0;
  };
  let lights = num(/(\d+)\s*Switch/i);
  const fans = num(/(\d+)\s*Fan/i) || (/\bFan\b/i.test(s) && !/\d+\s*Fan/i.test(s) ? 1 : 0);
  const sockets = num(/(\d+)\s*Socket/i) || (/Socket|Plug/i.test(s) ? 1 : 0);
  // "2 Switch (1-16A)" = two keys, one of them a 16A (HV) key. "Socket (16A)" is a socket, not an HV key.
  let hv = num(/Switch\s*\((\d+)\s*-\s*16A\)/i) || num(/(\d+)\s*HV/i);
  if (!lights) {
    if (/Dual\s*Curtain/i.test(s)) lights = 6;
    else if (/Curtain/i.test(s)) lights = 3;
    else if (/(\d+)\s*S\s*Scene/i.test(s)) lights = num(/(\d+)\s*S\s*Scene/i);
    else if (/Scene/i.test(s)) lights = 4;
    else if (/Bell/i.test(s)) lights = 1;
  }
  hv = Math.min(hv, lights);
  return {
    moduleSize: normaliseModule(module || (s.match(/(\d+)\s*M(odule)?\b/i)?.[1] ?? "")),
    lights: Math.max(0, lights - hv),
    twoWay: 0,
    fans,
    hv,
    sockets,
  };
}

const uid = () => `bd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/* ------------------------------------------------------------------ */
/* Panel drawing                                                      */
/* ------------------------------------------------------------------ */

function Panel({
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

/* ------------------------------------------------------------------ */
/* Icon palette                                                       */
/* ------------------------------------------------------------------ */

function IconPalette({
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

/* ------------------------------------------------------------------ */
/* Export helpers                                                     */
/* ------------------------------------------------------------------ */

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function panelHtml(b: MarkedBoard, origin: string) {
  const L = layoutBoard(b);
  const cell = (s: Slot | null) => {
    if (!s) return `<div class="k e"></div>`;
    const icon = b.icons[s.id];
    return `<div class="k">${icon ? `<img src="${origin}${switchIconSrc(icon)}"><span>#${icon}</span>` : `<em>${esc(s.label)}</em>`}</div>`;
  };
  const cols = [L.fanCols ? `${L.fanCols}fr` : "", `${L.keyCols}fr`, L.socketCols ? `${L.socketCols}fr` : ""].filter(Boolean).join(" ");
  return `<div class="plate" style="width:${(L.plateW * 0.6).toFixed(0)}mm;max-width:100%;aspect-ratio:${L.plateW}/${L.plateH};grid-template-columns:${cols}">
    ${L.fanCols ? `<div class="fans">${L.fanSlots.map((s) => `<div class="fb">${cell(s)}<b>••••</b></div>`).join("")}</div>` : ""}
    <div class="keys" style="grid-template-columns:repeat(${L.cols},1fr);grid-template-rows:repeat(${L.rows},1fr)">${L.grid.flat().map(cell).join("")}</div>
    ${L.socketCols ? `<div class="socks">${Array.from({ length: b.sockets }, () => `<div class="sock">◦ ◦ ◦</div>`).join("")}</div>` : ""}
  </div>`;
}

function printSheet(boards: MarkedBoard[], meta: { customer?: string; site?: string; visitId?: string }) {
  const origin = window.location.origin;
  const rooms = new Map<string, MarkedBoard[]>();
  for (const b of boards) {
    const k = [b.floor, b.room].filter(Boolean).join(" · ") || "Unassigned";
    rooms.set(k, [...(rooms.get(k) || []), b]);
  }
  const body = Array.from(rooms.entries())
    .map(
      ([room, list]) => `<section><h2>${esc(room)}</h2>${list
        .map((b) => {
          const L = layoutBoard(b);
          const rowsHtml = L.slots
            .map((s) => {
              const n = b.icons[s.id];
              return `<tr><td>${esc(s.label)}</td><td>${n ? `<img src="${origin}${switchIconSrc(n)}">` : ""}</td><td>${n ? `#${n}` : "—"}</td><td>${esc(switchIconCategory(n))}</td></tr>`;
            })
            .join("");
          return `<article><header><b>${esc(b.name)}</b><span>${esc(b.moduleSize)}${b.product ? ` · ${esc(b.product)}` : ""}</span></header>
            <div class="row">${panelHtml(b, origin)}<table><thead><tr><th>Key</th><th></th><th>Icon</th><th>Category</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
            ${b.notes ? `<p class="note">${esc(b.notes)}</p>` : ""}</article>`;
        })
        .join("")}</section>`
    )
    .join("");
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Switch icon marking ${esc(meta.visitId || "")}</title>
  <style>
    *{box-sizing:border-box} body{font-family:Inter,Arial,sans-serif;color:#0f172a;margin:16mm;font-size:12px}
    h1{font-size:20px;margin:0} .meta{color:#475569;margin:4px 0 14px}
    h2{font-size:14px;margin:18px 0 8px;padding-bottom:4px;border-bottom:2px solid #0f172a;text-transform:uppercase;letter-spacing:.05em}
    article{border:1px solid #cbd5e1;border-radius:8px;padding:10px;margin-bottom:10px;break-inside:avoid}
    article header{display:flex;justify-content:space-between;gap:8px;margin-bottom:8px} article header span{color:#475569}
    .row{display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap}
    .plate{display:grid;gap:3mm;padding:3mm;border:1.5px solid #0f172a;border-radius:3mm;background:#fff}
    .keys{display:grid;gap:2mm} .fans,.socks{display:flex;flex-direction:column;justify-content:center;gap:2mm}
    .fb{display:flex;align-items:center;gap:1mm} .fb .k{flex:1} .fb b{writing-mode:vertical-lr;font-size:9px;letter-spacing:2px}
    .k{border:1px dashed #94a3b8;border-radius:2mm;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:11mm;padding:1mm}
    .k img{width:7mm;height:7mm} .k span{font-size:8px;font-weight:700} .k em{font-size:8px;color:#94a3b8;font-style:normal} .k.e{border-color:transparent}
    .sock{border:1px solid #94a3b8;border-radius:50%;aspect-ratio:1;display:grid;place-items:center;font-size:10px;color:#64748b}
    table{border-collapse:collapse;min-width:220px} th,td{border:1px solid #e2e8f0;padding:3px 6px;text-align:left} td img{width:18px;height:18px;display:block}
    .note{color:#475569;margin:6px 0 0} @page{size:A4;margin:10mm} @media print{body{margin:0}}
  </style></head><body>
  <h1>Switch icon marking</h1>
  <div class="meta">${esc(meta.customer || "")}${meta.site ? ` · ${esc(meta.site)}` : ""}${meta.visitId ? ` · Visit ${esc(meta.visitId)}` : ""} · ${new Date().toLocaleDateString("en-IN")} · Icon numbers refer to the Noviq icon list.</div>
  ${body}
  <script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
  </body></html>`);
  w.document.close();
  return true;
}

function downloadCsv(boards: MarkedBoard[], filename: string) {
  const rows = [["Floor", "Room", "Board", "Module", "Product", "Key", "Icon number", "Icon category"]];
  for (const b of boards) {
    for (const s of layoutBoard(b).slots) {
      const n = b.icons[s.id];
      rows.push([b.floor || "", b.room, b.name, b.moduleSize, b.product || "", s.label, n ? String(n) : "", switchIconCategory(n)]);
    }
  }
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ------------------------------------------------------------------ */
/* Main component                                                     */
/* ------------------------------------------------------------------ */

export default function SwitchIconMarker({
  visit,
  survey,
  onChange,
  onSave,
  busy,
  notice,
}: {
  visit: R;
  survey: R;
  onChange: (m: IconMarking) => void;
  onSave: () => void;
  busy?: boolean;
  notice: (m: string) => void;
}) {
  const boards: MarkedBoard[] = useMemo(() => survey.iconMarking?.boards || [], [survey.iconMarking]);
  const [activeId, setActiveId] = useState<string | null>(boards[0]?.id || null);
  const [slot, setSlot] = useState<string | null>(null);
  const [recent, setRecent] = useState<number[]>(() => {
    try {
      const r = JSON.parse(localStorage.getItem("sim-recent-icons") || "[]");
      return Array.isArray(r) ? r.filter((n) => Number.isFinite(n)).slice(0, 24) : [];
    } catch {
      return [];
    }
  });
  const [quotes, setQuotes] = useState<R[] | null>(null);
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [dirty, setDirty] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const active = boards.find((b) => b.id === activeId) || boards[0] || null;


  const commit = (next: MarkedBoard[]) => {
    setDirty(true);
    onChange({ boards: next, updatedAt: new Date().toISOString() });
  };
  const updateBoard = (id: string, p: Partial<MarkedBoard>) => commit(boards.map((b) => (b.id === id ? { ...b, ...p } : b)));

  const addBoards = (list: MarkedBoard[]) => {
    const existing = new Set(boards.map((b) => b.sourceRef).filter(Boolean));
    const fresh = list.filter((b) => !b.sourceRef || !existing.has(b.sourceRef));
    if (!fresh.length) {
      notice("Those switch panels are already in the marking list");
      return;
    }
    commit([...boards, ...fresh]);
    setActiveId(fresh[0].id);
    setSlot(null);
    notice(`Added ${fresh.length} switch panel${fresh.length > 1 ? "s" : ""}`);
  };

  const fromSurvey = () => {
    const list: MarkedBoard[] = [];
    for (const rm of survey.walkthroughRooms || []) {
      for (const sb of rm.switchboards || []) {
        list.push({
          id: uid(),
          source: "survey",
          sourceRef: `survey:${rm.id}:${sb.id}`,
          floor: rm.floor || "",
          room: rm.name || "Room",
          name: sb.name || "Switchboard",
          product: sb.finish || "",
          moduleSize: normaliseModule(sb.moduleSize || "8M"),
          lights: Number(sb.switches || 0),
          twoWay: 0,
          fans: Number(sb.fans || 0),
          hv: Number(sb.hvSwitches || 0),
          sockets: Number(sb.plugs5A || 0) + Number(sb.plugs16A || 0),
          icons: {},
          notes: sb.notes || "",
        });
      }
    }
    if (!list.length) return notice("No switchboards in the Room Walkthrough yet");
    addBoards(list);
  };

  const loadQuotes = async () => {
    setLoadingQuotes(true);
    try {
      const r = await fetch(`/api/site-visits?id=${encodeURIComponent(visit.id)}&quoteSwitches=1`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to load quotations");
      setQuotes(d.quotations || []);
      if (!(d.quotations || []).length) notice("No quotations found for this customer yet");
    } catch (e) {
      notice(e instanceof Error ? e.message : "Unable to load quotations");
    } finally {
      setLoadingQuotes(false);
    }
  };

  const fromQuote = (q: R) => {
    const list: MarkedBoard[] = [];
    for (const it of q.switches || []) {
      const spec = boardFromProduct(it.name, it.module);
      for (let i = 0; i < it.qty; i++) {
        list.push({
          id: uid(),
          source: "quote",
          sourceRef: `quote:${q.id}:${it.id}:${i}`,
          floor: it.floor,
          room: it.room || "Room",
          name: it.qty > 1 ? `${shortName(it.name)} #${i + 1}` : shortName(it.name),
          product: it.name,
          ...spec,
          icons: {},
          notes: it.note || "",
        });
      }
    }
    if (!list.length) return notice(`${q.number} has no switch panels`);
    addBoards(list);
    setQuotes(null);
  };

  const addManual = () => {
    const b: MarkedBoard = {
      id: uid(),
      source: "manual",
      room: active?.room || "Room",
      floor: active?.floor || "",
      name: `Board ${boards.length + 1}`,
      moduleSize: "4M",
      lights: 4,
      twoWay: 0,
      fans: 0,
      hv: 0,
      sockets: 0,
      icons: {},
    };
    commit([...boards, b]);
    setActiveId(b.id);
    setSlot(null);
  };

  const removeBoard = (id: string) => {
    const b = boards.find((x) => x.id === id);
    if (!b || !confirm(`Remove "${b.name}" from icon marking?`)) return;
    const next = boards.filter((x) => x.id !== id);
    commit(next);
    setActiveId(next[0]?.id || null);
    setSlot(null);
  };

  const layout = active ? layoutBoard(active) : null;
  const slots = layout?.slots || [];
  const slotObj = slots.find((s) => s.id === slot) || null;

  const choose = (n: number) => {
    if (!active || !slotObj) return;
    const icons = { ...active.icons, [slotObj.id]: n };
    updateBoard(active.id, { icons });
    const r = [n, ...recent.filter((x) => x !== n)].slice(0, 24);
    setRecent(r);
    try {
      localStorage.setItem("sim-recent-icons", JSON.stringify(r));
    } catch {
      /* ignore */
    }
    // advance to the next key without an icon
    const idx = slots.findIndex((s) => s.id === slotObj.id);
    const nextEmpty = [...slots.slice(idx + 1), ...slots.slice(0, idx)].find((s) => !icons[s.id]);
    setSlot(nextEmpty ? nextEmpty.id : null);
  };
  const pickSlot = (id: string) => {
    const next = slot === id ? null : id;
    setSlot(next);
    // On phones the icon list opens as a bottom sheet: keep the panel visible above it.
    if (next && window.matchMedia("(max-width: 960px)").matches) {
      requestAnimationFrame(() => stageRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
    }
  };
  const clearSlot = () => {
    if (!active || !slotObj) return;
    const icons = { ...active.icons };
    delete icons[slotObj.id];
    updateBoard(active.id, { icons });
  };

  const counts = (b: MarkedBoard) => {
    const s = layoutBoard(b).slots;
    return { done: s.filter((x) => b.icons[x.id]).length, total: s.length };
  };
  const totals = boards.reduce(
    (a, b) => {
      const c = counts(b);
      return { done: a.done + c.done, total: a.total + c.total };
    },
    { done: 0, total: 0 }
  );

  const grouped = useMemo(() => {
    const m = new Map<string, MarkedBoard[]>();
    for (const b of boards) {
      const k = [b.floor, b.room].filter(Boolean).join(" · ") || "Unassigned";
      m.set(k, [...(m.get(k) || []), b]);
    }
    return Array.from(m.entries());
  }, [boards]);

  const save = () => {
    onSave();
    setDirty(false);
  };

  const step = (field: "lights" | "twoWay" | "fans" | "hv" | "sockets", label: string, max = 24) =>
    active && (
      <div className="sim-step">
        <span>{label}</span>
        <div>
          <button type="button" aria-label={`Fewer ${label}`} onClick={() => updateBoard(active.id, { [field]: Math.max(0, (active[field] || 0) - 1) })}>
            −
          </button>
          <b>{active[field] || 0}</b>
          <button type="button" aria-label={`More ${label}`} onClick={() => updateBoard(active.id, { [field]: Math.min(max, (active[field] || 0) + 1) })}>
            +
          </button>
        </div>
      </div>
    );

  return (
    <div className={`sim-wrap${slotObj ? " picking" : ""}`}>
      <div className="sim-toolbar">
        <div className="sim-progress">
          <b>
            {totals.done}/{totals.total}
          </b>{" "}
          keys marked · {boards.length} panel{boards.length === 1 ? "" : "s"}
          {dirty && <span className="sim-dirty">Unsaved</span>}
        </div>
        <div className="sim-toolbar-actions">
          <button type="button" className="sim-btn" onClick={fromSurvey}>
            ＋ From survey
          </button>
          <button type="button" className="sim-btn" onClick={loadQuotes} disabled={loadingQuotes}>
            {loadingQuotes ? "Loading…" : "＋ From quotation"}
          </button>
          <button type="button" className="sim-btn" onClick={addManual}>
            ＋ Panel
          </button>
          <button
            type="button"
            className="sim-btn"
            disabled={!boards.length}
            onClick={() => {
              if (!printSheet(boards, { customer: visit.customer_name, site: visit.site_master || visit.lead_site, visitId: visit.id }))
                notice("Allow pop-ups to print the marking sheet");
            }}
          >
            🖨 Print sheet
          </button>
          <button type="button" className="sim-btn" disabled={!boards.length} onClick={() => downloadCsv(boards, `icon-marking-${visit.id}.csv`)}>
            ⬇ CSV
          </button>
          <button type="button" className="sim-btn primary" disabled={busy} onClick={save}>
            💾 Save marking
          </button>
        </div>
      </div>

      {quotes && quotes.length > 0 && (
        <div className="sim-quotes">
          <div className="sim-quotes-head">
            <b>Pick a quotation to import its switch panels</b>
            <button type="button" className="sim-btn ghost" onClick={() => setQuotes(null)}>
              Cancel
            </button>
          </div>
          {quotes.map((q) => (
            <button key={q.id} type="button" className="sim-quote" onClick={() => fromQuote(q)}>
              <b>
                {q.number}
                {q.revision ? ` R${q.revision}` : ""}
              </b>
              <span>{q.title}</span>
              <small>
                {q.status} · {(q.switches || []).reduce((a: number, s: R) => a + s.qty, 0)} switch panels
              </small>
            </button>
          ))}
        </div>
      )}

      {boards.length === 0 ? (
        <div className="sim-empty">
          <b>No switch panels to mark yet</b>
          <p>
            Import the panels from this customer&apos;s quotation or from the Room Walkthrough, then tap each key on a panel and pick the icon
            to print on it.
          </p>
        </div>
      ) : (
        <div className="sim-layout">
          <nav className="sim-boards" aria-label="Switch panels">
            {grouped.map(([room, list]) => (
              <div key={room} className="sim-room">
                <small>{room}</small>
                {list.map((b) => {
                  const c = counts(b);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={`sim-board-chip${active?.id === b.id ? " active" : ""}${c.total && c.done === c.total ? " done" : ""}`}
                      onClick={() => {
                        setActiveId(b.id);
                        setSlot(null);
                      }}
                    >
                      <span>{b.name}</span>
                      <em>
                        {b.moduleSize} · {c.done}/{c.total}
                      </em>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {active && layout && (
            <section className="sim-editor">
              <div className="sim-editor-head">
                <input
                  className="sim-name"
                  value={active.name}
                  onChange={(e) => updateBoard(active.id, { name: e.target.value })}
                  aria-label="Panel name"
                />
                <button type="button" className="sim-btn ghost danger" onClick={() => removeBoard(active.id)}>
                  Remove
                </button>
              </div>
              <div className="sim-fields">
                <label>
                  Floor
                  <input value={active.floor || ""} onChange={(e) => updateBoard(active.id, { floor: e.target.value })} />
                </label>
                <label>
                  Room / location
                  <input value={active.room} onChange={(e) => updateBoard(active.id, { room: e.target.value })} />
                </label>
                <label>
                  Size
                  <select value={active.moduleSize} onChange={(e) => updateBoard(active.id, { moduleSize: e.target.value, keyRows: undefined })}>
                    {MODULE_SIZES.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              </div>
              {active.product && <p className="sim-product">{active.product}</p>}

              <div className="sim-stage" ref={stageRef}>
                <Panel board={active} selected={slot} onPick={pickSlot} />
                <p className="sim-hint">
                  {slotObj ? `Pick an icon for ${slotObj.label}.` : "Tap a key on the panel, then pick its icon."} Two-way sits top-right, HV
                  bottom-right, fan centre-left by the speed dots.
                </p>
              </div>

              <details className="sim-config">
                <summary>Keys on this panel</summary>
                <div className="sim-steps">
                  {step("lights", "Switches")}
                  {step("twoWay", "Two-way", 2)}
                  {step("hv", "HV", 2)}
                  {step("fans", "Fans", 4)}
                  {step("sockets", "Sockets", 4)}
                  <div className="sim-step">
                    <span>Key rows</span>
                    <div>
                      <button
                        type="button"
                        aria-label="Fewer key rows"
                        onClick={() => updateBoard(active.id, { keyRows: Math.max(1, (active.keyRows || layout.rows) - 1) })}
                      >
                        −
                      </button>
                      <b>{active.keyRows || layout.rows}</b>
                      <button
                        type="button"
                        aria-label="More key rows"
                        onClick={() => updateBoard(active.id, { keyRows: Math.min(6, (active.keyRows || layout.rows) + 1) })}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
                <label className="sim-notes">
                  Notes for the factory
                  <textarea rows={2} value={active.notes || ""} onChange={(e) => updateBoard(active.id, { notes: e.target.value })} />
                </label>
              </details>
            </section>
          )}

          {active && slotObj ? (
            <IconPalette
              current={active.icons[slotObj.id]}
              recent={recent}
              slotLabel={`${active.name} · ${slotObj.label}`}
              onChoose={choose}
              onClear={clearSlot}
              onClose={() => setSlot(null)}
            />
          ) : (
            <aside className="sim-palette idle">
              <p className="sim-muted">Tap a key on the panel to open the icon list.</p>
              <div className="sim-legend">
                {slots.map((s) => (
                  <button key={s.id} type="button" onClick={() => pickSlot(s.id)}>
                    <span>{s.label}</span>
                    {active?.icons[s.id] ? (
                      <>
                        <img src={switchIconSrc(active.icons[s.id])} alt="" />#{active.icons[s.id]}
                      </>
                    ) : (
                      <em>not set</em>
                    )}
                  </button>
                ))}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function shortName(name: string) {
  return String(name || "Switch panel")
    .replace(/^Noviq\s+/i, "")
    .replace(/\s*\(All 6A Switch\)/i, "")
    .trim();
}
