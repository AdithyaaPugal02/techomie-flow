import { PANEL_ROWS } from "./switch-panel-data";
import { isSwitchLine, parseSwitchLayout } from "./switch-config";

/** Pure helpers, shared by the project's Switch Icons tab and its API. */

export type TemplateSlot = { id: string; kind: "light" | "twoWay" | "hv" | "fan"; label: string; short: string; x: number; y: number };
export type PanelTemplate = {
  w: number;
  h: number;
  /** Side of a key box, in % of the panel width. */
  box: number;
  slots: TemplateSlot[];
  dots: { x: number; top: number; bottom: number }[];
  sockets: { x: number; y: number; heavy: boolean }[];
  /** True when this panel is not in the switch list PDF, so the positions are only a guess. */
  approximate?: boolean;
};

type Spec = Omit<PanelTemplate, "box" | "slots"> & { keys: { x: number; y: number; kind: "light" | "twoWay" | "hv" }[]; fans: { x: number; y: number }[] };
type Counts = { switches: number; fans: number; curtains: number; dimmers: number; sockets: number; heavySockets: boolean; special: string };

const numbers = (s: string) => s.split(",").map(Number);
const list = (s: string) => s.split(" ").filter(Boolean);

/** Name the keys after what the panel does: switches, curtain open/close, dimmer up/down, scenes. */
function finish(spec: Spec, c: Counts): PanelTemplate {
  const { keys, fans, ...rest } = spec;
  const upperHalf = (y: number) => {
    const ys = keys.map((k) => k.y);
    return y <= (Math.min(...ys) + Math.max(...ys)) / 2;
  };
  const only = (n: number) => !!n && !c.switches && !fans.length;
  const slots: TemplateSlot[] = keys.map((k, i) => {
    let short = String(i + 1);
    let label = `Switch ${i + 1}`;
    if (k.kind === "twoWay") [short, label] = ["2-way", `Switch ${i + 1} (2-way)`];
    else if (k.kind === "hv") [short, label] = ["HV", `Switch ${i + 1} (HV)`];
    else if (/bell/.test(c.special)) [short, label] = ["Bell", "Door bell"];
    else if (/scene control/.test(c.special)) label = `Scene ${i + 1}`;
    else if (only(c.curtains) || only(c.dimmers)) {
      const n = keys.filter((o, j) => j < i && upperHalf(o.y) === upperHalf(k.y)).length + 1;
      const what = c.curtains ? "Curtain" : "Dimmer";
      const way = c.curtains ? (upperHalf(k.y) ? "Open" : "Close") : upperHalf(k.y) ? "Up" : "Down";
      [short, label] = [way, `${what}${(c.curtains || c.dimmers) > 1 ? ` ${n}` : ""} ${way.toLowerCase()}`];
    }
    return { id: `K${i + 1}`, kind: k.kind, label, short, x: k.x, y: k.y };
  });
  fans.forEach((f, i) => {
    const label = fans.length > 1 ? `Fan ${i + 1}` : "Fan";
    slots.push({ id: `F${i + 1}`, kind: "fan", label, short: label, x: f.x, y: f.y });
  });
  // As large as fits without two boxes touching, so they stay easy to tap.
  let gap = 0.24 * spec.h;
  slots.forEach((a, i) =>
    slots.slice(i + 1).forEach((b) => {
      gap = Math.min(gap, Math.max((Math.abs(a.x - b.x) * spec.w) / 100, (Math.abs(a.y - b.y) * spec.h) / 100));
    })
  );
  return { ...rest, slots, box: Math.round(((gap * 0.9) / spec.w) * 1000) / 10 };
}

function countsOf(key: string): Counts {
  const [switches, , fans, curtains, dimmers, sockets, heavy, special] = key.split("|");
  return { switches: +switches, fans: +fans, curtains: +curtains, dimmers: +dimmers, sockets: +sockets, heavySockets: heavy === "1", special: special || "" };
}

