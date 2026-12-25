/**
 * NOVIQ switch panels: the model / technology / material choices, and the
 * layout ("configuration") of a panel read from its catalogue name.
 *
 * The same panel is sold in several series under slightly different names
 * ("Royal Edge Touch 4 Switch 1 Fan Regulator", "Edge Touch 4 Switch 1 Fan",
 * "Luxeray 4 Switch + 1 Fan"), so panels are compared by what is on them.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- quotation lines are untyped JSON
type R = Record<string, any>;

export const SMART_SWITCH_SERIES = [
  { id: "Royal Edge", label: "Royal Edge", icon: "👑", match: /royal\s+edge(?!.*color)/i },
  { id: "Royal Edge Color", label: "Royal Edge Color", icon: "🌟", match: /royal\s+edge\s+color/i },
  { id: "Edge", label: "Edge", icon: "💎", match: /\bedge\b(?!.*color)/i },
  { id: "Edge Color", label: "Edge Color", icon: "🎨", match: /\bedge\s+color\b/i },
  { id: "Color Touch Panel", label: "Color Touch Panel", icon: "🌈", match: /color\s+touch/i },
  { id: "Touch Panel", label: "Touch Panel", icon: "📱", match: /touch\s+panel/i },
  { id: "Touch Plus", label: "Touch Plus", icon: "✨", match: /touch\s+plus/i },
  { id: "Noviq Titan", label: "Noviq Titan", icon: "🛡️", match: /titan/i },
  { id: "Noviq Luxeray", label: "Luxeray", icon: "🔆", match: /luxeray/i },
];

export const SMART_SWITCH_EDGE_COLORS = [
  { id: "Rose Gold Edge", label: "Rose Gold Edge", icon: "🌹", colorCode: "#b76e79" },
  { id: "Gold Edge", label: "Gold Edge", icon: "🏆", colorCode: "#d4af37" },
  { id: "Black Edge", label: "Black Edge", icon: "⚫", colorCode: "#1e293b" },
  { id: "Silver Edge", label: "Silver Edge", icon: "⚪", colorCode: "#94a3b8" },
  { id: "Rimless / Matching", label: "Rimless / Matching", icon: "◻️", colorCode: "#cbd5e1" },
];

export const SMART_SWITCH_PANEL_COLORS = [
  { id: "Pure Black", label: "Pure Black", icon: "⚫", colorCode: "#0f172a" },
  { id: "Pure White", label: "Pure White", icon: "⚪", colorCode: "#ffffff" },
  { id: "Space Grey", label: "Space Grey", icon: "🔘", colorCode: "#64748b" },
  { id: "Custom Colour", label: "Custom Colour", icon: "🎨", colorCode: "#8b5cf6" },
];

export function normalizeSwitchSeries(raw?: string): string {
  if (!raw) return "";
  for (const s of SMART_SWITCH_SERIES) {
    if (s.id.toLowerCase() === raw.toLowerCase() || s.match.test(raw)) return s.id;
  }
  return raw;
}

export function getSwitchBaseName(rawName: string): string {
  let s = (rawName || "").trim();
  s = s.replace(/^noviq\s+/i, "");
  s = s.replace(/royal\s+edge\s+color\s+(touch\s+)?/i, "");
  s = s.replace(/royal\s+edge\s+/i, "");
  s = s.replace(/edge\s+color\s+(touch\s+)?/i, "");
  s = s.replace(/\bedge\s+/i, "");
  s = s.replace(/color\s+touch\s+(panel\s+)?/i, "");
  s = s.replace(/touch\s+panel\s+/i, "");
  s = s.replace(/touch\s+plus\s+/i, "");
  s = s.trim();
  return s ? `Noviq ${s}` : rawName;
}

export const SMART_SWITCH_TECHNOLOGIES = [
  { id: "Remote based", label: "Remote based", icon: "📡", match: /remote/i },
  { id: "Wi-Fi", label: "Wi-Fi", icon: "📶", match: /wifi|wi-fi/i },
  { id: "Zigbee", label: "Zigbee", icon: "⚡", match: /zig/i },
];

export const SMART_SWITCH_MATERIALS = [
  { id: "Acrylic", label: "Acrylic", icon: "🪟", match: /acrylic/i },
  { id: "Glass", label: "Glass", icon: "💎", match: /glass/i },
];

export function normalizeSwitchTech(raw?: string): string {
  if (!raw) return "";
  for (const t of SMART_SWITCH_TECHNOLOGIES) {
    if (t.match.test(raw)) return t.id;
  }
  return raw;
}

export function normalizeSwitchMat(raw?: string): string {
  if (!raw) return "";
  for (const m of SMART_SWITCH_MATERIALS) {
    if (m.match.test(raw)) return m.id;
  }
  return raw;
}

export const isSwitchLine = (x: R) =>
  (/switch/i.test(String(x.category || "")) && !/accessor/i.test(String(x.category || ""))) ||
  !!(x.edgeColor || x.panelColor) ||
  (Array.isArray(x.availableVariants) && x.availableVariants.some((v: R) => v.series));

export const switchSummary = (it: R) =>
  `${it.series || ""} · ${it.technology || ""} · ${it.material || ""}${it.edgeColor ? ` · ${it.edgeColor}` : ""}${it.panelColor ? ` · ${it.panelColor}` : ""}${it.module ? ` · ${it.module} Module` : ""}`;

export interface SwitchLayout {
  /** Switches, 16A switches, fans, curtains, dimmers and sockets. Must be equal for two panels to be interchangeable. */
  key: string;
  /** Module sizes the panel fits: "8M" is ["8"], "6/8M" is ["6", "8"]. Empty when unknown. */
  modules: string[];
  /** Name details that only break ties, as not every series spells them out. */
  twoWay: boolean;
  all6A: boolean;
  /** Short description for people, e.g. "6 switch + 1 fan + 1 socket". */
  label: string;
}

