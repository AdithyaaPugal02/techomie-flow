import { env } from "cloudflare:workers";
import { isMissingPaymentsCustomerId, warnMissingPaymentsCustomerId } from "./schema-drift";

type Row = Record<string, any>;

const OTHER_PAYMENTS_SQL = (match: string) =>
  `SELECT p.id,p.date,p.amount,p.mode,p.reference,p.notes,p.created_at,p.project_id,pr.title project_title,q.number quote_number,u.name received_by_name FROM payments p LEFT JOIN projects pr ON pr.id=p.project_id LEFT JOIN quotations q ON q.id=p.quotation_id LEFT JOIN users u ON u.id=p.received_by WHERE p.archived=0 AND (${match}) ORDER BY p.date`;

/** Payments recorded against a project, a quotation or the customer's account. */
async function loadOtherPayments(customerId: number) {
  try {
    return await env.DB.prepare(OTHER_PAYMENTS_SQL("p.customer_id=? OR pr.customer_id=? OR q.customer_id=?"))
      .bind(customerId, customerId, customerId)
      .all<Row>();
  } catch (e) {
    if (!isMissingPaymentsCustomerId(e)) throw e;
    warnMissingPaymentsCustomerId("customer ledger");
    return env.DB.prepare(OTHER_PAYMENTS_SQL("pr.customer_id=? OR q.customer_id=?"))
      .bind(customerId, customerId)
      .all<Row>();
  }
}

/**
 * Everything that moves a customer's balance: finalised invoices, every payment
 * received (against an invoice, a project, a quotation or on account) and
 * credit / debit notes.
 */
export async function loadCustomerLedger(customerId: number) {
  const [invoices, invoicePayments, otherPayments, notes] = await Promise.all([
    env.DB.prepare(
      "SELECT i.id,i.number,i.invoice_date,i.due_date,i.grand_total,i.status,i.locked_at,COALESCE((SELECT SUM(p.amount) FROM invoice_payments p WHERE p.invoice_id=i.id),0) paid FROM tax_invoices i WHERE i.customer_id=? ORDER BY i.invoice_date",
    ).bind(customerId).all<Row>(),
    env.DB.prepare(
      "SELECT ip.id,ip.date,ip.amount,ip.mode,ip.reference,ip.notes,ip.created_at,i.id invoice_id,i.number invoice_number,u.name received_by_name FROM invoice_payments ip JOIN tax_invoices i ON i.id=ip.invoice_id LEFT JOIN users u ON u.id=ip.received_by WHERE i.customer_id=? ORDER BY ip.date",
    ).bind(customerId).all<Row>(),
    loadOtherPayments(customerId),
    env.DB.prepare(
      "SELECT n.id,n.number,n.type,n.date,n.reason,n.total,i.number invoice_number FROM tax_adjustment_notes n JOIN tax_invoices i ON i.id=n.invoice_id WHERE i.customer_id=? AND i.status!='Cancelled' ORDER BY n.date",
    ).bind(customerId).all<Row>(),
  ]);
  const payments: Row[] = [
    ...invoicePayments.results.map((p) => ({
      ...p,
      source: "invoice",
      kind: `Against ${p.invoice_number || "invoice"}`,
    })),
    ...otherPayments.results.map((p) => ({
      ...p,
      source: "account",
      kind: p.project_title
        ? `Project: ${p.project_title}`
        : p.quote_number
          ? `Quotation ${p.quote_number}`
          : "Advance / on account",
    })),
  ].sort((a: Row, b: Row) => String(b.date).localeCompare(String(a.date)) || String(b.created_at || "").localeCompare(String(a.created_at || "")));
  return { invoices: invoices.results, payments, notes: notes.results };
}
