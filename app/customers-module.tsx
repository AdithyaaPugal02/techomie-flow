"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import CustomerStatement from "./customer-statement";
type R = Record<string, any>;

const money = (v: any) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));
const PLACEHOLDER_PHONE = "0000000000";
const realPhone = (v: any) => (v && String(v) !== PLACEHOLDER_PHONE ? String(v) : "");
const digits = (v: any) => String(v || "").replace(/\D/g, "");
const waLink = (v: any) => {
  const d = digits(v);
  return d ? `https://wa.me/${d.length === 10 ? `91${d}` : d}` : "";
};
const fmtDate = (v: any) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]?.toUpperCase())
    .join("") || "C";
const codeOf = (c: R) =>
  c.customer_code || (c.id ? `TCM-CUS-${String(c.id).padStart(6, "0")}` : "");
const nameOf = (c: R) =>
  c.display_name || c.name || c.primary_contact || `Customer #${c.id}`;
const tone = (status: any) => {
  const s = String(status || "").toLowerCase();
  if (["active", "paid", "accepted", "won", "completed", "converted", "resolved", "closed"].some((x) => s.includes(x))) return "good";
  if (["prospect", "draft", "new", "sent", "open", "planning", "pending"].some((x) => s.includes(x))) return "info";
  if (["overdue", "cancel", "lost", "rejected", "archived"].some((x) => s.includes(x))) return "bad";
  if (["inactive", "hold", "partial"].some((x) => s.includes(x))) return "warn";
  return "neutral";
};
const Pill = ({ children }: { children: any }) => (
  <i className={`cpill ${tone(children)}`}>{children || "—"}</i>
);

const blank = {
  customerType: "Individual",
  name: "",
  displayName: "",
  primaryContact: "",
  phone: "",
  whatsapp: "",
  email: "",
  alternatePhone: "",
  gstin: "",
  pan: "",
  billingAddress: "",
  city: "",
  state: "Tamil Nadu",
  pincode: "",
  country: "India",
  leadSource: "",
  assignedTo: "",
  status: "Prospect",
  notes: "",
  tags: [] as string[],
};
const blankSite = {
  name: "",
  address: "",
  city: "Coimbatore",
  state: "Tamil Nadu",
  pincode: "",
  mapsUrl: "",
  contactName: "",
  contactPhone: "",
  propertyType: "Villa",
  constructionStage: "Planning",
  floors: "",
  neutralWire: "Unknown",
  electricalReadiness: "Not checked",
  networkDetails: "",
  accessRequirements: "",
  surveyNotes: "",
};
const blankContact = { name: "", designation: "Site contact", phone: "", whatsapp: "", email: "", primary: false };
const customerTypes = ["Individual", "Company", "Builder", "Architect", "Contractor", "Dealer", "Other"];
const leadSources = ["", "Walk-in", "Referral", "Website", "Instagram", "Facebook", "Google", "Architect", "Builder", "Dealer", "Exhibition", "Other"];

const tabs = [
  "Overview",
  "Contacts",
  "Projects",
  "Leads",
  "Quotations",
  "Invoices",
  "Payments",
  "Statement",
  "Warranty & Service",
  "Documents",
  "Notes",
  "Activity",
];
const dealerTabs = ["Overview", "Contacts", "Projects", "Quotations", "Invoices", "Notes"];
const payModes = ["UPI", "Bank Transfer", "Cash", "Cheque", "Card", "Other"];
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const blankPay = () => ({ applyTo: "account", invoiceId: "", projectId: "", amount: "", date: todayIso(), mode: "UPI", reference: "", notes: "" });
/** Finalised invoices that still have money due. */
const openInvoices = (d: R | null) =>
  ((d?.invoices || []) as R[]).filter((x) => x.number && x.status !== "Draft" && x.status !== "Cancelled" && Number(x.balance) > 0);

/** Converts a customer row from the API into the camelCase shape the form uses. */
const toForm = (c: R): R => ({
  customerType: c.customer_type || "Individual",
  name: c.name || "",
  displayName: c.display_name || "",
  primaryContact: c.primary_contact || "",
  phone: realPhone(c.phone),
  whatsapp: c.whatsapp || "",
  email: c.email || "",
  alternatePhone: c.alternate_phone || "",
  gstin: c.gstin || "",
  pan: c.pan || "",
  billingAddress: c.billing_address || "",
  city: c.city || "",
  state: c.state || "Tamil Nadu",
  pincode: c.pincode || "",
  country: c.country || "India",
  leadSource: c.lead_source || "",
  assignedTo: c.assigned_to || "",
  status: c.status || "Prospect",
  notes: c.notes || "",
  tags: Array.isArray(c.tags) ? c.tags : [],
});

/** Same rules as the API, so the person sees the problem before saving. */
const validate = (v: R) => {
  const e: R = {};
  if (!String(v.name || "").trim()) e.name = "Required";
  const phone = String(v.phone || "").replace(/[\s-]/g, "");
  if (phone && !/^\+?\d{10,13}$/.test(phone)) e.phone = "10-digit number";
  const wa = String(v.whatsapp || "").replace(/[\s-]/g, "");
  if (wa && !/^\+?\d{10,13}$/.test(wa)) e.whatsapp = "10-digit number";
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = "Invalid email";
  if (v.gstin && !/^[0-9]{2}[A-Z0-9]{13}$/i.test(v.gstin.trim())) e.gstin = "15 characters";
  if (v.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(v.pan.trim())) e.pan = "Format ABCDE1234F";
  if (v.pincode && !/^\d{6}$/.test(v.pincode.trim())) e.pincode = "6 digits";
  return e;
};

