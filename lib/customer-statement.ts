// Builds a customer's Statement of Accounts from their invoices, payments and
// tax adjustment notes. Pure function so it can be unit tested without a DB.

type Row = Record<string, unknown>;

export type StatementLine = {
  id: string;
  date: string;
  kind: "opening" | "invoice" | "payment" | "credit_note" | "debit_note";
  transaction: string;
  details: string;
  amount: number; // increases what the customer owes
  payment: number; // reduces what the customer owes
  balance: number; // running balance after this line
  ref?: string; // invoice id for invoices, so the UI can open them
};

export type CustomerStatement = {
  from: string;
  to: string;
  openingBalance: number;
  invoiced: number;
  received: number;
  credits: number;
  closingBalance: number;
  lines: StatementLine[];
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const day = (v: unknown) => String(v ?? "").slice(0, 10);

/** An invoice counts once it is finalised (numbered) and not cancelled. */
export const isBillable = (inv: Row) =>
  inv.status !== "Draft" && inv.status !== "Cancelled" && !!(inv.locked_at || inv.number);

export const paymentDetails = (p: Row) =>
  [p.kind, p.mode, p.reference && `Ref ${p.reference}`, p.notes].filter(Boolean).join(" · ");

export function buildStatement(
  input: { invoices: Row[]; payments: Row[]; notes?: Row[] },
  from: string,
  to: string,
): CustomerStatement {
  type Entry = Omit<StatementLine, "balance">;
  const entries: Entry[] = [];
  for (const inv of input.invoices) {
    if (!isBillable(inv)) continue;
    const due = day(inv.due_date);
    entries.push({
      id: `inv-${inv.id}`,
      date: day(inv.invoice_date),
      kind: "invoice",
      transaction: "Invoice",
      details: [inv.number || "Invoice", due && `Due ${due.split("-").reverse().join("/")}`].filter(Boolean).join(" · "),
      amount: Number(inv.grand_total || 0),
      payment: 0,
      ref: String(inv.id),
    });
  }
  for (const n of input.notes || []) {
    const credit = n.type === "Credit";
    entries.push({
      id: `note-${n.id}`,
      date: day(n.date),
      kind: credit ? "credit_note" : "debit_note",
      transaction: credit ? "Credit note" : "Debit note",
      details: [n.number, n.invoice_number && `for ${n.invoice_number}`, n.reason].filter(Boolean).join(" · "),
      amount: credit ? 0 : Number(n.total || 0),
      payment: credit ? Number(n.total || 0) : 0,
    });
  }
  for (const p of input.payments) {
    entries.push({
      id: `pay-${p.id}`,
      date: day(p.date),
      kind: "payment",
      transaction: "Payment received",
      details: paymentDetails(p),
      amount: 0,
      payment: Number(p.amount || 0),
    });
  }
  // Same day: charges first, then receipts, so the balance never dips below zero for a same-day payment.
  const order = { opening: 0, invoice: 1, debit_note: 2, credit_note: 3, payment: 4 };
  entries.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);

  let opening = 0;
  for (const e of entries) if (e.date && e.date < from) opening += e.amount - e.payment;
  opening = r2(opening);

  const inRange = entries.filter((e) => e.date >= from && e.date <= to);
  let balance = opening;
  const lines: StatementLine[] = [
    { id: "opening", date: from, kind: "opening", transaction: "Opening balance", details: "", amount: opening, payment: 0, balance: opening },
  ];
  for (const e of inRange) {
    balance = r2(balance + e.amount - e.payment);
    lines.push({ ...e, balance });
  }
  return {
    from,
    to,
    openingBalance: opening,
    invoiced: r2(inRange.reduce((s, e) => s + e.amount, 0)),
    received: r2(inRange.filter((e) => e.kind === "payment").reduce((s, e) => s + e.payment, 0)),
    credits: r2(inRange.filter((e) => e.kind === "credit_note").reduce((s, e) => s + e.payment, 0)),
    closingBalance: balance,
    lines,
  };
}
