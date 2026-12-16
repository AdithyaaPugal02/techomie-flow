import { env } from "cloudflare:workers";
import { randomToken, requireUser } from "../../../../lib/auth";
import {
  calculateDealerDiscount,
  calculateDealerPrice,
  getDealerDiscountConfig,
  sanitizeTextForCustomerAndDealer,
  dealerImagePath,
  dealerAttributes,
  redactForDealer,
} from "../../../../lib/dealer-pricing";
import { dealerCompanyDetails, dealershipOf, rebrandText } from "../../../../lib/dealer-company";
import { additionalDiscountAmount } from "../../../../lib/quote-discount";

// Dealer share links for Techomie quotations.
//
// Staff create a link for a quotation (/quotations/shared/<id>.<token>) and
// send it to a dealer. A signed-in dealer who opens it sees the quotation
// (without buying prices) and can copy it into their own account: the copy
// is a new draft dealer quotation under the dealer's own company name, logo
// and bank details, priced with the dealer's own discounts and margin.
//
// The token lives in the settings table under "quote_dealer_share:<id>", not
// in the quotation, so saving the quotation can never drop or change it.
// Staff can stop sharing at any time; old links then stop working.

/* eslint-disable @typescript-eslint/no-explicit-any -- untyped JSON snapshots and DB rows, as in the other quotation routes */
type R = Record<string, any>;
const stamp = () => new Date().toISOString();
const parse = (v: any, fallback: any = {}) => {
  try {
    return typeof v === "string" ? JSON.parse(v) : v ?? fallback;
  } catch {
    return fallback;
  }
};
const privateKeys = new Set(["purchaseCost", "purchase_cost", "buyingPrice", "supplierPrice", "supplier", "supplierSku", "supplier_sku", "margin", "profit", "minimumPrice", "cost", "source", "sourceSheet", "sourcePage", "dealerSupplier", "internal_supplier", "procurementName", "procurement_name"]);
const redact = (v: any): any =>
  Array.isArray(v)
    ? v.map(redact)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).filter(([k]) => !privateKeys.has(k)).map(([k, x]) => [k, redact(x)]))
      : v;
const shareKey = (id: number) => `quote_dealer_share:${id}`;
const sameToken = (a: string, b: string) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const gone = () => Response.json({ error: "This quotation link is no longer active. Ask Techomie for a new link." }, { status: 404 });
const activity = (userId: string, id: number, type: string, content: string) =>
  env.DB.prepare("INSERT INTO activities(entity_type,entity_id,type,content,created_by,created_at)VALUES('quotation',?,?,?,?,?)").bind(String(id), type, content, userId, stamp()).run();
const audit = (userId: string, action: string, id: number) =>
  env.DB.prepare("INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,?,?,?,?)").bind(userId, action, "quotation", String(id), stamp()).run();

async function readShare(id: number) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key=?").bind(shareKey(id)).first<R>();
  const share = parse(row?.value, null);
  return share?.token ? (share as { token: string; createdAt: string; createdBy: string }) : null;
}

// The Techomie quotation behind a share token, or null when the link is not active.
async function loadShared(token: string | null) {
  if (!token || token.length > 200) return null;
  const dot = token.indexOf(".");
  const id = Number(token.slice(0, dot));
  if (dot <= 0 || !Number.isInteger(id) || id <= 0) return null;
  const share = await readShare(id);
  if (!share || !sameToken(share.token, token)) return null;
  const quote = await env.DB.prepare(
    "SELECT q.*,c.name customer_name,c.phone,c.email customer_email,c.gstin,c.billing_address,s.name site_name,s.address site_address,s.city,s.state,s.pincode FROM quotations q LEFT JOIN customers c ON c.id=q.customer_id LEFT JOIN customer_sites s ON s.id=q.site_id WHERE q.id=? AND q.archived=0",
  ).bind(id).first<R>();
  return quote ? { quote, share } : null;
}

const linesOf = (snapshot: R): R[] => [
  ...(snapshot.floors || []).flatMap((f: R) => (f.rooms || []).flatMap((r: R) => r.items || [])),
  ...(snapshot.projectItems || []),
];