export default function CustomersModule({
  role,
  initialFilter,
  onNavigate,
}: {
  role: string;
  initialFilter: R;
  onNavigate: (x: string, filter?: R) => void;
}) {
  const canEdit = role !== "technician";
  const isAdmin = role === "admin";
  const [rows, setRows] = useState<R[]>([]),
    [users, setUsers] = useState<R[]>([]),
    [loading, setLoading] = useState(true),
    [search, setSearch] = useState(initialFilter.id || ""),
    [filter, setFilter] = useState({
      q: initialFilter.id || "",
      status: "",
      city: "",
      assigned: "",
    }),
    [sort, setSort] = useState("newest"),
    [detail, setDetail] = useState<R | null>(null),
    [tab, setTab] = useState("Overview"),
    [formMode, setFormMode] = useState<"" | "create" | "edit">(""),
    [form, setForm] = useState<R>(blank),
    [formBusy, setFormBusy] = useState(false),
    [formError, setFormError] = useState(""),
    [duplicates, setDuplicates] = useState<R[]>([]),
    [showSite, setShowSite] = useState(false),
    [siteForm, setSiteForm] = useState<R>(blankSite),
    [siteBusy, setSiteBusy] = useState(false),
    [showContact, setShowContact] = useState(false),
    [contactForm, setContactForm] = useState<R>(blankContact),
    [contactBusy, setContactBusy] = useState(false),
    [showNote, setShowNote] = useState(false),
    [noteContent, setNoteContent] = useState(""),
    [noteBusy, setNoteBusy] = useState(false),
    [showMerge, setShowMerge] = useState(false),
    [mergeSource, setMergeSource] = useState(""),
    [uploadBusy, setUploadBusy] = useState(false),
    [showPay, setShowPay] = useState(false),
    [payForm, setPayForm] = useState<R>(blankPay),
    [payBusy, setPayBusy] = useState(false),
    [payError, setPayError] = useState(""),
    [msg, setMsg] = useState<{ text: string; kind: "ok" | "error" } | null>(null);
  const loadSeq = useRef(0);
  const say = (text: string, kind: "ok" | "error" = "ok") => setMsg({ text, kind });

  const load = async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const p = new URLSearchParams(Object.entries(filter).filter(([, v]) => v));
      const r = await fetch(`/api/customers?${p}`);
      const d = await r.json().catch(() => ({}));
      if (seq !== loadSeq.current) return;
      if (!r.ok) {
        say(d.error || `Failed to load customers (${r.status})`, "error");
        return;
      }
      setRows(Array.isArray(d.customers) ? d.customers : []);
      setUsers(Array.isArray(d.users) ? d.users : []);
    } catch (e: any) {
      if (seq === loadSeq.current) say(e?.message || "Unable to reach the server. Check your connection.", "error");
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);
  // Search waits for a short pause in typing instead of calling the API on every key.
  useEffect(() => {
    const t = setTimeout(() => setFilter((f) => (f.q === search ? f : { ...f, q: search })), 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    if (!msg || msg.kind === "error") return;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);
  // Escape closes the top-most layer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showPay) setShowPay(false);
      else if (formMode) setFormMode("");
      else if (showSite) setShowSite(false);
      else if (showContact) setShowContact(false);
      else if (showNote) setShowNote(false);
      else if (showMerge) setShowMerge(false);
      else if (detail) setDetail(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showPay, formMode, showSite, showContact, showNote, showMerge, detail]);

  const sorted = useMemo(() => {
    const list = [...rows];
    const by: Record<string, (a: R, b: R) => number> = {
      newest: (a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")),
      oldest: (a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")),
      name: (a, b) => nameOf(a).localeCompare(nameOf(b)),
      balance: (a, b) => Number(b.balance || 0) - Number(a.balance || 0),
      invoiced: (a, b) => Number(b.invoiced || 0) - Number(a.invoiced || 0),
    };
    return list.sort(by[sort] || by.newest);
  }, [rows, sort]);
  const stats = useMemo(
    () => ({
      total: rows.length,
      active: rows.filter((x) => x.status === "Active").length,
      sites: rows.reduce((a, x) => a + Number(x.site_count || 0), 0),
      invoiced: rows.reduce((a, x) => a + Number(x.invoiced || 0), 0),
      balance: rows.reduce((a, x) => a + Number(x.balance || 0), 0),
      due: rows.filter((x) => Number(x.balance || 0) > 0).length,
    }),
    [rows],
  );
  const filtersOn = Boolean(search || filter.status || filter.city || filter.assigned);

  const open = async (id: any, keepTab = false) => {
    try {
      const r = await fetch(`/api/customers?id=${id}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        say(d.error || `Failed to load customer (${r.status})`, "error");
        return;
      }
      setDetail(d);
      if (!keepTab) setTab("Overview");
    } catch (e: any) {
      say(e?.message || "Unable to reach server", "error");
    }
  };

  const startCreate = () => {
    setForm(blank);
    setFormError("");
    setDuplicates([]);
    setFormMode("create");
  };
  const startEdit = (c: R) => {
    setForm({ ...toForm(c), id: c.id });
    setFormError("");
    setDuplicates([]);
    setFormMode("edit");
  };
  const formErrors = validate(form);
  const saveForm = async (force = false) => {
    if (Object.keys(formErrors).length) {
      setFormError("Fix the highlighted fields first");
      return;
    }
    setFormBusy(true);
    setFormError("");
    try {
      const editing = formMode === "edit";
      const r = await fetch("/api/customers", {
        method: editing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(editing ? { ...form, action: "update" } : { ...form, allowDuplicate: force }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && !editing) {
        setDuplicates(Array.isArray(d.duplicates) ? d.duplicates : []);
        setFormError(d.error || "Possible duplicate customer found");
        return;
      }
      if (!r.ok) {
        setFormError(d.error || "Unable to save customer");
        return;
      }
      setFormMode("");
      if (editing) {
        say("Customer details updated");
        await open(form.id, true);
      } else {
        say(`${d.customer?.customerCode || d.customer?.customer_code || "Customer"} created`);
        if (d.customer) await open(d.customer.id);
      }
      load();
    } catch (e: any) {
      setFormError(e?.message || "Network error while saving customer");
    } finally {
      setFormBusy(false);
    }
  };

  const action = async (p: R, success = "Customer record updated") => {
    if (!detail?.customer?.id) return false;
    const customerId = detail.customer.id;
    try {
      const r = await fetch("/api/customers", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: customerId, ...p }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        say(d.error || "Failed to update customer", "error");
        return false;
      }
      say(success);
      await open(customerId, true);
      load();
      return true;
    } catch (e: any) {
      say(e?.message || "Network error while updating customer", "error");
      return false;
    }
  };

  const addContact = () => {
    setContactForm(blankContact);
    setShowContact(true);
  };
  const saveContact = async () => {
    if (!contactForm.name.trim() || !contactForm.phone.trim()) return;
    setContactBusy(true);
    const ok = await action({ action: "contact", ...contactForm }, "Contact added");
    setContactBusy(false);
    if (ok) {
      setShowContact(false);
      setTab("Contacts");
    }
  };
  const removeContact = (c: R) => {
    if (confirm(`Remove ${c.name} from this customer's contacts?`))
      action({ action: "contactRemove", contactId: c.id }, "Contact removed");
  };
  const addSite = () => {
    setSiteForm(blankSite);
    setShowSite(true);
  };
  const saveSite = async () => {
    if (!siteForm.name.trim() || !siteForm.address.trim()) {
      say("Project name and full address are required", "error");
      return;
    }
    setSiteBusy(true);
    const ok = await action(
      {
        action: "site",
        ...siteForm,
        floors: siteForm.floors
          .split(",")
          .map((x: string) => x.trim())
          .filter(Boolean),
      },
      "Project added",
    );
    setSiteBusy(false);
    if (ok) {
      setShowSite(false);
      setTab("Projects");
    }
  };
  const addNote = () => {
    setNoteContent("");
    setShowNote(true);
  };
  const saveNote = async () => {
    const content = noteContent.trim();
    if (!content) return say("Enter a note before saving", "error");
    setNoteBusy(true);
    const ok = await action({ action: "note", content }, "Private note saved");
    setNoteBusy(false);
    if (ok) {
      setShowNote(false);
      setNoteContent("");
      setTab("Notes");
    }
  };
  const openPay = (invoiceId?: string) => {
    const inv = invoiceId ? openInvoices(detail).find((x) => String(x.id) === invoiceId) : null;
    setPayForm(inv ? { ...blankPay(), applyTo: "invoice", invoiceId: String(inv.id), amount: String(inv.balance) } : blankPay());
    setPayError("");
    setShowPay(true);
  };
  const savePay = async () => {
    if (!detail?.customer?.id) return;
    const f = payForm;
    if (!(Number(f.amount) > 0)) return setPayError("Enter the amount received");
    if (f.applyTo === "invoice" && !f.invoiceId) return setPayError("Choose the invoice this payment is for");
    if (f.applyTo === "project" && !f.projectId) return setPayError("Choose the project this payment is for");
    if (f.mode !== "Cash" && !String(f.reference).trim()) return setPayError("Enter the transaction / UTR / cheque number");
    setPayBusy(true);
    setPayError("");
    try {
      const r = await fetch("/api/customers/payments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...f, customerId: detail.customer.id, amount: Number(f.amount) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setPayError(d.error || "Unable to record the payment");
      setShowPay(false);
      say(`Payment of ${money(f.amount)} recorded`);
      await open(detail.customer.id, true);
      load();
    } catch (e: any) {
      setPayError(e?.message || "Network error while saving the payment");
    } finally {
      setPayBusy(false);
    }
  };
  const deletePayment = async (x: R) => {
    if (!detail?.customer?.id) return;
    if (!confirm(`Delete the ${money(x.amount)} payment from ${fmtDate(x.date)}? Invoice balances and the statement will be updated.`)) return;
    try {
      const r = await fetch(`/api/customers/payments?${new URLSearchParams({ id: String(x.id), source: String(x.source || "account") })}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return say(d.error || "Unable to delete the payment", "error");
      say("Payment deleted");
      await open(detail.customer.id, true);
      load();
    } catch (e: any) {
      say(e?.message || "Network error while deleting the payment", "error");
    }
  };
  const upload = async (file: File) => {
    if (!detail?.customer?.id) return;
    const customerId = detail.customer.id;
    if (file.size > 10 * 1024 * 1024) return say("File is larger than 10 MB", "error");
    setUploadBusy(true);
    try {
      const f = new FormData();
      f.set("customerId", customerId);
      f.set("file", file);
      f.set("kind", "Customer document");
      const r = await fetch("/api/customers/attachments", { method: "POST", body: f });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return say(d.error || "Upload failed", "error");
      say(`${file.name} uploaded`);
      await open(customerId, true);
      setTab("Documents");
    } catch (e: any) {
      say(e?.message || "Network error while uploading document", "error");
    } finally {
      setUploadBusy(false);
    }
  };
  const archive = async (restore = false) => {
    if (!detail?.customer) return;
    const name = nameOf(detail.customer);
    if (!restore && !confirm(`Archive ${name}? It will be hidden from the customer list but all quotes, invoices and projects stay intact. You can restore it from the Archived filter.`)) return;
    const ok = await action({ action: restore ? "restore" : "archive" }, restore ? "Customer restored" : "Customer archived");
    if (ok && !restore) setDetail(null);
  };
  const merge = async () => {
    if (!mergeSource || !detail?.customer) return;
    const src = rows.find((x) => String(x.id) === mergeSource);
    if (!confirm(`Move every lead, quote, invoice, project and note from ${src ? nameOf(src) : "the selected customer"} into ${nameOf(detail.customer)}, then archive the duplicate?`)) return;
    const ok = await action({ action: "merge", sourceId: mergeSource }, "Customers merged");
    if (ok) {
      setShowMerge(false);
      setMergeSource("");
    }
  };
  const deleteCustomer = async (c: R) => {
    if (!confirm(`Permanently delete "${nameOf(c)}"? This cannot be undone.`)) return;
    try {
      const r = await fetch(`/api/customers?id=${c.id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        say(d.error || "Unable to delete customer", "error");
        return;
      }
      say("Customer permanently deleted");
      if (detail?.customer?.id === c.id) setDetail(null);
      load();
    } catch (e: any) {
      say(e?.message || "Network error while deleting customer", "error");
    }
  };
  const exportCsv = () => {
    const cols: [string, (c: R) => any][] = [
      ["Customer ID", codeOf],
      ["Name", (c) => c.name],
      ["Display name", (c) => c.display_name],
      ["Type", (c) => c.customer_type],
      ["Primary contact", (c) => c.primary_contact],
      ["Phone", (c) => realPhone(c.phone)],
      ["WhatsApp", (c) => c.whatsapp],
      ["Email", (c) => c.email],
      ["GSTIN", (c) => c.gstin],
      ["City", (c) => c.city],
      ["State", (c) => c.state],
      ["Pincode", (c) => c.pincode],
      ["Status", (c) => c.status],
      ["Owner", (c) => c.assigned_name],
      ["Lead source", (c) => c.lead_source],
      ["Project sites", (c) => c.site_count],
      ["Invoiced", (c) => Number(c.invoiced || 0)],
      ["Balance", (c) => Number(c.balance || 0)],
      ["Created", (c) => String(c.created_at || "").slice(0, 10)],
    ];
    const esc = (v: any) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [cols.map((c) => c[0]).join(","), ...sorted.map((r) => cols.map(([, f]) => esc(f(r))).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const c = detail?.customer;
  const archived = c && (Number(c.archived) === 1 || c.status === "Archived");
  const tabCount = (t: string) => {
    if (!detail) return 0;
    const m: R = {
      Contacts: detail.contacts,
      Projects: detail.projects?.length ? detail.projects : detail.sites,
      Leads: detail.leads,
      Quotations: detail.quotations,
      Invoices: detail.invoices,
      Payments: detail.payments,
      "Warranty & Service": [...(detail.warranties || []), ...(detail.service || []), ...(detail.amc || [])],
      Documents: detail.documents,
      Notes: detail.notes,
    };
    return Array.isArray(m[t]) ? m[t].length : 0;
  };

  return (
    <div className="customersmaster">
      <div className="customerhero">
        <div>
          <small>Customer master</small>
          <h1>Customers</h1>
          <p>One profile for every site, contact, quote, invoice, project, payment and service record.</p>
        </div>
        <div className="custheroactions">
          <button type="button" className="ghost" onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </button>
          {canEdit && (
            <button type="button" className="primary" onClick={startCreate}>
              ＋ Add customer
            </button>
          )}
        </div>
      </div>
      {msg && (
        <div className={`customermsg ${msg.kind}`} role={msg.kind === "error" ? "alert" : "status"}>
          <span>{msg.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setMsg(null)}>
            ×
          </button>
        </div>
      )}
      <div className="customerstats">
        <button type="button" onClick={() => { setSearch(""); setFilter({ q: "", status: "", city: "", assigned: "" }); }}>
          <small>Customers</small>
          <b>{stats.total}</b>
          <span>{filtersOn ? "Matching filters" : "All open records"}</span>
        </button>
        <button type="button" className={filter.status === "Active" ? "on" : ""} onClick={() => setFilter({ ...filter, status: filter.status === "Active" ? "" : "Active" })}>
          <small>Active</small>
          <b>{stats.active}</b>
          <span>Click to filter</span>
        </button>
        <button type="button" onClick={() => setSort("invoiced")}>
          <small>Total invoiced</small>
          <b>{money(stats.invoiced)}</b>
          <span>{stats.sites} project sites</span>
        </button>
        <button type="button" className={sort === "balance" ? "on" : ""} onClick={() => setSort("balance")}>
          <small>Receivables</small>
          <b className={stats.balance > 0 ? "due" : ""}>{money(stats.balance)}</b>
          <span>{stats.due} customers with dues</span>
        </button>
      </div>
      <div className="customertools">
        <label className="custsearch">
          <span aria-hidden>⌕</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, phone, WhatsApp, email or GSTIN"
            aria-label="Search customers"
          />
        </label>
        <select aria-label="Status" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
          <option value="">All statuses</option>
          {["Prospect", "Active", "Inactive", "Archived"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <input aria-label="City" placeholder="City" value={filter.city} onChange={(e) => setFilter({ ...filter, city: e.target.value })} />
        {role !== "dealer" && (
          <select aria-label="Owner" value={filter.assigned} onChange={(e) => setFilter({ ...filter, assigned: e.target.value })}>
            <option value="">All owners</option>
            {users.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">Name A–Z</option>
          <option value="balance">Highest balance</option>
          <option value="invoiced">Highest invoiced</option>
        </select>
        {filtersOn && (
          <button type="button" className="custclear" onClick={() => { setSearch(""); setFilter({ q: "", status: "", city: "", assigned: "" }); }}>
            Clear
          </button>
        )}
      </div>
      <div className="customertable">
        <div className="customerrow customerhead">
          <span>Customer</span>
          <span>Contact</span>
          <span>City / Sites</span>
          <span>Status / Owner</span>
          <span className="num">Invoiced</span>
          <span className="num">Balance</span>
          <span className="headeractions">Actions</span>
        </div>
        {loading && !rows.length &&
          [0, 1, 2, 3].map((i) => (
            <div className="customerrow custskeleton" key={`s${i}`} aria-hidden>
              <span /><span /><span /><span /><span /><span /><span />
            </div>
          ))}
        {!loading && !rows.length && (
          <div className="custempty">
            <b>{filtersOn ? "No customers match these filters" : "No customers yet"}</b>
            <p>{filtersOn ? "Try a different search or clear the filters." : "Add your first customer to start tracking sites, quotes and invoices."}</p>
            {filtersOn ? (
              <button type="button" onClick={() => { setSearch(""); setFilter({ q: "", status: "", city: "", assigned: "" }); }}>Clear filters</button>
            ) : canEdit ? (
              <button type="button" className="primary" onClick={startCreate}>＋ Add customer</button>
            ) : null}
          </div>
        )}
        {sorted.map((x) => {
          const phone = realPhone(x.phone);
          return (
            <div
              className={`customerrow ${detail?.customer?.id === x.id ? "selected" : ""}`}
              key={x.id}
              onClick={() => open(x.id)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  open(x.id);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <span className="custname">
                <i className="custavatar" aria-hidden>{initials(nameOf(x))}</i>
                <span>
                  <b>{nameOf(x)}</b>
                  <small>{codeOf(x)} · {x.customer_type || "Individual"}</small>
                </span>
              </span>
              <span>
                <b>{phone ? <a href={`tel:${phone}`} onClick={(e) => e.stopPropagation()}>{phone}</a> : "—"}</b>
                <small>{x.email || x.whatsapp || "No email"}</small>
              </span>
              <span>
                <b>{x.city || "—"}</b>
                <small>{Number(x.site_count || 0)} sites{x.project_count != null ? ` · ${x.project_count} projects` : ""}</small>
              </span>
              <span>
                <Pill>{Number(x.archived) === 1 ? "Archived" : x.status}</Pill>
                <small>{x.assigned_name || "Unassigned"}</small>
              </span>
              <span className="num"><b>{money(x.invoiced)}</b></span>
              <span className="num"><b className={Number(x.balance) > 0 ? "due" : ""}>{money(x.balance)}</b></span>
              <span className="custactioncell" onClick={(e) => e.stopPropagation()}>
                {phone && (
                  <a className="iconbtn" href={waLink(x.whatsapp || phone)} target="_blank" rel="noreferrer" title="WhatsApp">
                    WA
                  </a>
                )}
                {canEdit && (
                  <button type="button" className="custopenbtn" onClick={() => startEdit(x)}>
                    Edit
                  </button>
                )}
                {isAdmin && (
                  <button type="button" className="custdelbtn" title="Permanently delete customer" onClick={() => deleteCustomer(x)}>
                    Delete
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {!!rows.length && (
        <p className="custfoot">
          Showing {rows.length} customer{rows.length === 1 ? "" : "s"}
          {rows.length >= 500 ? " (first 500, refine the search to see more)" : ""}
        </p>
      )}

      {detail && c && (
        <>
          <div className="custdrawerback" onClick={() => setDetail(null)} />
          <aside className="customerdrawer" aria-label={`Customer ${nameOf(c)}`}>
            <header>
              <div className="custdrawerid">
                <i className="custavatar lg" aria-hidden>{initials(nameOf(c))}</i>
                <div>
                  <small>{codeOf(c)} · {c.customer_type || "Individual"}</small>
                  <h2>{nameOf(c)}</h2>
                  <p>
                    <Pill>{archived ? "Archived" : c.status}</Pill>
                    {c.city && <span>{c.city}</span>}
                    <span>Owner: {c.assigned_name || "Unassigned"}</span>
                    {c.created_at && <span>Since {fmtDate(c.created_at)}</span>}
                  </p>
                </div>
              </div>
              <div className="custheadbtns">
                {canEdit && (
                  <button type="button" className="ghost editdesk" onClick={() => startEdit(c)}>
                    Edit details
                  </button>
                )}
                {isAdmin && !archived && (
                  <details className="custmore">
                    <summary aria-label="More actions">•••</summary>
                    <div>
                      <button type="button" onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); setMergeSource(""); setShowMerge(true); }}>
                        Merge a duplicate into this customer
                      </button>
                      <button type="button" onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); archive(false); }}>
                        Archive customer
                      </button>
                      <button type="button" className="danger" onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); deleteCustomer(c); }}>
                        Delete permanently
                      </button>
                    </div>
                  </details>
                )}
                <button type="button" className="close" aria-label="Close" onClick={() => setDetail(null)}>
                  ×
                </button>
              </div>
            </header>
            <div className="custreach">
              {canEdit && (
                <button type="button" className="editphone" onClick={() => startEdit(c)}>
                  ✎ Edit
                </button>
              )}
              {realPhone(c.phone) && <a href={`tel:${realPhone(c.phone)}`}>📞 Call</a>}
              {(c.whatsapp || realPhone(c.phone)) && (
                <a href={waLink(c.whatsapp || c.phone)} target="_blank" rel="noreferrer">💬 WhatsApp</a>
              )}
              {c.email && <a href={`mailto:${c.email}`}>✉ Email</a>}
              {c.billing_address && (
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.billing_address, c.city, c.state].filter(Boolean).join(", "))}`} target="_blank" rel="noreferrer">
                  📍 Map
                </a>
              )}
            </div>
            {canEdit && !archived && (
              <div className="customerquick">
                <div className="qgroup">
                  <small>Add</small>
                  <button type="button" onClick={addContact}>Contact</button>
                  <button type="button" onClick={addSite}>Project site</button>
                  <button type="button" onClick={addNote}>Note</button>
                  <label className={uploadBusy ? "busy" : ""}>
                    {uploadBusy ? "Uploading…" : "Document"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      disabled={uploadBusy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) upload(f);
                      }}
                    />
                  </label>
                </div>
                {role !== "dealer" && (
                  <div className="qgroup">
                    <small>Create</small>
                    <button type="button" onClick={() => onNavigate("Leads")}>Lead</button>
                    <button type="button" onClick={() => onNavigate("Quotations", { customerId: String(c.id), action: "create" })}>Quotation</button>
                    <button type="button" onClick={() => onNavigate("Invoices", { action: "create" })}>Invoice</button>
                    <button type="button" onClick={() => openPay()}>Payment</button>
                  </div>
                )}
                {role === "dealer" && (
                  <div className="qgroup">
                    <small>Create</small>
                    <button type="button" onClick={() => onNavigate("Quotations", { customerId: String(c.id), action: "create" })}>Quotation</button>
                  </div>
                )}
              </div>
            )}
            {archived && (
              <div className="custarchived">
                This customer is archived and hidden from the main list.
                {isAdmin && (
                  <button type="button" onClick={() => archive(true)}>
                    Restore customer
                  </button>
                )}
              </div>
            )}
            <nav>
              {(role === "dealer" ? dealerTabs : role === "technician" ? tabs.filter((t) => t !== "Statement" && t !== "Payments") : tabs).map((x) => (
                <button key={x} type="button" className={tab === x ? "active" : ""} onClick={() => setTab(x)}>
                  {x}
                  {x !== "Overview" && x !== "Activity" && x !== "Statement" && tabCount(x) > 0 && <i>{tabCount(x)}</i>}
                </button>
              ))}
            </nav>
            <main>
              <CustomerTab
                tab={tab}
                d={detail}
                role={role}
                canEdit={canEdit && !archived}
                openModule={onNavigate}
                addContact={addContact}
                removeContact={removeContact}
                addSite={addSite}
                addNote={addNote}
                setTab={setTab}
                openPay={openPay}
                deletePayment={isAdmin ? deletePayment : undefined}
              />
            </main>
          </aside>
        </>
      )}

      {formMode && (
        <div className="modalback custmodalback" onClick={(e) => e.target === e.currentTarget && !formBusy && setFormMode("")}>
          <form
            className="customermodal"
            onSubmit={(e) => {
              e.preventDefault();
              saveForm(false);
            }}
          >
            <header>
              <div>
                <small>{formMode === "edit" ? codeOf(detail?.customer || {}) || "Edit" : "New customer"}</small>
                <h2>{formMode === "edit" ? `Edit ${form.name || "customer"}` : "Add customer"}</h2>
              </div>
              <button type="button" aria-label="Close" onClick={() => setFormMode("")}>
                ×
              </button>
            </header>
            <CustomerForm v={form} set={setForm} users={users} role={role} errors={formErrors} editing={formMode === "edit"} />
            {formError && (
              <div className="custformerror" role="alert">
                <b>{formError}</b>
                {!!duplicates.length && (
                  <ul>
                    {duplicates.map((x) => (
                      <li key={x.id}>
                        <span>{x.name}</span>
                        <small>{[x.customer_code, realPhone(x.phone), x.email, x.gstin].filter(Boolean).join(" · ")}</small>
                        <button type="button" onClick={() => { setFormMode(""); open(x.id); }}>Open</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="customeractions">
              <button type="button" disabled={formBusy} onClick={() => setFormMode("")}>
                Cancel
              </button>
              {!!duplicates.length && formMode === "create" && (
                <button type="button" disabled={formBusy} onClick={() => saveForm(true)}>
                  Create anyway
                </button>
              )}
              <button type="submit" className="primary" disabled={formBusy || !form.name.trim()}>
                {formBusy ? "Saving…" : formMode === "edit" ? "Save changes" : "Create customer"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showContact && detail && (
        <div className="modalback custmodalback" onClick={(e) => e.target === e.currentTarget && setShowContact(false)}>
          <form
            className="customermodal smallmodal"
            onSubmit={(e) => {
              e.preventDefault();
              saveContact();
            }}
          >
            <header>
              <div>
                <small>New contact</small>
                <h2>Add contact for {nameOf(detail.customer)}</h2>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowContact(false)}>×</button>
            </header>
            <div className="customerform two">
              <label><span>Name *</span><input autoFocus value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} /></label>
              <label>
                <span>Role / designation</span>
                <input list="cust-designations" value={contactForm.designation} onChange={(e) => setContactForm({ ...contactForm, designation: e.target.value })} />
                <datalist id="cust-designations">
                  {["Owner", "Site contact", "Architect", "Interior designer", "Electrician", "Accounts", "Builder", "Project manager"].map((x) => <option key={x} value={x} />)}
                </datalist>
              </label>
              <label><span>Phone *</span><input type="tel" inputMode="tel" value={contactForm.phone} onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })} /></label>
              <label><span>WhatsApp</span><input type="tel" inputMode="tel" value={contactForm.whatsapp} onChange={(e) => setContactForm({ ...contactForm, whatsapp: e.target.value })} /></label>
              <label className="wide"><span>Email</span><input type="email" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} /></label>
              <label className="wide checkline">
                <input type="checkbox" checked={contactForm.primary} onChange={(e) => setContactForm({ ...contactForm, primary: e.target.checked })} />
                <span>Make this the primary contact</span>
              </label>
            </div>
            <div className="customeractions">
              <button type="button" onClick={() => setShowContact(false)}>Cancel</button>
              <button type="submit" className="primary" disabled={contactBusy || !contactForm.name.trim() || !contactForm.phone.trim()}>
                {contactBusy ? "Saving…" : "Save contact"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showSite && detail && (
        <div className="modalback custmodalback" onClick={(e) => e.target === e.currentTarget && !siteBusy && setShowSite(false)}>
          <form
            className="customermodal sitemodal"
            onSubmit={(e) => {
              e.preventDefault();
              saveSite();
            }}
          >
            <header>
              <div>
                <small>New project site</small>
                <h2>Add project for {nameOf(detail.customer)}</h2>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowSite(false)}>×</button>
            </header>
            <SiteForm v={siteForm} set={setSiteForm} />
            <div className="customeractions">
              <button type="button" onClick={() => setShowSite(false)}>Cancel</button>
              <button type="submit" className="primary" disabled={siteBusy || !siteForm.name.trim() || !siteForm.address.trim()}>
                {siteBusy ? "Saving project…" : "Save project"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showNote && detail && (
        <div className="modalback custmodalback" onClick={(e) => e.target === e.currentTarget && setShowNote(false)}>
          <form
            className="customermodal smallmodal"
            onSubmit={(e) => {
              e.preventDefault();
              saveNote();
            }}
          >
            <header>
              <div>
                <small>Private customer note</small>
                <h2>Add note for {nameOf(detail.customer)}</h2>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowNote(false)}>×</button>
            </header>
            <div className="customerform one">
              <label className="wide">
                <span>Note *</span>
                <textarea
                  autoFocus
                  rows={6}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Discussion, decision, requirement or internal follow-up"
                />
                <small>Internal only. Shows in the customer&apos;s Notes tab.</small>
              </label>
            </div>
            <div className="customeractions">
              <button type="button" onClick={() => setShowNote(false)}>Cancel</button>
              <button type="submit" className="primary" disabled={noteBusy || !noteContent.trim()}>
                {noteBusy ? "Saving…" : "Save note"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showPay && detail && (
        <div className="modalback custmodalback" onClick={(e) => e.target === e.currentTarget && !payBusy && setShowPay(false)}>
          <form
            className="customermodal paymodal"
            onSubmit={(e) => {
              e.preventDefault();
              savePay();
            }}
          >
            <header>
              <div>
                <small>Record payment</small>
                <h2>Payment from {nameOf(detail.customer)}</h2>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowPay(false)}>×</button>
            </header>
            <div className="customerform two">
              <div className="wide">
                <span className="paylabel">What is this payment for?</span>
                <div className="payapply">
                  {[
                    ["account", "Advance / on account", "Not tied to an invoice yet"],
                    ["invoice", "Against an invoice", openInvoices(detail).length ? `${openInvoices(detail).length} unpaid` : "No unpaid invoices"],
                    ["project", "For a project", (detail.projects || []).length ? `${detail.projects.length} project${detail.projects.length === 1 ? "" : "s"}` : "No projects"],
                  ].map(([k, l, sub]) => (
                    <button
                      key={k}
                      type="button"
                      className={payForm.applyTo === k ? "on" : ""}
                      disabled={(k === "invoice" && !openInvoices(detail).length) || (k === "project" && !(detail.projects || []).length)}
                      onClick={() => setPayForm({ ...payForm, applyTo: k, invoiceId: "", projectId: "" })}
                    >
                      <b>{l}</b>
                      <small>{sub}</small>
                    </button>
                  ))}
                </div>
              </div>
              {payForm.applyTo === "invoice" && (
                <label className="wide">
                  <span>Invoice *</span>
                  <select
                    value={payForm.invoiceId}
                    onChange={(e) => {
                      const inv = openInvoices(detail).find((x) => String(x.id) === e.target.value);
                      setPayForm({ ...payForm, invoiceId: e.target.value, amount: inv ? String(inv.balance) : payForm.amount });
                    }}
                  >
                    <option value="">Choose an invoice…</option>
                    {openInvoices(detail).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.number} · {fmtDate(x.invoice_date)} · {money(x.balance)} due
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {payForm.applyTo === "project" && (
                <label className="wide">
                  <span>Project *</span>
                  <select value={payForm.projectId} onChange={(e) => setPayForm({ ...payForm, projectId: e.target.value })}>
                    <option value="">Choose a project…</option>
                    {(detail.projects || []).map((x: R) => (
                      <option key={x.id} value={x.id}>
                        {x.title || x.name || x.code || x.id}
                        {x.site_name ? ` · ${x.site_name}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span>Amount received (₹) *</span>
                <input autoFocus type="number" inputMode="decimal" min="0" step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
                {payForm.applyTo === "invoice" && payForm.invoiceId && (() => {
                  const inv = openInvoices(detail).find((x) => String(x.id) === payForm.invoiceId);
                  return inv ? (
                    <span className="paydue">
                      Balance due {money(inv.balance)}
                      {String(inv.balance) !== payForm.amount && <button type="button" onClick={() => setPayForm({ ...payForm, amount: String(inv.balance) })}>Use full amount</button>}
                    </span>
                  ) : null;
                })()}
              </label>
              <label>
                <span>Payment date *</span>
                <input type="date" max={todayIso()} value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} />
              </label>
              <label>
                <span>Payment mode *</span>
                <select value={payForm.mode} onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })}>
                  {payModes.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
              <label>
                <span>{payForm.mode === "Cheque" ? "Cheque number" : "Transaction / UTR reference"}{payForm.mode !== "Cash" ? " *" : ""}</span>
                <input value={payForm.reference} placeholder={payForm.mode === "Cash" ? "Optional for cash" : ""} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
              </label>
              <label className="wide">
                <span>Notes</span>
                <textarea rows={2} value={payForm.notes} placeholder="e.g. 50% advance for automation work" onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
              </label>
            </div>
            {payError && <div className="payerror" role="alert">{payError}</div>}
            <div className="customeractions">
              <button type="button" disabled={payBusy} onClick={() => setShowPay(false)}>Cancel</button>
              <button type="submit" className="primary" disabled={payBusy || !(Number(payForm.amount) > 0)}>
                {payBusy ? "Saving…" : `Record ${Number(payForm.amount) > 0 ? money(payForm.amount) : "payment"}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {showMerge && detail && (
        <div className="modalback custmodalback" onClick={(e) => e.target === e.currentTarget && setShowMerge(false)}>
          <div className="customermodal smallmodal">
            <header>
              <div>
                <small>Merge duplicate</small>
                <h2>Merge into {nameOf(detail.customer)}</h2>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowMerge(false)}>×</button>
            </header>
            <div className="customerform one">
              <label className="wide">
                <span>Duplicate customer to merge in</span>
                <select value={mergeSource} onChange={(e) => setMergeSource(e.target.value)}>
                  <option value="">Choose a customer…</option>
                  {rows
                    .filter((x) => x.id !== detail.customer.id)
                    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {nameOf(x)} · {codeOf(x)} {realPhone(x.phone) ? `· ${realPhone(x.phone)}` : ""}
                      </option>
                    ))}
                </select>
                <small>Its leads, quotations, invoices, projects, sites, contacts, notes and documents move to this customer. The duplicate is then archived.</small>
              </label>
            </div>
            <div className="customeractions">
              <button type="button" onClick={() => setShowMerge(false)}>Cancel</button>
              <button type="button" className="primary" disabled={!mergeSource} onClick={merge}>Merge customers</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SiteForm({ v, set }: { v: R; set: (v: R) => void }) {
  const wide = ["address", "surveyNotes", "networkDetails", "accessRequirements"];
  const input = (key: string, label: string, required = false, type = "text") => (
    <label className={wide.includes(key) ? "wide" : ""}>
      <span>
        {label}
        {required ? " *" : ""}
      </span>
      {wide.includes(key) ? (
        <textarea required={required} value={v[key] || ""} onChange={(e) => set({ ...v, [key]: e.target.value })} />
      ) : (
        <input type={type} required={required} value={v[key] || ""} onChange={(e) => set({ ...v, [key]: e.target.value })} />
      )}
    </label>
  );
  const select = (key: string, label: string, options: string[]) => (
    <label>
      <span>{label}</span>
      <select value={v[key]} onChange={(e) => set({ ...v, [key]: e.target.value })}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="customerform siteform">
      <h4 className="wide">Location</h4>
      {input("name", "Project name", true)}
      {input("mapsUrl", "Google Maps link", false, "url")}
      {input("address", "Project address", true)}
      {input("city", "City", true)}
      {input("state", "State", true)}
      {input("pincode", "Pincode")}
      <h4 className="wide">On-site contact</h4>
      {input("contactName", "Contact person")}
      {input("contactPhone", "Contact phone", false, "tel")}
      <h4 className="wide">Site readiness</h4>
      {select("propertyType", "Property type", ["Villa", "Apartment", "Office", "Commercial", "Hotel", "Other"])}
      {select("constructionStage", "Construction stage", ["Planning", "Under construction", "Wiring stage", "Finishing", "Ready for installation", "Occupied"])}
      {input("floors", "Floors (comma separated)")}
      {select("neutralWire", "Neutral wire", ["Unknown", "Available", "Not available", "Partial"])}
      {select("electricalReadiness", "Electrical readiness", ["Not checked", "Ready", "Partially ready", "Not ready"])}
      {input("networkDetails", "Wi-Fi / network details")}
      {input("accessRequirements", "Site access requirements")}
      {input("surveyNotes", "Survey notes")}
    </div>
  );
}

function CustomerForm({
  v,
  set,
  users,
  role,
  errors,
  editing,
}: {
  v: R;
  set: (x: R) => void;
  users: R[];
  role?: string;
  errors: R;
  editing: boolean;
}) {
  const f = (k: string, l: string, opts: { type?: string; placeholder?: string; upper?: boolean; required?: boolean } = {}) => (
    <label className={errors[k] && v[k] !== "" ? "invalid" : ""}>
      <span>
        {l}
        {opts.required ? " *" : ""}
        {errors[k] && (v[k] !== "" || k === "name") && <em>{errors[k]}</em>}
      </span>
      <input
        type={opts.type || "text"}
        placeholder={opts.placeholder}
        value={v[k] || ""}
        onChange={(e) => set({ ...v, [k]: opts.upper ? e.target.value.toUpperCase() : e.target.value })}
      />
    </label>
  );
  return (
    <div className="customerform">
      <h4 className="wide">Identity</h4>
      <label>
        <span>Customer type</span>
        <select value={v.customerType} onChange={(e) => set({ ...v, customerType: e.target.value })}>
          {customerTypes.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {f("name", "Customer / company name", { required: true })}
      {f("displayName", "Display name", { placeholder: "Shown on lists" })}
      <h4 className="wide">Contact</h4>
      {f("primaryContact", "Primary contact person")}
      {f("phone", "Primary phone", { type: "tel", placeholder: "10-digit mobile" })}
      <label className={errors.whatsapp && v.whatsapp ? "invalid" : ""}>
        <span>
          WhatsApp
          {errors.whatsapp && v.whatsapp && <em>{errors.whatsapp}</em>}
          {!v.whatsapp && v.phone && (
            <button type="button" className="linkbtn" onClick={() => set({ ...v, whatsapp: v.phone })}>
              Same as phone
            </button>
          )}
        </span>
        <input type="tel" value={v.whatsapp || ""} onChange={(e) => set({ ...v, whatsapp: e.target.value })} />
      </label>
      {f("email", "Email", { type: "email" })}
      {f("alternatePhone", "Alternate phone", { type: "tel" })}
      <span className="spacer" />
      <h4 className="wide">Billing &amp; tax</h4>
      {f("gstin", "GSTIN", { upper: true, placeholder: "Leave blank if unregistered" })}
      {f("pan", "PAN", { upper: true })}
      <span className="spacer" />
      <label className="wide">
        <span>Billing address</span>
        <textarea rows={2} value={v.billingAddress} onChange={(e) => set({ ...v, billingAddress: e.target.value })} />
      </label>
      {f("city", "City")}
      {f("state", "State")}
      {f("pincode", "Pincode", { placeholder: "6 digits" })}
      <h4 className="wide">Ownership</h4>
      <label>
        <span>Lead source</span>
        <select value={v.leadSource} onChange={(e) => set({ ...v, leadSource: e.target.value })}>
          {(leadSources.includes(v.leadSource) ? leadSources : [...leadSources, v.leadSource]).map((x) => (
            <option key={x} value={x}>
              {x || "Not set"}
            </option>
          ))}
        </select>
      </label>
      {role !== "dealer" && (
        <label>
          <span>Assigned sales person</span>
          <select value={v.assignedTo} onChange={(e) => set({ ...v, assignedTo: e.target.value })}>
            <option value="">{editing ? "Keep current owner" : "Assign to me"}</option>
            {users.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span>Status</span>
        <select value={v.status} onChange={(e) => set({ ...v, status: e.target.value })}>
          {["Prospect", "Active", "Inactive"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label className="wide">
        <span>Notes</span>
        <textarea rows={2} value={v.notes} onChange={(e) => set({ ...v, notes: e.target.value })} />
      </label>
    </div>
  );
}

const summaryLabels: Record<string, [string, string, boolean]> = {
  sites: ["Project sites", "Projects", false],
  activeProjects: ["Active projects", "Projects", false],
  completedProjects: ["Completed projects", "Projects", false],
  openService: ["Open service", "Warranty & Service", false],
  quoted: ["Quoted", "Quotations", true],
  accepted: ["Accepted", "Quotations", true],
  invoiced: ["Invoiced", "Invoices", true],
  received: ["Received", "Payments", true],
  pending: ["Pending", "Invoices", true],
  advance: ["Advance in credit", "Payments", true],
  overdue: ["Overdue", "Invoices", true],
};
const actionLabel = (a: any) =>
  String(a || "Update")
    .replace(/_/g, " ")
    .replace(/^\w/, (m) => m.toUpperCase());

function CustomerTab({
  tab,
  d,
  role,
  canEdit,
  openModule,
  addContact,
  removeContact,
  addSite,
  addNote,
  setTab,
  openPay,
  deletePayment,
}: {
  tab: string;
  d: R;
  role: string;
  canEdit: boolean;
  openModule: (x: string, filter?: R) => void;
  addContact: () => void;
  removeContact: (c: R) => void;
  addSite: () => void;
  addNote: () => void;
  setTab: (t: string) => void;
  openPay: (invoiceId?: string) => void;
  deletePayment?: (x: R) => void;
}) {
  const c = d.customer || {};
  if (tab === "Overview") {
    const keys = Object.keys(d.summary || {}).filter((k) => summaryLabels[k] && (k !== "advance" || Number(d.summary[k]) > 0));
    const order = ["quoted", "accepted", "invoiced", "received", "pending", "advance", "overdue", "sites", "activeProjects", "completedProjects", "openService"];
    keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const line = (label: string, value: any, href?: string) => (
      <div className="kv">
        <dt>{label}</dt>
        <dd>{value ? href ? <a href={href}>{value}</a> : value : <span className="muted">—</span>}</dd>
      </div>
    );
    return (
      <>
        <div className="summarycards">
          {keys.map((k) => {
            const [label, target, isMoney] = summaryLabels[k];
            const v = d.summary[k];
            return (
              <button type="button" key={k} className={k === "overdue" && Number(v) > 0 ? "alert" : ""} onClick={() => setTab(role === "dealer" && !dealerTabs.includes(target) ? "Overview" : target)}>
                <small>{label}</small>
                <b>{isMoney ? money(v) : String(v ?? 0)}</b>
              </button>
            );
          })}
        </div>
        <div className="overviewinfo">
          <section>
            <h3>Contact</h3>
            <dl>
              {line("Primary contact", c.primary_contact)}
              {line("Phone", realPhone(c.phone), realPhone(c.phone) ? `tel:${realPhone(c.phone)}` : undefined)}
              {line("WhatsApp", c.whatsapp)}
              {line("Alternate", c.alternate_phone)}
              {line("Email", c.email, c.email ? `mailto:${c.email}` : undefined)}
            </dl>
          </section>
          <section>
            <h3>Billing</h3>
            <dl>
              {line("Address", [c.billing_address, c.city, c.state, c.pincode].filter(Boolean).join(", "))}
              {line("GSTIN", c.gstin || "Unregistered")}
              {line("PAN", c.pan)}
              {line("Country", c.country)}
            </dl>
          </section>
          <section>
            <h3>Ownership</h3>
            <dl>
              {line("Owner", c.assigned_name || "Unassigned")}
              {line("Lead source", c.lead_source)}
              {line("Status", c.status)}
              {line("Created", fmtDate(c.created_at))}
            </dl>
          </section>
          <section>
            <h3>Notes</h3>
            <p className="prewrap">{c.notes || <span className="muted">No notes on the profile.</span>}</p>
          </section>
        </div>
      </>
    );
  }

  type Item = { key: string; tag?: any; title: any; sub?: any; amount?: any; extra?: any; onOpen?: () => void; href?: string; actions?: any };
  let items: Item[] = [];
  let add: (() => void) | null = null;
  let addLabel = "";
  const open = (mod: string, id: any) => () => openModule(mod, { id: String(id) });

  if (tab === "Contacts") {
    items = (d.contacts || []).map((x: R) => ({
      key: x.id,
      tag: x.primary_contact ? "Primary" : x.designation || "Contact",
      title: x.name,
      sub: [x.designation, x.email].filter(Boolean).join(" · "),
      extra: (
        <span className="reachline">
          {realPhone(x.phone) && <a href={`tel:${x.phone}`} onClick={(e) => e.stopPropagation()}>{x.phone}</a>}
          {(x.whatsapp || realPhone(x.phone)) && (
            <a href={waLink(x.whatsapp || x.phone)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>WhatsApp</a>
          )}
        </span>
      ),
      actions: canEdit && !x.primary_contact ? (
        <button type="button" className="mini danger" onClick={(e) => { e.stopPropagation(); removeContact(x); }}>Remove</button>
      ) : null,
    }));
    add = canEdit ? addContact : null;
    addLabel = "Add contact";
  } else if (tab === "Projects") {
    const projects = d.projects?.length ? d.projects : [];
    items = [
      ...projects.map((x: R) => ({
        key: `p${x.id}`,
        tag: x.status || "Project",
        title: x.name || x.title || x.code || "Project",
        sub: [x.site_name, x.manager_name && `Manager: ${x.manager_name}`].filter(Boolean).join(" · "),
        amount: x.contract_value || x.value,
        onOpen: role === "dealer" ? undefined : open("Projects", x.code || x.id),
      })),
      ...(d.sites || []).map((x: R) => ({
        key: `s${x.id}`,
        tag: x.construction_stage || x.property_type || "Site",
        title: x.name,
        sub: [x.address, x.city].filter(Boolean).join(", "),
        extra: (
          <span className="reachline">
            {x.site_code && <span>{x.site_code}</span>}
            {x.contact_name && <span>{x.contact_name}</span>}
            {realPhone(x.contact_phone) && <a href={`tel:${x.contact_phone}`}>{x.contact_phone}</a>}
            {x.maps_url && <a href={x.maps_url} target="_blank" rel="noreferrer">Map</a>}
          </span>
        ),
      })),
    ];
    add = canEdit ? addSite : null;
    addLabel = "Add project site";
  } else if (tab === "Leads") {
    items = (d.leads || []).map((x: R) => ({
      key: x.id,
      tag: x.status || x.stage,
      title: x.name || x.title || x.lead_code || "Lead",
      sub: [x.lead_code, x.assigned_name, fmtDate(x.created_at)].filter(Boolean).join(" · "),
      amount: x.expected_value || x.value,
      onOpen: open("Leads", x.lead_code || x.id),
    }));
    add = canEdit ? () => openModule("Leads") : null;
    addLabel = "Open leads";
  } else if (tab === "Quotations") {
    items = (d.quotations || []).map((x: R) => ({
      key: x.id,
      tag: x.status,
      title: x.number || `Quotation #${x.id}`,
      sub: [x.site_name, x.revision ? `Rev ${x.revision}` : "", fmtDate(x.created_at)].filter(Boolean).join(" · "),
      amount: x.total ?? x.grand_total,
      onOpen: open("Quotations", x.id),
    }));
    add = canEdit ? () => openModule("Quotations", { customerId: String(c.id), action: "create" }) : null;
    addLabel = "Create quotation";
  } else if (tab === "Invoices") {
    items = (d.invoices || []).map((x: R) => ({
      key: x.id,
      tag: x.status,
      title: x.number || "Draft invoice",
      sub: [fmtDate(x.invoice_date), x.due_date && `Due ${fmtDate(x.due_date)}`, Number(x.balance) > 0 && `Balance ${money(x.balance)}`].filter(Boolean).join(" · "),
      amount: x.grand_total,
      onOpen: role === "dealer" ? undefined : open("Invoices", x.id),
      actions: canEdit && role !== "dealer" && x.number && x.status !== "Cancelled" && Number(x.balance) > 0 ? (
        <button type="button" className="mini" onClick={(e) => { e.stopPropagation(); openPay(String(x.id)); }}>Record payment</button>
      ) : null,
    }));
    add = canEdit && role !== "dealer" ? () => openModule("Invoices", { action: "create" }) : null;
    addLabel = "Create invoice";
  } else if (tab === "Payments") {
    items = (d.payments || []).map((x: R) => ({
      key: `${x.source || "p"}-${x.id}`,
      tag: x.mode || "Payment",
      title: x.kind || "Payment",
      sub: [fmtDate(x.date), x.reference && `Ref ${x.reference}`, x.received_by_name && `By ${x.received_by_name}`, x.notes].filter(Boolean).join(" · "),
      amount: x.amount,
      onOpen: x.source === "invoice" && x.invoice_id ? open("Invoices", x.invoice_id) : undefined,
      actions: deletePayment && canEdit ? (
        <button type="button" className="mini danger" onClick={(e) => { e.stopPropagation(); deletePayment(x); }}>Delete</button>
      ) : null,
    }));
    add = canEdit ? () => openPay() : null;
    addLabel = "Record payment";
  } else if (tab === "Statement") {
    return <CustomerStatement customerId={c.id} canRecord={canEdit} onRecordPayment={() => openPay()} />;
  } else if (tab === "Warranty & Service") {
    items = [
      ...(d.warranties || []).map((x: R) => ({
        key: `w${x.id}`,
        tag: "Warranty",
        title: x.product || x.item || x.name || "Warranty",
        sub: [x.site_name, x.end_date && `Until ${fmtDate(x.end_date)}`].filter(Boolean).join(" · "),
      })),
      ...(d.service || []).map((x: R) => ({
        key: `t${x.id}`,
        tag: x.status || "Service",
        title: x.problem || x.title || "Service ticket",
        sub: [x.site_name, x.assigned_name, fmtDate(x.created_at)].filter(Boolean).join(" · "),
        onOpen: () => openModule("Service"),
      })),
      ...(d.amc || []).map((x: R) => ({
        key: `a${x.id}`,
        tag: x.status || "AMC",
        title: x.name || x.number || "AMC contract",
        sub: [x.start_date && fmtDate(x.start_date), x.end_date && `to ${fmtDate(x.end_date)}`].filter(Boolean).join(" "),
        amount: x.amount || x.value,
      })),
    ];
    add = canEdit ? () => openModule("Service") : null;
    addLabel = "Open service";
  } else if (tab === "Documents") {
    items = (d.documents || []).map((x: R) => ({
      key: x.id,
      tag: x.kind || "Document",
      title: x.file_name,
      sub: [fmtDate(x.created_at), x.size && `${Math.max(1, Math.round(Number(x.size) / 1024))} KB`].filter(Boolean).join(" · "),
      href: x.file_key ? `/api/uploads/${x.file_key}` : undefined,
    }));
  } else if (tab === "Notes") {
    items = (d.notes || []).map((x: R) => ({
      key: x.id,
      tag: x.author || "Note",
      title: <span className="prewrap">{x.content}</span>,
      sub: fmtDate(x.created_at),
    }));
    add = canEdit ? addNote : null;
    addLabel = "Add note";
  } else if (tab === "Activity") {
    const acts = d.activity || [];
    return (
      <div className="custtimeline">
        {acts.length ? (
          acts.map((x: R, i: number) => (
            <div key={x.id || i}>
              <i />
              <b>{actionLabel(x.action)}</b>
              <small>
                {[x.staff_name, fmtDate(x.created_at), new Date(x.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })]
                  .filter((v) => v && v !== "Invalid Date")
                  .join(" · ")}
              </small>
            </div>
          ))
        ) : (
          <div className="emptycustomer">No activity recorded yet.</div>
        )}
      </div>
    );
  }

  return (
    <div className="customerrecords">
      {(add || tab === "Documents") && (
        <div className="recordbar">
          <span>
            {items.length} {tab.toLowerCase()}
          </span>
          {add && (
            <button type="button" className="addinline" onClick={add}>
              ＋ {addLabel}
            </button>
          )}
        </div>
      )}
      {items.length ? (
        items.map((x) => {
          const body = (
            <>
              <div>
                {x.tag && <Pill>{x.tag}</Pill>}
                <b>{x.title}</b>
                {x.sub && <span>{x.sub}</span>}
                {x.extra}
              </div>
              <div className="recordend">
                {x.amount != null && Number(x.amount) !== 0 && <strong>{money(x.amount)}</strong>}
                {x.actions}
                {(x.onOpen || x.href) && <em className="go">{x.href ? "View" : "Open"} →</em>}
              </div>
            </>
          );
          return x.href ? (
            <a key={x.key} className="recorditem link" href={x.href} target="_blank" rel="noreferrer">
              {body}
            </a>
          ) : (
            <article
              key={x.key}
              className={`recorditem ${x.onOpen ? "link" : ""}`}
              onClick={x.onOpen}
              role={x.onOpen ? "button" : undefined}
              tabIndex={x.onOpen ? 0 : undefined}
              onKeyDown={(e) => x.onOpen && e.key === "Enter" && x.onOpen()}
            >
              {body}
            </article>
          );
        })
      ) : (
        <div className="emptycustomer">
          No {tab.toLowerCase()} yet.
          {tab === "Documents" && canEdit && " Use Add → Document above to upload a JPG, PNG, WebP or PDF."}
        </div>
      )}
    </div>
  );
}
