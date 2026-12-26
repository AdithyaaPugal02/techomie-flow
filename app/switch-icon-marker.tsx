"use client";

import { useMemo, useRef, useState } from "react";
/* eslint-disable @next/next/no-img-element -- tiny static icon PNGs, also reused in the print window */
import { switchIconCategory, switchIconSrc } from "./switch-icon-catalog";
import {
  MODULE_SIZES,
  boardFromProduct,
  layoutBoard,
  normaliseFinish,
  normaliseModule,
  normaliseProtocol,
  shortName,
  variantLabel,
  type IconMarking,
  type MarkedBoard,
  type Slot,
} from "./switch-panel-layout";
import { IconPalette, Panel } from "./switch-panel-ui";
import type { PanelTemplate } from "../lib/switch-panel-templates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- survey / quotation JSON is untyped
type R = Record<string, any>;

/* ------------------------------------------------------------------ */
/* Export helpers                                                     */
/* ------------------------------------------------------------------ */

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function templateHtml(b: MarkedBoard, t: PanelTemplate, origin: string) {
  const width = Math.min(85, t.w * 0.067);
  const mark = (x: number, y: number, size: number, cls: string, inner = "") =>
    `<div class="${cls}" style="position:absolute;left:${x}%;top:${y}%;width:${size}%;aspect-ratio:1;min-height:0;transform:translate(-50%,-50%)">${inner}</div>`;
  return `<div style="position:relative;flex:0 0 auto;width:${width.toFixed(0)}mm;aspect-ratio:${t.w}/${t.h};border:1.5px solid #0f172a;border-radius:3mm">
    ${t.sockets.map((s) => mark(s.x, s.y, (t.h * 22) / t.w, "sock", "◦ ◦ ◦")).join("")}
    ${t.dots.flatMap((d) => [0, 1, 2, 3].map((i) => mark(d.x, d.top + ((d.bottom - d.top) * i) / 3, 1, "dot"))).join("")}
    ${t.slots
      .map((s) => {
        const icon = b.icons[s.id];
        return mark(s.x, s.y, t.box, "k tk", icon ? `<img src="${origin}${switchIconSrc(icon)}">` : `<em>${esc(s.short)}</em>`);
      })
      .join("")}
  </div>`;
}

function panelHtml(b: MarkedBoard, origin: string) {
  if (b.template) return templateHtml(b, b.template, origin);
  const L = layoutBoard(b);
  const cell = (s: Slot | null) => {
    if (!s) return `<div class="k e"></div>`;
    const icon = b.icons[s.id];
    return `<div class="k">${icon ? `<img src="${origin}${switchIconSrc(icon)}"><span>#${icon}</span>` : `<em>${esc(s.label)}</em>`}</div>`;
  };
  const cols = [L.fanCols ? `${L.fanCols}fr` : "", `${L.keyCols}fr`, L.socketCols ? `${L.socketCols}fr` : ""].filter(Boolean).join(" ");
  return `<div class="plate" style="width:${(L.plateW * 0.55).toFixed(0)}mm;aspect-ratio:${L.plateW}/${L.plateH};grid-template-columns:${cols}">
    ${L.fanCols ? `<div class="fans">${L.fanSlots.map((s) => `<div class="fb">${cell(s)}<b>••••</b></div>`).join("")}</div>` : ""}
    <div class="keys" style="grid-template-columns:repeat(${L.cols},1fr);grid-template-rows:repeat(${L.rows},1fr)">${L.grid.flat().map(cell).join("")}</div>
    ${L.socketCols ? `<div class="socks">${Array.from({ length: b.sockets }, () => `<div class="sock">◦ ◦ ◦</div>`).join("")}</div>` : ""}
  </div>`;
}

/** The keys of a panel that take an icon, in order. */
const slotsOf = (b: MarkedBoard): { id: string; label: string }[] => b.template?.slots || layoutBoard(b).slots;

