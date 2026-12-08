import { env } from "cloudflare:workers";
import { requireUser } from "../../../lib/auth";
import {
  calculateFinancials,
  validateGSTIN,
  validatePlaceOfSupply,
  round2,
} from "../../../lib/financial";

const audit = (userId: string, action: string, id: string) =>
  env.DB.prepare(
    "INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,?,?,?,?)",
  )
    .bind(userId, action, "tax_invoice", id, new Date().toISOString())
    .run();

type Line = {
  description: string;
  sku?: string;
  hsnSac: string;
  uqc?: string;
  quantity: number;
  rate: number;
  discountRate?: number;
  gstRate: number;
};
const fy = (date: string) => {
  const d = new Date(date),
    y = d.getFullYear(),
    start = d.getMonth() < 3 ? y - 1 : y;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
};

const calculate = (lines: Line[], interstate: boolean, inclusive: boolean) => {
  const fin = calculateFinancials(
    lines.map((l) => ({
      description: l.description,
      sku: l.sku,
      hsnSac: l.hsnSac,
      uqc: l.uqc || "NOS",
      quantity: l.quantity,
      rate: l.rate,
      discountRate: l.discountRate || 0,
      discountType: "percent",
      gstRate: l.gstRate,
    })),
    {
      isInterstate: interstate,
      pricingMode: inclusive ? "inclusive" : "exclusive",
    },
  );

  const items = fin.items.map((item, i) => ({
    id: crypto.randomUUID(),
    description: item.description,
    sku: item.sku || null,
    hsnSac: item.hsnSac,
    uqc: item.uqc,
    quantity: item.quantity,
    rate: item.rate,
    discountRate: item.discountRate,
    discountAmount: item.discountAmount,
    taxableValue: item.taxableValue,
    gstRate: item.gstRate,
    cgstAmount: item.cgstAmount,
    sgstAmount: item.sgstAmount,
    igstAmount: item.igstAmount,
    total: item.total,
    sortOrder: i,
  }));

  return {
    items,
    subtotal: fin.subtotal,
    discountTotal: fin.totalDiscount,
    taxableTotal: fin.taxableTotal,
    cgstTotal: fin.cgstTotal,
    sgstTotal: fin.sgstTotal,
    igstTotal: fin.igstTotal,
    roundOff: fin.roundOff,
    grandTotal: fin.grandTotal,
    amountWords: fin.amountWords,
  };
};

type Row = Record<string, unknown>;
const tablesFor = (dealer: boolean) =>
  dealer
    ? { inv: "dealer_invoices", items: "dealer_invoice_items", pays: "dealer_invoice_payments" }
    : { inv: "tax_invoices", items: "tax_invoice_items", pays: "invoice_payments" };
