import { env } from "cloudflare:workers";
import { requireUser } from "../../../lib/auth";
import {
  calculateDealerDiscount,
  calculateDealerPrice,
  getDealerDiscountConfig,
  sanitizeTextForCustomerAndDealer,
  isDealerCatalogItem,
  dealerImagePath,
  dealerSku,
  undoDealerSku,
} from "../../../lib/dealer-pricing";
import { additionalDiscountAmount, additionalDiscountRatio } from "../../../lib/quote-discount";
import { dealershipOf, ensureDealerCompany } from "../../../lib/dealer-company";

type R = Record<string, any>;
type QuoteItem = { id?: string; productId?: number; variantId?: number; name: string; qty: number; price: number; discount?: number; gst?: number; installation?: number; note?: string; purchaseCost?: number; image?: string; [key: string]: any };
type Room = { id?: string; name: string; note?: string; items: QuoteItem[] };
type Floor = { id?: string; name: string; rooms: Room[] };
const stamp = () => new Date().toISOString();
const privateKeys = new Set(["purchaseCost", "purchase_cost", "buyingPrice", "supplierPrice", "supplier", "margin", "profit", "minimumPrice"]);
const redact = (v: any): any => Array.isArray(v) ? v.map(redact) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !privateKeys.has(k)).map(([k, x]) => [k, redact(x)])) : v;
const audit = (userId: string, action: string, id: number) => env.DB.prepare("INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,?,?,?,?)").bind(userId, action, "quotation", String(id), stamp()).run();
const activity = (userId: string, id: number, type: string, content: string) => env.DB.prepare("INSERT INTO activities(entity_type,entity_id,type,content,created_by,created_at)VALUES('quotation',?,?,?,?,?)").bind(String(id), type, content, userId, stamp()).run();
const parse = (v: any, fallback: any = {}) => { try { return typeof v === "string" ? JSON.parse(v) : v ?? fallback; } catch { return fallback; } };
const statuses = ["Draft", "Ready for Review", "Sent", "Viewed", "Negotiation", "Accepted", "Rejected", "Expired", "Revised", "Converted to Project"];

// Next quotation number, using the same prefix and start number as a new quotation.
async function nextQuoteNumber(table: "quotations" | "dealer_quotations") {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='numbering'").first<{ value: string }>(),
    numbering = parse(row?.value, {}),
    prefix = String(numbering?.quotePrefix || "QT"),
    start = Number(numbering?.quoteStart || 1145);
  const next = await env.DB.prepare(`SELECT COALESCE(MAX(CAST(substr(number,length(?)+2) AS INTEGER)),? - 1)+1 n FROM ${table} WHERE number LIKE ?`).bind(prefix, start, `${prefix}-%`).first<{ n: number }>();
  return `${prefix}-${next?.n || start}`;
}

// The content to copy into a cloned quotation: the current version, or an
// earlier revision when one is asked for. Dates restart from today.
async function cloneSnapshot(quote: R, revisionTable: string, revision: unknown) {
  let source = quote.snapshot;
  if (revision !== undefined && revision !== null && revision !== "") {
    const rev = await env.DB.prepare(`SELECT snapshot FROM ${revisionTable} WHERE quotation_id=? AND revision=?`).bind(Number(quote.id), Number(revision)).first<R>();
    if (!rev) throw Response.json({ error: "Revision not found" }, { status: 404 });
    source = rev.snapshot;
  }
  const snapshot = parse(source, {}), fromRevision = source !== quote.snapshot;
  // An earlier revision has its own total; the workspace recalculates it exactly on the next save.
  const lines: R[] = [...(snapshot.floors || []).flatMap((f: R) => (f.rooms || []).flatMap((r: R) => r.items || [])), ...(snapshot.projectItems || [])];
  const lineTaxable = (x: R) => (Number(x.price || 0) - (Number(x.price || 0) * Number(x.discount || 0)) / 100) * (Number(x.qty) || 1);
  const counted = lines.filter((x) => !x.optional);
  const keep = 1 - additionalDiscountRatio(snapshot, counted.reduce((sum, x) => sum + lineTaxable(x), 0));
  const total = fromRevision
    ? Math.round(counted.reduce((sum, x) => {
        const taxable = lineTaxable(x) * keep;
        return sum + taxable * (1 + (x.taxMode === "Non-GST" ? 0 : Number(x.gst ?? 18)) / 100);
      }, 0) * 100) / 100
    : Number(quote.total || 0);
  const quoteDate = stamp().slice(0, 10), validUntil = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  snapshot.details = { ...(snapshot.details || {}), quoteDate, validUntil };
  return { snapshot, quoteDate, validUntil, total };
}

