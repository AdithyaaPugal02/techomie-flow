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
export function isInternalPhlipton(item: any): boolean {
  if (!item) return false;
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

export function sanitizeProductForDealer(item: any): any {
  if (!item) return item;
  const clean = { ...item };

  // Strict Brand Enforcement:
  clean.brand = "NOVIQ";

  // Sanitize text fields
  if (clean.name) clean.name = sanitizeTextForCustomerAndDealer(String(clean.name));
  if (clean.description) clean.description = sanitizeTextForCustomerAndDealer(String(clean.description));
  if (clean.short_description) clean.short_description = sanitizeTextForCustomerAndDealer(String(clean.short_description));
  if (clean.series) clean.series = sanitizeTextForCustomerAndDealer(String(clean.series));

  // Sanitize image paths so supplier names are never exposed
  if (clean.image_key) {
    clean.image_key = String(clean.image_key)
      .replace(/phlipton/gi, "cat-a")
      .replace(/varni/gi, "cat-b");
  }
  if (clean.image) {
    clean.image = String(clean.image)
      .replace(/phlipton/gi, "cat-a")
      .replace(/varni/gi, "cat-b");
  }

  // Strip internal procurement and supplier metadata
  delete clean.purchase_cost;
  delete clean.purchaseCost;
  delete clean.buying_price;
  delete clean.buyingPrice;
  delete clean.minimum_price;
  delete clean.minimumPrice;
  delete clean.supplier;
  delete clean.supplier_id;
  delete clean.supplierId;
  delete clean.supplier_name;
  delete clean.supplierName;
  delete clean.supplier_sku;
  delete clean.supplierSku;
  delete clean.margin;
  delete clean.profit;
  delete clean.sourceData;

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