const keySummary = (b: MarkedBoard) =>
  [
    b.lights ? `${b.lights} switch${b.lights > 1 ? "es" : ""}` : "",
    b.twoWay ? `${b.twoWay} two-way` : "",
    b.hv ? `${b.hv} HV` : "",
    b.fans ? `${b.fans} fan${b.fans > 1 ? "s" : ""}` : "",
    b.sockets ? `${b.sockets} socket${b.sockets > 1 ? "s" : ""}` : "",
  ]
    .filter(Boolean)
    .join(" + ");

/**
 * A4 icon map for the supplier. No room names or customer details: each panel
 * carries its variant (model, Wi-Fi / Zigbee, glass / acrylic, colour) instead.
 */
export function printSheet(boards: MarkedBoard[], meta: { reference?: string }) {
  const origin = window.location.origin;
  const summary = new Map<string, number>();
  for (const b of boards) {
    const k = [b.moduleSize, variantLabel(b.variant) || "Variant not set"].join(" · ");
    summary.set(k, (summary.get(k) || 0) + 1);
  }
  const summaryHtml = Array.from(summary.entries())
    .map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`)
    .join("");
  const body = boards
    .map((b, i) => {
      const v = b.variant || {};
      const rowsHtml = slotsOf(b)
        .map((s) => {
          const n = b.icons[s.id];
          return `<tr><td>${esc(s.label)}</td><td>${n ? `<img src="${origin}${switchIconSrc(n)}">` : ""}</td><td>${n ? `<b>#${n}</b>` : "—"}</td></tr>`;
        })
        .join("");
      const spec = [
        ["Model", v.model],
        ["Size", b.moduleSize],
        ["Protocol", v.protocol],
        ["Finish", v.finish],
        ["Colour", v.colour],
        ["Keys", keySummary(b)],
        ["SKU", v.sku],
      ]
        .filter(([, x]) => x)
        .map(([k, x]) => `<div><span>${k}</span><b>${esc(x)}</b></div>`)
        .join("");
      return `<article><header><b>Panel ${i + 1}</b><span>${esc(variantLabel(v) || b.moduleSize)}</span></header>
        <div class="row">${panelHtml(b, origin)}<div class="spec">${spec}</div><table><thead><tr><th>Key</th><th></th><th>Icon</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
        ${b.notes ? `<p class="note">Note: ${esc(b.notes)}</p>` : ""}</article>`;
    })
    .join("");
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Switch icon map ${esc(meta.reference || "")}</title>
  <style>
    *{box-sizing:border-box} body{font-family:Inter,Arial,sans-serif;color:#0f172a;margin:0;padding:12mm;font-size:11px;max-width:210mm}
    h1{font-size:18px;margin:0} .meta{color:#475569;margin:3px 0 10px}
    .sum{border-collapse:collapse;margin-bottom:10px;min-width:60%} .sum th,.sum td{border:1px solid #cbd5e1;padding:3px 8px;text-align:left}
    article{border:1px solid #cbd5e1;border-radius:6px;padding:8px;margin-bottom:8px;break-inside:avoid;page-break-inside:avoid}
    article header{display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:12px} article header span{color:#334155;font-weight:600}
    .row{display:flex;gap:10px;align-items:flex-start}
    .plate{display:grid;gap:2mm;padding:2.5mm;border:1.5px solid #0f172a;border-radius:3mm;background:#fff;flex:0 0 auto;max-width:95mm}
    .keys{display:grid;gap:1.5mm} .fans,.socks{display:flex;flex-direction:column;justify-content:center;gap:1.5mm}
    .fb{display:flex;align-items:center;gap:1mm} .fb .k{flex:1} .fb b{writing-mode:vertical-lr;font-size:8px;letter-spacing:2px}
    .k{border:1px dashed #94a3b8;border-radius:1.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:9mm;padding:.5mm}
    .k img{width:6mm;height:6mm} .k span{font-size:7.5px;font-weight:700} .k em{font-size:7px;color:#94a3b8;font-style:normal} .k.e{border-color:transparent}
    .tk img{width:72%;height:72%;object-fit:contain} .tk{padding:0} td:first-child{white-space:nowrap} .dot{background:#0f172a;border-radius:50%}
    .sock{border:1px solid #94a3b8;border-radius:50%;aspect-ratio:1;display:grid;place-items:center;font-size:9px;color:#64748b}
    .spec{display:flex;flex-direction:column;gap:2px;min-width:38mm} .spec div{display:flex;gap:6px} .spec span{color:#64748b;min-width:15mm}
    table{border-collapse:collapse} th,td{border:1px solid #e2e8f0;padding:2px 5px;text-align:left} td img{width:14px;height:14px;display:block}
    .note{color:#475569;margin:5px 0 0} @page{size:A4;margin:8mm} @media print{body{padding:0}}
  </style></head><body>
  <h1>Switch icon map</h1>
  <div class="meta">${meta.reference ? `Ref ${esc(meta.reference)} · ` : ""}${new Date().toLocaleDateString("en-IN")} · ${boards.length} panel${boards.length === 1 ? "" : "s"} · Icon numbers refer to the Noviq icon list (2024).</div>
  <table class="sum"><thead><tr><th>Size · variant</th><th>Qty</th></tr></thead><tbody>${summaryHtml}</tbody></table>
  ${body}
  <script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
  </body></html>`);
  w.document.close();
  return true;
}

