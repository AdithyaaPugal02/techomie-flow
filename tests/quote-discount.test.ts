import {
  additionalDiscountAmount,
  additionalDiscountLabel,
  additionalDiscountRatio,
  readAdditionalDiscount,
} from "../lib/quote-discount";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("Assertion failed: " + msg);
}

console.log("=== Testing quotation additional discount ===");

assert(readAdditionalDiscount({}) === null, "no discount by default");
assert(readAdditionalDiscount({ quoteDiscount: 500 }) === null, "legacy quoteDiscount is not applied");
assert(additionalDiscountAmount({ additionalDiscount: { type: "percent", value: 0 } }, 1000) === 0, "zero value is no discount");

const pct = { additionalDiscount: { type: "percent", value: 5 } };
assert(additionalDiscountAmount(pct, 10000) === 500, "5% of 10,000 is 500");
assert(additionalDiscountRatio(pct, 10000) === 0.05, "5% ratio");
assert(additionalDiscountLabel(pct) === "Additional discount (5%)", "percent label");

const amt = { additionalDiscount: { type: "amount", value: 1250, label: "Festive offer" } };
assert(additionalDiscountAmount(amt, 10000) === 1250, "fixed ₹1,250");
assert(additionalDiscountLabel(amt) === "Festive offer", "custom label");
assert(additionalDiscountAmount(amt, 1000) === 1000, "fixed amount capped at taxable value");

assert(additionalDiscountAmount({ additionalDiscount: { type: "percent", value: 150 } }, 2000) === 2000, "percent capped at 100");
assert(additionalDiscountAmount({ additionalDiscount: { type: "percent", value: -5 } }, 2000) === 0, "negative ignored");

// GST is reduced pro rata: 10,000 taxable at 18% with 5% extra -> 9,500 + 1,710 = 11,210
const taxable = 10000, tax = 1800, keep = 1 - additionalDiscountRatio(pct, taxable);
assert(Math.round((taxable * keep + tax * keep) * 100) / 100 === 11210, "grand total after 5% extra discount");

console.log("✓ Additional discount passed");
