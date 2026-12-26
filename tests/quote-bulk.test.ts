import { catalog } from "../app/catalog-data";
import { applySwitchPlan, planSwitchChange, setAllDiscounts, toSwitchRecords } from "../lib/quote-bulk";
import { getSwitchBaseName, parseSwitchLayout } from "../lib/switch-config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped quotation JSON
type R = Record<string, any>;
function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("Assertion failed: " + msg);
}

console.log("=== Testing bulk quotation changes ===");

// The real price list, in the shape /api/products returns it.
const rows = (catalog as R[]).map((c, i) => ({
  product_id: i + 1, variant_id: i + 1, sku: c.sku, name: c.name, category: c.category, series: c.series, description: c.description,
  attributes: JSON.stringify({ module: c.module, technology: c.technology, material: c.material, finish: c.finish }),
  selling_price: c.sellingPrice, purchase_cost: c.purchaseCost, tax_rate: c.gst, warranty: c.warranty, image_key: c.image,
}));
const records = toSwitchRecords(rows, (v) => v || "");
const find = (series: string, name: RegExp, module: string, technology = "Wi-Fi", material = "Acrylic") => {
  const r = records.find((x) => x.series === series && name.test(x.name) && x.module === module && x.technology === technology && x.material === material);
  if (!r) throw new Error(`fixture not in price list: ${series} ${name} ${module}`);
  return r;
};
const lineOf = (r: (typeof records)[number], extra: R = {}): R => ({
  variantId: r.variantId, productId: r.productId, sku: r.sku, name: getSwitchBaseName(r.name), description: r.description, category: "Smart switches",
  series: r.series, technology: r.technology, material: r.material, module: r.module, price: r.price, purchaseCost: r.purchaseCost,
  qty: 3, discount: 5, gst: 18, edgeColor: "Gold Edge", panelColor: "Pure White", warranty: r.warranty, ...extra,
});
const quote = (...items: R[]): R => ({ floors: [{ name: "Ground", rooms: [{ name: "Hall", items }] }], projectItems: [] });
const items = (q: R): R[] => q.floors[0].rooms[0].items;

// Discount on every item
const lock = { name: "Door lock", category: "Door locks", price: 1000, qty: 1, discount: 12 };
const before = { ...quote(lineOf(find("Edge", /Touch 8 Switch$/, "8")), lock), projectItems: [{ name: "Gateway", price: 500, qty: 1 }] };
const discounted = setAllDiscounts(before, 10);
assert(items(discounted).every((x) => x.discount === 10) && discounted.projectItems[0].discount === 10, "every item gets the discount");
assert(items(before)[1].discount === 12, "the original quotation is not modified");
assert(items(setAllDiscounts(before, 150))[0].discount === 100, "capped at 100");

// Model, technology and material together, on switches only
const fan = find("Royal Edge", /Touch 6 Switch 1 Fan 1 Socket \(6A\)$/, "8");
const q = quote(lineOf(fan), lock);
const target = { series: "Edge", technology: "Zigbee", material: "Glass" };
const plan = planSwitchChange(q, records, target);
assert(plan.length === 1 && plan[0].status === "change", "only the switch line is planned");
const after = items(applySwitchPlan(q, records, plan, target));
assert(after[0].series === "Edge" && after[0].technology === "Zigbee" && after[0].material === "Glass", "new options set");
assert(after[0].qty === 3 && after[0].discount === 5 && after[0].module === "8", "quantity, discount and size kept");
assert(/6 Switch 1 Fan 1 Socket/.test(after[0].name) && !/royal/i.test(after[0].description), "same layout, no old model name left");
assert(after[0].price === find("Edge", /6 Switch 1 Fan 1 Socket \(6A\)$/, "8", "Zigbee", "Glass").price, "price-list rate of the new panel");
assert(JSON.stringify(after[1]) === JSON.stringify(lock), "door lock untouched");

// Text typed by hand survives
const typed = quote(lineOf(fan, { name: "Hall main panel" }));
assert(items(applySwitchPlan(typed, records, planSwitchChange(typed, records, target), target))[0].name === "Hall main panel", "custom name kept");