export function downloadCsv(boards: MarkedBoard[], filename: string) {
  const rows = [["Panel", "Size", "Model", "Protocol", "Finish", "Colour", "SKU", "Key", "Icon number", "Icon category"]];
  boards.forEach((b, i) => {
    const v = b.variant || {};
    for (const s of slotsOf(b)) {
      const n = b.icons[s.id];
      rows.push([`Panel ${i + 1}`, b.moduleSize, v.model || "", v.protocol || "", v.finish || "", v.colour || "", v.sku || "", s.label, n ? String(n) : "", switchIconCategory(n)]);
    }
  });
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const uid = () => `bd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const newShareToken = (visitId: string) => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const rand = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${visitId}.${rand}`;
};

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
  onSave: (m?: IconMarking) => void;
  busy?: boolean;
  notice: (m: string) => void;
}) {
  const marking: IconMarking = useMemo(() => survey.iconMarking || { boards: [] }, [survey.iconMarking]);
  const boards: MarkedBoard[] = useMemo(() => marking.boards || [], [marking]);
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
  const [showShare, setShowShare] = useState(false);
  const [reloading, setReloading] = useState(false);
  const share = marking.share || null;
  const shareUrl = share && typeof window !== "undefined" ? `${window.location.origin}/mark/${encodeURIComponent(share.token)}` : "";

  const active = boards.find((b) => b.id === activeId) || boards[0] || null;


  const commit = (next: MarkedBoard[]) => {
    setDirty(true);
    onChange({ ...marking, boards: next, updatedAt: new Date().toISOString() });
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
          product: "",
          variant: { finish: normaliseFinish(sb.finish) },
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
          variant: {
            model: it.series || "",
            protocol: normaliseProtocol(it.technology),
            finish: normaliseFinish(it.material),
            colour: [it.edgeColor, it.panelColor].filter(Boolean).join(" / "),
            sku: it.sku || "",
          },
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

  // Client link: saved straight away so the link works as soon as it is copied.
  const setShare = (next: IconMarking["share"]) => {
    const m = { ...marking, share: next };
    onChange(m);
    onSave(m);
    setDirty(false);
  };
  const createLink = () => setShare({ token: newShareToken(visit.id), createdAt: new Date().toISOString() });
  const stopSharing = () => {
    if (confirm("Stop sharing? The customer's link will stop working. Icons they already chose are kept.")) setShare(null);
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      notice("Client link copied");
    } catch {
      notice("Copy failed: select the link and copy it");
    }
  };
  // Pull the latest icons, including any the customer picked through the link.
  const reload = async () => {
    setReloading(true);
    try {
      const r = await fetch(`/api/site-visits?id=${encodeURIComponent(visit.id)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to reload");
      const fresh: IconMarking = d.visit?.survey?.iconMarking || { boards: [] };
      onChange(fresh);
      setDirty(false);
      notice("Loaded the latest icon choices");
    } catch (e) {
      notice(e instanceof Error ? e.message : "Unable to reload");
    } finally {
      setReloading(false);
    }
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
          <button type="button" className={`sim-btn${share ? " sharing" : ""}`} disabled={!boards.length} onClick={() => setShowShare((x) => !x)}>
            🔗 Client link{share ? " · on" : ""}
          </button>
          <button type="button" className="sim-btn" onClick={reload} disabled={reloading || dirty} title={dirty ? "Save first" : "Load the latest choices, including the customer's"}>
            {reloading ? "Loading…" : "↻ Refresh"}
          </button>
          <button
            type="button"
            className="sim-btn"
            disabled={!boards.length}
            onClick={() => {
              if (!printSheet(boards, { reference: visit.id }))
                notice("Allow pop-ups to print the marking sheet");
            }}
          >
            🖨 A4 icon map
          </button>
          <button type="button" className="sim-btn" disabled={!boards.length} onClick={() => downloadCsv(boards, `icon-marking-${visit.id}.csv`)}>
            ⬇ CSV
          </button>
          <button type="button" className="sim-btn primary" disabled={busy} onClick={save}>
            💾 Save marking
          </button>
        </div>
      </div>

      {showShare && (
        <div className="sim-share">
          {share ? (
            <>
              <b>Send this link to the customer</b>
              <p className="sim-muted">
                They can open it on their phone without signing in and pick the icon for each key. Their choices save to this visit. The
                link only shows these switch panels.
              </p>
              <div className="sim-share-row">
                <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label="Client link" />
                <button type="button" className="sim-btn primary" onClick={copyLink}>
                  Copy
                </button>
                <a
                  className="sim-btn"
                  href={`https://wa.me/?text=${encodeURIComponent(`Please choose the icons for your Noviq switches here: ${shareUrl}`)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  WhatsApp
                </a>
              </div>
              <div className="sim-share-row">
                <button type="button" className="sim-btn ghost" onClick={() => confirm("Make a new link? The old link will stop working.") && createLink()}>
                  New link
                </button>
                <button type="button" className="sim-btn ghost danger" onClick={stopSharing}>
                  Stop sharing
                </button>
                {marking.clientUpdatedAt && <span className="sim-muted">Customer last saved {new Date(marking.clientUpdatedAt).toLocaleString("en-IN")}</span>}
              </div>
            </>
          ) : (
            <>
              <b>Let the customer choose the icons</b>
              <p className="sim-muted">Creates a private link to these switch panels. The customer needs no login. You can stop sharing at any time.</p>
              <div className="sim-share-row">
                <button type="button" className="sim-btn primary" disabled={busy} onClick={createLink}>
                  Create client link
                </button>
              </div>
            </>
          )}
        </div>
      )}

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
                        {b.clientUpdatedAt ? " · by customer" : ""}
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
              <div className="sim-fields variant">
                <label>
                  Model
                  <input
                    value={active.variant?.model || ""}
                    placeholder="e.g. Royal Edge"
                    onChange={(e) => updateBoard(active.id, { variant: { ...active.variant, model: e.target.value } })}
                  />
                </label>
                <label>
                  Wi-Fi / Zigbee
                  <select value={active.variant?.protocol || ""} onChange={(e) => updateBoard(active.id, { variant: { ...active.variant, protocol: e.target.value } })}>
                    <option value="">Not set</option>
                    <option>Wi-Fi</option>
                    <option>Zigbee</option>
                    <option>Remote based</option>
                  </select>
                </label>
                <label>
                  Glass / Acrylic
                  <select value={active.variant?.finish || ""} onChange={(e) => updateBoard(active.id, { variant: { ...active.variant, finish: e.target.value } })}>
                    <option value="">Not set</option>
                    <option>Glass</option>
                    <option>Acrylic</option>
                  </select>
                </label>
                <label>
                  Colour
                  <input
                    value={active.variant?.colour || ""}
                    placeholder="e.g. Black / Gold"
                    onChange={(e) => updateBoard(active.id, { variant: { ...active.variant, colour: e.target.value } })}
                  />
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
