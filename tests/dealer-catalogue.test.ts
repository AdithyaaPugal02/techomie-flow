// Dealer catalogue rules: only the two NOVIQ supplier lines are shown to
// dealers, and nothing a dealer receives names those suppliers.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { catalog } from "../app/catalog-data";
import {
  dealerSupplierCode,
  isDealerCatalogItem,
  dealerSku,
  undoDealerSku,
  dealerImagePath,
  sanitizeProductForDealer,
  redactForDealer,
  calculateDealerDiscount,
} from "../lib/dealer-pricing";

const leak = /phlipton|philpton|varni|autozon/i;
let checks = 0;
const ok = (cond: unknown, msg: string) => {
  assert.ok(cond, msg);
  checks++;
};

// 1. Every Phlipton and Varni price-list item is in the dealer catalogue, nothing else is.
for (const item of catalog) {
  const row = { ...item, attributes: { source: item.source, supplierSku: item.supplierSku } };
  const expected = item.id.startsWith("PH") ? "A" : item.id.startsWith("VN") ? "B" : "";
  assert.equal(dealerSupplierCode(row), expected, `${item.id} supplier line`);
  checks++;
}
ok(catalog.filter((x) => isDealerCatalogItem({ ...x, attributes: { source: x.source } })).length === 2696, "2696 dealer items");

// 1b. Live records use the company SKU (TCM-...) with the price-list code in attributes.
const live = (supplierSku: string, source: string, extra: Record<string, unknown> = {}) => ({
  sku: "TCM-SW-NVQ-TT-NA-NA-NA-2378",
  name: "Noviq Titan 6 Switch Panel",
  series: "Noviq Titan",
  brand: "Noviq",
  attributes: JSON.stringify({ itemType: "Product", supplierSku, source }),
  ...extra,
});
ok(dealerSupplierCode(live("NQ-PH-003-PN-TN-2M-6S", "Supplier catalogue May 2026")) === "A", "live Phlipton row");
ok(dealerSupplierCode(live("NQ-RE-2-001-WI-ACR", "Noviq Master Price List 2026", { series: "Royal Edge" })) === "B", "live Varni row");
ok(dealerSupplierCode(live("NQ-AZ-BB-AZAFLAC19A", "Autozon Price List 2025", { name: "AUTOZON ALARM", series: "Autozon" })) === "", "live Autozon row");
ok(dealerSupplierCode({ sku: "TCM-IN-GEN-0001", name: "Installation charge", brand: "Noviq", attributes: '{"itemType":"Installation"}' }) === "", "hand-added row");

// 1c. Authorised-dealer rates follow the same lines (40% A, 30% B by default).
ok(calculateDealerDiscount(live("NQ-PH-126-PN-CURM-1-2Z", "Supplier catalogue May 2026", { name: "Noviq 1.2Nm Curtain Motor", series: "Noviq", sku: "TCM-CT-NVQ-NOV-NA-ZB-NA-2503" }), "authorized") === 40, "live A rate");
ok(calculateDealerDiscount(live("NQ-RE-2-001-WI-ACR", "Noviq Master Price List 2026", { series: "Royal Edge" }), "authorized") === 30, "live B rate");

// 2. An admin pin wins over the price list.
ok(dealerSupplierCode({ sku: "TCM-1", name: "Hand made", attributes: { dealerSupplier: "A" } }) === "A", "pinned A");
ok(dealerSupplierCode({ sku: "NQ-RE-1", name: "Panel", attributes: '{"dealerSupplier":"NONE"}' }) === "", "pinned none");

// 3. Dealer SKUs hide the supplier prefixes and map back for lookups.
for (const item of catalog) {
  const masked = dealerSku(item.sku);
  ok(!/^NQ-PH-|-PN-/i.test(masked), `masked ${item.sku}`);
  assert.equal(undoDealerSku(masked), item.sku, `round trip ${item.sku}`);
}

// 4. Image paths: neutral folders, every catalogue image exists, legacy paths are rewritten.
for (const item of catalog) {
  ok(!leak.test(item.image) || item.id.startsWith("AZ"), `image folder ${item.image}`);
  ok(fs.existsSync(path.join(process.cwd(), "public", item.image)), `image file ${item.image}`);
}
assert.equal(dealerImagePath("/products/phlipton/041-pn-lxr-4m-4-0-0-1u-pn-lxr-4m-4-0-0-1ul.webp"), "/products/cat-a/041-lxr-4m-4-0-0-1u-lxr-4m-4-0-0-1ul.webp");
assert.equal(dealerImagePath("/products/varni/re-1.webp"), "/products/noviq/re-1.webp");
checks += 2;

// 5. What a dealer receives for a product or a saved quotation carries no supplier details.
const ph = catalog.find((x) => x.id.startsWith("PH"))!;
const productForDealer = sanitizeProductForDealer({
  ...ph,
  image_key: ph.image.replace("/cat-a/", "/phlipton/"),
  purchase_cost: 100,
  attributes: JSON.stringify({ source: ph.source, supplierSku: "PN-TN-2M", technology: "ZigBee", sourceSheet: "Phlipton" }),
});
ok(!leak.test(JSON.stringify(productForDealer)) && !/-PN-|NQ-PH-/i.test(JSON.stringify(productForDealer)), "sanitized product");
ok(productForDealer.purchase_cost === undefined && productForDealer.attributes.technology === "ZigBee", "costs dropped, attributes kept");
const snapshot = redactForDealer({ floors: [{ rooms: [{ items: [{ sku: ph.sku, image: "/products/phlipton/001-pn-tn-2m-sk.webp", source: ph.source, supplierSku: "PN-1", name: "Noviq Titan" }] }] }] });
ok(!leak.test(JSON.stringify(snapshot)) && !/-PN-|NQ-PH-|-pn-/i.test(JSON.stringify(snapshot)), "redacted snapshot");

console.log(`dealer catalogue: ${checks} checks passed`);