// 16A panels never turn into plain ones
const heavy = quote(lineOf(find("Edge", /4 Switch 1 Fan 1 Socket \(16A\)$/, "6")));
assert(planSwitchChange(heavy, records, { series: "Royal Edge" })[0].status === "unavailable", "no 16A socket in Royal Edge, so left alone");
assert(planSwitchChange(heavy, records, { series: "Touch Panel" })[0].record?.name === "Noviq Touch 4 Switch 1 Fan 1 Socket (16A)", "16A kept in Touch Panel");

// A kept option the new model lacks is changed, and reported
const lux = planSwitchChange(quote(lineOf(find("Edge", /Touch 8 Switch 1 Fan$/, "8", "Remote based"))), records, { series: "Noviq Luxeray" })[0];
assert(lux.status === "change" && lux.notes.length === 2, "Luxeray has no Remote or Acrylic: both reported");

// Colours only, and edge colour dropped on edgeless panels
const colour = quote(lineOf(fan));
const cPlan = planSwitchChange(colour, records, { edgeColor: "Black Edge" });
const cAfter = items(applySwitchPlan(colour, records, cPlan, { edgeColor: "Black Edge" }))[0];
assert(cAfter.edgeColor === "Black Edge" && cAfter.variantId === fan.variantId && cAfter.price === fan.price, "colour change keeps panel and rate");
assert(planSwitchChange(colour, records, { series: "Touch Panel" })[0].edgeColor === "Rimless / Matching", "no edge colour on Touch Panel");

// Find and replace: only the Zigbee switches become Wi-Fi
const zigbee = find("Royal Edge", /Touch 6 Switch 1 Fan 1 Socket \(6A\)$/, "8", "Zigbee", "Glass");
const mixed = quote(lineOf(zigbee, { technology: "ZigBee" }), lineOf(find("Edge", /Touch 8 Switch$/, "8", "Remote based")), lineOf(fan), lock);
const toWifi = { technology: "Wi-Fi" };
const found = planSwitchChange(mixed, records, toWifi, { technology: "Zigbee" });
assert(found.length === 1 && found[0].path === "0.0.0" && found[0].status === "change", "only the Zigbee switch is found");
const replaced = items(applySwitchPlan(mixed, records, found, toWifi));
assert(replaced[0].technology === "Wi-Fi" && replaced[0].series === "Royal Edge" && replaced[0].material === "Glass", "only its technology changes");
assert(JSON.stringify(replaced.slice(1)) === JSON.stringify(items(mixed).slice(1)), "Remote and Wi-Fi switches and the lock are untouched");
assert(planSwitchChange(mixed, records, toWifi, { technology: "Zigbee", material: "Acrylic" }).length === 0, "all find choices must match");
assert(planSwitchChange(mixed, records, toWifi, {}).length === 3, "blank find means every switch");

// Sweep: every panel, into every model, keeps its layout, and changing back returns to it.
let changed = 0;
for (const from of records.filter((r, i) => i % 3 === 0)) {
  for (const series of ["Royal Edge", "Edge Color", "Touch Panel", "Touch Plus", "Noviq Luxeray", "Noviq Titan"]) {
    const s = quote(lineOf(from)), t = { series };
    const p = planSwitchChange(s, records, t);
    if (p[0].status !== "change") continue;
    changed++;
    const there = applySwitchPlan(s, records, p, t), now = items(there)[0];
    const a = parseSwitchLayout(from.name, from.module), b = p[0].record!.layout;
    assert(a.key === b.key && a.modules.some((m) => b.modules.includes(m)), `${from.name} → ${p[0].record!.name} keeps the layout`);
    assert(now.qty === 3, "quantity kept");
    const back = { series: from.series, technology: from.technology, material: from.material };
    const home = planSwitchChange(there, records, back)[0].record;
    if (from.series !== series) assert(home?.name === from.name && home.module === from.module, `${from.name} [${from.module}] comes back from ${series}, got ${home?.name} [${home?.module}]`);
  }
}
assert(changed > 500, `sweep covered ${changed} changes`);
console.log(`✓ Bulk change tests passed (${changed} panel changes checked)`);
