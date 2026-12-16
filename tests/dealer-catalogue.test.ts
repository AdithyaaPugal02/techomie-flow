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