const byModule = new Map<string, PanelTemplate>();
const byLayout = new Map<string, PanelTemplate>();
for (const [module, name, w, h, keys, fans, sockets] of PANEL_ROWS) {
  const layout = parseSwitchLayout(name, module);
  const fanRows = list(fans).map(numbers);
  const template = finish(
    {
      w,
      h,
      keys: list(keys).map((k) => {
        const [x, y] = numbers(k.replace(/[th]$/, ""));
        return { x, y, kind: k.endsWith("t") ? "twoWay" : k.endsWith("h") ? "hv" : "light" };
      }),
      fans: fanRows.map(([x, y]) => ({ x, y })),
      dots: fanRows.map(([, , x, top, bottom]) => ({ x, top, bottom })),
      sockets: list(sockets).map(numbers).map(([x, y, heavy]) => ({ x, y, heavy: heavy === 1 })),
    },
    countsOf(layout.key)
  );
  // A "(1-2way)" panel has the same layout key as the plain one, so it is told apart here.
  const id = `${layout.modules[0]}|${layout.key}|${layout.twoWay ? 1 : 0}`;
  byModule.set(id, template);
  if (!byLayout.has(layout.key)) byLayout.set(layout.key, template);
}

const SIZES: Record<string, [number, number]> = { "2": [521, 430], "3": [640, 430], "4": [757, 430], "6": [1132, 430], "8": [1265, 413], "8 square": [739, 688], "12": [1062, 688], "16": [1248, 688], "18": [1061, 972] };

/** A panel that is not in the PDF: same style (sockets, then keys in two rows, then fan and speed dots). */
function guess(module: string, c: Counts): PanelTemplate | null {
  const screenKeys = Number(c.special.match(/screen (\d+)/)?.[1] || 0);
  const keyCount = (c.switches || screenKeys) + 2 * c.curtains + 2 * c.dimmers;
  if (!keyCount && !c.fans) return null;
  const [w, h] = SIZES[module] || SIZES["8"];
  const tall = h > 600;
  const socketsBeside = tall ? 0 : c.sockets;
  const keyRows = tall && keyCount > 8 && !c.sockets ? 4 : 2;
  const keyCols = Math.ceil(keyCount / keyRows);
  const units = socketsBeside * 1.8 + keyCols + c.fans * 1.7;
  const step = 84 / Math.max(units, 5);
  const start = 50 - (units * step) / 2;
  const [top, bottom] = tall ? (c.sockets ? [20, 42] : [22, 78]) : [36, 64];
  const at = (u: number) => Math.round((start + u * step) * 10) / 10;
  const middle = (top + bottom) / 2;
  const x0 = socketsBeside * 1.8;
  return finish(
    {
      w,
      h,
      keys: Array.from({ length: keyCount }, (_, i) => ({
        x: at(x0 + (i % keyCols) + 0.5),
        y: Math.round((top + ((bottom - top) / (keyRows - 1)) * Math.floor(i / keyCols)) * 10) / 10,
        kind: "light" as const,
      })),
      fans: Array.from({ length: c.fans }, (_, i) => ({ x: at(x0 + keyCols + i * 1.7 + 0.5), y: middle })),
      dots: Array.from({ length: c.fans }, (_, i) => ({ x: at(x0 + keyCols + i * 1.7 + 1.25), top: middle - 10, bottom: middle + 10 })),
      sockets: Array.from({ length: c.sockets }, (_, i) =>
        tall ? { x: (100 / (c.sockets + 1)) * (i + 1), y: 74, heavy: c.heavySockets } : { x: at(i * 1.8 + 0.9), y: 50, heavy: c.heavySockets }
      ),
      approximate: true,
    },
    c
  );
}

