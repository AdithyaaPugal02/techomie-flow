import { catalog } from "../app/catalog-data";
import { isSwitchLine, parseSwitchLayout } from "../lib/switch-config";
import { PANEL_ROWS } from "../lib/switch-panel-data";
import { cleanIcons, panelTemplate, projectPanels } from "../lib/switch-panel-templates";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

const ids = (t: { slots: { id: string }[] }) => t.slots.map((s) => s.id).join(" ");

// Every panel of the switch list is found again by its own name, with one box per switch and fan
for (const [module, name, w, h, keys, fans, sockets] of PANEL_ROWS) {
  const t = panelTemplate(`Noviq ${name}`, module);
  assert(t && !t.approximate && t.w === w && t.h === h, `${module} ${name} uses its own drawing`);
  const n = (s: string) => s.split(" ").filter(Boolean).length;
  assert(t.slots.length === n(keys) + n(fans) && t.dots.length === n(fans) && t.sockets.length === n(sockets), `${name}: boxes`);
  const switches = Number(name.match(/(\d+) Switch/)?.[1] || 0);
  if (switches) assert(t.slots.filter((s) => s.kind !== "fan").length === switches, `${name}: ${switches} switch boxes`);
  assert(t.slots.filter((s) => s.kind === "fan").length === Number(name.match(/(\d+) Fan/)?.[1] || 0), `${name}: fan boxes`);
}

// 8M, 4 switches, 1 fan: 2 x 2 boxes, fan box to their right, then the speed dots; two-way top right, HV bottom right
const t = panelTemplate("Noviq Royal Edge Touch 4 Switch 1 Fan 1 Socket (6A)", "8")!;
const [k1, k2, k3, k4, fan] = t.slots;
assert(ids(t) === "K1 K2 K3 K4 F1", "four switches and a fan");
assert(Math.abs(k1.y - k2.y) < 1 && Math.abs(k3.y - k4.y) < 1 && k3.y > k1.y && k2.x > k1.x, "2 x 2 switches");
assert(fan.x > k2.x && fan.y > k2.y && fan.y < k4.y && t.dots[0].x > fan.x, "fan centred on the right, before the dots");
assert(k2.kind === "twoWay" && k4.kind === "hv" && t.sockets[0].x < k1.x, "two-way, HV and socket positions");

// Every switch in the price list with keys gets boxes that stay on the panel and don't overlap
let exact = 0, approximate = 0;
for (const item of catalog) {
  if (!isSwitchLine(item)) continue;
  const p = panelTemplate(item.name, item.module);
  const [switches, , fans, curtains, dimmers] = parseSwitchLayout(item.name, item.module).key.split("|").map(Number);
  if (!p) {
    assert(!switches && !fans && !curtains && !dimmers, `${item.name} has keys but no drawing`);
    continue;
  }
  if (p.approximate) approximate++;
  else exact++;
  p.slots.forEach((a, i) => {
    const half = p.box / 2, halfY = (half * p.w) / p.h;
    assert(a.x - half > 0 && a.x + half < 100 && a.y - halfY > 0 && a.y + halfY < 100, `${item.name}: ${a.id} is on the panel`);
    for (const b of p.slots.slice(i + 1))
      assert(Math.abs(a.x - b.x) >= p.box || (Math.abs(a.y - b.y) * p.h) / p.w >= p.box, `${item.name}: ${a.id} and ${b.id} don't overlap`);
  });
}
assert(exact > 2000, `most of the price list is drawn exactly (${exact})`);

// Panels of a project: one per unit, in room order, without optional extras left out or things that aren't switches
const sw = { name: "Noviq Edge Touch 4 Switch 1 Fan", category: "Smart switches", module: "4", series: "Edge", qty: 2 };
const { panels } = projectPanels({
  floors: [{ name: "Ground", rooms: [{ name: "Hall", items: [{ name: "Door lock", category: "Door locks", qty: 1 }, sw, { ...sw, optional: true, excluded: true }] }] }],
  projectItems: [{ ...sw, qty: 1 }],
});
assert(panels.map((p) => p.ref).join() === "0.0.1:0,0.0.1:1,p.0:0" && panels[0].name === "Edge Touch 4 Switch 1 Fan #1", "panels of the project");
assert(projectPanels(null).panels.length === 0 && projectPanels({ scope: "text" }).panels.length === 0, "direct projects have none");

// Only real keys and listed icons are saved
assert(JSON.stringify(cleanIcons(t, { K1: 21, K9: 21, F1: "62", K2: 9999, K3: null }, new Set([21, 62]))) === '{"K1":21,"F1":62}', "unknown keys and icons dropped");

console.log(`✓ Switch panel template tests passed (${exact} panels drawn from the list, ${approximate} approximate)`);
