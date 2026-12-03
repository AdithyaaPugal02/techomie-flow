// Icon set from "Icon list 2024" (Noviq touch panel icon chart, 3 x A3 pages).
// Icons are numbered exactly as on the chart so the factory can print by number.
// Images live in public/switch-icons/{number}.png (black on transparent, 128px).

export type SwitchIconCategory = {
  name: string;
  ranges: [number, number][];
};

export const SWITCH_ICON_CATEGORIES: SwitchIconCategory[] = [
  { name: "Lamp", ranges: [[21, 40]] },
  { name: "Lighting", ranges: [[41, 60], [161, 180], [261, 287]] },
  { name: "COB Lights", ranges: [[141, 144]] },
  { name: "Fan", ranges: [[61, 80]] },
  { name: "BLDC Fan", ranges: [[181, 196]] },
  { name: "Scene", ranges: [[81, 100], [201, 220]] },
  { name: "Appliances", ranges: [[101, 120], [221, 240]] },
  { name: "Accessories", ranges: [[1, 15]] },
  { name: "Numbers", ranges: [[121, 140], [241, 260]] },
];

const expand = (ranges: [number, number][]) =>
  ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));

export const SWITCH_ICONS: { n: number; category: string }[] = SWITCH_ICON_CATEGORIES.flatMap((c) =>
  expand(c.ranges).map((n) => ({ n, category: c.name }))
);

const byNumber = new Map(SWITCH_ICONS.map((i) => [i.n, i.category]));

export const switchIconCategory = (n?: number | null) => (n ? byNumber.get(n) || "" : "");
export const switchIconSrc = (n: number) => `/switch-icons/${n}.png`;
