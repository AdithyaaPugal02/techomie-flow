import { env } from "cloudflare:workers";
import { requireUser } from "../../../../lib/auth";
import { loadCustomerLedger } from "../../../../lib/customer-ledger";
import { buildStatement, isBillable } from "../../../../lib/customer-statement";

type R = Record<string, any>;
const isDay = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const fyStart = (d: Date) => `${d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear()}-04-01`;

const companyDefaults: R = {
  legalName: "Techomie Smart Devices",
  displayName: "Techomie Smart Devices",
  gstin: "33GIMPP4721H1Z2",
  address: "356/2, Church Rd, Sri Murugan Nagar, Phase II, Cheran ma Nagar",
  city: "COIMBATORE",
  state: "Tamil Nadu",
  pincode: "641048",
  country: "India",
  phone: "07598883121",
  email: "info.techomie@gmail.com",
  website: "https://www.techomie.com/",
  logo: "/techomie-logo.jpg",
};
const readSetting = async (key: string) => {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key=?").bind(key).first<{ value: unknown }>();
  if (!row?.value) return {};
  try {
    return typeof row.value === "string" ? JSON.parse(row.value) : row.value;
  } catch {
    return {};
  }
};

/** GET /api/customers/statement?id=<customerId>&from=YYYY-MM-DD&to=YYYY-MM-DD */
export async function GET(req: Request) {
  try {
    await requireUser(["admin", "crm", "sales"]);
    const url = new URL(req.url),
      id = Number(url.searchParams.get("id"));
    if (!id) return Response.json({ error: "Customer id is required" }, { status: 400 });
    const today = new Date().toISOString().slice(0, 10);
    const allTime = url.searchParams.get("from") === "all";
    let from = isDay(url.searchParams.get("from")) ? url.searchParams.get("from")! : fyStart(new Date());
    const to = isDay(url.searchParams.get("to")) ? url.searchParams.get("to")! : today;
    if (!allTime && from > to) return Response.json({ error: "The start date must be on or before the end date" }, { status: 400 });

    const customer = await env.DB.prepare(
      "SELECT id,customer_code,name,display_name,primary_contact,phone,email,gstin,billing_address,city,state,pincode,country FROM customers WHERE id=?",
    ).bind(id).first<R>();
    if (!customer) return Response.json({ error: "Customer not found" }, { status: 404 });

    const [ledger, company, banks] = await Promise.all([loadCustomerLedger(id), readSetting("company"), readSetting("banks")]);
    if (allTime) {
      const dates = [
        ...ledger.invoices.filter(isBillable).map((x) => x.invoice_date),
        ...ledger.payments.map((x) => x.date),
        ...ledger.notes.map((x) => x.date),
      ].map((d) => String(d || "").slice(0, 10)).filter(isDay).sort();
      from = dates[0] && dates[0] < to ? dates[0] : to;
    }
    const statement = buildStatement(ledger, from, to);
    // Unpaid invoices as of today, oldest first, for the "Outstanding invoices" block.
    const outstanding = ledger.invoices
      .filter(isBillable)
      .map((x) => ({
        id: x.id,
        number: x.number,
        invoice_date: x.invoice_date,
        due_date: x.due_date,
        total: Number(x.grand_total || 0),
        paid: Number(x.paid || 0),
        balance: Math.max(0, Math.round((Number(x.grand_total || 0) - Number(x.paid || 0)) * 100) / 100),
        days_overdue: x.due_date && String(x.due_date).slice(0, 10) < today
          ? Math.floor((Date.parse(today) - Date.parse(String(x.due_date).slice(0, 10))) / 86400000)
          : 0,
      }))
      .filter((x) => x.balance > 0);
    // Advances / project payments and credit notes are not tied to one invoice.
    // Apply them to the oldest invoices first so this block adds up to the balance due.
    let credit =
      ledger.payments.filter((p) => p.source === "account").reduce((a, p) => a + Number(p.amount || 0), 0) +
      ledger.notes.reduce((a, n) => a + (n.type === "Credit" ? Number(n.total || 0) : -Number(n.total || 0)), 0);
    outstanding.sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date)));
    for (const x of outstanding) {
      if (credit <= 0) break;
      const used = Math.min(credit, x.balance);
      x.paid = Math.round((x.paid + used) * 100) / 100;
      x.balance = Math.round((x.balance - used) * 100) / 100;
      credit -= used;
    }
    const stillDue = outstanding.filter((x) => x.balance > 0);
    const bank = (Array.isArray(banks?.accounts) ? banks.accounts : []).find((a: R) => a?.default && a?.active !== false)
      || (Array.isArray(banks?.accounts) ? banks.accounts : []).find((a: R) => a?.active !== false)
      || null;
    return Response.json({
      customer,
      company: { ...companyDefaults, ...(company || {}) },
      bank: bank && (bank.accountNumber || bank.upi) ? bank : null,
      statement,
      outstanding: stillDue,
      generatedAt: new Date().toISOString(),
    });
  } catch (e) {
    return e instanceof Response
      ? e
      : Response.json({ error: e instanceof Error ? e.message : "Unable to build the statement" }, { status: 500 });
  }
}
