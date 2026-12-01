import { env } from "cloudflare:workers";
import { requireUser } from "../../../../lib/auth";

export async function POST(req: Request) {
  try {
    const user = await requireUser(["admin", "dealer"]),
      p = (await req.json()) as { id?: string; reason?: string };
    if (!p.id || !p.reason?.trim())
      return Response.json(
        { error: "Invoice and cancellation reason are required" },
        { status: 400 },
      );

    const now = new Date().toISOString();

    if (user.role === "dealer") {
      const invoice = await env.DB.prepare(
        "SELECT created_by,status,locked_at FROM dealer_invoices WHERE id=? AND (dealer_id=? OR created_by=?)",
      )
        .bind(p.id, user.id, user.id)
        .first<{ created_by: string; status: string; locked_at: string | null }>();
      if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
      if (!invoice.locked_at || invoice.status === "Draft")
        return Response.json(
          { error: "Discard drafts instead of cancelling a tax invoice" },
          { status: 409 },
        );
      if (invoice.status === "Paid")
        return Response.json(
          { error: "A paid invoice requires a credit note; it cannot be cancelled" },
          { status: 409 },
        );
      if (invoice.status === "Cancelled")
        return Response.json({ error: "Invoice is already cancelled" }, { status: 409 });

      await env.DB.prepare(
        "UPDATE dealer_invoices SET status='Cancelled',cancelled_at=?,cancel_reason=?,updated_at=? WHERE id=?",
      )
        .bind(now, p.reason.trim(), now, p.id)
        .run();
      await env.DB.prepare(
        "INSERT INTO audit_log (user_id,action,entity_type,entity_id,created_at) VALUES (?,?,?,?,?)",
      )
        .bind(user.id, "dealer_invoice_cancelled", "tax_invoice", p.id, now)
        .run();
      return Response.json({ ok: true, status: "Cancelled" });
    }

    // Non-dealer
    const invoice = await env.DB.prepare(
      "SELECT created_by,status,locked_at FROM tax_invoices WHERE id=?",
    )
      .bind(p.id)
      .first<{ created_by: string; status: string; locked_at: string | null }>();
    if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
    if (!invoice.locked_at || invoice.status === "Draft")
      return Response.json(
        { error: "Discard drafts instead of cancelling a tax invoice" },
        { status: 409 },
      );
    if (invoice.status === "Paid")
      return Response.json(
        { error: "A paid invoice requires a credit note; it cannot be cancelled" },
        { status: 409 },
      );
    if (invoice.status === "Cancelled")
      return Response.json({ error: "Invoice is already cancelled" }, { status: 409 });

    await env.DB.prepare(
      "UPDATE tax_invoices SET status='Cancelled',cancelled_at=?,cancel_reason=?,updated_at=? WHERE id=?",
    )
      .bind(now, p.reason.trim(), now, p.id)
      .run();
    await env.DB.prepare(
      "INSERT INTO audit_log (user_id,action,entity_type,entity_id,created_at) VALUES (?,?,?,?,?)",
    )
      .bind(user.id, "invoice_cancelled", "tax_invoice", p.id, now)
      .run();
    return Response.json({ ok: true, status: "Cancelled" });
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json({ error: "Unable to cancel invoice" }, { status: 500 });
  }
}