// What a dealer may see of the shared quotation: no buying prices, internal
// notes or Techomie bank details.
function publicSnapshot(snapshot: R) {
  const clean = redactForDealer(redact(snapshot));
  delete clean.internalNotes;
  delete clean.banks;
  delete clean.branding;
  for (const x of linesOf(clean)) {
    x.name = sanitizeTextForCustomerAndDealer(String(x.name || ""));
    if (x.description) x.description = sanitizeTextForCustomerAndDealer(String(x.description));
    if (x.variantSummary) x.variantSummary = sanitizeTextForCustomerAndDealer(String(x.variantSummary));
    if (x.series) x.series = sanitizeTextForCustomerAndDealer(String(x.series));
    if (x.brand) x.brand = "NOVIQ";
    for (const key of ["image", "imageKey", "image_key"]) if (x[key]) x[key] = dealerImagePath(x[key]);
    if (x.attributes) x.attributes = dealerAttributes(x.attributes);
  }
  return clean;
}

async function nextDealerQuoteNumber() {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='numbering'").first<{ value: string }>(),
    numbering = parse(row?.value, {}),
    prefix = String(numbering?.quotePrefix || "QT"),
    start = Number(numbering?.quoteStart || 1145);
  const next = await env.DB.prepare("SELECT COALESCE(MAX(CAST(substr(number,length(?)+2) AS INTEGER)),? - 1)+1 n FROM dealer_quotations WHERE number LIKE ?").bind(prefix, start, `${prefix}-%`).first<{ n: number }>();
  return `${prefix}-${next?.n || start}`;
}

// The dealer customer and project the copy belongs to: one the dealer picked,
// or the shared quotation's customer added to the dealer's customers (an
// existing dealer customer with the same phone number is reused).
async function dealerCustomerFor(u: R, p: R, quote: R) {
  if (p.customerId && p.siteId) {
    const relation = await env.DB.prepare(
      "SELECT s.*,c.name customer_name,c.phone,c.gstin,c.billing_address,c.primary_contact,c.email customer_email FROM dealer_customer_sites s JOIN dealer_customers c ON c.id=s.customer_id WHERE s.id=? AND s.customer_id=? AND s.dealer_id=? AND s.archived=0 AND c.archived=0",
    ).bind(String(p.siteId), Number(p.customerId), u.id).first<R>();
    if (!relation) throw Response.json({ error: "Select a project that belongs to your customer" }, { status: 409 });
    return relation;
  }
  const given: R = p.newCustomer || {};
  const name = String(given.name || quote.customer_name || "").trim();
  if (!name) throw Response.json({ error: "Enter the customer's name" }, { status: 400 });
  const phone = String(given.phone ?? quote.phone ?? "").replace(/[^\d+]/g, "");
  const siteName = String(given.siteName || quote.site_name || "Primary Site").trim();
  const address = String(given.address || quote.site_address || quote.billing_address || quote.city || "Address to be updated").trim();
  const city = String(given.city || quote.city || "").trim() || null;
  const state = String(quote.state || "Tamil Nadu");
  const now = stamp();

  let customer = phone
    ? await env.DB.prepare("SELECT id FROM dealer_customers WHERE archived=0 AND dealer_id=? AND phone=? ORDER BY id LIMIT 1").bind(u.id, phone).first<R>()
    : null;
  if (!customer) {
    const row = await env.DB.prepare(
      "INSERT INTO dealer_customers(customer_code,customer_type,name,display_name,primary_contact,phone,whatsapp,email,gstin,billing_address,city,state,pincode,country,lead_source,assigned_to,dealer_id,status,tags,archived,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?) RETURNING id",
    ).bind(
      null, "Individual", name, name, name, phone || null, phone || null, quote.customer_email || null, quote.gstin || null,
      quote.billing_address || null, city, state, quote.pincode || null, "India", "Techomie shared quotation", u.id, u.id, "Prospect", "[]", now,
    ).first<{ id: number }>();
    if (!row) throw new Error("Customer was not created");
    await env.DB.prepare("UPDATE dealer_customers SET customer_code=? WHERE id=?").bind(`DCUST-${row.id}`, row.id).run();
    customer = { id: row.id };
  }
  let site = await env.DB.prepare("SELECT id FROM dealer_customer_sites WHERE dealer_id=? AND customer_id=? AND archived=0 AND lower(name)=lower(?) LIMIT 1").bind(u.id, customer.id, siteName).first<R>();
  if (!site) {
    const siteId = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO dealer_customer_sites(id,dealer_id,customer_id,site_code,name,address,city,state,pincode,status,archived,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,0,?)",
    ).bind(siteId, u.id, customer.id, `DSITE-${customer.id}-${siteId.slice(0, 4)}`, siteName, address, city, state, quote.pincode || null, "Active", now).run();
    site = { id: siteId };
  }
  return await env.DB.prepare(
    "SELECT s.*,c.name customer_name,c.phone,c.gstin,c.billing_address,c.primary_contact,c.email customer_email FROM dealer_customer_sites s JOIN dealer_customers c ON c.id=s.customer_id WHERE s.id=?",
  ).bind(site.id).first<R>();
}

