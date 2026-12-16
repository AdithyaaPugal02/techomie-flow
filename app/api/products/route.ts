import { env } from "cloudflare:workers";
import { requireUser } from "../../../lib/auth";
import { variantSku } from "../../../lib/identifiers";
import {
  sanitizeProductForDealer,
  calculateDealerDiscount,
  calculateDealerPrice,
  getDealerDiscountConfig,
  isInternalPhlipton,
  isInternalVarni,
  DEFAULT_DEALER_DISCOUNT_CONFIG,
  DealerDiscountConfig,
  DEALER_CATALOG_SQL,
  dealerSupplierCode,
} from "../../../lib/dealer-pricing";

type R = Record<string, any>;

// Filter groups: one choice can match several spellings in the price lists.
const TECH_GROUPS = [
  { label: "Wi-Fi", patterns: ["%wi-fi%", "%wifi%"] },
  { label: "ZigBee", patterns: ["%zig%"] },
  { label: "Remote / RF", patterns: ["%remote%", "%rf%", "%rx-tx%"] },
  { label: "Bluetooth", patterns: ["%bluetooth%", "%ble%"] },
  { label: "Matter / Thread", patterns: ["%matter%", "%thread%"] },
  { label: "Sigmesh", patterns: ["%sigmesh%"] },
  { label: "Wired", patterns: ["%wired%"] },
  { label: "Standalone", patterns: ["%standalone%"] },
];
const MATERIAL_GROUPS = [
  { label: "Glass", patterns: ["%glass%"] },
  { label: "Acrylic", patterns: ["%acrylic%"] },
  { label: "Aluminium", patterns: ["%alumin%"] },
  { label: "Metal", patterns: ["%metal%"] },
  { label: "Stainless steel", patterns: ["%stainless%", "%ss304%"] },
  { label: "PC", patterns: ["pc", "pc %"] },
];
const likeMatch = (value: string, pattern: string) =>
  new RegExp(`^${pattern.split("%").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(value);
const groupsOf = (groups: typeof TECH_GROUPS, value: unknown) => {
  const v = String(value ?? "").toLowerCase();
  return v ? groups.filter((g) => g.patterns.some((pt) => likeMatch(v, pt))).map((g) => g.label) : [];
};
// "2" and "2M" are the same panel size in the two price lists.
const moduleLabel = (raw: unknown) => {
  const v = String(raw ?? "").trim();
  if (!v || v === "-" || /^standard$/i.test(v) || /per icon/i.test(v)) return "";
  const n = v.match(/^(\d+)\s*M?$/i);
  return n ? `${n[1]}M` : v.replace(/\s*SQ\.?$/i, "M square").replace(/^(\d+)M square$/, "$1M square");
};
const moduleValues = (label: string) => {
  const n = label.match(/^(\d+)M$/i);
  if (n) return [n[1], `${n[1]}M`];
  const sq = label.match(/^(\d+)M square$/i);
  return sq ? [`${sq[1]} SQ.`, `${sq[1]} SQ`] : [label];
};
const count = (m: Map<string, number>, k: string) => k && m.set(k, (m.get(k) || 0) + 1);
const sorted = (m: Map<string, number>, numeric = false) =>
  [...m.entries()]
    .sort((a, b) => (numeric ? parseFloat(a[0]) - parseFloat(b[0]) || a[0].localeCompare(b[0]) : a[0].localeCompare(b[0])))
    .map(([value, n]) => ({ value, count: n }));
function buildFacets(rows: R[]) {
  const categories = new Map<string, number>(),
    subcategories = new Map<string, Map<string, number>>(),
    series = new Map<string, Map<string, number>>(),
    technology = new Map<string, number>(),
    material = new Map<string, number>(),
    modules = new Map<string, number>();
  for (const r of rows) {
    const cat = String(r.category || "Other");
    count(categories, cat);
    if (!subcategories.has(cat)) subcategories.set(cat, new Map());
    if (r.subcategory) count(subcategories.get(cat)!, String(r.subcategory));
    if (!series.has(cat)) series.set(cat, new Map());
    if (r.series) count(series.get(cat)!, String(r.series));
    for (const t of groupsOf(TECH_GROUPS, r.technology)) count(technology, t);
    for (const t of groupsOf(MATERIAL_GROUPS, `${r.material || ""} ${r.finish || ""}`.trim())) count(material, t);
    count(modules, moduleLabel(r.module));
  }
  return {
    total: rows.length,
    // Biggest categories first, so Smart switches leads the chips.
    categories: sorted(categories).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    subcategories: Object.fromEntries([...subcategories].map(([c, m]) => [c, sorted(m)])),
    series: Object.fromEntries([...series].map(([c, m]) => [c, sorted(m)])),
    technology: TECH_GROUPS.map((g) => ({ value: g.label, count: technology.get(g.label) || 0 })).filter((x) => x.count),
    material: MATERIAL_GROUPS.map((g) => ({ value: g.label, count: material.get(g.label) || 0 })).filter((x) => x.count),
    modules: sorted(modules, true),
  };
}

const safe = (
  r: R,
  role: string,
  dealerTier: string = "sub_dealer",
  customDiscounts?: any,
  config: DealerDiscountConfig = DEFAULT_DEALER_DISCOUNT_CONFIG
) => {
  const sell = Number(r.selling_price || 0);
  const cost = Number(r.purchase_cost || 0);

  // Extract any item-level dealer discounts
  let attrs: any = {};
  try {
    attrs = typeof r.attributes === "string" ? JSON.parse(r.attributes) : (r.attributes || {});
  } catch {}
  const itemDealerDiscounts = r.dealerDiscounts || attrs.dealerDiscounts || null;

  if (role === "admin") {
    let internalSupplier = "Standard";
    if (isInternalPhlipton(r)) internalSupplier = "Phlipton";
    else if (isInternalVarni(r)) internalSupplier = "Varni";

    const taxRate = Number(r.tax_rate || r.variant_tax || r.default_tax || 18);

    const authDiscount = calculateDealerDiscount(r, "authorized", 0, customDiscounts, config);
    const authPrice = calculateDealerPrice(sell, authDiscount);
    const authPriceWithGst = Math.round((authPrice * (1 + taxRate / 100)) * 100) / 100;
    // Selling price is without GST; dealer margin is shown without GST
    const authDealerMargin = Math.round((sell - authPrice) * 100) / 100;
    const authDealerMarginPercent = sell > 0 ? Math.round(((sell - authPrice) / sell) * 1000) / 10 : 0;

    const subDiscountTier1 = calculateDealerDiscount(r, "sub_dealer", 0, customDiscounts, config);
    const subDiscountTier2 = calculateDealerDiscount(r, "sub_dealer", 300000, customDiscounts, config);
    const subPriceTier1 = calculateDealerPrice(sell, subDiscountTier1);
    const subPriceTier2 = calculateDealerPrice(sell, subDiscountTier2);
    const subPriceTier1WithGst = Math.round((subPriceTier1 * (1 + taxRate / 100)) * 100) / 100;
    const subPriceTier2WithGst = Math.round((subPriceTier2 * (1 + taxRate / 100)) * 100) / 100;
    const subMarginTier1 = Math.round((sell - subPriceTier1) * 100) / 100;
    const subMarginTier2 = Math.round((sell - subPriceTier2) * 100) / 100;

    return {
      ...r,
      brand: "NOVIQ",
      base_price: sell,
      tax_rate: taxRate,
      internal_supplier: internalSupplier,
      internal_supplier_code: internalSupplier === "Phlipton" ? "A" : internalSupplier === "Varni" ? "B" : "",
      dealer_visible: dealerSupplierCode(r) !== "",
      auth_discount: authDiscount,
      auth_price: authPrice,
      auth_price_with_gst: authPriceWithGst,
      auth_dealer_margin: authDealerMargin,
      auth_dealer_margin_percent: authDealerMarginPercent,
      sub_discount_tier1: subDiscountTier1,
      sub_discount_tier2: subDiscountTier2,
      sub_price_tier1: subPriceTier1,
      sub_price_tier2: subPriceTier2,
      sub_price_tier1_with_gst: subPriceTier1WithGst,
      sub_price_tier2_with_gst: subPriceTier2WithGst,
      sub_margin_tier1: subMarginTier1,
      sub_margin_tier2: subMarginTier2,
      dealer_discounts: itemDealerDiscounts,
      margin: sell - cost,
      marginPercent: sell ? (sell > 0 ? ((sell - cost) / sell) * 100 : 0) : 0,
    };
  }

  if (role === "dealer") {
    const sanitized = sanitizeProductForDealer(r);
    const taxRate = Number(r.tax_rate || r.variant_tax || r.default_tax || 18);
    const dealerDiscount = calculateDealerDiscount(r, dealerTier, 0, customDiscounts, config);
    const dealerPrice = calculateDealerPrice(sell, dealerDiscount);
    const dealerGstAmount = Math.round(((dealerPrice * taxRate) / 100) * 100) / 100;
    const dealerPriceWithGst = Math.round((dealerPrice + dealerGstAmount) * 100) / 100;
    // Selling price is without GST; dealer margin is shown without GST
    const dealerMargin = Math.round((sell - dealerPrice) * 100) / 100;
    const dealerMarginPercent = sell > 0 ? Math.round(((sell - dealerPrice) / sell) * 1000) / 10 : 0;

    return {
      ...sanitized,
      brand: "NOVIQ",
      base_price: sell,
      tax_rate: taxRate,
      dealer_discount: dealerDiscount,
      dealer_price: dealerPrice,
      dealer_gst_amount: dealerGstAmount,
      dealer_price_with_gst: dealerPriceWithGst,
      dealer_margin: dealerMargin,
      dealer_margin_percent: dealerMarginPercent,
    };
  }

  const { purchase_cost, minimum_price, ...rest } = r;
  return { ...rest, brand: "NOVIQ" };
};
export async function GET(req: Request) {
  try {
    const u = await requireUser(),
      x = new URL(req.url),
      id = x.searchParams.get("id"),
      role = u.role,
      admin = role === "admin",
      isDealer = role === "dealer";

    let dealerTier = "sub_dealer";
    let customDiscounts: any = null;
    let discountConfig: DealerDiscountConfig | undefined;

    if (isDealer || admin) {
      discountConfig = await getDealerDiscountConfig();
      if (isDealer) {
        const perms = typeof u.permissions === "string" ? JSON.parse(u.permissions || "{}") : (u.permissions || {});
        dealerTier = perms?.dealerTier || "sub_dealer";
        customDiscounts = perms?.customDiscounts || null;
      }
    }

    if (id) {
      const item = await env.DB.prepare(
        `SELECT p.*,v.id variant_id,v.name variant_name,v.sku,v.attributes,v.selling_price,v.minimum_price,v.purchase_cost,v.tax_rate variant_tax,v.hsn variant_hsn,v.warranty variant_warranty,v.image_key,v.active variant_active FROM products p JOIN variants v ON v.product_id=p.id WHERE v.id=?${isDealer ? ` AND v.active=1 AND ${DEALER_CATALOG_SQL}` : ""}`,
      )
        .bind(id)
        .first<R>();
      if (!item)
        return Response.json({ error: "Item not found" }, { status: 404 });
      const variants = (
          await env.DB.prepare(
            `SELECT v.* FROM variants v JOIN products p ON p.id=v.product_id WHERE v.product_id=?${isDealer ? ` AND v.active=1 AND ${DEALER_CATALOG_SQL}` : ""} ORDER BY v.name`,
          )
            .bind(item.id)
            .all<R>()
        ).results.map((r) => safe(r, role, dealerTier, customDiscounts, discountConfig)),
        usage = admin
          ? (
              await env.DB.prepare(
                "SELECT qi.quotation_id,q.number,q.status,qi.quantity,qi.unit_price,q.created_at FROM quotation_items qi JOIN quotations q ON q.id=qi.quotation_id WHERE qi.variant_id=? ORDER BY q.created_at DESC",
              )
                .bind(id)
                .all()
            ).results
          : [];
      return Response.json({ item: safe(item, role, dealerTier, customDiscounts, discountConfig), variants, usage });
    }
    const p = Math.max(1, Number(x.searchParams.get("page") || 1)),
      reqLimit = Number(x.searchParams.get("limit")),
      limit = reqLimit > 0 ? Math.min(3500, reqLimit) : 25,
      where = ["1=1"],
      args: unknown[] = [];
    // Dealers only ever see the active NOVIQ supplier lines.
    if (isDealer) where.push(DEALER_CATALOG_SQL, "v.active=1", "COALESCE(p.active,1)=1");
    for (const [k, col] of [
      ["category", "p.category"],
      ["subcategory", "p.subcategory"],
      ["series", "p.series"],
      ["brand", "p.brand"],
      ["gst", "v.tax_rate"],
    ] as const) {
      const val = x.searchParams.get(k);
      if (!val || (isDealer && k === "brand")) continue;
      if (k === "category") {
        const lower = val.toLowerCase();
        if (lower.includes("doorlock") || lower.includes("door lock") || lower === "locks") {
          where.push("(p.category = 'Door locks' OR p.category = 'Smart doorlocks' OR p.category = 'Door lock accessories')");
        } else if (lower.includes("curtain")) {
          where.push("(p.category = 'Curtains' OR p.category = 'Smart curtains')");
        } else if (lower.includes("security")) {
          where.push("(p.category IN ('Security', 'Security system', 'Sensors and controls', 'Doorbells', 'Video door phones'))");
        } else if (lower.includes("gate") || lower.includes("barrier")) {
          where.push("(p.category IN ('Gate automation', 'Door automation', 'Boom barriers', 'Window automation'))");
        } else if (lower === "lighting" || lower.includes("lights")) {
          where.push("(p.category IN ('Lighting', 'Lighting controls', 'Lighting accessories'))");
        } else {
          where.push(`${col}=?`);
          args.push(val);
        }
      } else {
        where.push(`${col}=?`);
        args.push(val);
      }
    }
    // Every word must match somewhere; hyphens are ignored so "wifi" finds "Wi-Fi".
    const searchTerms = (x.searchParams.get("q") || "")
      .trim()
      .toLowerCase()
      .replace(/-/g, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    const searchableColumns = [
      "p.name",
      "v.name",
      "v.sku",
      "p.series",
      "p.category",
      "p.subcategory",
      "json_extract(v.attributes,'$.technology')",
      "json_extract(v.attributes,'$.material')",
      "json_extract(v.attributes,'$.finish')",
      ...(isDealer ? [] : ["p.brand", "v.hsn"]),
    ];
    for (const term of searchTerms) {
      where.push(
        `(${searchableColumns.map((column) => `REPLACE(LOWER(COALESCE(${column},'')),'-','') LIKE ?`).join(" OR ")})`,
      );
      args.push(...searchableColumns.map(() => `%${term}%`));
    }
    const technology = x.searchParams.get("technology");
    if (technology) {
      const patterns = TECH_GROUPS.find((g) => g.label.toLowerCase() === technology.toLowerCase())?.patterns
        || [`%${technology.toLowerCase()}%`];
      where.push(`(${patterns.map(() => "LOWER(COALESCE(json_extract(v.attributes,'$.technology'),'')) LIKE ?").join(" OR ")})`);
      args.push(...patterns);
    }
    const material = x.searchParams.get("material");
    if (material) {
      const patterns = MATERIAL_GROUPS.find((g) => g.label.toLowerCase() === material.toLowerCase())?.patterns
        || [`%${material.toLowerCase()}%`];
      where.push(`(${patterns.map(() => "LOWER(COALESCE(json_extract(v.attributes,'$.material'),'') || ' ' || COALESCE(json_extract(v.attributes,'$.finish'),'')) LIKE ?").join(" OR ")})`);
      args.push(...patterns);
    }
    const moduleSize = x.searchParams.get("module");
    if (moduleSize) {
      const values = moduleValues(moduleSize);
      where.push(`json_extract(v.attributes,'$.module') IN (${values.map(() => "?").join(",")})`);
      args.push(...values);
    }
    const type = x.searchParams.get("type");
    if (type) {
      where.push(
        "COALESCE(json_extract(v.attributes,'$.itemType'),'Product')=?",
      );
      args.push(type);
    }
    const active = x.searchParams.get("active");
    if (active && !isDealer) {
      where.push("v.active=?");
      args.push(active === "active" ? 1 : 0);
    }
    const image = x.searchParams.get("image");
    if (image === "yes")
      where.push("v.image_key IS NOT NULL AND v.image_key!=''");
    if (image === "no") where.push("(v.image_key IS NULL OR v.image_key='')");
    const min = x.searchParams.get("minPrice"),
      max = x.searchParams.get("maxPrice");
    if (min && Number.isFinite(Number(min))) {
      where.push("v.selling_price>=?");
      args.push(Number(min));
    }
    if (max && Number.isFinite(Number(max))) {
      where.push("v.selling_price<=?");
      args.push(Number(max));
    }
    const sort = x.searchParams.get("sort") || "";
    const orderBy =
      sort === "price_asc" ? "v.selling_price ASC,p.name,v.name"
      : sort === "price_desc" ? "v.selling_price DESC,p.name,v.name"
      : sort === "name" ? "p.name,v.name"
      : sort === "newest" ? "p.updated_at DESC,p.name,v.name"
      : "p.category,p.subcategory,p.series,p.name,v.name";
    const base = `FROM variants v JOIN products p ON p.id=v.product_id WHERE ${where.join(" AND ")}`,
      count = await env.DB.prepare(`SELECT COUNT(*) total ${base}`)
        .bind(...args)
        .first<{ total: number }>(),
      rows = (
        await env.DB.prepare(
          `SELECT p.id product_id,p.name,p.category,p.subcategory,p.brand,p.series,p.short_description,p.description,p.unit,p.tax_rate default_tax,p.warranty default_warranty,p.active product_active,p.updated_at,v.id variant_id,v.name variant_name,v.sku,v.attributes,v.selling_price,v.minimum_price,v.purchase_cost,v.tax_rate,v.hsn,v.warranty,v.image_key,v.active ${base} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        )
          .bind(...args, limit, (p - 1) * limit)
          .all<R>()
      ).results.map((r) => safe(r, role, dealerTier, customDiscounts, discountConfig));
    // Filter choices come from what this user can actually see. They describe
    // the whole catalogue, so the screen asks for them once (facets=1).
    const wantFacets = x.searchParams.get("facets") === "1" || x.searchParams.get("grouped") === "1" || x.searchParams.get("grouped") === "true";
    const facetRows: R[] = wantFacets
      ? (
          await env.DB.prepare(
            `SELECT p.category,p.subcategory,p.series,p.brand,json_extract(v.attributes,'$.technology') technology,json_extract(v.attributes,'$.material') material,json_extract(v.attributes,'$.finish') finish,json_extract(v.attributes,'$.module') module FROM variants v JOIN products p ON p.id=v.product_id WHERE ${isDealer ? `${DEALER_CATALOG_SQL} AND v.active=1 AND COALESCE(p.active,1)=1` : "1=1"}`,
          ).all<R>()
        ).results
      : [];
    const facets = wantFacets ? buildFacets(facetRows) : undefined;
    const cleanFilters = wantFacets
      ? Array.from(
          new Map(
            facetRows.map((f) => {
              const row = { category: f.category, subcategory: f.subcategory, brand: isDealer ? "NOVIQ" : f.brand };
              return [`${row.category}|${row.subcategory}|${row.brand}`, row] as const;
            }),
          ).values(),
        ).sort((a, b) => `${a.category}|${a.subcategory}`.localeCompare(`${b.category}|${b.subcategory}`))
      : undefined;

    if (x.searchParams.get("grouped") === "1" || x.searchParams.get("grouped") === "true") {
      const modelsMap = new Map<string, R>();
      for (const r of rows) {
        let attrs: Record<string, any> = {};
        try { attrs = typeof r.attributes === "string" ? JSON.parse(r.attributes) : (r.attributes || {}); } catch {}
        const mod = attrs.module || "std";
        const key = `${r.name}__${r.series || ""}__${mod}`;
        if (!modelsMap.has(key)) {
          modelsMap.set(key, {
            key,
            product_id: r.product_id,
            name: r.name,
            category: r.category,
            subcategory: r.subcategory,
            brand: isDealer ? "NOVIQ" : r.brand,
            series: r.series,
            module: attrs.module || "",
            short_description: r.short_description,
            description: r.description,
            unit: r.unit || "Nos",
            default_tax: r.default_tax,
            default_warranty: r.default_warranty,
            image_key: r.image_key,
            variants: [],
          });
        }
        const model = modelsMap.get(key)!;
        if (!model.image_key && r.image_key) model.image_key = r.image_key;
        let tech = attrs.technology || "";
        if (/wifi|wi-fi/i.test(tech)) tech = "Wi-Fi";
        else if (/zigbee/i.test(tech)) tech = "Zigbee";
        else if (/remote/i.test(tech)) tech = "Remote based";

        let mat = attrs.material || attrs.finish || "";
        if (/glass/i.test(mat)) mat = "Glass";
        else if (/acrylic/i.test(mat)) mat = "Acrylic";

        model.variants.push({
          variant_id: r.variant_id,
          product_id: r.product_id,
          sku: r.sku,
          variant_name: r.variant_name,
          technology: tech,
          material: mat,
          selling_price: Number(r.selling_price),
          ...(isDealer
            ? {
                dealer_discount: r.dealer_discount,
                dealer_price: r.dealer_price,
                dealer_gst_amount: r.dealer_gst_amount,
                dealer_price_with_gst: r.dealer_price_with_gst,
                dealer_margin: r.dealer_margin,
                dealer_margin_percent: r.dealer_margin_percent,
              }
            : {
                purchase_cost: Number(r.purchase_cost || 0),
                margin: Number(r.margin || 0),
                auth_price_with_gst: r.auth_price_with_gst,
                auth_dealer_margin: r.auth_dealer_margin,
                sub_price_tier1_with_gst: r.sub_price_tier1_with_gst,
                sub_price_tier2_with_gst: r.sub_price_tier2_with_gst,
              }),
          tax_rate: Number(r.tax_rate || r.default_tax || 18),
          warranty: r.warranty || r.default_warranty || "",
          image_key: r.image_key,
          attributes: attrs,
        });
      }
      return Response.json({
        items: rows,
        models: Array.from(modelsMap.values()),
        pagination: {
          page: p,
          limit,
          total: count?.total || 0,
          pages: Math.ceil((count?.total || 0) / limit),
        },
        filters: cleanFilters,
        facets,
      });
    }

    return Response.json({
      items: rows,
      pagination: {
        page: p,
        limit,
        total: count?.total || 0,
        pages: Math.ceil((count?.total || 0) / limit),
      },
      filters: cleanFilters,
      facets,
    });
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json(
          { error: e instanceof Error ? e.message : "Unable to load items" },
          { status: 500 },
        );
  }
}
export async function POST(req: Request) {
  try {
    const u = await requireUser(["admin"]),
      p = (await req.json()) as R;
    if (
      !p.name ||
      !(Number(p.sellingPrice) > 0) ||
      Number(p.purchaseCost) < 0
    )
      return Response.json(
        { error: "Name and valid prices are required" },
        { status: 400 },
      );
    const now = new Date().toISOString(),
      product = await env.DB.prepare(
        "INSERT INTO products(name,category,subcategory,series,brand,short_description,description,hsn,unit,tax_rate,warranty,active,created_at,updated_at)VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)RETURNING id",
      )
        .bind(
          p.name,
          p.category || "Other",
          p.subcategory || null,
          p.series || null,
          p.brand || "Noviq",
          p.shortDescription || null,
          p.description || null,
          p.hsn || null,
          p.unit || "Nos",
          Number(p.taxRate || 18),
          p.warranty || null,
          1,
          now,
          now,
        )
        .first<{ id: number }>(),
      attributes = {
        ...(p.attributes || { itemType: p.itemType || "Product" }),
        ...(p.sku && !String(p.sku).startsWith("TCM-") ? { supplierSku: p.sku } : {}),
      },
      variant = await env.DB.prepare(
        "INSERT INTO variants(product_id,sku,name,attributes,selling_price,minimum_price,purchase_cost,tax_rate,hsn,warranty,image_key,active)VALUES(?,?,?,?,?,?,?,?,?,?,?,1)RETURNING id",
      )
        .bind(
          product!.id,
          `TCM-TEMP-${crypto.randomUUID()}`,
          p.variantName || p.name,
          JSON.stringify(attributes),
          Number(p.sellingPrice),
          p.minimumPrice || null,
          Number(p.purchaseCost),
          Number(p.taxRate || 18),
          p.hsn || null,
          p.warranty || null,
          p.imageKey || p.image_key || p.image || null,
        )
        .first<{ id: number }>();
    const sku = variantSku({ category: p.category }, variant!.id);
    await env.DB.prepare("UPDATE variants SET sku=? WHERE id=?").bind(sku, variant!.id).run();
    await env.DB.prepare(
      "INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,'item_created','product',?,?)",
    )
      .bind(u.id, String(variant!.id), now)
      .run();
    return Response.json(
      { item: { productId: product!.id, variantId: variant!.id, sku } },
      { status: 201 },
    );
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json(
          { error: e instanceof Error ? e.message : "Unable to create item" },
          { status: 500 },
        );
  }
}
export async function PATCH(req: Request) {
  try {
    const u = await requireUser(["admin"]),
      p = (await req.json()) as R,
      id = Number(p.variantId),
      v = await env.DB.prepare("SELECT product_id FROM variants WHERE id=?")
        .bind(id)
        .first<{ product_id: number }>();
    if (!v) return Response.json({ error: "Item not found" }, { status: 404 });
    if (p.action === "update_pricing") {
      const sellingPrice = Number(p.sellingPrice);
      if (!(sellingPrice >= 0)) return Response.json({ error: "Valid selling price is required" }, { status: 400 });
      const purchaseCost = p.purchaseCost !== undefined && p.purchaseCost !== null && p.purchaseCost !== "" ? Number(p.purchaseCost) : undefined;
      const existing = await env.DB.prepare("SELECT attributes, purchase_cost FROM variants WHERE id=?").bind(id).first<R>();
      let attrs: any = {};
      try {
        attrs = typeof existing?.attributes === "string" ? JSON.parse(existing.attributes) : (existing?.attributes || {});
      } catch {}

      if (p.dealerDiscounts !== undefined) {
        attrs.dealerDiscounts = {
          authorizedDiscount: p.dealerDiscounts?.authorizedDiscount !== undefined && p.dealerDiscounts?.authorizedDiscount !== "" ? Number(p.dealerDiscounts.authorizedDiscount) : undefined,
          subDiscountTier1: p.dealerDiscounts?.subDiscountTier1 !== undefined && p.dealerDiscounts?.subDiscountTier1 !== "" ? Number(p.dealerDiscounts.subDiscountTier1) : undefined,
          subDiscountTier2: p.dealerDiscounts?.subDiscountTier2 !== undefined && p.dealerDiscounts?.subDiscountTier2 !== "" ? Number(p.dealerDiscounts.subDiscountTier2) : undefined,
        };
      }

      const costToSave = purchaseCost !== undefined ? purchaseCost : Number(existing?.purchase_cost || 0);

      await env.DB.prepare(
        "UPDATE variants SET selling_price=?, purchase_cost=?, attributes=? WHERE id=?"
      ).bind(sellingPrice, costToSave, JSON.stringify(attrs), id).run();

      await env.DB.prepare("UPDATE products SET updated_at=? WHERE id=?")
        .bind(new Date().toISOString(), v.product_id).run();

      await env.DB.prepare(
        "INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,'item_pricing_updated','variant',?,?)"
      ).bind(u.id, String(id), new Date().toISOString()).run();

      return Response.json({ ok: true, variantId: id, sellingPrice, purchaseCost: costToSave, attributes: attrs });
    }
    if (p.action === "archive") {
      const used = await env.DB.prepare(
        "SELECT 1 FROM quotation_items WHERE variant_id=? LIMIT 1",
      )
        .bind(id)
        .first();
      await env.DB.prepare("UPDATE variants SET active=0 WHERE id=?")
        .bind(id)
        .run();
      await env.DB.prepare(
        "UPDATE products SET active=0,updated_at=? WHERE id=?",
      )
        .bind(new Date().toISOString(), v.product_id)
        .run();
      return Response.json({ ok: true, archived: true, used: !!used });
    }
    if (p.action === "update_image" || ((p.imageKey !== undefined || p.image_key !== undefined || p.image !== undefined) && !p.name)) {
      const imgKey = p.imageKey || p.image_key || p.image || null;
      await env.DB.prepare("UPDATE variants SET image_key=? WHERE id=?").bind(imgKey, id).run();
      await env.DB.prepare("UPDATE products SET updated_at=? WHERE id=?").bind(new Date().toISOString(), v.product_id).run();
      await env.DB.prepare(
        "INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,'item_image_updated','product',?,?)",
      )
        .bind(u.id, String(id), new Date().toISOString())
        .run();
      return Response.json({ ok: true, imageKey: imgKey });
    }
    // Keep what the form does not edit (module, source price list, ...) and
    // remember which supplier line the item came from, so an edit never drops
    // it from (or adds it to) the dealer catalogue by accident.
    const before = await env.DB.prepare(
      "SELECT v.sku,v.name,v.attributes,p.name product_name,p.series,p.brand FROM variants v JOIN products p ON p.id=v.product_id WHERE v.id=?",
    )
      .bind(id)
      .first<R>();
    let beforeAttrs: R = {};
    try {
      beforeAttrs = typeof before?.attributes === "string" ? JSON.parse(before.attributes || "{}") : before?.attributes || {};
    } catch {}
    const attributes: R = {
      ...beforeAttrs,
      ...(p.attributes || {}),
      ...(p.sku && !String(p.sku).startsWith("TCM-") ? { supplierSku: p.sku } : {}),
    };
    const requested = String(p.attributes?.dealerSupplier ?? "").toUpperCase();
    if (["A", "B", "NONE"].includes(requested)) attributes.dealerSupplier = requested;
    else {
      // Automatic: follow the price list the item was imported from.
      const unpinned = { ...beforeAttrs };
      delete unpinned.dealerSupplier;
      const code = before ? dealerSupplierCode({ ...before, attributes: unpinned, name: before.product_name || before.name }) : "";
      if (code) attributes.dealerSupplier = code;
      else delete attributes.dealerSupplier;
    }
    const sku = variantSku({ category: p.category }, id);
    await env.DB.prepare(
      "UPDATE products SET name=?,category=?,subcategory=?,brand=?,series=?,short_description=?,description=?,hsn=?,unit=?,tax_rate=?,warranty=?,active=?,updated_at=? WHERE id=?",
    )
      .bind(
        p.name,
        p.category,
        p.subcategory || null,
        p.brand,
        p.series || null,
        p.shortDescription || null,
        p.description || null,
        p.hsn || null,
        p.unit || "Nos",
        Number(p.taxRate),
        p.warranty || null,
        p.active ? 1 : 0,
        new Date().toISOString(),
        v.product_id,
      )
      .run();
    const finalImageKey = p.imageKey !== undefined ? (p.imageKey || null) : (p.image_key !== undefined ? (p.image_key || null) : (p.image !== undefined ? (p.image || null) : null));
    await env.DB.prepare(
      "UPDATE variants SET sku=?,name=?,attributes=?,selling_price=?,minimum_price=?,purchase_cost=?,tax_rate=?,hsn=?,warranty=?,image_key=?,active=? WHERE id=?",
    )
      .bind(
        sku,
        p.variantName || p.name,
        JSON.stringify(attributes),
        Number(p.sellingPrice),
        p.minimumPrice || null,
        Number(p.purchaseCost),
        Number(p.taxRate),
        p.hsn || null,
        p.warranty || null,
        finalImageKey,
        p.active ? 1 : 0,
        id,
      )
      .run();
    await env.DB.prepare(
      "INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,'item_updated','product',?,?)",
    )
      .bind(u.id, String(id), new Date().toISOString())
      .run();
    return Response.json({ ok: true });
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json({ error: "Unable to update item" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requireUser(["admin"]);
    const url = new URL(req.url);
    const variantId = url.searchParams.get("variantId") || url.searchParams.get("id");
    if (!variantId) return Response.json({ error: "Item variant ID is required" }, { status: 400 });
    const id = Number(variantId);
    const v = await env.DB.prepare("SELECT product_id, sku FROM variants WHERE id=?").bind(id).first<{ product_id: number; sku: string }>();
    if (!v) return Response.json({ error: "Item not found" }, { status: 404 });

    // Check whether the item is referenced in existing quotations or invoices
    const qCount = await env.DB.prepare("SELECT COUNT(*) n FROM quotation_items WHERE variant_id=?").bind(id).first<{ n: number }>().catch(() => ({ n: 0 }));
    let invCount: any = { n: 0 };
    try {
      invCount = await env.DB.prepare("SELECT COUNT(*) n FROM tax_invoice_items WHERE sku=?").bind(v.sku).first<{ n: number }>();
    } catch {}

    const quoteRef = Number(qCount?.n || 0);
    const invRef = Number(invCount?.n || 0);
    const isReferenced = quoteRef > 0 || invRef > 0;

    if (isReferenced) {
      // Preserve historical transactions and snapshots: deactivate/archive instead of cascade deleting
      await env.DB.prepare("UPDATE variants SET active=0 WHERE id=?").bind(id).run();
      const activeVariants = await env.DB.prepare("SELECT COUNT(*) n FROM variants WHERE product_id=? AND active=1").bind(v.product_id).first<{ n: number }>();
      if (!activeVariants?.n) {
        await env.DB.prepare("UPDATE products SET active=0, updated_at=? WHERE id=?").bind(new Date().toISOString(), v.product_id).run();
      }
      await env.DB.prepare(
        "INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,'item_deactivated_has_history','variant',?,?)"
      ).bind(u.id, String(id), new Date().toISOString()).run();

      return Response.json({
        ok: true,
        archived: true,
        referenced: true,
        message: `Item is referenced in ${quoteRef} quotation(s) and ${invRef} invoice(s). It has been deactivated to preserve historical transactions and their original pricing.`
      });
    }

    // Item has no historical references: safe to permanently delete
    const otherVariants = await env.DB.prepare("SELECT COUNT(*) n FROM variants WHERE product_id=? AND id!=?").bind(v.product_id, id).first<{ n: number }>();
    await env.DB.prepare("DELETE FROM variants WHERE id=?").bind(id).run();
    if (!otherVariants?.n) {
      await env.DB.prepare("DELETE FROM products WHERE id=?").bind(v.product_id).run();
    }
    await env.DB.prepare(
      "INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,'item_deleted','variant',?,?)"
    ).bind(u.id, String(id), new Date().toISOString()).run();

    return Response.json({ ok: true, deleted: true, message: "Item deleted successfully." });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to delete item" }, { status: 500 });
  }
}
