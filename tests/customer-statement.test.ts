import { buildStatement } from "../lib/customer-statement";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("Assertion failed: " + msg);
}

console.log("=== Testing customer statement ===");

const invoices = [
  { id: "a", number: "TSD/25-26/001", invoice_date: "2026-03-20", due_date: "2026-04-05", grand_total: 10000, status: "Paid", locked_at: "x" },
  { id: "b", number: "TSD/26-27/004", invoice_date: "2026-12-02", due_date: "2026-12-17", grand_total: 25000, status: "Partially Paid", locked_at: "x" },
  { id: "c", number: null, invoice_date: "2026-12-05", grand_total: 9999, status: "Draft", locked_at: null },
  { id: "d", number: "TSD/26-27/005", invoice_date: "2026-12-06", grand_total: 7777, status: "Cancelled", locked_at: "x" },
];
const payments = [
  { id: "p1", date: "2026-03-25", amount: 10000, mode: "UPI", reference: "U1", kind: "Against TSD/25-26/001" },
  { id: "p2", date: "2026-12-02", amount: 5000, mode: "Cash", reference: "", kind: "Advance / on account" },
  { id: "p3", date: "2026-12-10", amount: 15000, mode: "Bank Transfer", reference: "UTR9", kind: "Against TSD/26-27/004" },
];
const notes = [{ id: "n1", number: "CN-1", type: "Credit", date: "2026-12-11", total: 1000, invoice_number: "TSD/26-27/004" }];

const all = buildStatement({ invoices, payments, notes }, "2026-01-01", "2026-12-31");
assert(all.openingBalance === 0, "nothing before the range");
assert(all.invoiced === 35000, "drafts and cancelled invoices are left out");
assert(all.received === 30000, "all payments counted");
assert(all.credits === 1000, "credit note counted separately");
assert(all.closingBalance === 4000, "35000 - 30000 - 1000");
assert(all.lines[0].kind === "opening", "first line is the opening balance");
assert(all.lines.length === 1 + 2 + 3 + 1, "opening + 2 invoices + 3 payments + 1 note");
const sameDay = all.lines.filter((l) => l.date === "2026-12-02");
assert(sameDay[0].kind === "invoice" && sameDay[1].kind === "payment", "invoice before payment on the same day");
assert(all.lines[all.lines.length - 1].balance === all.closingBalance, "running balance ends at the closing balance");

const dec = buildStatement({ invoices, payments, notes }, "2026-12-01", "2026-12-31");
assert(dec.openingBalance === 0, "March invoice was fully paid in March");
assert(dec.invoiced === 25000 && dec.received === 20000, "December only");

const mid = buildStatement({ invoices, payments, notes }, "2026-12-03", "2026-12-31");
assert(mid.openingBalance === 20000, "25000 invoiced - 5000 advance before 3 Dec");
assert(mid.closingBalance === 4000, "same closing balance whatever the start date");

const advance = buildStatement({ invoices: [], payments: [{ id: "x", date: "2026-12-01", amount: 8000 }] }, "2026-12-01", "2026-12-31");
assert(advance.closingBalance === -8000, "an advance leaves a negative balance (customer in credit)");

console.log("✓ customer statement tests passed");