export async function GET(req: Request) {
  try {
    const u = await requireUser(["admin", "crm", "sales", "dealer"]), x = new URL(req.url), id = x.searchParams.get("id"), revision = x.searchParams.get("revision");

    // Single quotation fetch
    if (id) {
      if (u.role === "dealer") {
        const quote = await env.DB.prepare(
          "SELECT q.*,c.name customer_name,c.phone,c.billing_address,c.gstin,c.lead_source,s.name site_name,s.address site_address,s.city,s.state,s.contact_name,s.contact_phone,u.name sales_name,cu.name created_name FROM dealer_quotations q LEFT JOIN dealer_customers c ON c.id=q.customer_id LEFT JOIN dealer_customer_sites s ON s.id=q.site_id LEFT JOIN users u ON u.id=q.sales_id LEFT JOIN users cu ON cu.id=q.created_by WHERE q.id=? AND (q.dealer_id=? OR q.created_by=? OR q.sales_id=?)"
        ).bind(Number(id), u.id, u.id, u.id).first<R>();
        if (!quote) return Response.json({ error: "Quotation not found" }, { status: 404 });

        let snapshot = parse(quote.snapshot);
        if (revision !== null) {
          const rev = await env.DB.prepare("SELECT * FROM dealer_quotation_revisions WHERE quotation_id=? AND revision=?").bind(Number(id), Number(revision)).first<R>();
          if (!rev) return Response.json({ error: "Revision not found" }, { status: 404 });
          snapshot = parse(rev.snapshot); quote.revision = rev.revision; quote.pdf_key = rev.pdf_key; quote.historical = true;
        }
        const revisions = (await env.DB.prepare("SELECT id,revision,pdf_key,created_by,created_at FROM dealer_quotation_revisions WHERE quotation_id=? ORDER BY revision DESC").bind(Number(id)).all()).results;
        return Response.json({ quotation: { ...quote, snapshot: redact(snapshot) }, revisions, statuses });
      }

      // Non-dealer (Admin, CRM, Sales): Check primary quotations first
      let quote = await env.DB.prepare(
        "SELECT q.*,c.name customer_name,c.phone,c.billing_address,c.gstin,c.lead_source,s.name site_name,s.address site_address,s.city,s.state,s.contact_name,s.contact_phone,u.name sales_name,cu.name created_name FROM quotations q LEFT JOIN customers c ON c.id=q.customer_id LEFT JOIN customer_sites s ON s.id=q.site_id LEFT JOIN users u ON u.id=q.sales_id LEFT JOIN users cu ON cu.id=q.created_by WHERE q.id=?"
      ).bind(Number(id)).first<R>();

      let isFromDealerTable = false;
      if (!quote && u.role === "admin") {
        // Admin viewing a dealer quotation
        quote = await env.DB.prepare(
          "SELECT q.*,c.name customer_name,c.phone,c.billing_address,c.gstin,c.lead_source,s.name site_name,s.address site_address,s.city,s.state,s.contact_name,s.contact_phone,u.name sales_name,cu.name created_name FROM dealer_quotations q LEFT JOIN dealer_customers c ON c.id=q.customer_id LEFT JOIN dealer_customer_sites s ON s.id=q.site_id LEFT JOIN users u ON u.id=q.sales_id LEFT JOIN users cu ON cu.id=q.created_by WHERE q.id=?"
        ).bind(Number(id)).first<R>();
        if (quote) isFromDealerTable = true;
      }

      if (!quote) return Response.json({ error: "Quotation not found" }, { status: 404 });

      let snapshot = parse(quote.snapshot);
      const revisionTable = isFromDealerTable ? "dealer_quotation_revisions" : "quotation_revisions";
      if (revision !== null) {
        const rev = await env.DB.prepare(`SELECT * FROM ${revisionTable} WHERE quotation_id=? AND revision=?`).bind(Number(id), Number(revision)).first<R>();
        if (!rev) return Response.json({ error: "Revision not found" }, { status: 404 });
        snapshot = parse(rev.snapshot); quote.revision = rev.revision; quote.pdf_key = rev.pdf_key; quote.historical = true;
      }
      const revisions = (await env.DB.prepare(`SELECT id,revision,pdf_key,created_by,created_at FROM ${revisionTable} WHERE quotation_id=? ORDER BY revision DESC`).bind(Number(id)).all()).results;
      return Response.json({ quotation: { ...quote, snapshot: u.role === "admin" ? snapshot : redact(snapshot) }, revisions, statuses });
    }

    // Quotations listing
    if (u.role === "dealer") {
      const where = ["q.archived=0", "(q.dealer_id=? OR q.created_by=? OR q.sales_id=?)"], args: any[] = [u.id, u.id, u.id];
      for (const [key, col] of [["status", "q.status"], ["customer", "q.customer_id"], ["type", "q.quote_type"], ["city", "s.city"]]) {
        const value = x.searchParams.get(key);
        if (value) { where.push(`${col}=?`); args.push(value); }
      }
      const q = x.searchParams.get("q");
      if (q) {
        where.push("(q.number LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR s.name LIKE ? OR q.title LIKE ?)");
        for (let i = 0; i < 5; i++) args.push(`%${q}%`);
      }
      const from = x.searchParams.get("from"), to = x.searchParams.get("to"), expiry = x.searchParams.get("expiry"), min = x.searchParams.get("min"), max = x.searchParams.get("max");
      if (from) { where.push("q.quote_date>=?"); args.push(from); }
      if (to) { where.push("q.quote_date<=?"); args.push(to); }
      if (expiry === "soon") where.push("q.valid_until BETWEEN date('now') AND date('now','+7 day')");
      if (expiry === "expired") where.push("q.valid_until<date('now')");
      if (min) { where.push("q.total>=?"); args.push(Number(min)); }
      if (max) { where.push("q.total<=?"); args.push(Number(max)); }

      const page = Math.max(1, Number(x.searchParams.get("page") || 1)), limit = [25, 50, 100].includes(Number(x.searchParams.get("limit"))) ? Number(x.searchParams.get("limit")) : 25;
      const base = `FROM dealer_quotations q LEFT JOIN dealer_customers c ON c.id=q.customer_id LEFT JOIN dealer_customer_sites s ON s.id=q.site_id LEFT JOIN users u ON u.id=q.sales_id LEFT JOIN users cu ON cu.id=q.created_by WHERE ${where.join(" AND ")}`;
      const count = await env.DB.prepare(`SELECT COUNT(*) n ${base}`).bind(...args).first<{ n: number }>();
      const rows = (await env.DB.prepare(`SELECT q.*,c.name customer_name,c.phone,s.name site_name,s.city,u.name sales_name,cu.name created_name ${base} ORDER BY q.updated_at DESC,q.created_at DESC LIMIT ? OFFSET ?`).bind(...args, limit, (page - 1) * limit).all<R>()).results;

      const perms = typeof u.permissions === "string" ? parse(u.permissions) : (u.permissions || {});
      const dealerTier = perms?.dealerTier || "sub_dealer";
      for (const row of rows) {
        if (row.snapshot) {
          try {
            const snap = parse(row.snapshot);
            const items = (snap?.floors || [])
              .flatMap((f: any) => (f?.rooms || []).flatMap((r: any) => r?.items || []))
              .concat(snap?.projectItems || []);
            let grossValue = 0;
            for (const it of items) {
              if (it.optional && it.excluded) continue;
              grossValue += Number(it.price || 0) * Number(it.qty || 1);
            }
            let dealerCostEx = 0;
            let dealerGst = 0;
            for (const it of items) {
              if (it.optional && it.excluded) continue;
              const qty = Number(it.qty || 1);
              const basePrice = Number(it.price || 0);
              const disc = calculateDealerDiscount(it, dealerTier, grossValue);
              const dealerUnitPrice = calculateDealerPrice(basePrice, disc);
              const gstRate = Number(it.gst || it.tax_rate || 18);
              const lineCostEx = dealerUnitPrice * qty;
              const lineGst = (lineCostEx * gstRate) / 100;
              dealerCostEx += lineCostEx;
              dealerGst += lineGst;
            }
            let customerTaxable = 0;
            for (const it of items) {
              if (it.optional && it.excluded) continue;
              const qty = Number(it.qty || 1);
              const basePrice = Number(it.price || 0) * qty;
              const disc = (basePrice * Number(it.discount || 0)) / 100;
              customerTaxable += (basePrice - disc);
            }
            customerTaxable -= additionalDiscountAmount(snap, customerTaxable);
            const dealerCostWithGst = Math.round((dealerCostEx + dealerGst) * 100) / 100;
            const dealerProfit = Math.round((customerTaxable - dealerCostEx) * 100) / 100;
            const dealerMargin = customerTaxable > 0 ? Math.round((dealerProfit / customerTaxable) * 100) : 0;

            row.dealer_cost_ex_gst = Math.round(dealerCostEx * 100) / 100;
            row.dealer_gst = Math.round(dealerGst * 100) / 100;
            row.dealer_cost_with_gst = dealerCostWithGst;
            row.dealer_profit = dealerProfit;
            row.dealer_margin = dealerMargin;
          } catch {
            row.dealer_cost_with_gst = 0;
            row.dealer_profit = 0;
            row.dealer_margin = 0;
          }
        }
        delete row.snapshot;
        delete row.cost;
        delete row.profit;
        delete row.margin;
      }

      const customers = (await env.DB.prepare(
        "SELECT id,customer_code,name,display_name,phone FROM dealer_customers WHERE archived=0 AND (dealer_id=? OR assigned_to=?) ORDER BY name"
      ).bind(u.id, u.id).all()).results;
      const sites = (await env.DB.prepare(
        "SELECT s.id,s.customer_id,s.name,s.address,s.city,s.state,s.contact_name,s.contact_phone FROM dealer_customer_sites s WHERE s.archived=0 AND s.dealer_id=? ORDER BY s.name"
      ).bind(u.id).all()).results;
      const users = [{ id: u.id, name: u.name, role: u.role }];

      return Response.json({ quotations: rows, pagination: { page, limit, total: count?.n || 0, pages: Math.ceil((count?.n || 0) / limit) }, filters: { customers, sites, users }, statuses });
    }

    // Non-dealer: Techomie internal quotations
    const where = ["q.archived=0"], args: any[] = [];
    for (const [key, col] of [["status", "q.status"], ["customer", "q.customer_id"], ["employee", "q.sales_id"], ["type", "q.quote_type"], ["city", "s.city"]]) {
      const value = x.searchParams.get(key);
      if (value) { where.push(`${col}=?`); args.push(value); }
    }
    const q = x.searchParams.get("q");
    if (q) {
      where.push("(q.number LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR s.name LIKE ? OR q.title LIKE ? OR u.name LIKE ?)");
      for (let i = 0; i < 6; i++) args.push(`%${q}%`);
    }
    const from = x.searchParams.get("from"), to = x.searchParams.get("to"), expiry = x.searchParams.get("expiry"), min = x.searchParams.get("min"), max = x.searchParams.get("max");
    if (from) { where.push("q.quote_date>=?"); args.push(from); }
    if (to) { where.push("q.quote_date<=?"); args.push(to); }
    if (expiry === "soon") where.push("q.valid_until BETWEEN date('now') AND date('now','+7 day')");
    if (expiry === "expired") where.push("q.valid_until<date('now')");
    if (min) { where.push("q.total>=?"); args.push(Number(min)); }
    if (max) { where.push("q.total<=?"); args.push(Number(max)); }

    const page = Math.max(1, Number(x.searchParams.get("page") || 1)), limit = [25, 50, 100].includes(Number(x.searchParams.get("limit"))) ? Number(x.searchParams.get("limit")) : 25;
    const base = `FROM quotations q LEFT JOIN customers c ON c.id=q.customer_id LEFT JOIN customer_sites s ON s.id=q.site_id LEFT JOIN users u ON u.id=q.sales_id LEFT JOIN users cu ON cu.id=q.created_by WHERE ${where.join(" AND ")}`;
    const count = await env.DB.prepare(`SELECT COUNT(*) n ${base}`).bind(...args).first<{ n: number }>();
    const rows = (await env.DB.prepare(`SELECT q.*,c.name customer_name,c.phone,s.name site_name,s.city,u.name sales_name,cu.name created_name ${base} ORDER BY q.updated_at DESC,q.created_at DESC LIMIT ? OFFSET ?`).bind(...args, limit, (page - 1) * limit).all<R>()).results;

    if (u.role === "admin") {
      for (const row of rows) {
        if (row.snapshot) {
          try {
            const snap = parse(row.snapshot);
            const items = (snap?.floors || [])
              .flatMap((f: any) => (f?.rooms || []).flatMap((r: any) => r?.items || []))
              .concat(snap?.projectItems || []);
            let cost = 0, taxable = 0;
            for (const it of items) {
              if (it.optional && it.excluded) continue;
              const qty = Number(it.qty || 1);
              const basePrice = Number(it.price || 0) * qty;
              const disc = (basePrice * Number(it.discount || 0)) / 100;
              taxable += (basePrice - disc);
              const c = it.purchaseCost ?? it.purchase_cost ?? it.buyingPrice ?? it.cost ?? 0;
              cost += Number(c) * qty;
            }
            taxable -= additionalDiscountAmount(snap, taxable);
            row.cost = Math.round(cost * 100) / 100;
            row.profit = Math.round((taxable - cost) * 100) / 100;
            row.margin = taxable > 0 ? Math.round((row.profit / taxable) * 100) : 0;
          } catch {
            row.cost = 0;
            row.profit = 0;
            row.margin = 0;
          }
        }
      }
    } else {
      for (const row of rows) {
        delete row.snapshot;
        delete row.cost;
        delete row.profit;
        delete row.margin;
      }
    }

    const customers = (await env.DB.prepare(
      "SELECT id,customer_code,name,display_name,primary_contact,phone,whatsapp,email,city,gstin FROM customers WHERE archived=0 ORDER BY name"
    ).all()).results;
    const sites = (await env.DB.prepare(
      "SELECT id,customer_id,name,address,city,state,contact_name,contact_phone FROM customer_sites WHERE archived=0 ORDER BY name"
    ).all()).results;
    const users = (await env.DB.prepare(
      "SELECT id,name,role FROM users WHERE active=1 AND role IN('admin','crm','sales') ORDER BY name"
    ).all()).results;

    return Response.json({ quotations: rows, pagination: { page, limit, total: count?.n || 0, pages: Math.ceil((count?.n || 0) / limit) }, filters: { customers, sites, users }, statuses });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to load quotations" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const u = await requireUser(["admin", "crm", "sales", "dealer"]), p = await req.json() as R, floors = ((p.floors?.length ? p.floors : [{ name: "Ground Floor", rooms: [{ name: "Living Room", items: [] }] }])) as Floor[];
    if (!p.customerId || !p.siteId || !p.title || !p.quoteType) return Response.json({ error: "Customer, site, project title and quote type are required" }, { status: 400 });

    const isDealer = u.role === "dealer";

    // Validate customer and site ownership based on role
    let site: R | null = null;
    if (isDealer) {
      const ownsCustomer = await env.DB.prepare(
        "SELECT id FROM dealer_customers WHERE id=? AND archived=0 AND (dealer_id=? OR assigned_to=?)"
      ).bind(p.customerId, u.id, u.id).first();
      if (!ownsCustomer) {
        return Response.json({ error: "Customer not found in your dealer accounts" }, { status: 403 });
      }
      site = await env.DB.prepare(
        "SELECT * FROM dealer_customer_sites WHERE id=? AND customer_id=? AND dealer_id=? AND archived=0"
      ).bind(p.siteId, p.customerId, u.id).first<R>();
      if (!site) {
        site = await env.DB.prepare(
          "SELECT * FROM dealer_customer_sites WHERE id=? AND dealer_id=? AND archived=0"
        ).bind(p.siteId, u.id).first<R>();
      }
    } else {
      const cust = await env.DB.prepare("SELECT id FROM customers WHERE id=? AND archived=0").bind(p.customerId).first();
      if (!cust) {
        return Response.json({ error: "Customer not found" }, { status: 403 });
      }
      site = await env.DB.prepare("SELECT * FROM customer_sites WHERE id=? AND customer_id=? AND archived=0").bind(p.siteId, p.customerId).first<R>();
      if (!site) {
        site = await env.DB.prepare("SELECT * FROM customer_sites WHERE id=? AND archived=0").bind(p.siteId).first<R>();
      }
    }

    if (!site) return Response.json({ error: "Select the correct customer site" }, { status: 409 });

    let dealerTier = "sub_dealer";
    let customDiscounts: any = null;
    let discountConfig: any = null;
    if (isDealer) {
      discountConfig = await getDealerDiscountConfig();
      const perms = parse(u.permissions, {});
      dealerTier = perms.dealerTier || "sub_dealer";
      customDiscounts = perms.customDiscounts || null;
    }

    const items = floors.flatMap(f => f.rooms.flatMap(r => r.items));
    let totalGrossValue = 0;
    const variantMap = new Map<number | string, any>();

    for (const item of items) {
      const v = item.variantId
        ? await env.DB.prepare("SELECT v.*,p.name product_name,p.brand,p.category,p.subcategory,p.series,p.active product_active FROM variants v JOIN products p ON p.id=v.product_id WHERE v.id=? AND v.active=1 AND p.active=1").bind(item.variantId).first<R>()
        : await env.DB.prepare("SELECT v.*,p.name product_name,p.brand,p.category,p.subcategory,p.series,p.active product_active FROM variants v JOIN products p ON p.id=v.product_id WHERE v.sku=? AND v.active=1 AND p.active=1").bind(isDealer ? undoDealerSku(item.sku) : item.sku).first<R>();
      if (!v && !item.custom) return Response.json({ error: `${item.name} is inactive or unavailable` }, { status: 409 });
      if (v && isDealer && !isDealerCatalogItem(v)) return Response.json({ error: `${item.name} is not in the dealer catalogue` }, { status: 409 });
      if (v) {
        variantMap.set(item.variantId || item.sku, v);
        totalGrossValue += Number(v.selling_price || 0) * (Number(item.qty) || 1);
      } else {
        totalGrossValue += Number(item.price || 0) * (Number(item.qty) || 1);
      }
    }

    let calculatedGrandTotal = 0;
    for (const item of items) {
      const v = variantMap.get(item.variantId || item.sku);
      if (v) {
        item.variantId = Number(v.id);
        item.productId = Number(v.product_id);
        item.purchaseCost = Number(v.purchase_cost || 0);
        item.image = item.image || v.image_key;
        item.sku = item.sku || v.sku;

        if (isDealer) {
          item.price = Number(v.selling_price);
          item.discount = Number(item.discount || 0);
          item.brand = "NOVIQ";
          item.image = dealerImagePath(item.image);
          item.sku = dealerSku(item.sku);
          item.name = sanitizeTextForCustomerAndDealer(String(item.name || v.name));
          item.description = sanitizeTextForCustomerAndDealer(String(item.description || v.product_name));
          delete item.purchaseCost;
          delete item.minimumPrice;
        } else {
          const minimum = Number(v.minimum_price || 0);
          const lineRate = Number(item.price || 0) * (1 - Number(item.discount || 0) / 100);
          if (u.role !== "admin" && minimum && lineRate < minimum) {
            return Response.json({ error: `${item.name} exceeds the allowed discount` }, { status: 403 });
          }
        }
      }
      const qty = Number(item.qty) || 1;
      const rate = Number(item.price || 0);
      const disc = (rate * Number(item.discount || 0)) / 100;
      const taxable = (rate - disc) * qty;
      const gstRate = item.taxMode === "Non-GST" ? 0 : Number(item.gst || 18);
      const tax = (taxable * gstRate) / 100;
      calculatedGrandTotal += (taxable + tax);
    }

    const now = stamp(), settingRows = (await env.DB.prepare("SELECT key,value FROM settings WHERE key IN('numbering','paymentTerms','warranty','terms','tax','company','branding','banks')").all<R>()).results, configured = Object.fromEntries(settingRows.map((r: any) => [r.key, parse(r.value)])), prefix = String(configured.numbering?.quotePrefix || "QT"), start = Number(configured.numbering?.quoteStart || 1145);

    const targetTable = isDealer ? "dealer_quotations" : "quotations";
    const next = await env.DB.prepare(`SELECT COALESCE(MAX(CAST(substr(number,length(?)+2) AS INTEGER)),? - 1)+1 n FROM ${targetTable} WHERE number LIKE ?`).bind(prefix, start, `${prefix}-%`).first<{ n: number }>();
    const number = `${prefix}-${next?.n || start}`;

    const validity = Number(configured.numbering?.quoteValidity || 30), quoteDate = String(p.quoteDate || now.slice(0, 10)), validUntil = String(p.validUntil || new Date(Date.now() + validity * 86400000).toISOString().slice(0, 10));
    const defaultPlan = configured.paymentTerms?.templates?.find((x: R) => x.id === configured.paymentTerms?.default)?.milestones, defaultWarranty = configured.warranty?.templates?.find((x: R) => x.active), defaultTerms = configured.terms?.templates?.find((x: R) => x.appliesTo === p.quoteType) || configured.terms?.templates?.find((x: R) => x.id === "standard");

    const snapshot = { details: p.details || {}, floors, paymentPlan: p.paymentPlan || defaultPlan || [{ name: "Advance", percent: 20 }, { name: "Procurement", percent: 60 }, { name: "Handover", percent: 20 }], warranty: p.warranty || defaultWarranty?.wording || "Standard product warranty", terms: p.terms || defaultTerms?.content || "Prices are valid until the validity date. Site readiness is the customer's responsibility.", company: isDealer ? ensureDealerCompany(p.company, dealershipOf(u), u) : (p.company && Object.keys(p.company).length > 0) ? p.company : (configured.company || {}), branding: configured.branding || {}, banks: isDealer ? {} : configured.banks || {}, customerNotes: p.customerNotes || "", internalNotes: p.internalNotes || "", quoteDiscount: Number(p.quoteDiscount || 0), pricingMode: p.pricingMode || configured.tax?.pricingMode || "exclusive", placeOfSupply: p.placeOfSupply || site.state || configured.tax?.placeOfSupply || "Tamil Nadu" };

    const finalTotal = isDealer ? Math.round(calculatedGrandTotal) : Number(p.total || calculatedGrandTotal || 0);

    let insertedId: number;

    if (isDealer) {
      // Calculate dealer margin & profit without GST
      let dealerCostEx = 0;
      let dealerGst = 0;
      let customerTaxable = 0;
      for (const item of items) {
        const qty = Number(item.qty) || 1;
        const rate = Number(item.price || 0);
        const disc = (rate * Number(item.discount || 0)) / 100;
        customerTaxable += (rate - disc) * qty;

        const v = variantMap.get(item.variantId || item.sku);
        const basePrice = v ? Number(v.selling_price) : rate;
        const dealerDisc = calculateDealerDiscount(v || item, dealerTier, totalGrossValue, customDiscounts, discountConfig);
        const dUnitPrice = calculateDealerPrice(basePrice, dealerDisc);
        const gstRate = Number(item.gst || 18);
        const lineCost = dUnitPrice * qty;
        dealerCostEx += lineCost;
        dealerGst += (lineCost * gstRate) / 100;
      }
      const dealerCostWithGst = Math.round((dealerCostEx + dealerGst) * 100) / 100;
      const dealerProfit = Math.round((customerTaxable - dealerCostEx) * 100) / 100;
      const dealerMargin = customerTaxable > 0 ? Math.round((dealerProfit / customerTaxable) * 100) : 0;

      const inserted = await env.DB.prepare(
        "INSERT INTO dealer_quotations(dealer_id,number,revision,customer_id,site_id,title,quote_type,category,quote_date,valid_until,status,snapshot,total,dealer_cost_ex_gst,dealer_gst,dealer_cost_with_gst,dealer_profit,dealer_margin,sales_id,created_by,created_at,updated_at)VALUES(?,?,0,?,?,?,?,?,?,?,'Draft',?,?,?,?,?,?,?,?,?,?,?) RETURNING id"
      ).bind(
        u.id, number, p.customerId, p.siteId, p.title, p.quoteType, p.category || null,
        quoteDate, validUntil, JSON.stringify(snapshot), finalTotal,
        Math.round(dealerCostEx * 100) / 100, Math.round(dealerGst * 100) / 100, dealerCostWithGst,
        dealerProfit, dealerMargin, u.id, u.id, now, now
      ).first<{ id: number }>();
      if (!inserted) throw new Error("Quotation was not created in dealer database");
      insertedId = inserted.id;

      const statements: any[] = [];
      for (let fi = 0; fi < floors.length; fi++) {
        const f = floors[fi], floorId = f.id || crypto.randomUUID();
        statements.push(env.DB.prepare("INSERT INTO dealer_quotation_floors(id,quotation_id,name,sort_order)VALUES(?,?,?,?)").bind(floorId, insertedId, f.name, fi));
        for (let ri = 0; ri < f.rooms.length; ri++) {
          const r = f.rooms[ri], roomId = r.id || crypto.randomUUID();
          statements.push(env.DB.prepare("INSERT INTO dealer_quotation_rooms(id,floor_id,name,sort_order)VALUES(?,?,?,?)").bind(roomId, floorId, r.name, ri));
          for (let ii = 0; ii < r.items.length; ii++) {
            const item = r.items[ii];
            statements.push(env.DB.prepare("INSERT INTO dealer_quotation_items(id,quotation_id,room_id,product_id,variant_id,snapshot,quantity,unit_price,discount,tax_rate,tax_mode,installation,note,sort_order)VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(item.id || crypto.randomUUID(), insertedId, roomId, item.productId || null, item.variantId || null, JSON.stringify(item), item.qty, item.price, item.discount || 0, item.gst || 18, item.taxMode || "GST", item.installation || 0, item.note || null, ii));
          }
        }
      }
      statements.push(env.DB.prepare("INSERT INTO dealer_quotation_revisions(id,quotation_id,revision,snapshot,created_by,created_at)VALUES(?,?,0,?,?,?)").bind(crypto.randomUUID(), insertedId, JSON.stringify(snapshot), u.id, now));
      await env.DB.batch(statements);
    } else {
      // Techomie internal quotations
      const targetSalesId = p.salesId || u.id;
      const inserted = await env.DB.prepare(
        "INSERT INTO quotations(number,revision,customer_id,site_id,title,quote_type,category,quote_date,valid_until,status,snapshot,total,sales_id,created_by,created_at,updated_at)VALUES(?,0,?,?,?,?,?,?,?,'Draft',?,?,?,?,?,?) RETURNING id"
      ).bind(number, p.customerId, p.siteId, p.title, p.quoteType, p.category || null, quoteDate, validUntil, JSON.stringify(snapshot), finalTotal, targetSalesId, u.id, now, now).first<{ id: number }>();
      if (!inserted) throw new Error("Quotation was not created");
      insertedId = inserted.id;

      const statements: any[] = [];
      for (let fi = 0; fi < floors.length; fi++) {
        const f = floors[fi], floorId = f.id || crypto.randomUUID();
        statements.push(env.DB.prepare("INSERT INTO quotation_floors(id,quotation_id,name,sort_order)VALUES(?,?,?,?)").bind(floorId, insertedId, f.name, fi));
        for (let ri = 0; ri < f.rooms.length; ri++) {
          const r = f.rooms[ri], roomId = r.id || crypto.randomUUID();
          statements.push(env.DB.prepare("INSERT INTO quotation_rooms(id,floor_id,name,sort_order)VALUES(?,?,?,?)").bind(roomId, floorId, r.name, ri));
          for (let ii = 0; ii < r.items.length; ii++) {
            const item = r.items[ii];
            statements.push(env.DB.prepare("INSERT INTO quotation_items(id,quotation_id,room_id,product_id,variant_id,snapshot,quantity,unit_price,discount,tax_rate,tax_mode,installation,note,sort_order)VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(item.id || crypto.randomUUID(), insertedId, roomId, item.productId || null, item.variantId, JSON.stringify(item), item.qty, item.price, item.discount || 0, item.gst || 18, item.taxMode || "GST", item.installation || 0, item.note || null, ii));
          }
        }
      }
      statements.push(env.DB.prepare("INSERT INTO quotation_revisions(id,quotation_id,revision,snapshot,created_by,created_at)VALUES(?,?,0,?,?,?)").bind(crypto.randomUUID(), insertedId, JSON.stringify(snapshot), u.id, now));
      await env.DB.batch(statements);
    }

    await audit(u.id, "quote_created", insertedId);
    await activity(u.id, insertedId, "Quotation Created", `${number} created as draft`);
    return Response.json({ quotation: { id: insertedId, number, revision: 0, status: "Draft" } }, { status: 201 });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to create quotation" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requireUser(["admin", "crm", "sales", "dealer"]), p = await req.json() as R, id = Number(p.id), action = String(p.action || "update");

    if (u.role === "dealer") {
      const quote = await env.DB.prepare(
        "SELECT * FROM dealer_quotations WHERE id=? AND (dealer_id=? OR created_by=? OR sales_id=?) AND archived=0"
      ).bind(id, u.id, u.id, u.id).first<R>();
      if (!quote) return Response.json({ error: "Quotation not found" }, { status: 404 });

      if (action === "archive") {
        if (String(quote.status) !== "Draft") return Response.json({ error: "Only draft quotations can be archived" }, { status: 409 });
        await env.DB.prepare("UPDATE dealer_quotations SET archived=1,updated_at=? WHERE id=?").bind(stamp(), id).run();
        await audit(u.id, "quote_archived", id);
        return Response.json({ ok: true });
      }

      if (action === "duplicate") {
        const now = stamp(), number = await nextQuoteNumber("dealer_quotations"), { snapshot, quoteDate, validUntil, total } = await cloneSnapshot(quote, "dealer_quotation_revisions", p.revision), title = String(p.title || `${snapshot.details?.title || quote.title} (Copy)`);
      if (snapshot.details?.title) snapshot.details.title = title;
        const row = await env.DB.prepare(
          "INSERT INTO dealer_quotations(dealer_id,number,revision,customer_id,site_id,title,quote_type,category,quote_date,valid_until,status,snapshot,total,dealer_cost_ex_gst,dealer_gst,dealer_cost_with_gst,dealer_profit,dealer_margin,sales_id,created_by,created_at,updated_at)VALUES(?,?,0,?,?,?,?,?,?,?,'Draft',?,?,?,?,?,?,?,?,?,?,?) RETURNING id"
        ).bind(
          u.id, number, quote.customer_id, quote.site_id, title, quote.quote_type, quote.category, quoteDate, validUntil,
          JSON.stringify(snapshot), total, quote.dealer_cost_ex_gst || 0, quote.dealer_gst || 0, quote.dealer_cost_with_gst || 0,
          quote.dealer_profit || 0, quote.dealer_margin || 0, u.id, u.id, now, now
        ).first<{ id: number }>();
        await env.DB.prepare("INSERT INTO dealer_quotation_revisions(id,quotation_id,revision,snapshot,created_by,created_at)VALUES(?,?,0,?,?,?)").bind(crypto.randomUUID(), row!.id, JSON.stringify(snapshot), u.id, now).run();
        await audit(u.id, "quote_duplicated", row!.id);
        await activity(u.id, row!.id, "Cloned", `Cloned from ${quote.number}${p.revision != null && p.revision !== "" ? ` revision ${p.revision}` : ""}`);
        return Response.json({ ok: true, id: row!.id, number });
      }

      const transitions: Record<string, string> = { review: "Ready for Review", send: "Sent", viewed: "Viewed", negotiate: "Negotiation", accept: "Accepted", reject: "Rejected" };
      if (transitions[action]) {
        const next = transitions[action], now = stamp();
        await env.DB.prepare("UPDATE dealer_quotations SET status=?,sent_amount=CASE WHEN ?='Sent' THEN total ELSE sent_amount END,accepted_amount=CASE WHEN ?='Accepted' THEN total ELSE accepted_amount END,last_followup=CASE WHEN ? IN('Sent','Negotiation') THEN ? ELSE last_followup END,updated_at=? WHERE id=?").bind(next, next, next, next, now, now, id).run();
        await audit(u.id, `quote_${action}`, id);
        await activity(u.id, id, `Quotation ${next}`, `${quote.number} marked ${next}`);
        return Response.json({ ok: true, status: next });
      }

      if (["Sent", "Viewed", "Negotiation", "Accepted"].includes(String(quote.status)) && action !== "revision") {
        return Response.json({ error: "Create a revision to change a sent or accepted quotation" }, { status: 409 });
      }

      const snapshot = p.snapshot || parse(quote.snapshot), revision = action === "revision" ? Number(quote.revision || 0) + 1 : Number(quote.revision || 0), status = action === "revision" ? "Revised" : String(p.status || quote.status), now = stamp();
      await env.DB.prepare("UPDATE dealer_quotations SET snapshot=?,total=?,status=?,revision=?,valid_until=COALESCE(?,valid_until),updated_at=? WHERE id=?").bind(JSON.stringify(snapshot), Number(p.total ?? quote.total), status, revision, p.validUntil || null, now, id).run();
      if (action === "revision") {
        await env.DB.prepare("INSERT INTO dealer_quotation_revisions(id,quotation_id,revision,snapshot,created_by,created_at)VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(), id, revision, JSON.stringify(snapshot), u.id, now).run();
      }
      await audit(u.id, action === "revision" ? "quote_revised" : "quote_updated", id);
      return Response.json({ ok: true, revision, status });
    }

    // Non-dealer: Techomie internal quotations
    const quote = await env.DB.prepare("SELECT * FROM quotations WHERE id=? AND archived=0").bind(id).first<R>();
    if (!quote) return Response.json({ error: "Quotation not found" }, { status: 404 });

    if (action === "archive") {
      if (String(quote.status) !== "Draft") return Response.json({ error: "Only draft quotations can be archived" }, { status: 409 });
      await env.DB.prepare("UPDATE quotations SET archived=1,updated_at=? WHERE id=?").bind(stamp(), id).run();
      await audit(u.id, "quote_archived", id);
      return Response.json({ ok: true });
    }

    if (action === "duplicate") {
      const now = stamp(), number = await nextQuoteNumber("quotations"), { snapshot, quoteDate, validUntil, total } = await cloneSnapshot(quote, "quotation_revisions", p.revision), title = String(p.title || `${snapshot.details?.title || quote.title} (Copy)`);
      if (snapshot.details?.title) snapshot.details.title = title;
      const dupSalesId = quote.sales_id || u.id;
      const row = await env.DB.prepare("INSERT INTO quotations(number,revision,customer_id,site_id,title,quote_type,category,quote_date,valid_until,status,snapshot,total,sales_id,created_by,created_at,updated_at)VALUES(?,0,?,?,?,?,?,?,?,'Draft',?,?,?,?,?,?) RETURNING id").bind(number, quote.customer_id, quote.site_id, title, quote.quote_type, quote.category, quoteDate, validUntil, JSON.stringify(snapshot), total, dupSalesId, u.id, now, now).first<{ id: number }>();
      await env.DB.prepare("INSERT INTO quotation_revisions(id,quotation_id,revision,snapshot,created_by,created_at)VALUES(?,?,0,?,?,?)").bind(crypto.randomUUID(), row!.id, JSON.stringify(snapshot), u.id, now).run();
      await audit(u.id, "quote_duplicated", row!.id);
      await activity(u.id, row!.id, "Cloned", `Cloned from ${quote.number}${p.revision != null && p.revision !== "" ? ` revision ${p.revision}` : ""}`);
      return Response.json({ ok: true, id: row!.id, number });
    }

    const transitions: Record<string, string> = { review: "Ready for Review", send: "Sent", viewed: "Viewed", negotiate: "Negotiation", accept: "Accepted", reject: "Rejected" };
    if (transitions[action]) {
      if (["accept", "reject"].includes(action) && u.role !== "admin") return Response.json({ error: "Admin approval is required" }, { status: 403 });
      const next = transitions[action], now = stamp();
      await env.DB.prepare("UPDATE quotations SET status=?,sent_amount=CASE WHEN ?='Sent' THEN total ELSE sent_amount END,accepted_amount=CASE WHEN ?='Accepted' THEN total ELSE accepted_amount END,last_followup=CASE WHEN ? IN('Sent','Negotiation') THEN ? ELSE last_followup END,updated_at=? WHERE id=?").bind(next, next, next, next, now, now, id).run();
      await audit(u.id, `quote_${action}`, id);
      await activity(u.id, id, `Quotation ${next}`, `${quote.number} marked ${next}`);
      return Response.json({ ok: true, status: next });
    }

    if (action === "convert-project") return Response.json({ ok: true, useProjectsApi: true, quotationId: id });
    if (["Sent", "Viewed", "Negotiation", "Accepted", "Converted to Project"].includes(String(quote.status)) && action !== "revision") {
      return Response.json({ error: "Create a revision to change a sent or accepted quotation" }, { status: 409 });
    }

    const snapshot = p.snapshot || parse(quote.snapshot), revision = action === "revision" ? Number(quote.revision || 0) + 1 : Number(quote.revision || 0), status = action === "revision" ? "Revised" : String(p.status || quote.status), now = stamp();
    await env.DB.prepare("UPDATE quotations SET snapshot=?,total=?,status=?,revision=?,valid_until=COALESCE(?,valid_until),updated_at=? WHERE id=?").bind(JSON.stringify(snapshot), Number(p.total ?? quote.total), status, revision, p.validUntil || null, now, id).run();
    if (action === "revision") {
      await env.DB.prepare("INSERT INTO quotation_revisions(id,quotation_id,revision,snapshot,created_by,created_at)VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(), id, revision, JSON.stringify(snapshot), u.id, now).run();
    }
    await audit(u.id, action === "revision" ? "quote_revised" : "quote_updated", id);
    return Response.json({ ok: true, revision, status });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to update quotation" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requireUser(["admin"]);
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (!id) return Response.json({ error: "Quotation ID is required" }, { status: 400 });

    // Check if in dealer_quotations
    const dealerQuote = await env.DB.prepare("SELECT id FROM dealer_quotations WHERE id=?").bind(id).first();
    if (dealerQuote) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM dealer_quotation_items WHERE quotation_id=?").bind(id),
        env.DB.prepare("DELETE FROM dealer_quotation_rooms WHERE floor_id IN (SELECT id FROM dealer_quotation_floors WHERE quotation_id=?)").bind(id),
        env.DB.prepare("DELETE FROM dealer_quotation_floors WHERE quotation_id=?").bind(id),
        env.DB.prepare("DELETE FROM dealer_quotation_milestones WHERE quotation_id=?").bind(id),
        env.DB.prepare("DELETE FROM dealer_quotation_revisions WHERE quotation_id=?").bind(id),
        env.DB.prepare("DELETE FROM dealer_quotation_files WHERE quotation_id=?").bind(id),
        env.DB.prepare("DELETE FROM dealer_quotations WHERE id=?").bind(id),
      ]);
      await audit(u.id, "dealer_quote_deleted", id);
      return Response.json({ ok: true });
    }

    // Techomie internal quotation
    await env.DB.batch([
      env.DB.prepare("DELETE FROM payments WHERE quotation_id=? AND (project_id IS NULL OR project_id = '')").bind(id),
      env.DB.prepare("UPDATE payments SET quotation_id=NULL WHERE quotation_id=?").bind(id),
      env.DB.prepare("UPDATE projects SET quotation_id=NULL WHERE quotation_id=?").bind(id),
      env.DB.prepare("UPDATE tax_invoices SET quotation_id=NULL WHERE quotation_id=?").bind(id),
      env.DB.prepare("UPDATE zoho_invoices SET quotation_id=NULL WHERE quotation_id=?").bind(id),
      env.DB.prepare("DELETE FROM quotation_items WHERE quotation_id=?").bind(id),
      env.DB.prepare("DELETE FROM quotation_rooms WHERE floor_id IN (SELECT id FROM quotation_floors WHERE quotation_id=?)").bind(id),
      env.DB.prepare("DELETE FROM quotation_floors WHERE quotation_id=?").bind(id),
      env.DB.prepare("DELETE FROM quotation_milestones WHERE quotation_id=?").bind(id),
      env.DB.prepare("DELETE FROM quotation_revisions WHERE quotation_id=?").bind(id),
      env.DB.prepare("DELETE FROM quotation_files WHERE quotation_id=?").bind(id),
      env.DB.prepare("DELETE FROM quotation_acceptances WHERE quotation_id=?").bind(id),
      env.DB.prepare("DELETE FROM quotations WHERE id=?").bind(id),
    ]);
    await audit(u.id, "quote_deleted", id);
    return Response.json({ ok: true });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to delete quotation" }, { status: 500 });
  }
}
