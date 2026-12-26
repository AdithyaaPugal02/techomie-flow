/**
 * Changes made to many quotation lines at once: one discount on every item,
 * and a new model / technology / material on every switch panel.
 */
import {
  getSwitchBaseName,
  isSwitchLine,
  normalizeSwitchMat,
  normalizeSwitchSeries,
  normalizeSwitchTech,
  parseSwitchLayout,
  switchSummary,
  type SwitchLayout,
} from "./switch-config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- snapshots are untyped JSON
type R = Record<string, any>;

/** Every line of a quotation with a stable path, in the order they are shown. */
export function quoteLines(snap: R): { path: string; place: string; item: R }[] {
  const out: { path: string; place: string; item: R }[] = [];
  (snap?.floors || []).forEach((f: R, fi: number) =>
    (f.rooms || []).forEach((r: R, ri: number) =>
      (r.items || []).forEach((item: R, ii: number) =>
        out.push({ path: `${fi}.${ri}.${ii}`, place: [f.name, r.name].filter(Boolean).join(" · "), item }),
      ),
    ),
  );
  (snap?.projectItems || []).forEach((item: R, ii: number) => out.push({ path: `p.${ii}`, place: "Whole project", item }));
  return out;
}

/** Copy of the quotation with the same line discount (%) on every item. */
export function setAllDiscounts(snap: R, percent: number): R {
  const next = structuredClone(snap);
  const value = Math.min(100, Math.max(0, Number(percent) || 0));
  for (const { item } of quoteLines(next)) item.discount = value;
  return next;
}

export interface SwitchRecord {
  variantId: number | string;
  productId: number | string;
  sku: string;
  name: string;
  baseName: string;
  description: string;
  module: string;
  series: string;
  technology: string;
  material: string;
  price: number;
  /** Only present for people who may see buying costs. */
  purchaseCost?: number;
  taxRate: number;
  warranty: string;
  image: string;
  layout: SwitchLayout;
}

/** Catalogue rows (GET /api/products) as comparable switch panels. */
export function toSwitchRecords(rows: R[], resolveImage: (v?: string | null) => string): SwitchRecord[] {
  return rows
    .filter((r) => r.category === "Smart switches")
    .map((r) => {
      let attrs: R = {};
      try {
        attrs = typeof r.attributes === "string" ? JSON.parse(r.attributes || "{}") : r.attributes || {};
      } catch {
        // Unreadable attributes: the name still describes the panel.
      }
      const name = String(r.name || "");
      const layout = parseSwitchLayout(name, attrs.module);
      return {
        variantId: r.variant_id,
        productId: r.product_id,
        sku: r.sku || "",
        name,
        baseName: getSwitchBaseName(name),
        description: r.short_description || r.description || "",
        module: String(attrs.module || "").replace(/M$/i, "").trim() || layout.modules.join("/"),
        series: normalizeSwitchSeries(r.series || attrs.series || name),
        technology: normalizeSwitchTech(attrs.technology),
        material: normalizeSwitchMat(attrs.material || attrs.finish),
        price: Number(r.selling_price || 0),
        ...(r.purchase_cost != null ? { purchaseCost: Number(r.purchase_cost) || 0 } : {}),
        taxRate: Number(r.tax_rate || r.default_tax || 18),
        warranty: r.warranty || r.default_warranty || "",
        image: resolveImage(r.image_key),
        layout,
      };
    });
}

/** Blank fields keep what each switch already has. */
export interface SwitchTarget {
  series?: string;
  technology?: string;
  material?: string;
  edgeColor?: string;
  panelColor?: string;
}

/** Which switches to change; blank fields match every switch. */
export type SwitchFind = SwitchTarget;

export interface SwitchPlanLine {
  path: string;
  place: string;
  item: R;
  /** What the switch is now, spelled as in the option lists. */
  own: Required<SwitchTarget>;
  layout: SwitchLayout;
  status: "change" | "same" | "unavailable";
  /** The new panel; absent when only colours change or nothing matches. */
  record?: SwitchRecord;
  /** Kept options the new model does not come in, e.g. "Wi-Fi → Zigbee". */
  notes: string[];
  edgeColor?: string;
}

/**
 * Works out the new panel for every switch line. A replacement always has the
 * same module size, switches, 16A switches, fans, curtains and sockets; when
 * the price list has none, the line is reported as unavailable and not touched.
 * With `find`, switches that do not match it are left out of the plan.
 */
