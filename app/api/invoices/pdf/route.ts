import { env } from "cloudflare:workers";
import { requireUser } from "../../../../lib/auth";

export async function POST(req: Request) {
  try {
    const user = await requireUser(["admin", "crm", "sales", "dealer"]),
      form = await req.formData(),
      file = form.get("pdf"),
      id = String(form.get("id") || "");
    if (!(file instanceof File) || file.type !== "application/pdf")
      return Response.json({ error: "A PDF file is required" }, { status: 400 });
    if (file.size > 15 * 1024 * 1024)
      return Response.json({ error: "PDF must be smaller than 15 MB" }, { status: 400 });

    if (user.role === "dealer") {
      const invoice = await env.DB.prepare(
        "SELECT created_by,quotation_id,number,locked_at,pdf_key FROM dealer_invoices WHERE id=? AND (dealer_id=? OR created_by=?)",
      )
        .bind(id, user.id, user.id)
        .first<{ created_by: string; quotation_id: number | null; number: string; locked_at: string | null; pdf_key: string | null }>();
      if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
      if (!invoice.locked_at)
        return Response.json({ error: "Finalise the invoice before storing its permanent PDF" }, { status: 409 });
      if (invoice.pdf_key)
        return Response.json({ url: `/api/invoices/pdf?id=${encodeURIComponent(id)}`, permanent: true });

      const key = `invoices/${id}.pdf`;
      await env.FILES.put(key, file.stream(), {
        httpMetadata: { contentType: "application/pdf", contentDisposition: `inline; filename="${invoice.number.replaceAll("/", "-")}.pdf"` },
        customMetadata: { invoiceId: id, invoiceNumber: invoice.number },
      });
      await env.DB.prepare("UPDATE dealer_invoices SET pdf_key=? WHERE id=? AND pdf_key IS NULL").bind(key, id).run();
      await env.DB.prepare("INSERT INTO audit_log (user_id,action,entity_type,entity_id,created_at) VALUES (?,?,?,?,?)").bind(user.id, "permanent_dealer_invoice_pdf_stored", "tax_invoice", id, new Date().toISOString()).run();
      return Response.json({ url: `/api/invoices/pdf?id=${encodeURIComponent(id)}`, permanent: true }, { status: 201 });
    }

    // Non-dealer
    const invoice = await env.DB.prepare(
      "SELECT created_by,quotation_id,number,locked_at,pdf_key FROM tax_invoices WHERE id=?",
    )
      .bind(id)
      .first<{ created_by: string; quotation_id: number | null; number: string; locked_at: string | null; pdf_key: string | null }>();
    if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
    if (!invoice.locked_at)
      return Response.json({ error: "Finalise the invoice before storing its permanent PDF" }, { status: 409 });
    if (invoice.pdf_key)
      return Response.json({ url: `/api/invoices/pdf?id=${encodeURIComponent(id)}`, permanent: true });

    const key = `invoices/${id}.pdf`;
    await env.FILES.put(key, file.stream(), {
      httpMetadata: { contentType: "application/pdf", contentDisposition: `inline; filename="${invoice.number.replaceAll("/", "-")}.pdf"` },
      customMetadata: { invoiceId: id, invoiceNumber: invoice.number },
    });
    await env.DB.prepare("UPDATE tax_invoices SET pdf_key=? WHERE id=? AND pdf_key IS NULL").bind(key, id).run();
    await env.DB.prepare("INSERT INTO audit_log (user_id,action,entity_type,entity_id,created_at) VALUES (?,?,?,?,?)").bind(user.id, "permanent_invoice_pdf_stored", "tax_invoice", id, new Date().toISOString()).run();
    return Response.json({ url: `/api/invoices/pdf?id=${encodeURIComponent(id)}`, permanent: true }, { status: 201 });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: "Unable to store invoice PDF" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const user = await requireUser(["admin", "crm", "sales", "technician", "dealer"]);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return Response.json({ error: "Invoice id is required" }, { status: 400 });

    if (user.role === "dealer") {
      const invoice = await env.DB.prepare(
        "SELECT created_by,number,pdf_key FROM dealer_invoices WHERE id=? AND (dealer_id=? OR created_by=?)",
      )
        .bind(id, user.id, user.id)
        .first<{ created_by: string; number: string; pdf_key: string | null }>();
      if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
      if (!invoice.pdf_key) return Response.json({ error: "Permanent PDF is not available" }, { status: 404 });
      const object = await env.FILES.get(invoice.pdf_key);
      if (!object) return Response.json({ error: "PDF file is missing" }, { status: 404 });
      return new Response(object.body, {
        headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${invoice.number.replaceAll("/", "-")}.pdf"`, "cache-control": "private, max-age=3600" },
      });
    }

    // Non-dealer
    let invoice = await env.DB.prepare("SELECT created_by,number,pdf_key FROM tax_invoices WHERE id=?").bind(id).first<{ created_by: string; number: string; pdf_key: string | null }>();
    if (!invoice && user.role === "admin") {
      invoice = await env.DB.prepare("SELECT created_by,number,pdf_key FROM dealer_invoices WHERE id=?").bind(id).first<{ created_by: string; number: string; pdf_key: string | null }>();
    }
    if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
    if (!invoice?.pdf_key) return Response.json({ error: "Permanent PDF is not available" }, { status: 404 });
    const object = await env.FILES.get(invoice.pdf_key);
    if (!object) return Response.json({ error: "PDF file is missing" }, { status: 404 });
    return new Response(object.body, {
      headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${invoice.number.replaceAll("/", "-")}.pdf"`, "cache-control": "private, max-age=3600" },
    });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: "Unable to open invoice PDF" }, { status: 500 });
  }
}