export function switchModules(module: unknown, name = ""): string[] {
  let raw = String(module ?? "").trim();
  if (!raw || raw === "-" || /per icon/i.test(raw)) raw = name.match(/(\d+(?:\/\d+)?)\s*M(?:odule)?\b/i)?.[1] || "";
  if (!raw) return [];
  const square = raw.match(/^(\d+)\s*(?:M\s*)?SQ/i);
  if (square) return [`${square[1]} square`];
  return raw.match(/\d+/g) || [];
}

export function parseSwitchLayout(name: string, module?: unknown): SwitchLayout {
  const text = String(name || "");
  const twoWay = /\d\s*-\s*2\s*way/i.test(text);
  const all6A = /all\s+6A/i.test(text);
  const total = (re: RegExp) => [...text.matchAll(re)].reduce((sum, m) => sum + Number(m[1]), 0);

  const switches = total(/(\d+)\s*(?:switch|s\s+scene)/gi);
  const heavy = Number(text.match(/switch\s*\(\s*(\d+)\s*-\s*16A/i)?.[1] || 0);
  const fans = total(/(\d+)\s*fan/gi) || (/\bfan\b/i.test(text) ? 1 : 0);
  const curtains = total(/(\d+)\s*curtain/gi) || (/dual\s+curtain/i.test(text) ? 2 : /curtain/i.test(text) ? 1 : 0);
  const dimmers = total(/(\d+)\s*dimmer/gi) || (/dimmer/i.test(text) ? 1 : 0);
  const sockets = total(/(\d+)\s*socket/gi) || (/socket/i.test(text) ? 1 : 0);
  const socket16A = /socket\s*\([^)]*16A|16A\s+socket/i.test(text);

  const special: string[] = [];
  if (/scene/i.test(text.replace(/\([^)]*\)/g, ""))) special.push("scene control");
  if (/\bbell\b|doorbell/i.test(text)) special.push("door bell");
  if (/knob/i.test(text)) special.push("knob");
  if (/screen/i.test(text)) special.push(`screen ${text.match(/(\d+)\s*touch/i)?.[1] || ""}`.trim());
  if (/\bDND\b|keytag/i.test(text)) special.push("hotel");
  if (/3\s*-\s*pin/i.test(text)) special.push("3-pin");
  if (/\bUSB\b/i.test(text)) special.push("USB charger");
  // Titan counts scene keys as switches: "8 Switch Panel (4L+4S / 1L+1F+4S)"
  // has 4 loads, so it only equals a panel with the same load split.
  const loads = text.match(/\(\s*(\d+)L(?:\s*\+\s*(\d+)S)?/i);
  if (loads && (loads[2] || Number(loads[1]) !== switches)) special.push(`${loads[1]} loads + ${loads[2] || 0} scenes`);

  // Nothing recognised: only the very same product may replace it.
  if (!(switches || fans || curtains || dimmers || sockets || special.length)) special.push(text.trim().toLowerCase());

  const n = (count: number, word: string) => (count ? `${count} ${word}` : "");
  const label = [
    n(switches, "switch") + (heavy ? ` (${heavy} × 16A)` : ""),
    n(fans, "fan"),
    n(curtains, "curtain"),
    n(dimmers, "dimmer"),
    n(sockets, "socket") + (socket16A ? " (16A)" : ""),
    ...special,
  ].filter(Boolean).join(" + ");

  return {
    key: [switches, heavy, fans, curtains, dimmers, sockets, socket16A ? 1 : 0, special.join(",")].join("|"),
    modules: switchModules(module, text),
    twoWay,
    all6A,
    label: label || "panel",
  };
}