export function planSwitchChange(snap: R, records: SwitchRecord[], target: SwitchTarget, find: SwitchFind = {}): SwitchPlanLine[] {
  const byId = new Map(records.map((r) => [String(r.variantId), r]));
  const bySku = new Map(records.map((r) => [r.sku, r]));
  const wantsPanel = !!(target.series || target.technology || target.material);

  return quoteLines(snap)
    .filter(({ item }) => isSwitchLine(item))
    .map(({ path, place, item }): SwitchPlanLine => {
      const current = byId.get(String(item.variantId)) || (item.sku ? bySku.get(item.sku) : undefined);
      // A line changed in bulk before remembers its first panel, so changing
      // back finds it again even if the model in between was less specific.
      const origin = item.switchOrigin && String(item.switchOrigin.variantId) === String(item.variantId) ? item.switchOrigin : null;
      const layout = origin
        ? parseSwitchLayout(origin.name, origin.module)
        : current?.layout || parseSwitchLayout(item.name, item.module);
      const own = {
        series: current?.series || normalizeSwitchSeries(item.series || item.name),
        technology: current?.technology || normalizeSwitchTech(item.technology),
        material: current?.material || normalizeSwitchMat(item.material),
        edgeColor: String(item.edgeColor || ""),
        panelColor: String(item.panelColor || ""),
      };
      const line: SwitchPlanLine = { path, place, item, own, layout, status: "same", notes: [] };

      if (wantsPanel) {
        const series = target.series || own.series;
        const score = (r: SwitchRecord) =>
          (r.technology === own.technology ? 32 : 0) +
          (r.material === own.material ? 16 : 0) +
          (r.layout.modules.join("/") === layout.modules.join("/") ? 8 : 0) +
          (r.layout.twoWay === layout.twoWay ? 4 : 0) +
          (r.layout.all6A === layout.all6A ? 2 : 0) +
          Math.max(0, ...r.layout.modules.map(Number).filter(Number.isFinite)) / 100;
        const best = records
          .filter(
            (r) =>
              r.series === series &&
              r.layout.key === layout.key &&
              r.layout.modules.some((m) => layout.modules.includes(m)) &&
              (!target.technology || r.technology === target.technology) &&
              (!target.material || r.material === target.material),
          )
          .sort((a, b) => score(b) - score(a))[0];
        if (!best) return { ...line, status: "unavailable" };
        if (String(best.variantId) !== String(current?.variantId ?? item.variantId)) {
          line.record = best;
          line.status = "change";
          if (!target.technology && own.technology && best.technology !== own.technology)
            line.notes.push(`${own.technology} → ${best.technology}`);
          if (!target.material && own.material && best.material !== own.material)
            line.notes.push(`${own.material} → ${best.material}`);
        }
      }

      const newSeries = line.record?.series || own.series;
      // An edge colour means nothing on a panel without an edge.
      if (target.edgeColor) line.edgeColor = target.edgeColor;
      else if (line.record && item.edgeColor && /edge/i.test(own.series) && !/edge/i.test(newSeries)) line.edgeColor = "Rimless / Matching";
      if ((line.edgeColor && line.edgeColor !== item.edgeColor) || (target.panelColor && target.panelColor !== item.panelColor))
        line.status = "change";
      return line;
    })
    .filter(({ own }) => (Object.keys(find) as (keyof SwitchFind)[]).every((k) => !find[k] || own[k] === find[k]));
}

/** Copy of the quotation with the planned changes made on the given lines. */
export function applySwitchPlan(snap: R, records: SwitchRecord[], plan: SwitchPlanLine[], target: SwitchTarget): R {
  const next = structuredClone(snap);
  const lines = new Map(quoteLines(next).map((l) => [l.path, l.item]));
  // Text that came from the price list follows the new panel; text typed by hand stays.
  const listed = new Set(records.flatMap((r) => [r.name, r.baseName, r.description]).filter(Boolean));
  const warranties = new Set(["10+10 Years", "2+4 Years", ...records.map((r) => r.warranty)]);

  for (const p of plan) {
    const it = lines.get(p.path);
    if (!it || p.status !== "change") continue;
    const r = p.record;
    if (r) {
      const origin =
        it.switchOrigin && String(it.switchOrigin.variantId) === String(it.variantId)
          ? it.switchOrigin
          : (() => {
              const cur = records.find((x) => String(x.variantId) === String(it.variantId)) || records.find((x) => x.sku === it.sku);
              return { name: cur?.name || it.name, module: cur?.module || it.module };
            })();
      it.switchOrigin = { name: origin.name, module: origin.module, variantId: r.variantId };
      it.variantId = r.variantId;
      it.productId = r.productId;
      it.sku = r.sku;
      it.price = r.price;
      delete it.purchase_cost;
      if (r.purchaseCost != null) it.purchaseCost = r.purchaseCost;
      else delete it.purchaseCost;
      it.series = r.series;
      it.technology = r.technology;
      it.material = r.material;
      it.module = r.module;
      if (!it.name || listed.has(it.name)) it.name = r.baseName;
      if (!it.description || listed.has(it.description)) it.description = r.description || r.baseName;
      if (!it.warranty || warranties.has(it.warranty)) it.warranty = r.warranty || (/edge/i.test(r.series) ? "10+10 Years" : "2+4 Years");
      if (r.image) it.image = r.image;
      it.availableVariants = records
        .filter((x) => x.baseName === r.baseName && x.module === r.module)
        .map((x) => ({
          variantId: x.variantId,
          productId: x.productId,
          sku: x.sku,
          series: x.series,
          technology: x.technology,
          material: x.material,
          price: x.price,
          ...(x.purchaseCost != null ? { purchaseCost: x.purchaseCost } : {}),
          taxRate: x.taxRate,
          warranty: x.warranty,
          image: x.image,
        }));
    }
    if (p.edgeColor) it.edgeColor = p.edgeColor;
    if (target.panelColor) it.panelColor = target.panelColor;
    it.variantSummary = switchSummary(it);
  }
  return next;
}
