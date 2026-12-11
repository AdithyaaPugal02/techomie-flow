/**
 * Additional (quotation-level) discount.
 *
 * Stored on the quotation snapshot as `additionalDiscount`:
 *   { type: "percent" | "amount", value: number, label?: string }
 *
 * It is applied after the line discounts, on the taxable (ex-GST) value, and
 * GST is reduced pro rata, as if the discount were spread over every line in
 * proportion to its taxable value. Everything that totals a quotation (the
 * workspace, the dealer autosave, clones of old revisions, project P&L and
 * invoices raised from a quote) goes through these helpers so they agree.
 */

export type AdditionalDiscountType = "percent" | "amount";
export interface AdditionalDiscount {
  type: AdditionalDiscountType;
  value: number;
  label?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- snapshots are untyped JSON
type R = Record<string, any>;

export const DEFAULT_ADDITIONAL_DISCOUNT_LABEL = "Additional discount";

/** Reads the discount off a snapshot. (The older `quoteDiscount` field was never applied, so it is ignored.) */
export function readAdditionalDiscount(snap: R | null | undefined): AdditionalDiscount | null {
  const raw = snap?.additionalDiscount;
  if (raw && typeof raw === "object") {
    const value = Math.max(0, Number(raw.value) || 0);
    if (!value) return null;
    const type: AdditionalDiscountType = raw.type === "amount" ? "amount" : "percent";
    return { type, value: type === "percent" ? Math.min(100, value) : value, label: String(raw.label || "").trim() || undefined };
  }
  return null;
}

/** ₹ value of the additional discount on a given taxable (after line discounts) total. */
export function additionalDiscountAmount(snap: R | null | undefined, taxableBefore: number): number {
  const d = readAdditionalDiscount(snap);
  const base = Math.max(0, Number(taxableBefore) || 0);
  if (!d || !base) return 0;
  const amount = d.type === "percent" ? (base * d.value) / 100 : d.value;
  return Math.round(Math.min(base, amount) * 100) / 100;
}

/** Fraction (0..1) of each line's taxable value that the additional discount removes. */
export function additionalDiscountRatio(snap: R | null | undefined, taxableBefore: number): number {
  const base = Math.max(0, Number(taxableBefore) || 0);
  if (!base) return 0;
  return additionalDiscountAmount(snap, base) / base;
}

export function additionalDiscountLabel(snap: R | null | undefined): string {
  const d = readAdditionalDiscount(snap);
  if (!d) return DEFAULT_ADDITIONAL_DISCOUNT_LABEL;
  const name = d.label || DEFAULT_ADDITIONAL_DISCOUNT_LABEL;
  return d.type === "percent" ? `${name} (${Number(d.value.toFixed(2))}%)` : name;
}
