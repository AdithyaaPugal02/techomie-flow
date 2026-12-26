// Pure helpers for Noviq switch panel layouts. Shared by the staff marking tool,
// the customer link page and the public API route, so no React here.
import type { PanelTemplate } from "../lib/switch-panel-templates";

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
  variant?: PanelVariant; // printed on the supplier sheet
  clientUpdatedAt?: string; // last time the customer changed icons through the shared link
  template?: PanelTemplate; // project panels: exact key positions from the switch list, used instead of the counts
};

export type PanelVariant = {
  model?: string; // series, e.g. "Royal Edge"
  protocol?: string; // Wi-Fi / Zigbee / Remote based
  finish?: string; // Glass / Acrylic
  colour?: string; // edge / panel colour
  sku?: string;
};

export type IconShare = { token: string; createdAt: string };

export type IconMarking = { boards: MarkedBoard[]; updatedAt?: string; share?: IconShare | null; clientUpdatedAt?: string };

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

export type Slot = { id: string; kind: "light" | "twoWay" | "hv" | "fan"; label: string; r?: number; c?: number };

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

export function shortName(name: string) {
  return String(name || "Switch panel")
    .replace(/^Noviq\s+/i, "")
    .replace(/\s*\(All 6A Switch\)/i, "")
    .trim();
}

export const normaliseProtocol = (raw?: string) =>
  !raw ? "" : /zig/i.test(raw) ? "Zigbee" : /wi-?fi/i.test(raw) ? "Wi-Fi" : /remote|rf/i.test(raw) ? "Remote based" : raw;
export const normaliseFinish = (raw?: string) =>
  !raw ? "" : /acrylic/i.test(raw) ? "Acrylic" : /glass/i.test(raw) ? "Glass" : raw;

/** "Royal Edge · Zigbee · Glass · Black" */
export const variantLabel = (v?: PanelVariant) =>
  [v?.model, v?.protocol, v?.finish, v?.colour].filter(Boolean).join(" · ");

/**
 * When staff save a visit, keep icons the customer picked through the shared
 * link after the staff copy was loaded, so a stale drawer can't wipe them.
 */
export function mergeClientIcons(incoming: IconMarking | undefined, current: IconMarking | undefined): IconMarking | undefined {
  if (!incoming || !current?.boards?.length) return incoming;
  const byId = new Map(current.boards.map((b) => [b.id, b]));
  return {
    ...incoming,
    clientUpdatedAt: current.clientUpdatedAt || incoming.clientUpdatedAt,
    boards: (incoming.boards || []).map((b) => {
      const cur = byId.get(b.id);
      if (cur?.clientUpdatedAt && cur.clientUpdatedAt > (b.clientUpdatedAt || "")) {
        return { ...b, icons: { ...cur.icons }, clientUpdatedAt: cur.clientUpdatedAt };
      }
      return b;
    }),
  };
}

/** Constant-time string comparison for share tokens. */
export function sameToken(a: string, b: string) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