export async function GET(req: Request) {
  try {
    const u = await requireUser(["admin", "crm", "sales", "dealer"]), x = new URL(req.url);

    // Staff: the current link of one of their quotations.
    const id = x.searchParams.get("id");
    if (id) {
      if (u.role === "dealer") return Response.json({ error: "Forbidden" }, { status: 403 });
      const share = await readShare(Number(id));
      const quote = await env.DB.prepare("SELECT number FROM quotations WHERE id=?").bind(Number(id)).first<R>();
      // Dealer copies of this quotation (activities are not used: dealer and
      // Techomie quotation ids share that table and could collide).
      const copies = quote
        ? (await env.DB.prepare(
            "SELECT q.number,q.created_at,q.status,q.snapshot,u.name dealer_name FROM dealer_quotations q LEFT JOIN users u ON u.id=q.dealer_id WHERE CAST(q.snapshot AS TEXT) LIKE ? ORDER BY q.created_at DESC LIMIT 200",
          ).bind(`%${String(quote.number)}%`).all<R>()).results
            .filter((row) => parse(row.snapshot).copiedFrom?.number === quote.number)
            .map(({ snapshot, ...row }) => ({ ...row, company: parse(snapshot).company?.displayName || row.dealer_name }))
        : [];
      return Response.json({ share: share ? { token: share.token, createdAt: share.createdAt } : null, copies });
    }

    // Anyone signed in: the shared quotation itself.
    const found = await loadShared(x.searchParams.get("t"));
    if (!found) return gone();
    const { quote } = found, snapshot = publicSnapshot(parse(quote.snapshot));
    let customers: R[] = [], sites: R[] = [];
    if (u.role === "dealer") {
      customers = (await env.DB.prepare("SELECT id,name,phone FROM dealer_customers WHERE archived=0 AND (dealer_id=? OR assigned_to=?) ORDER BY name").bind(u.id, u.id).all<R>()).results;
      sites = (await env.DB.prepare("SELECT id,customer_id,name,city FROM dealer_customer_sites WHERE archived=0 AND dealer_id=? ORDER BY name").bind(u.id).all<R>()).results;
    }
    return Response.json({
      quotation: {
        number: quote.number,
        revision: quote.revision,
        title: snapshot.details?.title || quote.title,
        quoteType: quote.quote_type,
        quoteDate: quote.quote_date,
        validUntil: quote.valid_until,
        customerName: snapshot.details?.customerName || snapshot.details?.customer || quote.customer_name,
        customerPhone: snapshot.details?.customerPhone || quote.phone || "",
        siteName: snapshot.details?.siteName || snapshot.details?.site || quote.site_name,
        siteAddress: quote.site_address || "",
        city: quote.city || "",
        issuedBy: snapshot.company?.displayName || "Techomie Smart Devices",
        snapshot,
      },
      viewer: { role: u.role, name: u.name },
      customers,
      sites,
    });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to open the shared quotation" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const u = await requireUser(["admin", "crm", "sales", "dealer"]), p = (await req.json()) as R, action = String(p.action || "");

    // Staff: create (or return) the dealer link of a quotation, or stop sharing it.
    if (action === "share" || action === "revoke") {
      if (u.role === "dealer") return Response.json({ error: "Forbidden" }, { status: 403 });
      const id = Number(p.id);
      const quote = await env.DB.prepare("SELECT id,number FROM quotations WHERE id=? AND archived=0").bind(id).first<R>();
      if (!quote) return Response.json({ error: "Quotation not found" }, { status: 404 });
      if (action === "revoke") {
        await env.DB.prepare("DELETE FROM settings WHERE key=?").bind(shareKey(id)).run();
        await audit(u.id, "quote_dealer_link_stopped", id);
        return Response.json({ ok: true, share: null });
      }
      let share = await readShare(id);
      if (!share || p.renew) {
        share = { token: `${id}.${randomToken().slice(0, 40)}`, createdAt: stamp(), createdBy: u.id };
        await env.DB.prepare(
          "INSERT INTO settings(key,value,updated_by,updated_at)VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
        ).bind(shareKey(id), JSON.stringify(share), u.id, share.createdAt).run();
        await audit(u.id, "quote_dealer_link_created", id);
      }
      return Response.json({ ok: true, share: { token: share.token, createdAt: share.createdAt } });
    }

    if (action !== "copy") return Response.json({ error: "Unknown action" }, { status: 400 });
    if (u.role !== "dealer") return Response.json({ error: "Sign in with your dealer account to copy this quotation" }, { status: 403 });

    const found = await loadShared(String(p.t || ""));
    if (!found) return gone();
    const { quote } = found;
    const relation = await dealerCustomerFor(u, p, quote);
    if (!relation) throw new Error("Customer project was not found");

    const perms = parse(u.permissions, {}),
      dealerTier = perms.dealerTier || "sub_dealer",
      customDiscounts = perms.customDiscounts || null,
      discountConfig = await getDealerDiscountConfig(),
      company = dealerCompanyDetails(dealershipOf(u), u),
      brand = company.brandName || company.displayName;

    // Start from what the dealer was shown, under the dealer's own name.
    const snapshot = publicSnapshot(parse(quote.snapshot));
    snapshot.company = company;
    snapshot.banks = {};
    for (const key of ["warranty", "terms", "customerNotes", "scope"]) if (snapshot[key]) snapshot[key] = rebrandText(snapshot[key], brand);
    const quoteDate = stamp().slice(0, 10), validUntil = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const details = snapshot.details || {};
    for (const key of ["introduction", "installationScope"]) if (details[key]) details[key] = rebrandText(details[key], brand);
    snapshot.details = {
      ...details,
      quoteDate,
      validUntil,
      quotationByName: company.contactPerson || u.name,
      customer: relation.customer_name,
      customerName: relation.customer_name,
      customerPhone: relation.phone || "",
      customerEmail: relation.customer_email || "",
      phone: relation.phone,
      gstin: relation.gstin || "",
      billingAddress: relation.billing_address,
      site: relation.name,
      siteName: relation.name,
      siteAddress: relation.address,
      installationAddress: [relation.address, relation.city, relation.state, relation.pincode].filter(Boolean).join(", "),
      city: relation.city,
      state: relation.state,
      pincode: relation.pincode,
    };
    snapshot.copiedFrom = { number: quote.number, revision: Number(quote.revision || 0) };

    // Catalogue items are priced like every dealer quotation: list price, the
    // line discount the dealer gives the customer, and the dealer's own buying
    // discount behind the margin. Items no longer in the catalogue stay as
    // custom lines so the dealer can still send the copy.
    const lines = linesOf(snapshot), variants = new Map<number, R>();
    let grossValue = 0;
    for (const item of lines) {
      const v = item.variantId
        ? await env.DB.prepare("SELECT v.*,p.name product_name FROM variants v JOIN products p ON p.id=v.product_id WHERE v.id=? AND v.active=1 AND p.active=1").bind(Number(item.variantId)).first<R>()
        : null;
      if (v) {
        variants.set(Number(item.variantId), v);
        item.price = Number(v.selling_price);
        item.sku = v.sku;
        item.productId = v.product_id;
        item.brand = "NOVIQ";
      } else if (item.variantId || !item.custom) {
        delete item.variantId;
        item.custom = true;
      }
      item.discount = Number(item.discount || 0);
      if (!(item.optional && item.excluded)) grossValue += Number(item.price || 0) * (Number(item.qty) || 1);
    }
    let taxable = 0, gross = 0, dealerCostEx = 0, dealerGst = 0;
    for (const item of lines) {
      if (item.optional && item.excluded) continue;
      const qty = Number(item.qty) || 1, rate = Number(item.price || 0);
      const lineTaxable = (rate - (rate * Number(item.discount || 0)) / 100) * qty;
      const gstRate = item.taxMode === "Non-GST" ? 0 : Number(item.gst ?? 18);
      taxable += lineTaxable;
      gross += lineTaxable * (1 + gstRate / 100);
      const v = item.variantId ? variants.get(Number(item.variantId)) : null;
      const cost = calculateDealerPrice(v ? Number(v.selling_price) : rate, calculateDealerDiscount(v || item, dealerTier, grossValue, customDiscounts, discountConfig)) * qty;
      dealerCostEx += cost;
      dealerGst += (cost * gstRate) / 100;
    }
    const extra = additionalDiscountAmount(snapshot, taxable);
    if (extra > 0 && taxable > 0) {
      gross *= 1 - extra / taxable;
      taxable -= extra;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    const total = Math.round(gross), dealerProfit = round(taxable - dealerCostEx), dealerMargin = taxable > 0 ? Math.round((dealerProfit / taxable) * 100) : 0;

    const now = stamp(), number = await nextDealerQuoteNumber(), title = String(snapshot.details?.title || quote.title);
    const inserted = await env.DB.prepare(
      "INSERT INTO dealer_quotations(dealer_id,number,revision,customer_id,site_id,title,quote_type,category,quote_date,valid_until,status,snapshot,total,dealer_cost_ex_gst,dealer_gst,dealer_cost_with_gst,dealer_profit,dealer_margin,sales_id,created_by,created_at,updated_at)VALUES(?,?,0,?,?,?,?,?,?,?,'Draft',?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
    ).bind(
      u.id, number, relation.customer_id, relation.id, title, quote.quote_type, quote.category || null, quoteDate, validUntil,
      JSON.stringify(snapshot), total, round(dealerCostEx), round(dealerGst), round(dealerCostEx + dealerGst), dealerProfit, dealerMargin,
      u.id, u.id, now, now,
    ).first<{ id: number }>();
    if (!inserted) throw new Error("The copy was not created");
    const newId = inserted.id, statements: any[] = [];
    (snapshot.floors || []).forEach((f: R, fi: number) => {
      const floorId = crypto.randomUUID();
      statements.push(env.DB.prepare("INSERT INTO dealer_quotation_floors(id,quotation_id,name,sort_order)VALUES(?,?,?,?)").bind(floorId, newId, f.name || `Floor ${fi + 1}`, fi));
      (f.rooms || []).forEach((r: R, ri: number) => {
        const roomId = crypto.randomUUID();
        statements.push(env.DB.prepare("INSERT INTO dealer_quotation_rooms(id,floor_id,name,sort_order)VALUES(?,?,?,?)").bind(roomId, floorId, r.name || `Room ${ri + 1}`, ri));
        (r.items || []).forEach((item: R, ii: number) => {
          statements.push(env.DB.prepare("INSERT INTO dealer_quotation_items(id,quotation_id,room_id,product_id,variant_id,snapshot,quantity,unit_price,discount,tax_rate,tax_mode,installation,note,sort_order)VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(
            crypto.randomUUID(), newId, roomId, item.productId || null, item.variantId || null, JSON.stringify(item), Number(item.qty || 1), Number(item.price || 0),
            Number(item.discount || 0), Number(item.gst ?? 18), item.taxMode || "GST", Number(item.installation || 0), item.note || null, ii,
          ));
        });
      });
    });
    statements.push(env.DB.prepare("INSERT INTO dealer_quotation_revisions(id,quotation_id,revision,snapshot,created_by,created_at)VALUES(?,?,0,?,?,?)").bind(crypto.randomUUID(), newId, JSON.stringify(snapshot), u.id, now));
    await env.DB.batch(statements);

    await audit(u.id, "quote_copied_from_share", newId);
    await activity(u.id, newId, "Copied", `Copied from Techomie quotation ${quote.number}`);
    return Response.json({ ok: true, id: newId, number }, { status: 201 });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to copy the quotation" }, { status: 500 });
  }
}