/** The drawing of a panel, from its catalogue name and module. Null when it has no keys to print on. */
export function panelTemplate(name: string, module?: unknown): PanelTemplate | null {
  const layout = parseSwitchLayout(name, module);
  for (const m of layout.modules) {
    const hit =
      byModule.get(`${m}|${layout.key}|${layout.twoWay ? 1 : 0}`) || byModule.get(`${m}|${layout.key}|0`) || byModule.get(`${m}|${layout.key}|1`);
    // Luxeray and Titan are other ranges: the PDF doesn't draw them, so theirs is only a likely layout.
    if (hit) return /luxeray|titan/i.test(name) ? { ...hit, approximate: true } : hit;
  }
  const near = byLayout.get(layout.key);
  if (near) return { ...near, approximate: true };
  return guess(layout.modules[0] || "", countsOf(layout.key));
}

/* ------------------------------------------------------------------ */
/* Panels of a project                                                */
/* ------------------------------------------------------------------ */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- quotation snapshots are untyped JSON
type R = Record<string, any>;

export type ProjectPanel = {
  /** Position in the accepted scope, which is locked, so it always finds the same panel. */
  ref: string;
  floor: string;
  room: string;
  name: string;
  product: string;
  module: string;
  template: PanelTemplate;
  icons: Record<string, number>;
  variant: { model?: string; protocol?: string; finish?: string; colour?: string; sku?: string };
};
export type ProjectSwitchIcons = { mode: "standard" | "custom"; icons: Record<string, Record<string, number>>; updatedAt?: string };

export const projectIconsKey = (projectId: string) => `project_switch_icons:${projectId}`;

/** One panel per switch panel in the quotation: a line with quantity 3 gives 3 panels. */
export function projectPanels(snapshot: R | null | undefined): { panels: ProjectPanel[]; skipped: string[] } {
  const panels: ProjectPanel[] = [];
  const skipped = new Set<string>();
  const add = (it: R, path: string, floor: string, room: string) => {
    if (!it || (it.optional && it.excluded) || !isSwitchLine(it)) return;
    const product = String(it.name || "Switch panel");
    const size = String(it.module || it.attributes?.module || it.parsedAttributes?.module || "");
    const template = panelTemplate(product, size);
    if (!template) {
      if (!/socket|usb/i.test(product)) skipped.add(product);
      return;
    }
    const qty = Math.min(200, Math.max(1, Math.round(Number(it.qty || it.quantity || 1)) || 1));
    const short = product.replace(/^Noviq\s+/i, "").replace(/\s*\(\s*(All 6A Switch|Only Available in Acrylic)\s*\)/gi, "").trim();
    for (let i = 0; i < qty; i++) {
      panels.push({
        ref: `${path}:${i}`,
        floor,
        room,
        name: qty > 1 ? `${short} #${i + 1}` : short,
        product,
        module: /\d/.test(size) ? `${size.replace(/\s*M(odule)?$/i, "").replace(/\s*SQ\.?$/i, "")}M${/SQ/i.test(size) ? " Square" : ""}` : "",
        template,
        icons: {},
        variant: {
          model: it.series || "",
          protocol: it.technology || "",
          finish: it.material || "",
          colour: [it.edgeColor, it.panelColor].filter(Boolean).join(" / "),
          sku: it.sku || "",
        },
      });
    }
  };
  (snapshot?.floors || []).forEach((f: R, fi: number) =>
    (f?.rooms || []).forEach((r: R, ri: number) =>
      (r?.items || []).forEach((it: R, ii: number) => add(it, `${fi}.${ri}.${ii}`, String(f.name || ""), String(r.name || "Room")))
    )
  );
  (snapshot?.projectItems || []).forEach((it: R, ii: number) => add(it, `p.${ii}`, "", "Whole project"));
  return { panels, skipped: [...skipped] };
}

/** Keep only real keys of the panel and icon numbers from the icon list. */
export function cleanIcons(template: PanelTemplate, icons: unknown, known: Set<number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!icons || typeof icons !== "object") return out;
  const ids = new Set(template.slots.map((s) => s.id));
  for (const [slot, n] of Object.entries(icons)) if (ids.has(slot) && known.has(Number(n))) out[slot] = Number(n);
  return out;
}
