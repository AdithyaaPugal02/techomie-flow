/* eslint-disable @typescript-eslint/no-explicit-any -- untyped product rows and JSON attributes, as in the API routes */
import { getDb } from "../db";
import { settings, dealerInvoiceSequences } from "../db/schema";
import { eq } from "drizzle-orm";

export type DealerTier = "main_dealer" | "authorized" | "sub_dealer";

export const DEALER_TIERS: DealerTier[] = ["main_dealer", "authorized", "sub_dealer"];

/** Anything unknown falls back to the lowest tier. */
export function normalizeDealerTier(value: unknown): DealerTier {
  return value === "main_dealer" || value === "authorized" ? value : "sub_dealer";
}

export function dealerTierLabel(tier: unknown): string {
  const t = normalizeDealerTier(tier);
  return t === "main_dealer" ? "Main Dealership" : t === "authorized" ? "Authorised Dealer" : "Sub Dealer";
}

export interface DealerDiscountConfig {
  mainDealer: {
    discount: number;
  };
  authorized: {
    phliptonDiscount: number;
    varniDiscount: number;
    otherDiscount: number;
  };
  subDealer: {
    threshold: number;
    tier1Discount: number;
    tier2Discount: number;
  };
}

export const DEFAULT_DEALER_DISCOUNT_CONFIG: DealerDiscountConfig = {
  mainDealer: {
    discount: 45,
  },
  authorized: {
    phliptonDiscount: 40,
    varniDiscount: 30,
    otherDiscount: 0,
  },
  subDealer: {
    threshold: 200000,
    tier1Discount: 20,
    tier2Discount: 25,
  },
};

/**
 * Internal Supplier Category Detection:
 * NOTE: Varni and Phlipton are internal supplier classifications ONLY.
 * They are NEVER displayed to dealers or end customers.
 */
function pinnedSupplier(item: any): string {
  let attrs: any = item?.attributes;
  if (typeof attrs === "string") {
    try { attrs = JSON.parse(attrs || "{}"); } catch { attrs = {}; }
  }
  return String(attrs?.dealerSupplier ?? item?.dealerSupplier ?? "").toUpperCase();
}

export function isInternalPhlipton(item: any): boolean {
  if (!item) return false;
  const pinned = pinnedSupplier(item);
  if (pinned === "A") return true;
  if (pinned === "B" || pinned === "NONE") return false;
  // The price list the item came from decides first.
  const line = dealerSupplierCode(item);
  if (line) return line === "A";
  const name = String(item.name || item.customer_name || item.procurement_name || "").toLowerCase();
  const series = String(item.series || "").toLowerCase();
  const brand = String(item.brand || "").toLowerCase();
  const sku = String(item.sku || item.internal_item_id || "").toUpperCase();
  const supplierSku = String(item.supplierSku || item.supplier_sku || "").toUpperCase();
  const source = String(item.source || "").toLowerCase();
  const desc = String(item.description || item.short_description || "").toLowerCase();
  const text = `${name} ${series} ${brand} ${sku} ${supplierSku} ${source} ${desc}`;

  return (
    text.includes("phlipton") ||
    text.includes("philpton") ||
    series.includes("titan") ||
    name.includes("titan") ||
    series.includes("luxeray") ||
    name.includes("luxeray") ||
    sku.startsWith("PN-") ||
    sku.startsWith("PH-") ||
    sku.startsWith("NQ-PH-") ||
    sku.includes("-TT-") ||
    sku.includes("-LX-") ||
    supplierSku.startsWith("PN-")
  );
}

