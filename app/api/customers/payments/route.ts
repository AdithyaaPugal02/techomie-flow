import { env } from "cloudflare:workers";
import { requireUser } from "../../../../lib/auth";
import { CUSTOMER_PAYMENTS_MIGRATION, isMissingPaymentsCustomerId } from "../../../../lib/schema-drift";

type R = Record<string, any>;
const MODES = ["Bank Transfer", "UPI", "Cash", "Cheque", "Card", "Other"];
const now = () => new Date().toISOString();
const audit = (userId: string, action: string, entityType: string, id: string) =>
  env.DB.prepare("INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,?,?,?,?)")
    .bind(userId, action, entityType, id, now())
    .run();

/** Recomputes an invoice's Paid / Partially Paid status from its payments. */
async function refreshInvoiceStatus(invoiceId: string) {
  const inv = await env.DB.prepare("SELECT grand_total,status,locked_at FROM tax_invoices WHERE id=?").bind(invoiceId).first<R>();
  if (!inv || inv.status === "Cancelled" || !inv.locked_at) return;
  const paid = Number(
    (await env.DB.prepare("SELECT COALESCE(SUM(amount),0) paid FROM invoice_payments WHERE invoice_id=?").bind(invoiceId).first<R>())?.paid || 0,
  );
  const status = paid <= 0 ? "Finalised" : paid >= Number(inv.grand_total) ? "Paid" : "Partially Paid";
  await env.DB.prepare("UPDATE tax_invoices SET status=?,updated_at=? WHERE id=?").bind(status, now(), invoiceId).run();
}

/**
 * POST /api/customers/payments
 * { customerId, amount, date, mode, reference?, notes?, applyTo: "account" | "invoice" | "project", invoiceId?, projectId? }
 */
export async function POST(req: Request) {
  try {
    const user = await requireUser(["admin", "crm", "sales"]),
      p = (await req.json()) as R;
    const customerId = Number(p.customerId),
      amount = Math.round(Number(p.amount) * 100) / 100,
      date = String(p.date || "").slice(0, 10),
      mode = MODES.includes(p.mode) ? p.mode : "",
      reference = String(p.reference ?? "").trim(),
      notes = String(p.notes ?? "").trim() || null,
      applyTo = ["invoice", "project"].includes(p.applyTo) ? p.applyTo : "account";
    if (!customerId) return Response.json({ error: "Choose a customer" }, { status: 400 });
    if (!(amount > 0)) return Response.json({ error: "Enter an amount greater than zero" }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "Enter the payment date" }, { status: 400 });
    if (date > new Date(Date.now() + 86400000).toISOString().slice(0, 10))
      return Response.json({ error: "The payment date cannot be in the future" }, { status: 400 });
    if (!mode) return Response.json({ error: "Choose how the payment was made" }, { status: 400 });
    if (mode !== "Cash" && !reference)
      return Response.json({ error: "Enter the transaction / UTR / cheque number" }, { status: 400 });
    const customer = await env.DB.prepare("SELECT id FROM customers WHERE id=?").bind(customerId).first();
    if (!customer) return Response.json({ error: "Customer not found" }, { status: 404 });
    const id = crypto.randomUUID();

    if (applyTo === "invoice") {
      const inv = await env.DB.prepare(
        "SELECT i.id,i.number,i.grand_total,i.status,i.locked_at,i.customer_id,COALESCE((SELECT SUM(p.amount) FROM invoice_payments p WHERE p.invoice_id=i.id),0) paid FROM tax_invoices i WHERE i.id=?",
      ).bind(String(p.invoiceId || "")).first<R>();
      if (!inv || Number(inv.customer_id) !== customerId)
        return Response.json({ error: "Choose one of this customer's invoices" }, { status: 400 });
      if (!inv.locked_at || inv.status === "Cancelled")
        return Response.json({ error: "Payments can only be recorded against a finalised invoice" }, { status: 409 });
      const balance = Math.round((Number(inv.grand_total) - Number(inv.paid)) * 100) / 100;
      if (amount > balance + 0.01)
        return Response.json(
          { error: `This invoice only has ₹${balance.toLocaleString("en-IN")} due. Record the extra as an advance instead.` },
          { status: 400 },
        );
      await env.DB.prepare(
        "INSERT INTO invoice_payments (id,invoice_id,date,amount,mode,reference,notes,received_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      ).bind(id, inv.id, date, amount, mode, reference, notes, user.id, now()).run();
      await refreshInvoiceStatus(String(inv.id));
      await audit(user.id, "invoice_payment_recorded", "tax_invoice", String(inv.id));
    } else {
      let projectId: string | null = null;
      if (applyTo === "project") {
        const pr = await env.DB.prepare("SELECT id,customer_id FROM projects WHERE id=? AND archived=0").bind(String(p.projectId || "")).first<R>();
        if (!pr || Number(pr.customer_id) !== customerId)
          return Response.json({ error: "Choose one of this customer's projects" }, { status: 400 });
        projectId = String(pr.id);
      }
      await env.DB.prepare(
        "INSERT INTO payments (id,project_id,quotation_id,customer_id,date,amount,mode,reference,received_by,notes,archived,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,0,?)",
      ).bind(id, projectId, null, customerId, date, amount, mode, reference, user.id, notes, now()).run();
    }
    await audit(user.id, "payment_recorded", "customer", String(customerId));
    return Response.json({ ok: true, id }, { status: 201 });
  } catch (e) {
    return e instanceof Response
      ? e
      : isMissingPaymentsCustomerId(e)
        ? Response.json({ error: `The database is missing the customer payments update. Run supabase/migrations/${CUSTOMER_PAYMENTS_MIGRATION} in the Supabase SQL editor, then try again.` }, { status: 503 })
        : Response.json({ error: e instanceof Error ? e.message : "Unable to record the payment" }, { status: 500 });
  }
}

/** DELETE /api/customers/payments?id=<paymentId>&source=invoice|account  (admin only) */
export async function DELETE(req: Request) {
  try {
    const user = await requireUser(["admin"]),
      url = new URL(req.url),
      id = url.searchParams.get("id") || "",
      source = url.searchParams.get("source");
    if (!id) return Response.json({ error: "Payment id is required" }, { status: 400 });
    if (source === "invoice") {
      const row = await env.DB.prepare(
        "SELECT ip.invoice_id,i.customer_id FROM invoice_payments ip JOIN tax_invoices i ON i.id=ip.invoice_id WHERE ip.id=?",
      ).bind(id).first<R>();
      if (!row) return Response.json({ error: "Payment not found" }, { status: 404 });
      await env.DB.prepare("DELETE FROM invoice_payments WHERE id=?").bind(id).run();
      await refreshInvoiceStatus(String(row.invoice_id));
      await audit(user.id, "invoice_payment_deleted", "tax_invoice", String(row.invoice_id));
      if (row.customer_id) await audit(user.id, "payment_deleted", "customer", String(row.customer_id));
    } else {
      const row = await env.DB.prepare("SELECT id,customer_id FROM payments WHERE id=? AND archived=0").bind(id).first<R>();
      if (!row) return Response.json({ error: "Payment not found" }, { status: 404 });
      await env.DB.prepare("UPDATE payments SET archived=1 WHERE id=?").bind(id).run();
      if (row.customer_id) await audit(user.id, "payment_deleted", "customer", String(row.customer_id));
    }
    return Response.json({ ok: true });
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json({ error: e instanceof Error ? e.message : "Unable to delete the payment" }, { status: 500 });
  }
}