const asJson = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v ?? {}));
const asObject = (v: unknown): Row => {
  try {
    return (typeof v === "string" ? JSON.parse(v) : v) as Row || {};
  } catch {
    return {};
  }
};
// TSD/26-27/0012-R2 -> TSD/26-27/0012
const baseNumber = (n: string) => n.replace(/-R\d+$/, "");
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// Copies an invoice and its lines into a new draft.
// clone: a fresh, unrelated draft dated today.
// revision: a draft that replaces a finalised invoice. When it is finalised
// it gets the original's number with -R<n>, and the original is cancelled.
async function copyInvoice(dealer: boolean, src: Row, userId: string, mode: "clone" | "revision") {
  const T = tablesFor(dealer),
    id = crypto.randomUUID(),
    now = new Date().toISOString(),
    prev = asObject(src.snapshot),
    snap: Row = { ...prev };
  for (const k of ["id", "action", "revision", "revisionOf", "revisionOfNumber", "revisionBase", "revisionReason", "clonedFrom", "clonedFromNumber"]) delete snap[k];

  const srcDate = String(src.invoice_date || now.slice(0, 10));
  let invoiceDate = srcDate,
    dueDate = (src.due_date as string | null) || null;
  if (mode === "clone") {
    invoiceDate = now.slice(0, 10);
    if (dueDate) {
      const gap = Math.round((Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${srcDate}T00:00:00Z`)) / 86400000);
      dueDate = Number.isFinite(gap) ? addDays(invoiceDate, Math.max(0, gap)) : null;
    }
    snap.clonedFrom = src.id;
    snap.clonedFromNumber = src.number || null;
  } else {
    snap.revision = Number(prev.revision || 0) + 1;
    snap.revisionOf = src.id;
    snap.revisionOfNumber = src.number;
    snap.revisionBase = baseNumber(String(src.number || ""));
  }
  snap.invoiceDate = invoiceDate;
  snap.dueDate = dueDate;

  const shared = [
    src.quotation_id ?? null,
    src.customer_id,
    src.site_id ?? null,
    invoiceDate,
    dueDate,
    src.billing_address,
    src.shipping_address ?? src.billing_address,
    src.customer_gstin ?? null,
    src.place_of_supply,
    src.place_of_supply_code,
    src.supply_type,
    src.pricing_mode || "exclusive",
    src.subtotal,
    src.discount_total ?? 0,
    src.taxable_total,
    src.cgst_total ?? 0,
    src.sgst_total ?? 0,
    src.igst_total ?? 0,
    src.round_off ?? 0,
    src.grand_total,
    src.amount_words,
    src.payment_terms ?? null,
    asJson(src.bank_details),
    asJson(src.company_snapshot),
    JSON.stringify(snap),
  ];
  const tail = "quotation_id,customer_id,site_id,invoice_date,due_date,billing_address,shipping_address,customer_gstin,place_of_supply,place_of_supply_code,supply_type,pricing_mode,subtotal,discount_total,taxable_total,cgst_total,sgst_total,igst_total,round_off,grand_total,amount_words,payment_terms,bank_details,company_snapshot,snapshot,status,created_by,created_at,updated_at";
  const year = mode === "clone" ? fy(invoiceDate) : String(src.financial_year || fy(invoiceDate));
  if (dealer) {
    await env.DB.prepare(
      `INSERT INTO dealer_invoices (id,dealer_id,number,financial_year,${tail}) VALUES (${Array(33).fill("?").join(",")})`,
    )
      .bind(id, src.dealer_id ?? userId, `DRAFT-${now.slice(0, 10)}-${id.slice(0, 6)}`, year, ...shared, "Draft", userId, now, now)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO tax_invoices (id,financial_year,project_id,${tail}) VALUES (${Array(32).fill("?").join(",")})`,
    )
      .bind(id, year, src.project_id ?? null, ...shared, "Draft", userId, now, now)
      .run();
  }

  const lines = (await env.DB.prepare(`SELECT * FROM ${T.items} WHERE invoice_id=? ORDER BY sort_order`).bind(src.id).all<Row>()).results;
  const stmts = lines.map((x) =>
    env.DB.prepare(
      `INSERT INTO ${T.items} (id,invoice_id,description,sku,hsn_sac,uqc,quantity,rate,discount_rate,discount_amount,taxable_value,gst_rate,cgst_amount,sgst_amount,igst_amount,total,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      crypto.randomUUID(), id, x.description, x.sku ?? null, x.hsn_sac, x.uqc ?? "NOS", x.quantity, x.rate,
      x.discount_rate ?? 0, x.discount_amount ?? 0, x.taxable_value, x.gst_rate, x.cgst_amount ?? 0,
      x.sgst_amount ?? 0, x.igst_amount ?? 0, x.total, x.sort_order ?? 0,
    ),
  );
  if (stmts.length) await env.DB.batch(stmts);
  return { id, revision: snap.revision as number | undefined };
}

// Number for a finalised revision: the original number with -R<n>, skipping
// any suffix that is already taken.
async function revisionNumber(table: string, base: string, revision: number) {
  let n = Math.max(1, revision);
  for (;;) {
    const taken = await env.DB.prepare(`SELECT 1 FROM ${table} WHERE number=?`).bind(`${base}-R${n}`).first();
    if (!taken) return { number: `${base}-R${n}`, revision: n };
    n += 1;
  }
}

// Checks that a draft revision can still replace the invoice it revises.
async function revisionTarget(dealer: boolean, invoice: Row) {
  const snap = asObject(invoice.snapshot);
  if (!snap.revisionOf) return null;
  const prev = await env.DB.prepare(`SELECT id,number,status,locked_at FROM ${tablesFor(dealer).inv} WHERE id=?`)
    .bind(String(snap.revisionOf))
    .first<Row>();
  if (!prev || !prev.locked_at || prev.status === "Cancelled")
    throw Response.json(
      {
        error:
          "The invoice this draft revises is missing, cancelled or already replaced by another revision. Clone this draft instead to issue it as a new invoice.",
      },
      { status: 409 },
    );
  return { prev, snap, base: String(snap.revisionBase || baseNumber(String(prev.number || ""))), revision: Number(snap.revision || 1) };
}

// After a revision is finalised: cancel the original and carry its payments over.
async function supersede(dealer: boolean, prev: Row, newId: string, newNumber: string, grandTotal: number, userId: string) {
  const T = tablesFor(dealer),
    now = new Date().toISOString();
  await env.DB.prepare(`UPDATE ${T.inv} SET status='Cancelled',cancelled_at=?,cancel_reason=?,updated_at=? WHERE id=?`)
    .bind(now, `Superseded by revised invoice ${newNumber}`, now, prev.id)
    .run();
  await env.DB.prepare(`UPDATE ${T.pays} SET invoice_id=? WHERE invoice_id=?`).bind(newId, prev.id).run();
  const paid = await env.DB.prepare(`SELECT COALESCE(SUM(amount),0) paid FROM ${T.pays} WHERE invoice_id=?`).bind(newId).first<{ paid: number }>();
  const total = Number(paid?.paid || 0);
  if (total > 0)
    await env.DB.prepare(`UPDATE ${T.inv} SET status=?,updated_at=? WHERE id=?`)
      .bind(total >= grandTotal ? "Paid" : "Partially Paid", now, newId)
      .run();
  await audit(userId, dealer ? "dealer_invoice_superseded" : "invoice_superseded", String(prev.id));
}

export async function GET(req: Request) {
  try {
    const u = await requireUser(["admin", "crm", "sales", "technician", "dealer"]);
    const url = new URL(req.url),
      format = url.searchParams.get("format"),
      id = url.searchParams.get("id"),
      from = url.searchParams.get("from"),
      to = url.searchParams.get("to");

    if (id) {
      if (u.role === "dealer") {
        const invoice = await env.DB.prepare(
          "SELECT i.*,c.name customer_name,c.phone customer_phone,c.email customer_email FROM dealer_invoices i LEFT JOIN dealer_customers c ON c.id=i.customer_id WHERE i.id=? AND (i.dealer_id=? OR i.created_by=?)",
        )
          .bind(id, u.id, u.id)
          .first<Record<string, unknown>>();
        if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });

        const [items, payments] = await Promise.all([
          env.DB.prepare("SELECT * FROM dealer_invoice_items WHERE invoice_id=? ORDER BY sort_order").bind(id).all(),
          env.DB.prepare("SELECT * FROM dealer_invoice_payments WHERE invoice_id=? ORDER BY date,created_at").bind(id).all(),
        ]);
        const paid = (payments.results as Record<string, unknown>[]).reduce((s, p) => s + Number(p.amount || 0), 0);
        return Response.json({
          invoice: {
            ...invoice,
            items: items.results,
            payments: payments.results,
            notes: [],
            paid,
            balance: invoice.status === "Cancelled" ? 0 : Math.max(0, Number(invoice.grand_total) - paid),
          },
        });
      }

      // Non-dealer
      let isDealerInv = false;
      let invoice = await env.DB.prepare(
        "SELECT i.*,c.name customer_name,c.phone customer_phone,c.email customer_email FROM tax_invoices i LEFT JOIN customers c ON c.id=i.customer_id WHERE i.id=?",
      )
        .bind(id)
        .first<Record<string, unknown>>();

      if (!invoice && u.role === "admin") {
        invoice = await env.DB.prepare(
          "SELECT i.*,c.name customer_name,c.phone customer_phone,c.email customer_email FROM dealer_invoices i LEFT JOIN dealer_customers c ON c.id=i.customer_id WHERE i.id=?",
        ).bind(id).first<Record<string, unknown>>();
        if (invoice) isDealerInv = true;
      }

      if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });

      if (isDealerInv) {
        const [items, payments] = await Promise.all([
          env.DB.prepare("SELECT * FROM dealer_invoice_items WHERE invoice_id=? ORDER BY sort_order").bind(id).all(),
          env.DB.prepare("SELECT * FROM dealer_invoice_payments WHERE invoice_id=? ORDER BY date,created_at").bind(id).all(),
        ]);
        const paid = (payments.results as Record<string, unknown>[]).reduce((s, p) => s + Number(p.amount || 0), 0);
        return Response.json({
          invoice: {
            ...invoice,
            items: items.results,
            payments: payments.results,
            notes: [],
            paid,
            balance: invoice.status === "Cancelled" ? 0 : Math.max(0, Number(invoice.grand_total) - paid),
          },
        });
      }

      const [items, payments, notes] = await Promise.all([
        env.DB.prepare(
          "SELECT * FROM tax_invoice_items WHERE invoice_id=? ORDER BY sort_order",
        ).bind(id).all(),
        env.DB.prepare(
          "SELECT * FROM invoice_payments WHERE invoice_id=? ORDER BY date,created_at",
        ).bind(id).all(),
        env.DB.prepare(
          "SELECT * FROM tax_adjustment_notes WHERE invoice_id=? ORDER BY date,created_at",
        ).bind(id).all(),
      ]);
      const paid = (payments.results as Record<string, unknown>[]).reduce(
        (s, p) => s + Number(p.amount || 0),
        0,
      );
      return Response.json({
        invoice: {
          ...invoice,
          items: items.results,
          payments: payments.results,
          notes: notes.results,
          paid,
          balance: invoice.status === "Cancelled" ? 0 : Math.max(0, Number(invoice.grand_total) - paid),
        },
      });
    }

    // Invoices listing
    if (u.role === "dealer") {
      let sql = "SELECT i.*,c.name customer_name,COALESCE((SELECT SUM(p.amount) FROM dealer_invoice_payments p WHERE p.invoice_id=i.id),0) paid FROM dealer_invoices i LEFT JOIN dealer_customers c ON c.id=i.customer_id WHERE (i.dealer_id=? OR i.created_by=?)";
      const args: unknown[] = [u.id, u.id];
      if (from) { sql += " AND invoice_date>=?"; args.push(from); }
      if (to) { sql += " AND invoice_date<=?"; args.push(to); }
      sql += " ORDER BY invoice_date DESC,number DESC";
      const rows = (await env.DB.prepare(sql).bind(...args).all<Record<string, any>>()).results.map((r): Record<string, any> => ({
        ...r,
        balance: r.status === "Cancelled" ? 0 : Math.max(0, Number(r.grand_total) - Number(r.paid)),
      }));

      const finalised = rows.filter((r) => r.status !== "Draft" && r.status !== "Cancelled");
      if (format === "gstr1") {
        const header = "Type,Invoice Number,Invoice Date,Customer,GSTIN,Place of Supply,Taxable Value,CGST,SGST,IGST,Invoice Value\n",
          csv = finalised
            .map((r) => [
              r.customer_gstin ? "B2B" : "B2C",
              r.number,
              r.invoice_date,
              `"${String(r.customer_name).replaceAll('"', '""')}"`,
              r.customer_gstin || "",
              r.place_of_supply_code,
              r.taxable_total,
              r.cgst_total,
              r.sgst_total,
              r.igst_total,
              r.grand_total,
            ].join(","))
            .join("\n");
        return new Response(header + csv, {
          headers: { "content-type": "text/csv", "content-disposition": "attachment; filename=Dealer-GSTR1.csv" },
        });
      }
      if (format === "tax-summary") {
        return Response.json({
          summary: finalised.reduce(
            (a, r) => ({
              taxable: a.taxable + Number(r.taxable_total),
              cgst: a.cgst + Number(r.cgst_total),
              sgst: a.sgst + Number(r.sgst_total),
              igst: a.igst + Number(r.igst_total),
              invoiceValue: a.invoiceValue + Number(r.grand_total),
            }),
            { taxable: 0, cgst: 0, sgst: 0, igst: 0, invoiceValue: 0 },
          ),
        });
      }
      return Response.json({ invoices: rows });
    }

    // Non-dealer listing (Techomie internal invoices)
    let sql = "SELECT i.*,c.name customer_name,COALESCE((SELECT SUM(p.amount) FROM invoice_payments p WHERE p.invoice_id=i.id),0) paid FROM tax_invoices i LEFT JOIN customers c ON c.id=i.customer_id WHERE 1=1";
    const args: unknown[] = [];
    if (from) { sql += " AND invoice_date>=?"; args.push(from); }
    if (to) { sql += " AND invoice_date<=?"; args.push(to); }
    sql += " ORDER BY invoice_date DESC,number DESC";
    const rows = (
      await env.DB.prepare(sql)
        .bind(...args)
        .all<Record<string, any>>()
    ).results.map((r): Record<string, any> => ({
      ...r,
      balance: r.status === "Cancelled" ? 0 : Math.max(0, Number(r.grand_total) - Number(r.paid)),
    }));
    const finalised = rows.filter(
      (r) => r.status !== "Draft" && r.status !== "Cancelled",
    );
    if (format === "gstr1") {
      const header =
          "Type,Invoice Number,Invoice Date,Customer,GSTIN,Place of Supply,Taxable Value,CGST,SGST,IGST,Invoice Value\n",
        csv = finalised
          .map((r) =>
            [
              r.customer_gstin ? "B2B" : "B2C",
              r.number,
              r.invoice_date,
              `"${String(r.customer_name).replaceAll('"', '""')}"`,
              r.customer_gstin || "",
              r.place_of_supply_code,
              r.taxable_total,
              r.cgst_total,
              r.sgst_total,
              r.igst_total,
              r.grand_total,
            ].join(","),
          )
          .join("\n");
      return new Response(header + csv, {
        headers: {
          "content-type": "text/csv",
          "content-disposition": "attachment; filename=Techomie-GSTR1.csv",
        },
      });
    }
    if (format === "hsn") {
      const hsn = (
        await env.DB.prepare(
          `SELECT CASE WHEN i.customer_gstin IS NULL OR i.customer_gstin='' THEN 'B2C' ELSE 'B2B' END supply_class,x.hsn_sac,x.uqc,SUM(x.quantity) quantity,SUM(x.taxable_value) taxable_value,x.gst_rate,SUM(x.cgst_amount) cgst,SUM(x.sgst_amount) sgst,SUM(x.igst_amount) igst FROM tax_invoice_items x JOIN tax_invoices i ON i.id=x.invoice_id WHERE i.status NOT IN ('Draft','Cancelled') GROUP BY supply_class,x.hsn_sac,x.uqc,x.gst_rate ORDER BY supply_class,x.hsn_sac`,
        ).all<Record<string, any>>()
      ).results;
      const header =
          "Supply Class,HSN/SAC,UQC,Quantity,Taxable Value,GST Rate,CGST,SGST,IGST\n",
        csv = hsn
          .map((r) =>
            [
              r.supply_class,
              r.hsn_sac,
              r.uqc,
              r.quantity,
              r.taxable_value,
              r.gst_rate,
              r.cgst,
              r.sgst,
              r.igst,
            ].join(","),
          )
          .join("\n");
      return new Response(header + csv, {
        headers: {
          "content-type": "text/csv",
          "content-disposition":
            "attachment; filename=Techomie-HSN-Summary.csv",
        },
      });
    }
    if (format === "tax-summary")
      return Response.json({
        summary: finalised.reduce(
          (a, r) => ({
            taxable: a.taxable + Number(r.taxable_total),
            cgst: a.cgst + Number(r.cgst_total),
            sgst: a.sgst + Number(r.sgst_total),
            igst: a.igst + Number(r.igst_total),
            invoiceValue: a.invoiceValue + Number(r.grand_total),
          }),
          { taxable: 0, cgst: 0, sgst: 0, igst: 0, invoiceValue: 0 },
        ),
      });
    return Response.json({ invoices: rows });
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json({ error: "Unable to load invoices" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(["admin", "crm", "sales", "dealer"]),
      p = (await req.json()) as Record<string, unknown>,
      lines = p.items as Line[];

    const isDealer = user.role === "dealer";

    if (isDealer) {
      if (p.quotationId) {
        const q = await env.DB.prepare("SELECT 1 FROM dealer_quotations WHERE id=? AND (dealer_id=? OR created_by=? OR sales_id=?)").bind(p.quotationId, user.id, user.id, user.id).first();
        if (!q) {
          return Response.json({ error: "Quotation not found or not owned by you" }, { status: 403 });
        }
      }
      const ownsCust = await env.DB.prepare(
        "SELECT 1 FROM dealer_customers WHERE id=? AND archived=0 AND (dealer_id=? OR assigned_to=?)"
      ).bind(p.customerId, user.id, user.id).first();
      if (!ownsCust) {
        return Response.json({ error: "Customer not found or not owned by you" }, { status: 403 });
      }
    } else {
      const cust = await env.DB.prepare("SELECT 1 FROM customers WHERE id=? AND archived=0").bind(p.customerId).first();
      if (!cust) {
        return Response.json({ error: "Customer not found" }, { status: 403 });
      }
      if (p.quotationId) {
        const q = await env.DB.prepare("SELECT 1 FROM quotations WHERE id=?").bind(p.quotationId).first();
        if (!q) {
          return Response.json({ error: "Quotation not found" }, { status: 403 });
        }
      }
    }

    if (
      !p.customerId ||
      !p.billingAddress ||
      !p.placeOfSupply ||
      !p.placeOfSupplyCode ||
      !lines?.length
    )
      return Response.json(
        {
          error:
            "Customer, address, place of supply and invoice items are required",
        },
        { status: 400 },
      );

    const gstinVal = validateGSTIN(p.customerGstin ? String(p.customerGstin) : null);
    if (!gstinVal.valid) {
      return Response.json({ error: gstinVal.message }, { status: 400 });
    }
    const posVal = validatePlaceOfSupply(p.placeOfSupply ? String(p.placeOfSupply) : null, p.placeOfSupplyCode ? String(p.placeOfSupplyCode) : null);
    if (!posVal.valid) {
      return Response.json({ error: posVal.message }, { status: 400 });
    }

    const id = crypto.randomUUID(),
      now = new Date().toISOString(),
      invoiceDate = String(p.invoiceDate || now.slice(0, 10)),
      interstate = String(p.placeOfSupplyCode) !== "33",
      inclusive = p.pricingMode === "inclusive",
      calc = calculate(lines, interstate, inclusive),
      companyRow = await env.DB.prepare(
        "SELECT value FROM settings WHERE key='company'",
      ).first<{ value: string }>(),
      bankRow = await env.DB.prepare(
        "SELECT value FROM settings WHERE key='banks'",
      ).first<{ value: string }>();

    let company = companyRow
      ? JSON.parse(companyRow.value)
      : {
          legalName: "Techomie Smart Devices",
          gstin: "33GIMPP4721H1Z2",
          state: "Tamil Nadu",
          stateCode: "33",
        };
    let banks = bankRow ? JSON.parse(bankRow.value) : {};

    if (isDealer) {
      const uRow = await env.DB.prepare("SELECT permissions FROM users WHERE id=?").bind(user.id).first<{ permissions: string }>();
      try {
        const perms = typeof uRow?.permissions === "string" ? JSON.parse(uRow.permissions) : uRow?.permissions;
        const dealership = perms?.dealership;
        if (dealership) {
          company = {
            ...company,
            ...dealership,
            displayName: dealership.displayName || user.name,
            legalName: dealership.legalName || dealership.displayName || user.name,
            address: dealership.address || company.address,
            city: dealership.city || "Coimbatore",
            state: dealership.state || "Tamil Nadu",
            pincode: dealership.pincode || "641048",
            phone: dealership.phone || user.phone,
            email: dealership.email || user.email,
            gstin: dealership.gstin || "",
          };
          if (dealership.bankName) {
            banks = {
              primary: {
                bankName: dealership.bankName,
                accountNumber: dealership.bankAccount,
                ifsc: dealership.bankIfsc,
                accountHolder: dealership.displayName || user.name,
              },
            };
          }
        }
      } catch {}

      // Sanitize item descriptions for dealer invoices: never reveal internal supplier names
      calc.items.forEach((it) => {
        it.description = it.description
          .replace(/phlipton/gi, "Noviq")
          .replace(/philpton/gi, "Noviq")
          .replace(/varni/gi, "Noviq");
      });
    }

    const snapshot = { ...p, items: calc.items, totals: calc, company, banks };

    if (isDealer) {
      await env.DB.prepare(
        "INSERT INTO dealer_invoices (id,dealer_id,number,financial_year,quotation_id,customer_id,site_id,invoice_date,due_date,billing_address,shipping_address,customer_gstin,place_of_supply,place_of_supply_code,supply_type,pricing_mode,subtotal,discount_total,taxable_total,cgst_total,sgst_total,igst_total,round_off,grand_total,amount_words,payment_terms,bank_details,company_snapshot,snapshot,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).bind(
        id,
        user.id,
        `DRAFT-${now.slice(0, 10)}-${id.slice(0, 6)}`,
        fy(invoiceDate),
        p.quotationId ? Number(p.quotationId) : null,
        Number(p.customerId),
        p.siteId ? String(p.siteId) : null,
        invoiceDate,
        p.dueDate || null,
        p.billingAddress,
        p.shippingAddress || p.billingAddress,
        p.customerGstin || null,
        p.placeOfSupply,
        p.placeOfSupplyCode,
        interstate ? "Interstate" : "Intrastate",
        inclusive ? "inclusive" : "exclusive",
        calc.subtotal,
        calc.discountTotal,
        calc.taxableTotal,
        calc.cgstTotal,
        calc.sgstTotal,
        calc.igstTotal,
        calc.roundOff,
        calc.grandTotal,
        calc.amountWords,
        p.paymentTerms || null,
        JSON.stringify(banks),
        JSON.stringify(company),
        JSON.stringify(snapshot),
        "Draft",
        user.id,
        now,
        now,
      ).run();

      const stmts = calc.items.map((x) =>
        env.DB.prepare(
          "INSERT INTO dealer_invoice_items (id,invoice_id,description,sku,hsn_sac,uqc,quantity,rate,discount_rate,discount_amount,taxable_value,gst_rate,cgst_amount,sgst_amount,igst_amount,total,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ).bind(
          x.id,
          id,
          x.description,
          x.sku || null,
          x.hsnSac,
          x.uqc,
          x.quantity,
          x.rate,
          x.discountRate || 0,
          x.discountAmount,
          x.taxableValue,
          x.gstRate,
          x.cgstAmount,
          x.sgstAmount,
          x.igstAmount,
          x.total,
          x.sortOrder,
        ),
      );
      if (stmts.length) await env.DB.batch(stmts);
    } else {
      await env.DB.prepare(
        "INSERT INTO tax_invoices (id,financial_year,quotation_id,project_id,customer_id,site_id,invoice_date,due_date,billing_address,shipping_address,customer_gstin,place_of_supply,place_of_supply_code,supply_type,pricing_mode,subtotal,discount_total,taxable_total,cgst_total,sgst_total,igst_total,round_off,grand_total,amount_words,payment_terms,bank_details,company_snapshot,snapshot,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      )
        .bind(
          id,
          fy(invoiceDate),
          p.quotationId || null,
          p.projectId || null,
          p.customerId,
          p.siteId || null,
          invoiceDate,
          p.dueDate || null,
          p.billingAddress,
          p.shippingAddress || p.billingAddress,
          p.customerGstin || null,
          p.placeOfSupply,
          p.placeOfSupplyCode,
          interstate ? "Interstate" : "Intrastate",
          inclusive ? "inclusive" : "exclusive",
          calc.subtotal,
          calc.discountTotal,
          calc.taxableTotal,
          calc.cgstTotal,
          calc.sgstTotal,
          calc.igstTotal,
          calc.roundOff,
          calc.grandTotal,
          calc.amountWords,
          p.paymentTerms || null,
          JSON.stringify(banks),
          JSON.stringify(company),
          JSON.stringify(snapshot),
          "Draft",
          user.id,
          now,
          now,
        )
        .run();

      const stmts = calc.items.map((x) =>
        env.DB.prepare(
          "INSERT INTO tax_invoice_items (id,invoice_id,description,sku,hsn_sac,uqc,quantity,rate,discount_rate,discount_amount,taxable_value,gst_rate,cgst_amount,sgst_amount,igst_amount,total,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ).bind(
          x.id,
          id,
          x.description,
          x.sku || null,
          x.hsnSac,
          x.uqc,
          x.quantity,
          x.rate,
          x.discountRate || 0,
          x.discountAmount,
          x.taxableValue,
          x.gstRate,
          x.cgstAmount,
          x.sgstAmount,
          x.igstAmount,
          x.total,
          x.sortOrder,
        ),
      );
      if (stmts.length) await env.DB.batch(stmts);
    }

    await audit(user.id, "invoice_draft_created", id);
    return Response.json(
      { invoice: { id, status: "Draft", ...calc } },
      { status: 201 },
    );
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json(
          {
            error: e instanceof Error ? e.message : "Unable to create invoice",
          },
          { status: 500 },
        );
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser(["admin", "crm", "sales", "dealer"]),
      p = (await req.json()) as Record<string, unknown>,
      id = String(p.id || ""),
      action = String(p.action || "");

    if (user.role === "dealer") {
      const invoice = await env.DB.prepare(
        "SELECT * FROM dealer_invoices WHERE id=? AND (dealer_id=? OR created_by=?)",
      ).bind(id, user.id, user.id).first<Record<string, unknown>>();
      if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });

      const locked = !!invoice.locked_at;

      if (action === "clone" || action === "revision") {
        if (action === "revision" && (!locked || invoice.status === "Cancelled"))
          return Response.json({ error: "Only a finalised invoice that is not cancelled can be revised. Edit a draft directly." }, { status: 409 });
        const copy = await copyInvoice(true, invoice, user.id, action);
        await audit(user.id, action === "clone" ? "invoice_cloned" : "invoice_revision_created", copy.id);
        return Response.json({ ok: true, id: copy.id, revision: copy.revision ?? null, status: "Draft" }, { status: 201 });
      }

      if (action === "template") {
        if (locked || invoice.status !== "Draft")
          return Response.json({ error: "A finalised invoice design is immutable" }, { status: 423 });
        const snapshot = (() => { try { return JSON.parse(String(invoice.snapshot || "{}")); } catch { return {}; } })();
        snapshot.templateId = String(p.templateId || "executive");
        await env.DB.prepare("UPDATE dealer_invoices SET snapshot=?,updated_at=? WHERE id=?")
          .bind(JSON.stringify(snapshot), new Date().toISOString(), id).run();
        await audit(user.id, "dealer_invoice_template_updated", id);
        return Response.json({ ok: true, templateId: snapshot.templateId });
      }

      if (action === "update") {
        if (locked || invoice.status !== "Draft") {
          return Response.json({ error: "Only a draft invoice can be edited. A finalised invoice is legally locked." }, { status: 409 });
        }
        const lines = p.items as Line[];
        if (!lines || !lines.length) {
          return Response.json({ error: "Invoice must have at least one line item" }, { status: 400 });
        }
        const gstin = p.customerGstin ? String(p.customerGstin) : null;
        const gstinVal = validateGSTIN(gstin);
        if (!gstinVal.valid) return Response.json({ error: gstinVal.message }, { status: 400 });

        const placeOfSupply = String(p.placeOfSupply || invoice.place_of_supply || "Tamil Nadu");
        const placeOfSupplyCode = String(p.placeOfSupplyCode || invoice.place_of_supply_code || "33");
        const posVal = validatePlaceOfSupply(placeOfSupply, placeOfSupplyCode);
        if (!posVal.valid) return Response.json({ error: posVal.message }, { status: 400 });

        const interstate = placeOfSupplyCode !== "33";
        const inclusive = p.pricingMode === "inclusive";
        const calc = calculate(lines, interstate, inclusive);
        calc.items.forEach((it) => {
          it.description = it.description.replace(/phlipton/gi, "Noviq").replace(/philpton/gi, "Noviq").replace(/varni/gi, "Noviq");
        });

        const now = new Date().toISOString();
        const invoiceDate = String(p.invoiceDate || invoice.invoice_date || now.slice(0, 10));
        const dueDate = p.dueDate ? String(p.dueDate) : (invoice.due_date as string | null);
        const customerId = p.customerId ? Number(p.customerId) : Number(invoice.customer_id);
        const billingAddress = String(p.billingAddress || invoice.billing_address || "");
        const shippingAddress = String(p.shippingAddress || p.billingAddress || invoice.shipping_address || "");
        const paymentTerms = p.paymentTerms ? String(p.paymentTerms) : (invoice.payment_terms as string | null);

        const snapshot = (() => {
          try {
            const s = JSON.parse(String(invoice.snapshot || "{}"));
            return { ...s, ...p, items: calc.items, totals: calc };
          } catch {
            return { ...p, items: calc.items, totals: calc };
          }
        })();

        await env.DB.prepare(
          "UPDATE dealer_invoices SET customer_id=?, invoice_date=?, due_date=?, billing_address=?, shipping_address=?, customer_gstin=?, place_of_supply=?, place_of_supply_code=?, supply_type=?, pricing_mode=?, subtotal=?, discount_total=?, taxable_total=?, cgst_total=?, sgst_total=?, igst_total=?, round_off=?, grand_total=?, amount_words=?, payment_terms=?, snapshot=?, updated_at=? WHERE id=?"
        ).bind(
          customerId, invoiceDate, dueDate, billingAddress, shippingAddress, gstin,
          placeOfSupply, placeOfSupplyCode, interstate ? "Interstate" : "Intrastate",
          inclusive ? "inclusive" : "exclusive", calc.subtotal, calc.discountTotal,
          calc.taxableTotal, calc.cgstTotal, calc.sgstTotal, calc.igstTotal, calc.roundOff,
          calc.grandTotal, calc.amountWords, paymentTerms, JSON.stringify(snapshot), now, id
        ).run();

        await env.DB.prepare("DELETE FROM dealer_invoice_items WHERE invoice_id=?").bind(id).run();
        const stmts = calc.items.map((x) =>
          env.DB.prepare(
            "INSERT INTO dealer_invoice_items (id,invoice_id,description,sku,hsn_sac,uqc,quantity,rate,discount_rate,discount_amount,taxable_value,gst_rate,cgst_amount,sgst_amount,igst_amount,total,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          ).bind(x.id, id, x.description, x.sku || null, x.hsnSac, x.uqc, x.quantity, x.rate, x.discountRate || 0, x.discountAmount, x.taxableValue, x.gstRate, x.cgstAmount, x.sgstAmount, x.igstAmount, x.total, x.sortOrder)
        );
        if (stmts.length) await env.DB.batch(stmts);

        await audit(user.id, "dealer_invoice_draft_updated", id);
        return Response.json({ ok: true, invoice: { id, status: "Draft", ...calc } });
      }

      if (action === "finalise") {
        if (locked || invoice.status !== "Draft")
          return Response.json({ error: "Only a draft invoice can be finalised" }, { status: 409 });

        const target = await revisionTarget(true, invoice);
        let number: string;
        if (target) {
          number = (await revisionNumber("dealer_invoices", target.base, target.revision)).number;
        } else {
          const year = String(invoice.financial_year);
          const dealerCode = String(user.name || user.id.slice(0, 4)).replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5) || "DLR";
          const seq = await env.DB.prepare(
            "INSERT INTO dealer_invoice_sequences (dealer_id, financial_year, last_number, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(dealer_id, financial_year) DO UPDATE SET last_number=dealer_invoice_sequences.last_number+1, updated_at=excluded.updated_at RETURNING last_number"
          ).bind(user.id, year, new Date().toISOString()).first<{ last_number: number }>();
          number = `DLR-${dealerCode}/${year}/${String(seq?.last_number || 1).padStart(4, "0")}`;
        }

        await env.DB.prepare(
          "UPDATE dealer_invoices SET number=?,status='Finalised',locked_at=?,updated_at=? WHERE id=? AND locked_at IS NULL",
        ).bind(number, new Date().toISOString(), new Date().toISOString(), id).run();
        if (target) await supersede(true, target.prev, id, number, Number(invoice.grand_total), user.id);
        await audit(user.id, "dealer_invoice_finalised", id);
        return Response.json({ ok: true, number, status: "Finalised", supersedes: target ? target.prev.number : null });
      }

      if (action === "payment") {
        if (!locked) return Response.json({ error: "Finalise the invoice before recording payments" }, { status: 409 });
        const amount = Number(p.amount);
        if (!(amount > 0) || !p.reference) return Response.json({ error: "Valid amount and reference are required" }, { status: 400 });

        await env.DB.prepare(
          "INSERT INTO dealer_invoice_payments (id,invoice_id,date,amount,mode,reference,notes,received_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        ).bind(crypto.randomUUID(), id, p.date || new Date().toISOString().slice(0, 10), amount, p.mode || "Bank Transfer", p.reference, p.notes || null, user.id, new Date().toISOString()).run();

        const paid = await env.DB.prepare("SELECT COALESCE(SUM(amount),0) paid FROM dealer_invoice_payments WHERE invoice_id=?").bind(id).first<{ paid: number }>();
        const status = (paid?.paid || 0) >= Number(invoice.grand_total) ? "Paid" : "Partially Paid";
        await env.DB.prepare("UPDATE dealer_invoices SET status=?,updated_at=? WHERE id=?").bind(status, new Date().toISOString(), id).run();
        await audit(user.id, "dealer_invoice_payment_recorded", id);
        return Response.json({ ok: true, status, paid: paid?.paid || 0, balance: Math.max(0, Number(invoice.grand_total) - (paid?.paid || 0)) });
      }

      return Response.json({ error: "Use a supported invoice action" }, { status: 400 });
    }

    // Non-dealer: Techomie internal invoices
    const invoice = await env.DB.prepare(
      "SELECT * FROM tax_invoices WHERE id=?",
    )
      .bind(id)
      .first<Record<string, unknown>>();
    if (!invoice)
      return Response.json({ error: "Invoice not found" }, { status: 404 });

    const locked = !!invoice.locked_at;

    if (action === "clone" || action === "revision") {
      if (action === "revision" && (!locked || invoice.status === "Cancelled"))
        return Response.json({ error: "Only a finalised invoice that is not cancelled can be revised. Edit a draft directly." }, { status: 409 });
      const copy = await copyInvoice(false, invoice, user.id, action);
      await audit(user.id, action === "clone" ? "invoice_cloned" : "invoice_revision_created", copy.id);
      return Response.json({ ok: true, id: copy.id, revision: copy.revision ?? null, status: "Draft" }, { status: 201 });
    }

    if (action === "template") {
      if (locked || invoice.status !== "Draft")
        return Response.json({ error: "A finalised invoice design is immutable" }, { status: 423 });
      const snapshot = (() => { try { return JSON.parse(String(invoice.snapshot || "{}")); } catch { return {}; } })();
      snapshot.templateId = String(p.templateId || "executive");
      await env.DB.prepare("UPDATE tax_invoices SET snapshot=?,updated_at=? WHERE id=?")
        .bind(JSON.stringify(snapshot), new Date().toISOString(), id).run();
      await audit(user.id, "invoice_template_updated", id);
      return Response.json({ ok: true, templateId: snapshot.templateId });
    }

    if (action === "update") {
      if (locked || invoice.status !== "Draft") {
        return Response.json(
          { error: "Only a draft invoice can be edited. A finalised invoice is legally locked." },
          { status: 409 },
        );
      }

      const lines = p.items as Line[];
      if (!lines || !lines.length) {
        return Response.json(
          { error: "Invoice must have at least one line item" },
          { status: 400 },
        );
      }

      const gstin = p.customerGstin ? String(p.customerGstin) : null;
      const gstinVal = validateGSTIN(gstin);
      if (!gstinVal.valid) {
        return Response.json({ error: gstinVal.message }, { status: 400 });
      }

      const placeOfSupply = String(p.placeOfSupply || invoice.place_of_supply || "Tamil Nadu");
      const placeOfSupplyCode = String(p.placeOfSupplyCode || invoice.place_of_supply_code || "33");
      const posVal = validatePlaceOfSupply(placeOfSupply, placeOfSupplyCode);
      if (!posVal.valid) {
        return Response.json({ error: posVal.message }, { status: 400 });
      }

      const interstate = placeOfSupplyCode !== "33";
      const inclusive = p.pricingMode === "inclusive";
      const calc = calculate(lines, interstate, inclusive);
      const now = new Date().toISOString();
      const invoiceDate = String(p.invoiceDate || invoice.invoice_date || now.slice(0, 10));
      const dueDate = p.dueDate ? String(p.dueDate) : (invoice.due_date as string | null);
      const customerId = p.customerId ? Number(p.customerId) : Number(invoice.customer_id);
      const billingAddress = String(p.billingAddress || invoice.billing_address || "");
      const shippingAddress = String(p.shippingAddress || p.billingAddress || invoice.shipping_address || "");
      const paymentTerms = p.paymentTerms ? String(p.paymentTerms) : (invoice.payment_terms as string | null);

      const snapshot = (() => {
        try {
          const s = JSON.parse(String(invoice.snapshot || "{}"));
          return { ...s, ...p, items: calc.items, totals: calc };
        } catch {
          return { ...p, items: calc.items, totals: calc };
        }
      })();

      await env.DB.prepare(
        "UPDATE tax_invoices SET customer_id=?, invoice_date=?, due_date=?, billing_address=?, shipping_address=?, customer_gstin=?, place_of_supply=?, place_of_supply_code=?, supply_type=?, pricing_mode=?, subtotal=?, discount_total=?, taxable_total=?, cgst_total=?, sgst_total=?, igst_total=?, round_off=?, grand_total=?, amount_words=?, payment_terms=?, snapshot=?, updated_at=? WHERE id=?"
      ).bind(
        customerId,
        invoiceDate,
        dueDate,
        billingAddress,
        shippingAddress,
        gstin,
        placeOfSupply,
        placeOfSupplyCode,
        interstate ? "Interstate" : "Intrastate",
        inclusive ? "inclusive" : "exclusive",
        calc.subtotal,
        calc.discountTotal,
        calc.taxableTotal,
        calc.cgstTotal,
        calc.sgstTotal,
        calc.igstTotal,
        calc.roundOff,
        calc.grandTotal,
        calc.amountWords,
        paymentTerms,
        JSON.stringify(snapshot),
        now,
        id,
      ).run();

      await env.DB.prepare("DELETE FROM tax_invoice_items WHERE invoice_id=?").bind(id).run();

      const stmts = calc.items.map((x) =>
        env.DB.prepare(
          "INSERT INTO tax_invoice_items (id,invoice_id,description,sku,hsn_sac,uqc,quantity,rate,discount_rate,discount_amount,taxable_value,gst_rate,cgst_amount,sgst_amount,igst_amount,total,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ).bind(
          x.id,
          id,
          x.description,
          x.sku || null,
          x.hsnSac,
          x.uqc,
          x.quantity,
          x.rate,
          x.discountRate || 0,
          x.discountAmount,
          x.taxableValue,
          x.gstRate,
          x.cgstAmount,
          x.sgstAmount,
          x.igstAmount,
          x.total,
          x.sortOrder,
        ),
      );
      if (stmts.length) await env.DB.batch(stmts);

      await audit(user.id, "invoice_draft_updated", id);
      return Response.json({
        ok: true,
        invoice: {
          id,
          status: "Draft",
          grand_total: calc.grandTotal,
          taxable_total: calc.taxableTotal,
          discount_total: calc.discountTotal,
          cgst_total: calc.cgstTotal,
          sgst_total: calc.sgstTotal,
          igst_total: calc.igstTotal,
          round_off: calc.roundOff,
          ...calc,
        },
      });
    }

    if (action === "finalise") {
      if (locked || invoice.status !== "Draft")
        return Response.json(
          { error: "Only a draft invoice can be finalised" },
          { status: 409 },
        );

      const gstinVal = validateGSTIN(invoice.customer_gstin ? String(invoice.customer_gstin) : null);
      if (!gstinVal.valid) {
        return Response.json({ error: `Cannot finalise invoice: ${gstinVal.message}` }, { status: 400 });
      }
      const posVal = validatePlaceOfSupply(
        invoice.place_of_supply ? String(invoice.place_of_supply) : null,
        invoice.place_of_supply_code ? String(invoice.place_of_supply_code) : null,
      );
      if (!posVal.valid) {
        return Response.json({ error: `Cannot finalise invoice: ${posVal.message}` }, { status: 400 });
      }

      const target = await revisionTarget(false, invoice);
      let number: string;
      if (target) {
        number = (await revisionNumber("tax_invoices", target.base, target.revision)).number;
      } else {
        const year = String(invoice.financial_year);
        const seq = await env.DB.prepare(
          "INSERT INTO invoice_sequences (financial_year,last_number,updated_at) VALUES (?,1,?) ON CONFLICT(financial_year) DO UPDATE SET last_number=invoice_sequences.last_number+1,updated_at=excluded.updated_at RETURNING last_number",
        )
          .bind(year, new Date().toISOString())
          .first<{ last_number: number }>();
        number = `TSD/${year}/${String(seq?.last_number || 1).padStart(4, "0")}`;
      }

      await env.DB.prepare(
        "UPDATE tax_invoices SET number=?,status='Finalised',locked_at=?,updated_at=? WHERE id=? AND locked_at IS NULL",
      )
        .bind(number, new Date().toISOString(), new Date().toISOString(), id)
        .run();
      if (target) await supersede(false, target.prev, id, number, Number(invoice.grand_total), user.id);
      await audit(user.id, "invoice_finalised", id);
      return Response.json({ ok: true, number, status: "Finalised", supersedes: target ? target.prev.number : null });
    }

    if (action === "payment") {
      if (!locked)
        return Response.json(
          { error: "Finalise the invoice before recording payments" },
          { status: 409 },
        );
      const amount = Number(p.amount);
      if (!(amount > 0) || !p.reference)
        return Response.json(
          { error: "Valid amount and reference are required" },
          { status: 400 },
        );
      await env.DB.prepare(
        "INSERT INTO invoice_payments (id,invoice_id,date,amount,mode,reference,notes,received_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      )
        .bind(
          crypto.randomUUID(),
          id,
          p.date || new Date().toISOString().slice(0, 10),
          amount,
          p.mode || "Bank Transfer",
          p.reference,
          p.notes || null,
          user.id,
          new Date().toISOString(),
        )
        .run();
      const paid = await env.DB.prepare(
          "SELECT COALESCE(SUM(amount),0) paid FROM invoice_payments WHERE invoice_id=?",
        )
          .bind(id)
          .first<{ paid: number }>(),
        status =
          (paid?.paid || 0) >= Number(invoice.grand_total)
            ? "Paid"
            : "Partially Paid";
      await env.DB.prepare(
        "UPDATE tax_invoices SET status=?,updated_at=? WHERE id=?",
      )
        .bind(status, new Date().toISOString(), id)
        .run();
      await audit(user.id, "invoice_payment_recorded", id);
      return Response.json({
        ok: true,
        status,
        paid: paid?.paid || 0,
        balance: Math.max(0, Number(invoice.grand_total) - (paid?.paid || 0)),
      });
    }

    if (action === "note") {
      if (!locked)
        return Response.json(
          { error: "Notes can only link to a finalised invoice" },
          { status: 409 },
        );
      if (!p.reason || !(Number(p.total) > 0))
        return Response.json(
          { error: "Reason and note total are required" },
          { status: 400 },
        );
      const type = String(p.type) === "Debit" ? "Debit" : "Credit",
        count = await env.DB.prepare(
          "SELECT COUNT(*) n FROM tax_adjustment_notes WHERE invoice_id=? AND type=?",
        )
          .bind(id, type)
          .first<{ n: number }>(),
        number = `${type === "Credit" ? "CN" : "DN"}/${invoice.financial_year}/${String((count?.n || 0) + 1).padStart(4, "0")}`;
      await env.DB.prepare(
        "INSERT INTO tax_adjustment_notes (id,number,invoice_id,type,date,reason,taxable_value,cgst,sgst,igst,total,snapshot,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      )
        .bind(
          crypto.randomUUID(),
          number,
          id,
          type,
          p.date || new Date().toISOString().slice(0, 10),
          p.reason,
          Number(p.taxableValue || 0),
          Number(p.cgst || 0),
          Number(p.sgst || 0),
          Number(p.igst || 0),
          Number(p.total),
          JSON.stringify(p),
          user.id,
          new Date().toISOString(),
        )
        .run();
      await audit(user.id, `${type.toLowerCase()}_note_created`, id);
      return Response.json({ ok: true, number });
    }

    if (locked)
      return Response.json(
        {
          error:
            "Finalised invoices are immutable; issue a credit or debit note",
        },
        { status: 423 },
      );
    return Response.json(
      { error: "Use a supported invoice action" },
      { status: 400 },
    );
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json(
          {
            error: e instanceof Error ? e.message : "Unable to update invoice",
          },
          { status: 500 },
        );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser(["admin", "dealer"]);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return Response.json({ error: "Invoice ID is required" }, { status: 400 });

    if (user.role === "dealer") {
      const inv = await env.DB.prepare("SELECT * FROM dealer_invoices WHERE id=? AND (dealer_id=? OR created_by=?)").bind(id, user.id, user.id).first<Record<string, unknown>>();
      if (!inv) return Response.json({ error: "Invoice not found" }, { status: 404 });
      if (inv.status !== "Draft") return Response.json({ error: "Only draft invoices can be deleted" }, { status: 409 });

      await env.DB.batch([
        env.DB.prepare("DELETE FROM dealer_invoice_items WHERE invoice_id=?").bind(id),
        env.DB.prepare("DELETE FROM dealer_invoice_payments WHERE invoice_id=?").bind(id),
        env.DB.prepare("DELETE FROM dealer_invoices WHERE id=?").bind(id),
      ]);
      await audit(user.id, "dealer_invoice_deleted", id);
      return Response.json({ ok: true });
    }

    // Non-dealer
    const inv = await env.DB.prepare("SELECT * FROM tax_invoices WHERE id=?").bind(id).first<Record<string, unknown>>();
    if (!inv) return Response.json({ error: "Invoice not found" }, { status: 404 });

    await env.DB.batch([
      env.DB.prepare("DELETE FROM tax_invoice_items WHERE invoice_id=?").bind(id),
      env.DB.prepare("DELETE FROM invoice_payments WHERE invoice_id=?").bind(id),
      env.DB.prepare("DELETE FROM tax_adjustment_notes WHERE invoice_id=?").bind(id),
      env.DB.prepare("DELETE FROM tax_invoices WHERE id=?").bind(id),
    ]);
    await audit(user.id, "invoice_deleted", id);
    return Response.json({ ok: true });
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json(
          {
            error: e instanceof Error ? e.message : "Unable to delete invoice",
          },
          { status: 500 },
        );
  }
}