export function isInternalVarni(item: any): boolean {
  if (!item) return false;
  const pinned = pinnedSupplier(item);
  if (pinned === "B") return true;
  if (pinned === "A" || pinned === "NONE") return false;
  const line = dealerSupplierCode(item);
  if (line) return line === "B";
  if (isInternalPhlipton(item)) return false;
  const name = String(item.name || item.customer_name || item.procurement_name || "").toLowerCase();
  const series = String(item.series || "").toLowerCase();
  const brand = String(item.brand || "").toLowerCase();
  const sku = String(item.sku || item.internal_item_id || "").toUpperCase();
  const category = String(item.category || "").toLowerCase();
  const subcategory = String(item.subcategory || "").toLowerCase();
  const source = String(item.source || "").toLowerCase();
  const desc = String(item.description || item.short_description || "").toLowerCase();
  const text = `${name} ${series} ${brand} ${sku} ${category} ${subcategory} ${source} ${desc}`;

  return (
    text.includes("varni") ||
    text.includes("fan") ||
    name.includes("fan") ||
    series.includes("fan") ||
    category.includes("fan") ||
    subcategory.includes("fan") ||
    series.includes("royal edge") ||
    series.includes("edge") ||
    series.includes("touch") ||
    sku.includes("-RE-") ||
    sku.includes("-EDG-") ||
    sku.includes("-TP-") ||
    category.includes("smart switches")
  );
}

/**
 * Critical Sanitization:
 * Supplier names must NEVER be exposed to dealers or end customers.
 * All customer and dealer-facing product branding is strictly NOVIQ.
 */
export function sanitizeTextForCustomerAndDealer(text: string): string {
  if (!text) return "";
  return text
    .replace(/phlipton/gi, "Noviq")
    .replace(/philpton/gi, "Noviq")
    .replace(/varni/gi, "Noviq")
    .replace(/\bPN-/g, "NQ-")
    .replace(/\bVR-/g, "NQ-");
}

/** Product image paths without supplier folder names. */
export function dealerImagePath(value: unknown): string {
  return String(value ?? "")
    .replace(/\/products\/(phlipton|philpton)\//gi, "/products/cat-a/")
    .replace(/\/products\/varni\//gi, "/products/noviq/")
    .replace(/\/products\/cat-a\/[^?#]*/gi, (m) => m.replace(/(\/|-)pn-/gi, "$1"))
    .replace(/phlipton|philpton/gi, "cat-a")
    .replace(/varni/gi, "cat-b");
}

/** Product attributes a dealer may see; everything else (source price list, supplier SKU, internal codes) is dropped. */
const DEALER_ATTRIBUTE_KEYS = ["itemType", "module", "technology", "material", "finish", "layoutCode", "panelColour", "frameColour", "colour", "color"];

export function dealerAttributes(raw: unknown): Record<string, any> {
  let attrs: any = raw;
  if (typeof attrs === "string") {
    try { attrs = JSON.parse(attrs || "{}"); } catch { attrs = {}; }
  }
  const out: Record<string, any> = {};
  for (const key of DEALER_ATTRIBUTE_KEYS) {
    const v = attrs?.[key];
    if (v !== undefined && v !== null && v !== "") out[key] = typeof v === "string" ? sanitizeTextForCustomerAndDealer(v) : v;
  }
  return out;
}

/**
 * Which supplier line an item belongs to: "A" (Phlipton), "B" (Varni) or ""
 * (anything else, e.g. Autozon or items added by hand). An admin can pin it
 * with attributes.dealerSupplier.
 */
export function dealerSupplierCode(item: any): "A" | "B" | "" {
  if (!item) return "";
  let attrs: any = item.attributes;
  if (typeof attrs === "string") {
    try { attrs = JSON.parse(attrs || "{}"); } catch { attrs = {}; }
  }
  const pinned = String(attrs?.dealerSupplier ?? item.dealerSupplier ?? "").toUpperCase();
  if (pinned === "A" || pinned === "B") return pinned;
  if (pinned === "NONE") return "";
  // Live records carry the company SKU (TCM-...); the price-list code is kept
  // in attributes.supplierSku. Catalogue imports use the price-list code as SKU.
  const codes = [item.sku, item.internal_item_id, attrs?.supplierSku, item.supplierSku, item.supplier_sku]
    .map((x) => String(x || "").toUpperCase())
    .filter(Boolean);
  const image = String(item.image_key || item.image || item.imageKey || "").toLowerCase();
  const text = `${item.name || ""} ${item.customer_name || ""} ${item.series || ""} ${item.brand || ""} ${attrs?.source || ""}`.toLowerCase();
  if (text.includes("autozon") || codes.some((c) => c.startsWith("NQ-AZ-"))) return "";
  if (
    text.includes("phlipton") || text.includes("philpton") || text.includes("supplier catalogue") ||
    codes.some((c) => c.startsWith("NQ-PH-") || c.startsWith("NQ-CA-") || c.startsWith("PN-")) ||
    image.includes("/products/phlipton/") || image.includes("/products/cat-a/")
  ) return "A";
  if (
    text.includes("varni") || text.includes("noviq master price list") ||
    codes.some((c) => c.startsWith("NQ-"))
  ) return "B";
  return "";
}

/**
 * SKU as shown to dealers: the internal supplier prefix codes are swapped for
 * neutral ones. undoDealerSku() turns it back for lookups.
 */
export function dealerSku(value: unknown): string {
  return String(value ?? "")
    .replace(/^NQ-PH-(\d+)-PN-/i, "NQ-CA-$1-CA-")
    .replace(/^NQ-PH-/i, "NQ-CA-");
}
export function undoDealerSku(value: unknown): string {
  return String(value ?? "")
    .replace(/^NQ-CA-(\d+)-CA-/i, "NQ-PH-$1-PN-")
    .replace(/^NQ-CA-/i, "NQ-PH-");
}

const DEALER_HIDDEN_KEYS = new Set(["source", "sourceSheet", "sourcePage", "supplierSku", "supplier_sku", "dealerSupplier", "internal_supplier", "procurement_name", "procurementName"]);
/** Deep clean of a saved quotation/invoice snapshot before a dealer sees it. */
export function redactForDealer(value: any): any {
  if (Array.isArray(value)) return value.map(redactForDealer);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (DEALER_HIDDEN_KEYS.has(k)) continue;
    if (k === "sku" && typeof v === "string") out[k] = dealerSku(v);
    else if ((k === "image" || k === "imageKey" || k === "image_key") && typeof v === "string") out[k] = dealerImagePath(v);
    else out[k] = redactForDealer(v);
  }
  return out;
}

/** Dealers only see the two NOVIQ supplier lines. */
export const isDealerCatalogItem = (item: any) => dealerSupplierCode(item) !== "";

/**
 * SQL version of isDealerCatalogItem for queries over `products p JOIN variants v`.
 * Works on SQLite and Postgres.
 */
// attributes is JSON text; spaces are stripped so both compact and spaced
// JSON match, and nothing is cast (a malformed row cannot break the query).
const ATTRS_SQL = "UPPER(REPLACE(COALESCE(v.attributes,''),' ',''))";
export const DEALER_CATALOG_SQL = `(
  ${ATTRS_SQL} NOT LIKE '%"DEALERSUPPLIER":"NONE"%'
  AND LOWER(COALESCE(p.name,'') || ' ' || COALESCE(p.series,'') || ' ' || COALESCE(p.brand,'') || ' ' || COALESCE(v.attributes,'')) NOT LIKE '%autozon%'
  AND UPPER(COALESCE(v.sku,'')) NOT LIKE 'NQ-AZ-%'
  AND ${ATTRS_SQL} NOT LIKE '%"SUPPLIERSKU":"NQ-AZ-%'
  AND (
    ${ATTRS_SQL} LIKE '%"DEALERSUPPLIER":"A"%'
    OR ${ATTRS_SQL} LIKE '%"DEALERSUPPLIER":"B"%'
    OR UPPER(COALESCE(v.sku,'')) LIKE 'NQ-%'
    OR ${ATTRS_SQL} LIKE '%"SUPPLIERSKU":"NQ-%'
    OR ${ATTRS_SQL} LIKE '%"SUPPLIERSKU":"PN-%'
    OR ${ATTRS_SQL} LIKE '%NOVIQMASTERPRICELIST%'
    OR ${ATTRS_SQL} LIKE '%SUPPLIERCATALOGUE%'
    OR LOWER(COALESCE(v.attributes,'') || ' ' || COALESCE(p.brand,'')) LIKE '%phlipton%'
    OR LOWER(COALESCE(v.attributes,'') || ' ' || COALESCE(p.brand,'')) LIKE '%varni%'
    OR LOWER(COALESCE(v.image_key,'')) LIKE '/products/phlipton/%'
    OR LOWER(COALESCE(v.image_key,'')) LIKE '/products/cat-a/%'
  )
)`;

export function sanitizeProductForDealer(item: any): any {
  if (!item) return item;
  const clean = { ...item };

  // Strict Brand Enforcement:
  clean.brand = "NOVIQ";

  // Sanitize text fields
  for (const key of ["name", "variant_name", "customer_name", "description", "short_description", "series", "variantSummary"]) {
    if (clean[key]) clean[key] = sanitizeTextForCustomerAndDealer(String(clean[key]));
  }

  // Image paths must not reveal supplier folders
  for (const key of ["image_key", "image", "imageKey"]) {
    if (clean[key]) clean[key] = dealerImagePath(clean[key]);
  }
  for (const key of ["sku", "internal_item_id"]) {
    if (clean[key]) clean[key] = dealerSku(clean[key]);
  }

  // Only neutral attributes (no source price list or supplier codes)
  if ("attributes" in clean) clean.attributes = dealerAttributes(clean.attributes);

  // Strip internal procurement and supplier metadata
  for (const key of [
    "purchase_cost", "purchaseCost", "buying_price", "buyingPrice", "minimum_price", "minimumPrice",
    "supplier", "supplier_id", "supplierId", "supplier_name", "supplierName", "supplier_sku", "supplierSku",
    "supplier_model", "net_buying_price", "procurement_name", "internal_code", "source", "sourceSheet",
    "sourcePage", "source_sheet", "source_page", "internal_supplier", "dealerSupplier",
    "margin", "profit", "sourceData",
  ]) delete clean[key];

  return clean;
}

/**
 * Fetch Admin Dealer Discount Configuration from settings
 */
export async function getDealerDiscountConfig(): Promise<DealerDiscountConfig> {
  try {
    const db = getDb();
    const rows = await db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, "dealer_discount_config"))
      .limit(1);

    if (rows[0]?.value) {
      const val = typeof rows[0].value === "string" ? JSON.parse(rows[0].value) : rows[0].value;
      return {
        mainDealer: {
          discount: Number(val?.mainDealer?.discount ?? DEFAULT_DEALER_DISCOUNT_CONFIG.mainDealer.discount),
        },
        authorized: {
          phliptonDiscount: Number(val?.authorized?.phliptonDiscount ?? DEFAULT_DEALER_DISCOUNT_CONFIG.authorized.phliptonDiscount),
          varniDiscount: Number(val?.authorized?.varniDiscount ?? DEFAULT_DEALER_DISCOUNT_CONFIG.authorized.varniDiscount),
          otherDiscount: Number(val?.authorized?.otherDiscount ?? DEFAULT_DEALER_DISCOUNT_CONFIG.authorized.otherDiscount),
        },
        subDealer: {
          threshold: Number(val?.subDealer?.threshold ?? DEFAULT_DEALER_DISCOUNT_CONFIG.subDealer.threshold),
          tier1Discount: Number(val?.subDealer?.tier1Discount ?? DEFAULT_DEALER_DISCOUNT_CONFIG.subDealer.tier1Discount),
          tier2Discount: Number(val?.subDealer?.tier2Discount ?? DEFAULT_DEALER_DISCOUNT_CONFIG.subDealer.tier2Discount),
        },
      };
    }
  } catch (err) {
    console.warn("Unable to read dealer_discount_config from DB, using defaults", err);
  }
  return DEFAULT_DEALER_DISCOUNT_CONFIG;
}

/**
 * Secure Server-side Discount Calculator
 */
export function calculateDealerDiscount(
  item: any,
  dealerTier: DealerTier | string = "sub_dealer",
  grossEligibleValue: number = 0,
  customDiscounts?: any,
  config: DealerDiscountConfig = DEFAULT_DEALER_DISCOUNT_CONFIG
): number {
  const itemAttrs = typeof item?.attributes === "string" ? (() => { try { return JSON.parse(item.attributes); } catch { return {}; } })() : (item?.attributes || {});
  const itemDiscounts = item?.dealerDiscounts || itemAttrs?.dealerDiscounts;

  // Main dealerships get one flat rate on every product.
  if (dealerTier === "main_dealer") {
    const rate = customDiscounts?.mainDiscount;
    return Number(rate !== undefined && rate !== null && rate !== "" ? rate : config.mainDealer?.discount ?? 45);
  }

  if (dealerTier === "authorized") {
    if (itemDiscounts?.authorizedDiscount !== undefined && itemDiscounts.authorizedDiscount !== null && itemDiscounts.authorizedDiscount !== "") {
      return Number(itemDiscounts.authorizedDiscount);
    }
    const phliptonRate = Number(customDiscounts?.phliptonDiscount ?? config.authorized.phliptonDiscount);
    const varniRate = Number(customDiscounts?.varniDiscount ?? config.authorized.varniDiscount);
    const otherRate = Number(customDiscounts?.otherDiscount ?? config.authorized.otherDiscount);

    if (isInternalPhlipton(item)) return phliptonRate;
    if (isInternalVarni(item)) return varniRate;
    return otherRate;
  }

  // Sub Dealer calculation based on quotation product value threshold
  const threshold = Number(customDiscounts?.threshold ?? config.subDealer?.threshold ?? 200000);
  const tier1 = itemDiscounts?.subDiscountTier1 !== undefined && itemDiscounts.subDiscountTier1 !== null && itemDiscounts.subDiscountTier1 !== ""
    ? Number(itemDiscounts.subDiscountTier1)
    : Number(customDiscounts?.tier1Discount ?? config.subDealer?.tier1Discount ?? 20);
  const tier2 = itemDiscounts?.subDiscountTier2 !== undefined && itemDiscounts.subDiscountTier2 !== null && itemDiscounts.subDiscountTier2 !== ""
    ? Number(itemDiscounts.subDiscountTier2)
    : Number(customDiscounts?.tier2Discount ?? config.subDealer?.tier2Discount ?? 25);

  return grossEligibleValue > threshold ? tier2 : tier1;
}

export function calculateDealerPrice(basePrice: number, discountPercent: number): number {
  const disc = (Number(basePrice || 0) * Number(discountPercent || 0)) / 100;
  return Math.round((Number(basePrice || 0) - disc) * 100) / 100;
}

/**
 * Generate Next Unique Dealer Invoice Number
 * Format: DLR-{DEALER_CODE}/{FY}/{0001}
 * Ensures complete separation from Techomie Flow's standard company invoices (TSD/...).
 */
export async function getNextDealerInvoiceNumber(
  db: any,
  dealerId: string,
  financialYear: string,
  dealerIdentifier: string = ""
): Promise<string> {
  const cleanCode = (dealerIdentifier || dealerId.slice(0, 6)).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const prefix = `DLR-${cleanCode || "HQ"}`;

  // Use raw sqlite query on db or queryRows
  try {
    const existing = await db
      .select({ lastNumber: dealerInvoiceSequences.lastNumber })
      .from(dealerInvoiceSequences)
      .where(eq(dealerInvoiceSequences.dealerId, dealerId))
      .limit(1);

    let nextNum = 1;
    const now = new Date().toISOString();
    if (existing.length > 0) {
      nextNum = Number(existing[0].lastNumber || 0) + 1;
      await db
        .update(dealerInvoiceSequences)
        .set({ lastNumber: nextNum, updatedAt: now })
        .where(eq(dealerInvoiceSequences.dealerId, dealerId));
    } else {
      await db
        .insert(dealerInvoiceSequences)
        .values({
          dealerId,
          financialYear,
          lastNumber: nextNum,
          updatedAt: now,
        });
    }

    return `${prefix}/${financialYear}/${String(nextNum).padStart(4, "0")}`;
  } catch (err) {
    console.error("Error creating dealer invoice sequence, falling back:", err);
    const fallbackSeq = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}/${financialYear}/${fallbackSeq}`;
  }
}
