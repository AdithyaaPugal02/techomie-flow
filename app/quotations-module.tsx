"use client";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import CustomerPicker from "./customer-picker";
import { additionalDiscountAmount, additionalDiscountLabel, readAdditionalDiscount } from "../lib/quote-discount";
import { ensureDealerCompany, TECHOMIE_COMPANY_DETAILS } from "../lib/dealer-company";
import {
  getSwitchBaseName,
  isSwitchLine,
  normalizeSwitchMat,
  normalizeSwitchSeries,
  normalizeSwitchTech,
  SMART_SWITCH_EDGE_COLORS,
  SMART_SWITCH_MATERIALS,
  SMART_SWITCH_PANEL_COLORS,
  SMART_SWITCH_SERIES,
  SMART_SWITCH_TECHNOLOGIES,
  switchSummary,
} from "../lib/switch-config";
import { quoteLines, setAllDiscounts } from "../lib/quote-bulk";
import BulkSwitchModal from "./quote-bulk-switch";
import ConvertProjectDialog, { quoteHasSwitchPanels } from "./convert-project-dialog";
type R = Record<string, any>;

export const resolveImageUrl = (v?: string | null) => {
  if (!v) return "";
  let s = String(v).trim();
  if (!s) return "";
  if (s.startsWith("http://") || s.startsWith("https://") || s.startsWith("data:") || s.startsWith("blob:")) return s;
  if (s.startsWith("/")) return s;
  if (s.startsWith("api/uploads/")) return `/${s}`;
  if (s.startsWith("uploads/")) return `/api/${s}`;
  if (s.startsWith("public/uploads/")) return `/api/uploads/${s.replace("public/uploads/", "")}`;
  return `/api/uploads/${s}`;
};

export const onImageErrorFallback = (e: React.SyntheticEvent<HTMLImageElement, Event>, fallback = "/techomie-logo.jpg") => {
  const target = e.currentTarget;
  if (!target.src.endsWith(fallback) && !target.src.includes("techomie-logo")) {
    target.src = fallback;
  }
};

// ---------------------------------------------------------------------------
// Quick‑Create Customer dialog (used inline in Quotations, Invoice and Projects)
// Only "name" is mandatory; all other fields are optional.
// ---------------------------------------------------------------------------
function QuickCreateCustomer({
  onCreated,
  onClose,
}: {
  onCreated: (customer: R) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({
    customerType: "Individual",
    name: "",
    phone: "",
    email: "",
    city: "",
    state: "Tamil Nadu",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    if (!form.name.trim()) { setErr("Customer name is required"); return; }
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || "Failed to create customer"); setBusy(false); return; }
      onCreated(d.customer);
    } catch (e: any) {
      setErr(e?.message || "Network error");
    } finally {
      setBusy(false);
    }
  };
  const f = (k: keyof typeof form, label: string) => (
    <label className="qcc-field">
      <span>{label}</span>
      <input
        type={k === "email" ? "email" : k === "phone" ? "tel" : "text"}
        inputMode={k === "email" ? "email" : k === "phone" ? "tel" : undefined}
        value={form[k]}
        autoFocus={k === "name"}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
        onKeyDown={(e) => e.key === "Enter" && submit()}
      />
    </label>
  );
  return (
    <div className="qcc-backdrop" onClick={onClose}>
      <div className="qcc-dialog" onClick={(e) => e.stopPropagation()}>
        <header className="qcc-header">
          <div>
            <small>QUICK ADD</small>
            <h3>New Customer</h3>
          </div>
          <button className="qcc-close" onClick={onClose} title="Close">×</button>
        </header>
        <div className="qcc-body">
          <p className="qcc-hint">Only the customer name is required. You can fill in the rest later from the Customers module.</p>
          {err && <div className="qcc-err">{err}</div>}
          <div className="qcc-form">
            <label className="qcc-field">
              <span>Customer type</span>
              <select value={form.customerType} onChange={(e) => setForm({ ...form, customerType: e.target.value })}>
                {["Individual","Company","Builder","Architect","Contractor","Dealer","Other"].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            {f("name", "Customer / company name ★")}
            {f("phone", "Phone")}
            {f("email", "Email")}
            {f("city", "City")}
          </div>
        </div>
        <div className="qcc-actions">
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            type="button"
            className="primary"
            disabled={busy || !form.name.trim()}
            onClick={submit}
          >
            {busy ? "Creating…" : "Create customer"}
          </button>
        </div>
      </div>
    </div>
  );
}

function QuickAddProject({
  customerId,
  customerName,
  onCreated,
  onClose,
}: {
  customerId: string;
  customerName?: string;
  onCreated: (site: R) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({
    name: "",
    address: "",
    city: "",
    state: "Tamil Nadu",
    pincode: "",
    propertyType: "Villa",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    if (!form.name.trim()) { setErr("Project name is required (e.g. 'Erode Residence')"); return; }
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/customers", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "site",
          id: Number(customerId),
          name: form.name.trim(),
          address: form.address.trim() || form.city.trim() || "Address pending",
          city: form.city.trim() || undefined,
          state: form.state || "Tamil Nadu",
          pincode: form.pincode.trim() || undefined,
          propertyType: form.propertyType,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || "Failed to add project"); setBusy(false); return; }
      onCreated(d.site || {
        id: d.id,
        customer_id: Number(customerId),
        site_code: d.siteCode,
        name: form.name.trim(),
        address: form.address.trim() || form.city.trim() || "Address pending",
        city: form.city.trim() || "",
        state: form.state || "Tamil Nadu",
        pincode: form.pincode.trim() || "",
      });
    } catch (e: any) {
      setErr(e?.message || "Network error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="qcc-backdrop" onClick={onClose}>
      <div className="qcc-dialog" onClick={(e) => e.stopPropagation()}>
        <header className="qcc-header">
          <div>
            <small>NEW PROJECT</small>
            <h3>Add Project {customerName ? `for ${customerName}` : ""}</h3>
          </div>
          <button className="qcc-close" onClick={onClose} title="Close">×</button>
        </header>
        <div className="qcc-body">
          <p className="qcc-hint">Add a new site/project location for this customer. It will be immediately selected for this quotation.</p>
          {err && <div className="qcc-err">{err}</div>}
          <div className="qcc-form">
            <label className="qcc-field">
              <span>Project name ★</span>
              <input
                autoFocus
                placeholder="e.g. Erode Residence"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </label>
            <label className="qcc-field">
              <span>Property type</span>
              <select value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })}>
                {["Villa", "Apartment", "Independent House", "Commercial", "Office", "Hotel", "Other"].map((x) => (
                  <option key={x} value={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="qcc-field">
              <span>Address</span>
              <input
                placeholder="e.g. Thindal"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </label>
            <label className="qcc-field">
              <span>City</span>
              <input
                placeholder="e.g. Erode"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </label>
            <label className="qcc-field">
              <span>Pincode</span>
              <input
                placeholder="e.g. 638012"
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </label>
          </div>
        </div>
        <div className="qcc-actions">
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            type="button"
            className="primary"
            disabled={busy || !form.name.trim()}
            onClick={submit}
          >
            {busy ? "Saving…" : "Save project"}
          </button>
        </div>
      </div>
    </div>
  );
}

function QuickEditContact({
  customerId,
  initialContact,
  onSaved,
  onClose,
}: {
  customerId: string;
  initialContact: {
    name: string;
    phone: string;
    email?: string;
  };
  onSaved: (updated: { name: string; phone: string; email?: string }) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({
    name: initialContact.name || "",
    phone: initialContact.phone || "",
    email: initialContact.email || "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    if (!form.name.trim()) { setErr("Contact name is required"); return; }
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/customers", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "quickContact",
          id: Number(customerId),
          contactName: form.name.trim(),
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || "Failed to update contact"); setBusy(false); return; }
      onSaved(form);
    } catch (e: any) {
      setErr(e?.message || "Network error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="qcc-backdrop" onClick={onClose}>
      <div className="qcc-dialog" onClick={(e) => e.stopPropagation()}>
        <header className="qcc-header">
          <div>
            <small>CONTACT DETAILS</small>
            <h3>Edit Contact</h3>
          </div>
          <button className="qcc-close" onClick={onClose} title="Close">×</button>
        </header>
        <div className="qcc-body">
          <p className="qcc-hint">Update contact person details for this customer and quotation.</p>
          {err && <div className="qcc-err">{err}</div>}
          <div className="qcc-form">
            <label className="qcc-field">
              <span>Primary contact person ★</span>
              <input
                autoFocus
                placeholder="e.g. Vivek Thulasiappan"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </label>
            <label className="qcc-field">
              <span>Contact phone</span>
              <input
                type="tel"
                inputMode="tel"
                placeholder="e.g. +91 97888 84222"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </label>
            <label className="qcc-field">
              <span>Contact email</span>
              <input
                type="email"
                inputMode="email"
                placeholder="e.g. name@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </label>
          </div>
        </div>
        <div className="qcc-actions">
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            type="button"
            className="primary"
            disabled={busy || !form.name.trim()}
            onClick={submit}
          >
            {busy ? "Saving…" : "Save contact"}
          </button>
        </div>
      </div>
    </div>
  );
}

export const DEFAULT_COMPANY_DETAILS: Record<string, string> = TECHOMIE_COMPANY_DETAILS;

// Category A / B are the two NOVIQ supplier lines (see lib/dealer-pricing.ts).
export function isCategoryAItem(item: any): boolean {
  if (!item) return false;
  const name = String(item.name || "").toLowerCase();
  const series = String(item.series || "").toLowerCase();
  const brand = String(item.brand || "").toLowerCase();
  const sku = String(item.sku || "").toUpperCase();
  const supplierSku = String(item.supplierSku || item.supplier_sku || "").toUpperCase();
  const source = String(item.source || "").toLowerCase();
  const image = String(item.image || item.image_key || "").toLowerCase();
  const desc = String(item.description || item.short_description || "").toLowerCase();
  const text = `${name} ${series} ${brand} ${sku} ${supplierSku} ${source} ${desc}`;

  return (
    series.includes("titan") ||
    name.includes("titan") ||
    series.includes("luxeray") ||
    name.includes("luxeray") ||
    sku.startsWith("PN-") ||
    sku.startsWith("PH-") ||
    sku.startsWith("NQ-PH-") ||
    sku.startsWith("NQ-CA-") ||
    sku.includes("-TT-") ||
    sku.includes("-LX-") ||
    supplierSku.startsWith("PN-") ||
    image.includes("/cat-a/") ||
    String(item.attributes?.dealerSupplier || "").toUpperCase() === "A"
  );
}

export function isCategoryBItem(item: any): boolean {
  if (!item) return false;
  if (isCategoryAItem(item)) return false;
  const name = String(item.name || "").toLowerCase();
  const series = String(item.series || "").toLowerCase();
  const brand = String(item.brand || "").toLowerCase();
  const sku = String(item.sku || "").toUpperCase();
  const category = String(item.category || "").toLowerCase();
  const subcategory = String(item.subcategory || "").toLowerCase();
  const source = String(item.source || "").toLowerCase();
  const text = `${name} ${series} ${brand} ${sku} ${category} ${subcategory} ${source}`;

  return (
    String(item.attributes?.dealerSupplier || "").toUpperCase() === "B" ||
    text.includes("fan") ||
    name.includes("fan") ||
    series.includes("fan") ||
    category.includes("fan") ||
    subcategory.includes("fan") ||
    series.includes("royal edge") ||
    series.includes("edge") ||
    series.includes("touch") ||
    sku.includes("-RE-") ||
    sku.includes("-EDG-") ||
    sku.includes("-TP-") ||
    category.includes("smart switches")
  );
}

// Main dealership flat rate; replaced by the admin's live rate once /api/settings loads.
let mainDealerRate = 45;
export const getMainDealerRate = () => mainDealerRate;

export function getDealerItemDiscount(item: any, dealerTier: string = "sub_dealer", quoteGrossValue: number = 0): number {
  if (dealerTier === "main_dealer") return mainDealerRate;
  if (dealerTier === "authorized") {
    if (isCategoryAItem(item)) return 40;
    if (isCategoryBItem(item)) return 30;
    return 0;
  }
  if (dealerTier === "sub_dealer") {
    // 20% discount if order value to Techomie is below ₹2,00,000, and 25% if above ₹2,00,000
    return quoteGrossValue > 200000 ? 25 : 20;
  }
  return 0;
}

// Staff: the link a dealer opens to copy this quotation into their own
// account, with the dealer copies made from it so far.
function DealerShareModal({ quote, onClose }: { quote: R; onClose: () => void }) {
  const [share, setShare] = useState<R | null>(null),
    [copies, setCopies] = useState<R[]>([]),
    [busy, setBusy] = useState(true),
    [note, setNote] = useState("");
  const link = share?.token && typeof window !== "undefined" ? `${window.location.origin}/quotations/shared/${share.token}` : "";
  const call = async (action: string, extra: R = {}) => {
    setBusy(true);
    setNote("");
    try {
      const r = await fetch("/api/quotations/share", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, id: quote.id, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Unable to update the link");
      setShare(d.share);
      if (action === "revoke") setNote("Link stopped. Dealers who open it now see that it is no longer active.");
      if (extra.renew) setNote("New link made. The old link no longer works.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Unable to update the link");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let off = false;
    fetch(`/api/quotations/share?id=${quote.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (off) return;
        setCopies(d.copies || []);
        if (d.share) {
          setShare(d.share);
          setBusy(false);
        } else call("share");
      })
      .catch(() => !off && setBusy(false));
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per quotation
  }, [quote.id]);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied. Paste it in WhatsApp or email to your dealer.");
    } catch {
      setNote("Select the link and copy it.");
    }
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Quotation ${quote.number} – open this link and copy it into your dealer account: ${link}`)}`;
  return createPortal(
    <div className="qcc-backdrop qdshare-backdrop" role="presentation" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- keeps clicks inside the dialog from closing it */}
      <div className="qcc-dialog qdshare" role="dialog" aria-modal="true" aria-label="Share with a dealer" tabIndex={-1} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
        <header>
          <div>
            <small>{quote.number}</small>
            <h2>Share with a dealer</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <p>
          A signed-in dealer who opens this link sees the items and prices (never your buying cost) and can copy the
          quotation into their own account. Their copy carries their company name, logo and bank details, and their own
          discounts. This quotation is not changed.
        </p>
        {share ? (
          <>
            <div className="qdshare-link">
              <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="primary" onClick={copyLink} disabled={busy}>Copy link</button>
            </div>
            <div className="qdshare-actions">
              <a href={whatsapp} target="_blank" rel="noreferrer">Send on WhatsApp</a>
              <a href={link} target="_blank" rel="noreferrer">Open as dealer sees it</a>
              <button type="button" onClick={() => call("share", { renew: true })} disabled={busy}>New link</button>
              <button type="button" className="danger" onClick={() => call("revoke")} disabled={busy}>Stop sharing</button>
            </div>
          </>
        ) : (
          <div className="qdshare-actions">
            <button type="button" className="primary" onClick={() => call("share")} disabled={busy}>{busy ? "Making link…" : "Make dealer link"}</button>
          </div>
        )}
        {note && <p className="qdshare-note">{note}</p>}
        <section>
          <h3>Dealer copies ({copies.length})</h3>
          {copies.length ? (
            <ul>
              {copies.map((c, i) => (
                <li key={i}>
                  <b>{c.company}</b>
                  <span>{c.number} · {c.status} · {new Date(c.created_at).toLocaleDateString("en-IN")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <small>No dealer has copied it yet.</small>
          )}
        </section>
      </div>
    </div>,
    document.body,
  );
}

function QuickEditCompanyDetails({
  snap,
  onSave,
  onClose,
}: {
  snap: R;
  onSave: (updatedCompany: R) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<R>({
    ...DEFAULT_COMPANY_DETAILS,
    ...(snap.company || {}),
  });
  const [tab, setTab] = useState<"general" | "address" | "bank">("general");

  const update = (k: string, v: string) => setForm((prev) => ({ ...prev, [k]: v }));

  const submit = () => {
    onSave(form);
    onClose();
  };

  const resetDefaults = () => {
    setForm({ ...DEFAULT_COMPANY_DETAILS });
  };

  return (
    <div className="qcc-backdrop" onClick={onClose}>
      <div className="qcc-dialog" style={{ width: "min(640px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
        <header className="qcc-header">
          <div>
            <small>PROPOSAL ISSUER &amp; BRANDING</small>
            <h3>Proposal Company &amp; Contact Details</h3>
          </div>
          <button className="qcc-close" onClick={onClose} title="Close">×</button>
        </header>

        <div style={{ display: "flex", borderBottom: "1px solid #e2e8f0", background: "#f8fafc", padding: "0 18px" }}>
          {[
            { id: "general", label: "🏢 Company & Contact" },
            { id: "address", label: "📍 Address & Tax" },
            { id: "bank", label: "💳 Bank & Remittance" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              style={{
                background: "none",
                border: "none",
                borderBottom: tab === t.id ? "2px solid #0284c7" : "2px solid transparent",
                color: tab === t.id ? "#0284c7" : "#64748b",
                fontWeight: tab === t.id ? 700 : 500,
                fontSize: "12px",
                padding: "10px 14px",
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="qcc-body" style={{ maxHeight: "65vh", overflowY: "auto", padding: "18px 22px" }}>
          <p className="qcc-hint" style={{ marginBottom: "14px" }}>
            Changes made here apply to this quotation proposal's header, footer, contact numbers, and bank details.
          </p>

          {tab === "general" && (
            <div className="qcc-form">
              <label className="qcc-field">
                <span>Company / Dealership Name ★</span>
                <input
                  autoFocus
                  placeholder="e.g. Apex Smart Living / Techomie Partner"
                  value={form.displayName || ""}
                  onChange={(e) => update("displayName", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Tagline / Subtitle</span>
                <input
                  placeholder="e.g. Smart Homes • Security • Automation"
                  value={form.tagline || ""}
                  onChange={(e) => update("tagline", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Phone / Helpline ★</span>
                <input
                  placeholder="e.g. 07598883121 or +91 98765 43210"
                  value={form.phone || ""}
                  onChange={(e) => update("phone", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>WhatsApp Business Number</span>
                <input
                  placeholder="e.g. 07598883121"
                  value={form.whatsapp || ""}
                  onChange={(e) => update("whatsapp", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Official Contact Email ★</span>
                <input
                  type="email"
                  placeholder="e.g. info@apexsmart.com"
                  value={form.email || ""}
                  onChange={(e) => update("email", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Official Website URL</span>
                <input
                  placeholder="https://www.techomie.com/"
                  value={form.website || ""}
                  onChange={(e) => update("website", e.target.value)}
                />
              </label>
            </div>
          )}

          {tab === "address" && (
            <div className="qcc-form">
              <label className="qcc-field">
                <span>Company GSTIN</span>
                <input
                  placeholder="e.g. 33GIMPP4721H1Z2"
                  value={form.gstin || ""}
                  onChange={(e) => update("gstin", e.target.value.toUpperCase())}
                />
              </label>
              <label className="qcc-field">
                <span>Office / Showroom Address</span>
                <input
                  placeholder="e.g. 356/2, Church Rd, Sri Murugan Nagar"
                  value={form.address || ""}
                  onChange={(e) => update("address", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>City</span>
                <input
                  placeholder="e.g. Coimbatore"
                  value={form.city || ""}
                  onChange={(e) => update("city", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>State</span>
                <input
                  placeholder="e.g. Tamil Nadu"
                  value={form.state || ""}
                  onChange={(e) => update("state", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Postal / PIN Code</span>
                <input
                  placeholder="e.g. 641048"
                  value={form.pincode || ""}
                  onChange={(e) => update("pincode", e.target.value)}
                />
              </label>
            </div>
          )}

          {tab === "bank" && (
            <div className="qcc-form">
              <label className="qcc-field">
                <span>Beneficiary / Account Name</span>
                <input
                  placeholder="e.g. Techomie Smart Devices"
                  value={form.bankAccountName || ""}
                  onChange={(e) => update("bankAccountName", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Bank Name</span>
                <input
                  placeholder="e.g. Bank of India"
                  value={form.bankName || ""}
                  onChange={(e) => update("bankName", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Account Number</span>
                <input
                  placeholder="e.g. 824320110000389"
                  value={form.bankAccountNumber || ""}
                  onChange={(e) => update("bankAccountNumber", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>IFSC Code</span>
                <input
                  placeholder="e.g. BKID0008243"
                  value={form.bankIfsc || ""}
                  onChange={(e) => update("bankIfsc", e.target.value.toUpperCase())}
                />
              </label>
              <label className="qcc-field">
                <span>Bank Branch</span>
                <input
                  placeholder="e.g. Peelamedu, Coimbatore"
                  value={form.bankBranch || ""}
                  onChange={(e) => update("bankBranch", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>Account Type</span>
                <input
                  placeholder="e.g. Current Account"
                  value={form.accountType || ""}
                  onChange={(e) => update("accountType", e.target.value)}
                />
              </label>
              <label className="qcc-field">
                <span>UPI ID / VPA</span>
                <input
                  placeholder="e.g. 7598883121@ybl"
                  value={form.upiId || ""}
                  onChange={(e) => update("upiId", e.target.value)}
                />
              </label>
            </div>
          )}
        </div>

        <div className="qcc-actions" style={{ justifyContent: "space-between" }}>
          <button
            type="button"
            onClick={resetDefaults}
            style={{ color: "#64748b", background: "none", border: "1px solid #cbd5e1" }}
            title="Reset this proposal to standard Techomie details"
          >
            ↺ Techomie Defaults
          </button>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="primary"
              onClick={submit}
            >
              ✓ Apply to Proposal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const money = (n: any) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(n || 0));
const wholeQty = (value: any) => Math.max(1, Math.round(Number(value) || 1));
const today = () => new Date().toISOString().slice(0, 10);
const later = (n: number) =>
  new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const roomNames = [
  "Living Room",
  "Dining",
  "Kitchen",
  "Master Bedroom",
  "Bedroom",
  "Bathroom",
  "Balcony",
  "Foyer",
  "Office",
  "Outdoor",
  "Other",
];
const quotationTypes = [
  "Detailed Smart Home Proposal",
  "Compact Commercial Quotation",
  "Budgetary / Mock Quotation",
  "Dealer / B2B Confidential Quotation",
  "Revision / Variation Quotation",
];
const normalizeQuantities = (snapshot: R) => {
  const normalized = structuredClone(snapshot || {});
  if (!Array.isArray(normalized.floors) || normalized.floors.length === 0) {
    normalized.floors = [
      {
        name: "Ground Floor",
        rooms: [{ name: "Living Room", note: "", items: [] }],
      },
    ];
  }
  if (!Array.isArray(normalized.projectItems)) {
    normalized.projectItems = [];
  }
  if (!Array.isArray(normalized.paymentPlan) || normalized.paymentPlan.length === 0) {
    normalized.paymentPlan = [
      { name: "Advance", percent: 50, condition: "Order confirmation & procurement" },
      { name: "Inception of Installation", percent: 20, condition: "On arrival of hardware at site" },
      { name: "On Handover", percent: 20, condition: "After system testing & commissioning" },
      { name: "One Month After Handover", percent: 10, condition: "Final sign-off & retention" },
    ];
  }
  if (!normalized.details || typeof normalized.details !== "object") {
    normalized.details = {
      title: normalized.customerName ? `${normalized.customerName} Smart Home Proposal` : "Smart Home Automation Proposal",
      quoteType: quotationTypes[0],
      projectType: "Villa",
      quoteDate: today(),
      validUntil: later(30),
      introduction: "We are pleased to present a premium smart-home automation proposal for your property.",
      internalNotes: typeof snapshot?.details === "string" ? snapshot.details : "",
    };
  } else {
    normalized.details.title = normalized.details.title || (normalized.customerName ? `${normalized.customerName} Smart Home Proposal` : "Smart Home Automation Proposal");
    normalized.details.quoteType = normalized.details.quoteType || quotationTypes[0];
    normalized.details.projectType = normalized.details.projectType || "Villa";
    normalized.details.quoteDate = normalized.details.quoteDate || today();
    normalized.details.validUntil = normalized.details.validUntil || later(30);
  }
  normalized.taxMode = normalized.taxMode || "GST";
  normalized.warranty = normalized.warranty || "Techomie Smart Products: 2+4 Years Warranty (2 Years Full Replacement + 4 Years Service Warranty)\nRoyal Edge & Edge Series Switches: 10+10 Years Warranty (10 Years Full Replacement + 10 Years Service Warranty)";

  for (const floor of normalized.floors) {
    if (!Array.isArray(floor.rooms)) floor.rooms = [];
    for (const room of floor.rooms) {
      if (!Array.isArray(room.items)) room.items = [];
      for (const item of room.items) item.qty = wholeQty(item.qty);
    }
  }
  for (const item of normalized.projectItems) item.qty = wholeQty(item.qty);
  return normalized;
};
const scopeSectionLabels: Record<string, string> = {
  requirementSummary: "Requirement summary",
  proposedSolution: "Proposed solution",
  supply: "Scope of supply",
  installation: "Scope of installation",
  prerequisites: "Technical prerequisites",
  assumptions: "Assumptions",
  responsibilities: "Customer responsibilities",
  exclusions: "Exclusions",
  deliveryTimeline: "Delivery timeline",
  installationTimeline: "Installation timeline",
  testing: "Testing and configuration",
  handover: "Handover and training",
  support: "After-sales support",
};

interface SwitchSpecs {
  moduleSize: string;
  switches: string;
  fan: string;
  hasHvSwitch: boolean;
  hasAny16A: boolean;
  plugs: string;
}

function parseSwitchSpecs(name?: string, attrs: Record<string, any> = {}): SwitchSpecs {
  const normName = name || "";

  // 1. Module Size:
  let moduleSize = attrs.module || "";
  if (!moduleSize || moduleSize === "-" || moduleSize === "Per Icon") {
    const m = normName.match(/(\d+)\s*M(?:odule)?\b/i);
    if (m) moduleSize = m[1];
  }
  moduleSize = String(moduleSize || "").replace(/M$/i, "").trim();

  // 2. Switches (gang count):
  let switches = "";
  const sw = normName.match(/(\d+)\s*Switch/i);
  if (sw) {
    switches = sw[1];
  } else if (/Door\s*Bell|Bell\b/i.test(normName)) {
    switches = "Bell";
  } else if (/Curtain/i.test(normName)) {
    switches = "Curtain";
  } else if (/Scene/i.test(normName)) {
    switches = "Scene";
  } else if (/Dimmer/i.test(normName)) {
    switches = "Dimmer";
  } else {
    switches = "0";
  }

  // 3. Fan count:
  let fan = "0";
  const fn = normName.match(/(\d+)\s*Fan/i);
  if (fn) {
    fan = fn[1];
  } else if (/\bFan\b/i.test(normName)) {
    fan = "1";
  }

  // 4. HV switch (16A heavy duty switch) vs any 16A load:
  const hasHvSwitch =
    /(\d+)-16A/i.test(normName) ||
    /16A\s*Switch/i.test(normName) ||
    /\bHV\s*Switch\b/i.test(normName) ||
    /\bHeavy\b/i.test(normName);
  const hasAny16A = hasHvSwitch || /\b16A\b/i.test(normName) || /\bHV\b/i.test(normName);

  // 5. Plug / Socket count:
  let plugs = "0";
  const pl = normName.match(/(\d+)\s*Socket/i);
  if (pl) {
    plugs = pl[1];
  } else if (/Socket|Plug/i.test(normName)) {
    plugs = "1";
  }

  return { moduleSize, switches, fan, hasHvSwitch, hasAny16A, plugs };
}

// Copies a quotation (or one of its earlier revisions) into a new draft with
// its own quotation number, revision 0.
async function cloneQuotation(id: number, revision?: number | null) {
  const r = await fetch("/api/quotations", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, action: "duplicate", ...(revision != null ? { revision } : {}) }),
    }),
    d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Unable to clone quotation");
  return d as { id: number; number: string };
}
export default function QuotationsModule({
  role,
  initialFilter,
  currentUser,
}: {
  role: string;
  initialFilter?: R;
  currentUser?: any;
}) {
  const [view, setView] = useState<"list" | "quote">(
    initialFilter?.id || initialFilter?.action === "create" ? "quote" : "list"
  ),
    [rows, setRows] = useState<R[]>([]),
    [filters, setFilters] = useState<R>({}),
    [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [pages, setPages] = useState(1),
    [selected, setSelected] = useState<number | null>(initialFilter?.id ? Number(initialFilter.id) : null),
    [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await fetch(
          `/api/quotations?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}&page=${page}`,
        );
      if (!r.ok) {
        if (r.status === 401) {
          setMsg("Your session has expired. Please sign in again.");
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("techomie-auth-expired"));
          }
          return;
        }
        const d = await r.json().catch(() => ({}));
        setMsg(d.error || `Failed to load quotations (${r.status})`);
        return;
      }
      const d = await r.json();
      setRows(d.quotations || []);
      setFilters(d.filters || {});
      setPages(d.pagination?.pages || 1);
    } catch (e: any) {
      setMsg(e?.message || "Failed to connect to server");
    }
  }, [q, status, page]);
  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);
  const open = (id: number) => {
    setSelected(id);
    setView("quote");
  };
  return view === "list" ? (
    <div className="qmodule">
      <header>
        <div>
          <small>{role === "dealer" ? "DEALER PORTAL" : "SALES DOCUMENTS"}</small>
          <h1>{role === "dealer" ? "My Quotations" : "Quotations"}</h1>
          <p>
            {role === "dealer"
              ? "Create client quotations, customize room-by-room smart automation, and generate PDF proposals."
              : "Persistent proposals, pricing snapshots, revisions, approvals and project conversion."}
          </p>
        </div>
        <button
          className="primary"
          onClick={() => {
            setSelected(null);
            setView("quote");
          }}
        >
          ＋ New quotation
        </button>
      </header>
      {msg && (
        <div
          className="qnotice"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <span>{msg}</span>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {(msg.toLowerCase().includes("401") ||
              msg.toLowerCase().includes("session") ||
              msg.toLowerCase().includes("unauthorized")) && (
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/";
                }}
                style={{
                  background: "#0284c7",
                  color: "#ffffff",
                  border: 0,
                  borderRadius: "6px",
                  padding: "5px 14px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Sign In Again
              </button>
            )}
            <button
              type="button"
              onClick={() => setMsg("")}
              style={{
                background: "transparent",
                border: 0,
                color: "#94a3b8",
                fontSize: "16px",
                cursor: "pointer",
                lineHeight: 1,
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}
      <div className="qlisttools">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search quote, customer, phone, project, salesperson or item"
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {[
            "Draft",
            "Pending Internal Approval",
            "Sent",
            "Viewed",
            "Negotiation",
            "Revision Required",
            "Accepted",
            "Rejected",
            "Expired",
            "Cancelled",
            "Converted to Project",
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button
          onClick={() => {
            setStatus("Draft");
            setQ("");
          }}
        >
          My Drafts
        </button>
        <button onClick={() => setStatus("Accepted")}>Accepted</button>
        <button
          onClick={() => {
            const csv = [
                "Quote,Revision,Customer,Project,Date,Validity,Sales,Total,Status",
                ...rows.map((x) =>
                  [
                    x.number,
                    x.revision,
                    x.customer_name,
                    x.site_name,
                    x.quote_date,
                    x.valid_until,
                    x.sales_name,
                    x.total,
                    x.status,
                  ].join(","),
                ),
              ].join("\n"),
              a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([csv]));
            a.download = "Techomie-Quotations.csv";
            a.click();
          }}
        >
          Export
        </button>
      </div>
      <div className="qlist">
        <div className={`qrow qhead ${role === "admin" || role === "dealer" ? "admin" : ""}`}>
          <span>Quote</span>
          <span>Customer / Project</span>
          <span>Date / Validity</span>
          <span>{role === "dealer" ? "Consultant" : "Salesperson"}</span>
          <span>Total</span>
          {role === "admin" && <span>Profit</span>}
          {role === "dealer" && <span>Your Margin</span>}
          <span>Status</span>
          <span>Actions</span>
        </div>
        {rows.map((x) => (
          <div className={`qrow ${role === "admin" || role === "dealer" ? "admin" : ""}`} key={x.id} onClick={() => open(x.id)}>
            <span>
              <b>{x.number}</b>
              <small className="qrevtag">Rev {x.revision || 0}</small>
            </span>
            <span>
              <b>{x.customer_name}</b>
              <small>
                {x.site_name} · {x.city || ""}
              </small>
            </span>
            <span>
              {x.quote_date || "—"}
              <small>Valid {x.valid_until || "—"}</small>
            </span>
            <span>{x.sales_name || x.created_name}</span>
            <strong>{money(x.total)}</strong>
            {role === "admin" && (
              <span className="qadmin-profit-cell" title="Gross Profit (Admin Only)">
                <b style={{ color: (x.profit ?? 0) >= 0 ? "#059669" : "#dc2626" }}>
                  {money(x.profit ?? 0)}
                </b>
                <small style={{ color: "#64748b" }}>
                  {x.margin != null ? `${x.margin}% margin` : "—"}
                </small>
              </span>
            )}
            {role === "dealer" && (
              <span className="qdealer-margin-cell" title="Your Margin (Selling Total - Purchase with GST)">
                <b style={{ color: (x.dealer_profit ?? 0) >= 0 ? "#15803d" : "#dc2626" }}>
                  {money(x.dealer_profit ?? 0)}
                </b>
                <small style={{ color: "#166534", fontWeight: 600 }}>
                  {x.dealer_margin != null ? `${x.dealer_margin}% margin` : "—"}
                </small>
              </span>
            )}
            <em className={String(x.status).toLowerCase().replaceAll(" ", "-")}>
              {x.status}
            </em>
            <span className="qquick">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  open(x.id);
                }}
              >
                Open
              </button>
              <button
                title="Clone into a new draft quotation"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (!confirm(`Clone quotation ${x.number || x.id} into a new draft?`)) return;
                  try {
                    const d = await cloneQuotation(x.id);
                    setMsg(`Cloned ${x.number} as ${d.number}`);
                    open(d.id);
                  } catch (err) {
                    setMsg(err instanceof Error ? err.message : "Unable to clone quotation");
                  }
                }}
              >
                ⧉ Clone
              </button>
              {role === "admin" && (
                <button
                  className="qdelbtn"
                  title="Permanently delete quotation"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!confirm(`Permanently delete quotation ${x.number || x.id}? This action cannot be undone.`)) return;
                    const r = await fetch(`/api/quotations?id=${x.id}`, { method: "DELETE" });
                    const d = await r.json();
                    if (r.ok) {
                      load();
                    } else {
                      alert(d.error || "Unable to delete quotation");
                    }
                  }}
                >
                  🗑 Delete
                </button>
              )}
            </span>
          </div>
        ))}
      </div>
      <div className="qpager">
        <button disabled={page <= 1} onClick={() => setPage((x) => x - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {pages}
        </span>
        <button disabled={page >= pages} onClick={() => setPage((x) => x + 1)}>
          Next
        </button>
      </div>
    </div>
  ) : (
    <div className="quotationroute">
      {/* Without this, errors such as a failed "Convert to project" were never shown. */}
      {msg && (
        <div className="qnotice" role="status">
          {msg}
        </div>
      )}
      <QuoteWorkspace
        id={selected}
        role={role}
        currentUser={currentUser}
        filters={filters}
        initialCustomerId={initialFilter?.customerId ? String(initialFilter.customerId) : undefined}
        close={() => {
          setMsg("");
          setView("list");
          setSelected(null);
        }}
        notify={setMsg}
        onCreated={setSelected}
      />
    </div>
  );
}
export function QuotationWorkspaceRoute({
  quotationId = null,
  mode = "edit",
}: {
  quotationId?: number | null;
  mode?: "new" | "edit" | "preview" | "revisions";
}) {
  const [id, setId] = useState<number | null>(quotationId),
    [role, setRole] = useState(""),
    [userData, setUserData] = useState<any>(null),
    [filters, setFilters] = useState<R | null>(null),
    [message, setMessage] = useState("");
  useEffect(() => {
    Promise.all([fetch("/api/auth/me"), fetch("/api/quotations?limit=100")])
      .then(async ([authResponse, quotationResponse]) => {
        const read = async (response: Response) => {
            const body = await response.text();
            try {
              return JSON.parse(body);
            } catch {
              return { error: body || response.statusText };
            }
          },
          auth = await read(authResponse),
          quotations = await read(quotationResponse);
        if (!authResponse.ok) throw new Error(auth.error || "Sign in required");
        if (!quotationResponse.ok)
          throw new Error(quotations.error || "Unable to load quotation data");
        setRole(auth.user?.role || "sales");
        setUserData(auth.user);
        setFilters(quotations.filters || {});
      })
      .catch((error) => setMessage(error.message));
  }, []);
  if (!filters || !role)
    return (
      <div className="qloading">
        <p>{message || "Loading quotation workspace…"}</p>
        {message && <button onClick={() => window.location.href = "/"}>Return to sign in</button>}
      </div>
    );
  return (
    <div className="quotationroute">
      {message && <div className="qnotice">{message}</div>}
      <QuoteWorkspace
        id={id}
        role={role}
        currentUser={userData}
        filters={filters}
        initialTab={
          mode === "preview"
            ? "Preview & Send"
            : mode === "revisions"
              ? "Revisions"
              : "Customer & Project"
        }
        close={() => {
          window.location.href = "/?module=Quotations";
        }}
        notify={setMessage}
        onCreated={(createdId) => {
          setId(createdId);
          window.history.replaceState({}, "", `/quotations/${createdId}/edit`);
        }}
      />
    </div>
  );
}
function QuoteWorkspace({
  id,
  role,
  currentUser,
  filters,
  close,
  notify,
  onCreated,
  initialTab = "Customer & Project",
  initialCustomerId,
}: {
  id: number | null;
  role: string;
  currentUser?: any;
  filters: R;
  close: () => void;
  notify: (s: string) => void;
  onCreated: (id: number) => void;
  initialTab?: string;
  initialCustomerId?: string;
}) {
  const [dealerTier, setDealerTier] = useState<"main_dealer" | "authorized" | "sub_dealer">(
    currentUser?.permissions?.dealerTier || currentUser?.dealerTier || "sub_dealer"
  );
  const [dealerCompany, setDealerCompany] = useState<R>(
    currentUser?.permissions?.dealership || currentUser?.dealership || {}
  );
  const [quote, setQuote] = useState<R | null>(null),
    [snap, setSnap] = useState<R>({
      details: {
        title: "",
        quoteType: quotationTypes[0],
        projectType: "Villa",
        quoteDate: today(),
        validUntil: later(30),
        introduction:
          "We are pleased to present a premium smart-home automation proposal for your property.",
        internalNotes: "",
      },
      floors: [
        {
          name: "Ground Floor",
          rooms: [{ name: "Living Room", note: "", items: [] }],
        },
      ],
      projectItems: [],
      paymentPlan: [
        { name: "Advance", percent: 50, condition: "Order confirmation & procurement" },
        { name: "Inception of Installation", percent: 20, condition: "On arrival of hardware at site" },
        { name: "On Handover", percent: 20, condition: "After system testing & commissioning" },
        { name: "One Month After Handover", percent: 10, condition: "Final sign-off & retention" },
      ],
      terms: "",
      warranty: "Techomie Smart Products: 2+4 Years Warranty (2 Years Full Replacement + 4 Years Service Warranty)\nRoyal Edge & Edge Series Switches: 10+10 Years Warranty (10 Years Full Replacement + 10 Years Service Warranty)",
      taxMode: "GST",
      company: { ...DEFAULT_COMPANY_DETAILS },
    }),
    [tab, setTab] = useState(initialTab),
    [save, setSave] = useState("Saved"),
    [dirty, setDirty] = useState(false),
    [picker, setPicker] = useState<R | null>(null),
    [activity, setActivity] = useState<R[]>([]),
    [revisions, setRevisions] = useState<R[]>([]),
    [files, setFiles] = useState<R[]>([]),
    // An earlier revision opened read-only from the revision history.
    [viewRevision, setViewRevision] = useState<number | null>(null),
    [newMode, setNewMode] = useState(!id),
    [customerId, setCustomerId] = useState(initialCustomerId || ""),
    [siteId, setSiteId] = useState(""),
    [salesId, setSalesId] = useState(""),
    [creating, setCreating] = useState(false),
    [branding, setBranding] = useState<R>({}),
    // A sent or accepted quote is locked, but the PDF design can still be
    // switched for viewing and downloading. This choice is not saved.
    [viewDesign, setViewDesign] = useState(""),
    [pdfGenerating, setPdfGenerating] = useState(false),
    [showCompanyModal, setShowCompanyModal] = useState(false),
    [showDealerShare, setShowDealerShare] = useState(false),
    [showConvert, setShowConvert] = useState(false),
    [localCustomers, setLocalCustomers] = useState<R[]>([]),
    [localSites, setLocalSites] = useState<R[]>([]),
    [localFilters, setLocalFilters] = useState<R>({});
  const [createError, setCreateError] = useState("");
  const timer = useRef<any>(null);
  const allFilters = {
    customers: localFilters.customers || filters.customers || [],
    sites: [...(localFilters.sites || filters.sites || []), ...localSites],
    users: localFilters.users || filters.users || [],
  };
  const customers = [
    ...allFilters.customers,
    ...localCustomers.filter((lc: R) => !allFilters.customers.some((fc: R) => String(fc.id) === String(lc.id))),
  ];
  const cleanPhone = (p?: string) => (p || "").replace(/[^0-9]/g, "").slice(-10);
  const currCustomer = customers.find((c: R) => String(c.id) === String(customerId));
  const targetPhone = cleanPhone(currCustomer?.phone);

  const sites = allFilters.sites.filter((s: R) => {
    if (String(s.customer_id) === String(customerId)) return true;
    if (targetPhone) {
      if (s.contact_phone && cleanPhone(s.contact_phone) === targetPhone) return true;
      const owner = customers.find((c: R) => String(c.id) === String(s.customer_id));
      if (owner && cleanPhone(owner.phone) === targetPhone) return true;
    }
    return false;
  });
  const totals = useMemo(() => calc(snap, dealerTier, role), [snap, dealerTier, role]);
  const load = useCallback(async () => {
    if (!id) return;
    const r = await fetch(
        `/api/quotations/workspace?id=${id}${viewRevision != null ? `&revision=${viewRevision}` : ""}`,
      ),
      d = await r.json();
    if (r.ok) {
      setQuote(d.quotation);
      const normalizedSnap = normalizeQuantities(d.quotation.snapshot);
      if (!normalizedSnap.company || Object.keys(normalizedSnap.company).length === 0) {
        normalizedSnap.company = { ...DEFAULT_COMPANY_DETAILS };
      }
      setSnap(normalizedSnap);
      setCustomerId(String(d.quotation.customer_id));
      setSiteId(String(d.quotation.site_id));
      setSalesId(String(d.quotation.sales_id || d.quotation.created_by || ""));
      setActivity(d.activities || []);
      setRevisions(d.revisions || []);
      setFiles(d.files || []);
      if (d.filters) setLocalFilters(d.filters);
      setNewMode(false);
      setDirty(false);
    } else notify(d.error);
  }, [id, viewRevision]);
  useEffect(() => {
    load();
  }, [load]);
  const grossValue = useMemo(() => {
    return (snap.floors || [])
      .flatMap((f: R) => (f.rooms || []).flatMap((r: R) => r.items || []))
      .concat(snap.projectItems || [])
      .reduce((a: number, x: R) => a + Number(x.price || 0) * (wholeQty(x.qty) || 1), 0);
  }, [snap]);

  const applyDealerDiscountsToAll = () => {
    const updatedFloors = JSON.parse(JSON.stringify(snap.floors || []));
    for (const f of updatedFloors) {
      for (const r of f.rooms || []) {
        for (const it of r.items || []) {
          it.discount = getDealerItemDiscount(it, dealerTier, grossValue);
        }
      }
    }
    const updatedProjectItems = (snap.projectItems || []).map((it: R) => ({
      ...it,
      discount: getDealerItemDiscount(it, dealerTier, grossValue),
    }));
    setSnap({ ...snap, floors: updatedFloors, projectItems: updatedProjectItems });
    setDirty(true);
    notify(
      `Dealer discounts applied: ${
        dealerTier === "main_dealer"
          ? `Main Dealership (${mainDealerRate}% on every product)`
          : dealerTier === "authorized"
          ? "Authorised Partner Tier (up to 40% on eligible NOVIQ product categories)"
          : grossValue > 200000
          ? "25% volume discount applied across all items (> ₹2 Lakhs)"
          : "20% sub-dealer discount applied across all items"
      }`
    );
  };

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.dealer?.discountRules?.tier === "main_dealer" && Number.isFinite(Number(d.dealer.discountRules.rate)))
          mainDealerRate = Number(d.dealer.discountRules.rate);
        if (d?.dealer?.dealerTier) setDealerTier(d.dealer.dealerTier);
        if (d?.dealer?.dealership) setDealerCompany(d.dealer.dealership);
        if (d?.settings?.branding) setBranding(d.settings.branding);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (role === "dealer" && dealerCompany && Object.keys(dealerCompany).length > 0 && !id) {
      setSnap((prev) => {
        if (!prev.company?.dealer) {
          return { ...prev, company: ensureDealerCompany(prev.company, dealerCompany, currentUser || {}) };
        }
        return prev;
      });
    }
  }, [dealerCompany, role, id, currentUser]);
  const change = (next: R) => {
    setSnap(next);
    setDirty(true);
    setSave("Unsaved changes");
  };
  const persist = useCallback(async () => {
    if (!quote || !dirty || quote.historical) return;
    setSave("Saving…");
    const r = await fetch("/api/quotations/workspace", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: quote.id,
          action: "autosave",
          snapshot: snap,
          total: totals.grand,
          title: snap.details?.title,
          validUntil: snap.details?.validUntil,
          salesId,
        }),
      }),
      d = await r.json();
    if (r.ok) {
      setDirty(false);
      setSave(
        `Saved ${new Date(d.savedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`,
      );
      setQuote({ ...quote, total: totals.grand, updated_at: d.savedAt });
    } else setSave(`Save failed — ${d.error}`);
  }, [quote, dirty, snap, totals.grand, salesId]);
  useEffect(() => {
    if (!dirty || !quote) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(persist, 900);
    return () => clearTimeout(timer.current);
  }, [dirty, quote, persist]);
  const create = async () => {
    setCreateError("");
    const c = customers.find((x: R) => String(x.id) === customerId);
    const s = allFilters.sites.find((x: R) => String(x.id) === siteId) || (sites || []).find((x: R) => String(x.id) === siteId) || (filters.sites || []).find((x: R) => String(x.id) === siteId);
    if (!c || !s || !snap.details.title) {
      const err = !c ? "Please select a customer" : !s ? "Please select a project" : "Please enter project title";
      setCreateError(err);
      notify(err);
      return;
    }
    setCreating(true);
    try {
      const r = await fetch("/api/quotations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: Number(customerId),
          siteId,
          title: snap.details.title,
          quoteType: snap.details.quoteType,
          category: "Smart Home Automation",
          quoteDate: snap.details.quoteDate,
          validUntil: snap.details.validUntil,
          floors: snap.floors,
          total: totals.grand,
          salesId: salesId || undefined,
          details: { ...snap.details, customer: c.name, site: s.name },
          company: snap.company || { ...DEFAULT_COMPANY_DETAILS },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        const err = d.error || `Failed to create quotation (${r.status})`;
        setCreateError(err);
        notify(err);
        return;
      }
      onCreated(Number(d.quotation.id));
    } catch (e: any) {
      const err = e?.message || "Failed to create quotation. Please check network connection.";
      setCreateError(err);
      notify(err);
    } finally {
      setCreating(false);
    }
  };
  const createRevision = async () => {
    if (!quote?.id) return;
    const next = Number(quote.revision || 0) + 1;
    const reason = prompt(
      `Create revision ${next} of ${quote.number}?\n\nRevision ${quote.revision || 0} is kept read-only in the revision history. Reason for the revision (optional):`,
      "",
    );
    if (reason === null) return;
    await action("revision", { reason });
  };
  const cloneThis = async (revision?: number | null) => {
    if (!quote?.id) return;
    const label = revision != null ? `${quote.number} revision ${revision}` : quote.number;
    if (!confirm(`Clone ${label} into a new draft quotation?`)) return;
    try {
      await persist();
      const d = await cloneQuotation(quote.id, revision);
      notify(`Cloned ${label} as ${d.number}`);
      setViewRevision(null);
      setTab("Customer & Project");
      onCreated(d.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Unable to clone quotation");
    }
  };
  const action = async (action: string, extra: R = {}) => {
    if (!quote?.id) return;
    await persist();
    const r = await fetch("/api/quotations/workspace", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: quote.id, action, ...extra }),
      }),
      d = await r.json();
    if (!r.ok) return notify(d.error);
    notify(`Quotation ${d.status || action} updated`);
    await load();
  };
  const convertToProject = async (customIcons: boolean) => {
    if (!quote?.id) return;
    const r = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        quotationId: quote.id,
        customerId: quote.customer_id,
        siteId: quote.site_id,
        title: snap.details?.title || quote.title,
        category: quote.category || "Smart Home Automation",
        managerId: quote.sales_id || quote.created_by,
        customIcons,
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.project?.id) {
      const error = d.error || `The project could not be created (${r.status})`;
      notify(error);
      // Also shown in the dialog, which stays open so the user can try again.
      throw new Error(error);
    }
    notify(`Project ${d.project.id} ${d.existed ? "found" : "created"}. Opening it…`);
    window.location.href = `/?module=Projects&id=${encodeURIComponent(d.project.id)}${customIcons ? "&tab=icons" : ""}`;
  };
  const relink = async (nextCustomerId: string, nextSiteId: string) => {
    if (!quote?.id || !nextCustomerId || !nextSiteId) return;
    await persist();
    setSave("Updating customer and project…");
    const r = await fetch("/api/quotations/workspace", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: quote.id,
          action: "relink",
          customerId: Number(nextCustomerId),
          siteId: nextSiteId,
        }),
      }),
      d = await r.json();
    if (!r.ok) {
      setSave(`Update failed — ${d.error}`);
      return notify(d.error);
    }
    notify("Quotation customer and project updated");
    setSave("Saved");
    const customer = customers.find((x: R) => String(x.id) === nextCustomerId);
    const site = allFilters.sites.find((x: R) => String(x.id) === nextSiteId) || (filters.sites || []).find((x: R) => String(x.id) === nextSiteId);
    if (customer && site) {
      setQuote((current: R) => ({...current, customer_id: Number(nextCustomerId), site_id: nextSiteId, customer_name: customer.name, phone: customer.phone, site_name: site.name, site_address: site.address, city: site.city, state: site.state}));
      setSnap((current: R) => ({...current, details: {...current.details, customer: customer.name, customerName: customer.name, site: site.name, siteName: site.name}}));
    }
    await load();
  };
  const pdf = async (download = false) => {
    if (pdfGenerating) return;
    clearTimeout(timer.current);
    await persist();
    setTab("Preview & Send");
    if (download) {
      setPdfGenerating(true);
      notify("Preparing PDF proposal…");
    }
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const el = document.querySelector(".qpaper") as HTMLElement | null;
    if (!el) {
      if (download) setPdfGenerating(false);
      return notify("PDF preview could not be prepared");
    }
    await Promise.race([
      document.fonts?.ready,
      new Promise((r) => setTimeout(r, 1000)),
    ]);
    const waitImages = Promise.all(
      Array.from(el.querySelectorAll("img")).map(
        (image) =>
          image.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                image.addEventListener("load", () => resolve(), { once: true });
                image.addEventListener("error", () => resolve(), { once: true });
              }),
      ),
    );
    await Promise.race([waitImages, new Promise((r) => setTimeout(r, 1500))]);

    if (download) {
      try {
        notify("Rendering PDF pages…");
        const { jsPDF } = await import("jspdf");
        const html2canvas = (await import("html2canvas")).default;
        const filename =
          `${quote?.number || "Quotation"}-Rev-${quote?.revision || 0}-${quote?.customer_name || "Customer"}.pdf`.replace(
            /[^a-z0-9.-]+/gi,
            "-",
          );

        const sections = Array.from(el.querySelectorAll(":scope > section")) as HTMLElement[];
        const pdf = new jsPDF({
          unit: "mm",
          format: "a4",
          orientation: "portrait",
          compress: true,
        });

        const targetElements = sections.length ? sections : [el];
        for (let i = 0; i < targetElements.length; i++) {
          const section = targetElements[i];
          notify(`Rendering PDF page ${i + 1} of ${targetElements.length}…`);
          if (i > 0) {
            pdf.addPage("a4", "portrait");
          }
          const canvas = await html2canvas(section, {
            scale: 2.5,
            useCORS: true,
            backgroundColor: "#ffffff",
            logging: false,
            imageTimeout: 20000,
            width: 794,
            height: 1123,
            windowWidth: 794,
            windowHeight: 1123,
            scrollX: 0,
            scrollY: 0,
            onclone: (clonedDoc: Document) => {
              const b = clonedDoc.body;
              if (b) {
                b.style.setProperty("-webkit-font-smoothing", "antialiased");
                b.style.textRendering = "optimizeLegibility";
              }
              const clonedPaper = clonedDoc.querySelector(".qpaper") as HTMLElement;
              if (clonedPaper) {
                clonedPaper.style.width = "794px";
                clonedPaper.style.minWidth = "794px";
                clonedPaper.style.maxWidth = "794px";
                clonedPaper.style.margin = "0";
                clonedPaper.style.padding = "0";
                clonedPaper.style.boxShadow = "none";
              }
              const clonedSecs = clonedDoc.querySelectorAll(".qpaper > section");
              clonedSecs.forEach((s) => {
                const sec = s as HTMLElement;
                sec.style.width = "794px";
                sec.style.minWidth = "794px";
                sec.style.maxWidth = "794px";
                sec.style.height = "1123px";
                sec.style.minHeight = "1123px";
                sec.style.maxHeight = "1123px";
                sec.style.boxSizing = "border-box";
                sec.style.overflow = "hidden";
                sec.style.margin = "0";
                sec.style.position = "relative";
              });
              const switchHeadTexts = clonedDoc.querySelectorAll(".qdecidedswitchhead small, .qdecidedswitchhead b, .qdecidedswitchhead span");
              switchHeadTexts.forEach((el) => {
                const h = el as HTMLElement;
                h.style.letterSpacing = "0px";
                h.style.fontFamily = "Arial, sans-serif";
              });
            },
          });
          const imgData = canvas.toDataURL("image/jpeg", 0.98);
          pdf.addImage(imgData, "JPEG", 0, 0, 210, 297, undefined, "FAST");
        }

        const blob = pdf.output("blob");

        // 1. Immediately trigger browser download for the user without waiting for server upload
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, 2000);

        notify("PDF downloaded successfully!");

        // 2. Perform background file archiving to server without blocking the user
        const form = new FormData();
        form.set("quotationId", String(quote?.id || ""));
        form.set("revision", String(quote?.revision || 0));
        form.set(
          "kind",
          quotePdfFormat(snap) === "detailed"
            ? "Detailed Proposal PDF"
            : "Commercial Quotation PDF",
        );
        form.set(
          "file",
          new File([blob], filename, { type: "application/pdf" }),
        );
        fetch("/api/quotations/files", {
          method: "POST",
          body: form,
        })
          .then((saved) => {
            if (saved.ok) load();
          })
          .catch((err) => console.warn("Background PDF archival error:", err));
      } catch (err: any) {
        console.error("PDF generation error:", err);
        notify("Failed to generate PDF: " + (err?.message || "Unknown error"));
      } finally {
        setPdfGenerating(false);
      }
    } else {
      window.print();
    }
  };
  if (newMode)
    return (
      <NewQuote
        snap={snap}
        set={change}
        customers={customers}
        sites={sites}
        customerId={customerId}
        setCustomerId={(x: string) => {
          setCustomerId(x);
          setSiteId("");
        }}
        siteId={siteId}
        setSiteId={setSiteId}
        create={create}
        creating={creating}
        createError={createError}
        close={close}
        currentUser={currentUser}
        users={allFilters.users || []}
        salesId={salesId}
        setSalesId={(value:string)=>{const employee=(allFilters.users||[]).find((x:R)=>String(x.id)===value);setSalesId(value);setSnap((current:R)=>({...current,details:{...current.details,quotationByName:employee?.name||""}}))}}
        onCustomerCreated={(newCust: R) => {
          setLocalCustomers((prev) => [...prev.filter((x) => String(x.id) !== String(newCust.id)), newCust]);
          setCustomerId(String(newCust.id));
          setSiteId("");
        }}
        onSiteCreated={(newSite: R) => {
          setLocalSites((prev) => [...prev, newSite]);
          setSiteId(String(newSite.id));
        }}
      />
    );
  if (!quote) return <div className="qloading">Loading quotation…</div>;
  const locked = [
    "Sent",
    "Viewed",
    "Negotiation",
    "Accepted",
    "Rejected",
    "Converted to Project",
  ].includes(quote.status) || !!quote.historical;
  const workflowSteps = [
      "Customer & Project",
      "Floors, Rooms & Items",
      "Pricing & Payment",
      "Scope, Warranty & Terms",
      "Preview & Send",
    ],
    stepIndex = workflowSteps.indexOf(tab),
    moveStep = (direction: number) => {
      const next = Math.min(
        4,
        Math.max(0, (stepIndex < 0 ? 0 : stepIndex) + direction),
      );
      setTab(workflowSteps[next]);
    };
  return (
    <div className="qworkspace">
      {showConvert && <ConvertProjectDialog onConvert={convertToProject} onClose={() => setShowConvert(false)} />}
      {showDealerShare && quote?.id && (
        <DealerShareModal quote={quote} onClose={() => setShowDealerShare(false)} />
      )}
      {showCompanyModal && (
        <QuickEditCompanyDetails
          snap={snap}
          onSave={(updatedCompany) => {
            change({ ...snap, company: updatedCompany });
            notify("Company & contact details updated on quotation");
          }}
          onClose={() => setShowCompanyModal(false)}
        />
      )}
      <header>
        <button onClick={close}>← Quotations</button>
        <div>
          <small>
            {quote.number} · REV {quote.revision || 0}
            {quote.historical ? ` (read-only · current is REV ${quote.current_revision || 0})` : ""}
          </small>
          <h1>{snap.details?.title || quote.title}</h1>
          <span>
            {snap.details?.customerName || snap.details?.customer || quote.customer_name} · {snap.details?.siteName || snap.details?.site || quote.site_name}
          </span>
          <span>
            Created by {quote.created_name || quote.sales_name || "Techomie team"} · Last saved {quote.updated_at ? new Date(quote.updated_at).toLocaleString("en-IN") : "—"}
          </span>
        </div>
        <div className="qsave">
          <b>{save}</b>
          <em>{quote.status}</em>
          {role === "admin" && (
            <div className="qadmin-header-profit" title="Admin only: Quotation gross profit">
              <small>PROFIT</small>
              <b style={{ color: (totals.profit ?? 0) >= 0 ? "#059669" : "#dc2626" }}>{money(totals.profit || 0)}</b>
              <span>({totals.margin || 0}%)</span>
            </div>
          )}
          {role === "dealer" && (
            <div
              className="qdealer-header-margin"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                background: "#f0fdf4",
                border: "1px solid #86efac",
                padding: "4px 10px",
                borderRadius: "8px",
              }}
              title="Your net margin after buying from Techomie with GST"
            >
              <small style={{ fontSize: "10px", fontWeight: 700, color: "#166534" }}>MARGIN</small>
              <b style={{ color: (totals.dealerProfit ?? 0) >= 0 ? "#15803d" : "#dc2626", fontSize: "13px" }}>
                {money(totals.dealerProfit || 0)}
              </b>
              <span style={{ fontSize: "11px", color: "#166534", fontWeight: 700 }}>({totals.dealerMargin || 0}%)</span>
            </div>
          )}
        </div>
        <div className="qactions">
          <label className="documenttemplateselect">
            <span>PDF format</span>
            <select
              disabled={locked}
              value={snap.details?.pdfFormat || "auto"}
              onChange={(e) => change({...snap,details:{...snap.details,pdfFormat:e.target.value}})}
            >
              <option value="auto">Auto</option>
              <option value="detailed">Detailed proposal</option>
              <option value="compact">Compact quotation</option>
            </select>
          </label>
          <label className="documenttemplateselect">
            <span>PDF design</span>
            <select
              title={locked ? "Changes the design for viewing and downloading only. The locked quotation is not changed." : undefined}
              value={
                (locked && viewDesign) ||
                snap.details?.templateId ||
                branding.defaultQuoteTemplate ||
                "luxury"
              }
              onChange={(e) =>
                locked
                  ? setViewDesign(e.target.value)
                  : change({
                      ...snap,
                      details: { ...snap.details, templateId: e.target.value },
                    })
              }
            >
              {(
                branding.quoteTemplates || [
                  { id: "luxury", name: "Luxury Smart Home" },
                  { id: "technical", name: "Technical Blueprint" },
                  { id: "minimal", name: "Clean Minimal" },
                  { id: "noir", name: "Noir Gold" },
                  { id: "editorial", name: "Ivory Editorial" },
                  { id: "ledger", name: "Compact Ledger" },
                ]
              )
                .filter((x: R) => x.active !== false)
                .map((x: R) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </label>
          <button onClick={() => pdf(false)} title="Print or Save vector PDF using browser print">
            Preview / Print
          </button>
          <button
            onClick={() => pdf(true)}
            disabled={pdfGenerating}
            className={pdfGenerating ? "loading" : ""}
            title="Download formatted A4 PDF proposal directly"
          >
            {pdfGenerating ? "⏳ Generating PDF…" : "Download PDF"}
          </button>
          {!locked && (
            <button
              type="button"
              onClick={() => setShowCompanyModal(true)}
              title="Edit Dealership / Company Name, Phone, and Proposal Details"
            >
              🏢 Company &amp; Contact
            </button>
          )}
          {!locked && <button onClick={persist}>Save draft</button>}
          <button onClick={() => setTab("Revisions")} title="Revision history, earlier revisions and activity">
            🕘 Revisions
          </button>
          {quote.historical ? (
            <>
              <button className="primary" onClick={() => setViewRevision(null)}>
                ← Back to current (REV {quote.current_revision || 0})
              </button>
              <button onClick={() => cloneThis(quote.revision)} title="Copy this revision into a new draft quotation">
                ⧉ Clone this revision
              </button>
            </>
          ) : (
          <>
          <button onClick={() => cloneThis()} title="Copy this quotation into a new draft quotation with its own number">
            ⧉ Clone
          </button>
          {role !== "dealer" && !quote.dealer_id && (
            <button
              onClick={async () => {
                if (dirty) await persist();
                setShowDealerShare(true);
              }}
              title="Send a link so a dealer can copy this quotation into their own account"
            >
              🔗 Share with dealer
            </button>
          )}
          {quote.status !== "Converted to Project" && (
            <button onClick={createRevision} title="Keep this version read-only and continue as the next revision">
              ＋ New revision (REV {Number(quote.revision || 0) + 1})
            </button>
          )}
          {["Draft", "Revised", "Revision Required"].includes(quote.status) && (
            <button onClick={() => action("submit-review")}>
              Submit review
            </button>
          )}
          {quote.status === "Pending Internal Approval" && role === "admin" && (
            <button className="primary" onClick={() => action("send")}>
              Send quote
            </button>
          )}
          {["admin", "crm", "sales"].includes(role) &&
            ["Sent", "Viewed", "Negotiation", "Revised"].includes(
              quote.status,
            ) && (
              <button
                className="primary"
                onClick={() =>
                  action("decision", {
                    decision: "Accepted",
                    customerName: quote.customer_name,
                  })
                }
              >
                Accept
              </button>
            )}
          {["admin", "crm", "sales"].includes(role) && quote.status === "Accepted" && (
            <button
              className="primary"
              onClick={() => (quoteHasSwitchPanels(snap) ? setShowConvert(true) : convertToProject(false).catch(() => {}))}
              title="Site confirmed: create the execution project with tasks, team, materials and expense tracking"
            >
              🏗 Convert to project
            </button>
          )}
          {["admin", "crm", "sales", "technician"].includes(role) && quote.status === "Converted to Project" && (
            <button
              className="primary"
              onClick={async () => {
                const r = await fetch(`/api/projects?quotationId=${encodeURIComponent(quote.id)}`);
                const d = await r.json().catch(() => ({}));
                if (!r.ok) return notify(d.error || "Unable to open the project");
                const id = d.projects?.[0]?.id;
                if (!id) {
                  if (role === "technician") return notify("This quotation has no project");
                  if (confirm("This quotation has no project. Create it now?")) await convertToProject(false).catch(() => {});
                  return;
                }
                window.location.href = `/?module=Projects&id=${encodeURIComponent(id)}`;
              }}
            >
              🏗 Open project
            </button>
          )}
          {["admin", "crm", "sales"].includes(role) && quote?.id && (
            <button
              type="button"
              style={{
                background: "#0284c7",
                color: "#ffffff",
                fontWeight: 600,
                border: "none",
                borderRadius: "8px",
                padding: "8px 14px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
              onClick={() => {
                window.location.href = `/?module=Invoices&create=1&quoteId=${encodeURIComponent(quote.id)}`;
              }}
            >
              🧾 {["Accepted", "Converted to Project"].includes(quote.status) ? "Convert to invoice" : "Create invoice"}
            </button>
          )}
          {quote?.id && (
            <button
              type="button"
              style={{
                background: "#0f172a",
                color: "#ffffff",
                fontWeight: 600,
                border: "none",
                borderRadius: "8px",
                padding: "8px 14px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
              title="Auto-generate OEM procurement list"
              onClick={() => {
                window.location.href = `/?module=Procurement&id=${encodeURIComponent(quote.id)}`;
              }}
            >
              📦 Procurement List
            </button>
          )}
          {role === "admin" && quote?.id && (
            <button
              style={{ background: "#fee2e2", color: "#dc2626", borderColor: "#fca5a5" }}
              onClick={async () => {
                if (!confirm(`Permanently delete quotation ${quote.number || quote.id}? This action cannot be undone.`)) return;
                const r = await fetch(`/api/quotations?id=${quote.id}`, { method: "DELETE" });
                const d = await r.json();
                if (!r.ok) {
                  notify(d.error || "Unable to delete quotation");
                  return;
                }
                notify(`Quotation ${quote.number || quote.id} deleted`);
                close();
              }}
            >
              🗑 Delete quotation
            </button>
          )}
          </>
          )}
        </div>
      </header>
      {quote.historical && (
        <div className="qhistorical">
          You are viewing <b>revision {quote.revision}</b> of {quote.number}
          {quote.revision_saved_at ? `, saved ${new Date(quote.revision_saved_at).toLocaleString("en-IN")}` : ""}. It is
          read-only. The current version is revision {quote.current_revision || 0}.
        </div>
      )}
      <nav className="qstepwizardnav">
        {workflowSteps.map((x, index) => {
          const isCurrent = tab === x;
          const isPassed = stepIndex > index;
          return (
            <Fragment key={x}>
              <button
                type="button"
                className={`qstepnavbtn ${isCurrent ? "active" : ""} ${isPassed ? "completed" : ""}`}
                onClick={() => setTab(x)}
                title={`Go to Step ${index + 1}: ${x}`}
              >
                <span className="qstepnum">
                  {isPassed ? "✓" : index + 1}
                </span>
                <span className="qsteplabel">
                  <small>Step {index + 1}</small>
                  <b>{x}</b>
                </span>
              </button>
              {index < workflowSteps.length - 1 && (
                <div className={`qstepdivider ${stepIndex > index ? "completed" : ""}`}>
                  <span className="qsteparrow">›</span>
                </div>
              )}
            </Fragment>
          );
        })}
      </nav>
      <main>
        {tab === "Customer & Project" ? (
          <Details
            snap={snap}
            set={change}
            quote={quote}
            locked={locked}
            customers={customers}
            allSites={allFilters.sites}
            customerId={customerId}
            siteId={siteId}
            setCustomerId={(value: string) => {
              setCustomerId(value);
              setSiteId("");
            }}
            setSiteId={setSiteId}
            onRelink={relink}
            users={allFilters.users}
            salesId={salesId}
            setSalesId={(value: string) => { const employee=allFilters.users.find((x:R)=>String(x.id)===value);setSalesId(value);change({...snap,details:{...snap.details,quotationByName:employee?.name||""}}); }}
            localCustomers={localCustomers}
            setLocalCustomers={setLocalCustomers}
            onSiteCreated={(newSite: R) => {
              setLocalSites((prev) => [...prev, newSite]);
              setSiteId(String(newSite.id));
            }}
          />
        ) : tab === "Floors, Rooms & Items" ? (
          <>
            {role === "dealer" && (
              <div
                style={{
                  background: dealerTier === "main_dealer" ? "#fffbeb" : dealerTier === "authorized" ? "#fdf4ff" : "#f0f9ff",
                  border: `1px solid ${dealerTier === "main_dealer" ? "#fde68a" : dealerTier === "authorized" ? "#f5d0fe" : "#bae6fd"}`,
                  borderRadius: "10px",
                  padding: "14px 18px",
                  marginBottom: "16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={{ fontSize: "20px" }}>{dealerTier === "main_dealer" ? "👑" : dealerTier === "authorized" ? "🌟" : "🏷️"}</span>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <b style={{ color: dealerTier === "main_dealer" ? "#92400e" : dealerTier === "authorized" ? "#86198f" : "#0369a1", fontSize: "14px" }}>
                        {dealerTier === "main_dealer" ? "Main Dealership Tier Active" : dealerTier === "authorized" ? "Authorised Dealer Tier Active" : "Sub Dealer Partner Tier Active"}
                      </b>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: "999px",
                          background: dealerTier === "main_dealer" ? "#fef3c7" : dealerTier === "authorized" ? "#fae8ff" : "#e0f2fe",
                          color: dealerTier === "main_dealer" ? "#92400e" : dealerTier === "authorized" ? "#701a75" : "#0284c7",
                        }}
                      >
                        {dealerTier === "main_dealer" ? `Main Dealership (${mainDealerRate}% flat)` : dealerTier === "authorized" ? "Authorised Partner Tier (Up to 40%)" : grossValue > 200000 ? "25% Volume Tier (> ₹2L)" : "20% Standard Tier (≤ ₹2L)"}
                      </span>
                    </div>
                    <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#475569" }}>
                      {dealerTier === "main_dealer"
                        ? `Main dealerships receive a flat ${mainDealerRate}% discount on every NOVIQ product.`
                        : dealerTier === "authorized"
                        ? "Authorised dealers receive exclusive partner discounts up to 40% on eligible NOVIQ product categories."
                        : grossValue > 200000
                        ? `🎉 Order value ₹${grossValue.toLocaleString("en-IN")} exceeds ₹2,00,000 — 25% volume purchase discount applied on your Techomie billing!`
                        : `Current order value: ₹${grossValue.toLocaleString("en-IN")}. Techomie purchase discount is 20%. Add ₹${Math.max(0, 200000 - grossValue).toLocaleString("en-IN")} more to unlock 25% volume purchase discount!`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={applyDealerDiscountsToAll}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "8px",
                    background: dealerTier === "main_dealer" ? "#b45309" : dealerTier === "authorized" ? "#86198f" : "#0284c7",
                    color: "#fff",
                    border: 0,
                    fontWeight: 700,
                    fontSize: "12px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  ⚡ Apply {dealerTier === "main_dealer" ? `${mainDealerRate}% Main Dealership Discount` : dealerTier === "authorized" ? "Authorised Tier Discounts" : (grossValue > 200000 ? "25% Volume Discount" : "20% Sub-Dealer Discount")} to Customer Items
                </button>
              </div>
            )}
            <Builder
              snap={snap}
              set={change}
              locked={locked}
              role={role}
              dealerTier={dealerTier}
              grossValue={grossValue}
              applyDealerDiscounts={applyDealerDiscountsToAll}
              openPicker={setPicker}
            />
          </>
        ) : tab === "Pricing & Payment" ? (
          <Payment
            snap={snap}
            set={change}
            total={totals.grand}
            totals={totals}
            role={role}
            locked={locked}
            section="pricing"
          />
        ) : tab === "Scope, Warranty & Terms" ? (
          <ScopeTerms snap={snap} set={change} locked={locked} />
        ) : tab === "Preview & Send" ? (
          <>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "10px",
              padding: "12px 18px",
              marginBottom: "16px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
              flexWrap: "wrap",
              gap: "12px",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "18px" }}>
                  🏢
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <b style={{ fontSize: "14px", color: "#0f172a" }}>
                      Proposal Issued By: {snap.company?.displayName || "Techomie Smart Devices"}
                    </b>
                    {snap.company?.phone && (
                      <span style={{ fontSize: "12px", color: "#475569" }}>
                        · 📞 {snap.company.phone}
                      </span>
                    )}
                    {snap.company?.email && (
                      <span style={{ fontSize: "12px", color: "#475569" }}>
                        · ✉️ {snap.company.email}
                      </span>
                    )}
                    {snap.company?.gstin && (
                      <span style={{ fontSize: "12px", color: "#475569" }}>
                        · GSTIN: {snap.company.gstin}
                      </span>
                    )}
                  </div>
                  <small style={{ color: "#64748b", fontSize: "11px" }}>
                    Details rendered on cover page, headers, footers, and bank remittance schedule.
                  </small>
                </div>
              </div>
              {!locked && (
                <button
                  type="button"
                  onClick={() => setShowCompanyModal(true)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    background: "#0284c7",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "6px",
                    padding: "8px 14px",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  ✏️ Edit Company &amp; Contact Details
                </button>
              )}
            </div>
            <QuotePaperPremium
              quote={quote}
              snap={
                locked && viewDesign
                  ? { ...snap, details: { ...snap.details, templateId: viewDesign } }
                  : snap
              }
              totals={totals}
              branding={branding}
            />
          </>
        ) : tab === "Revisions" ? (
          <Activity
            rows={activity}
            revisions={revisions}
            current={quote.historical ? quote.current_revision : quote.revision}
            viewing={quote.historical ? quote.revision : null}
            onView={(rev: number | null) => {
              setViewRevision(rev);
              setTab("Preview & Send");
            }}
            onClone={(rev: number) => cloneThis(rev)}
          />
        ) : (
          <Files rows={files} />
        )}
        {/* Step-by-Step in-between navigation bar */}
        {stepIndex >= 0 && (
          <div className="qstepflow-nav">
            <div className="qstepflow-progressbar">
              <div
                className="qstepflow-progressfill"
                style={{ width: `${Math.round(((stepIndex + 1) / workflowSteps.length) * 100)}%` }}
              />
            </div>

            <div className="qstepflow-body">
              {/* Previous Step Button */}
              <div className="qstepflow-left">
                {stepIndex > 0 ? (
                  <button
                    type="button"
                    className="qstepbtn prev"
                    onClick={() => moveStep(-1)}
                  >
                    <span className="arrow">←</span>
                    <div className="btnlabel">
                      <small>Previous Step {stepIndex}</small>
                      <b>{workflowSteps[stepIndex - 1]}</b>
                    </div>
                  </button>
                ) : (
                  <div className="qstepbtn-placeholder" />
                )}
              </div>

              {/* In-between Step Indicator and Quick Jump Pills */}
              <div className="qstepflow-center">
                <div className="qstepflow-info">
                  <span className="stepcount">Step {stepIndex + 1} of 5</span>
                  <span className="steptitle">{workflowSteps[stepIndex]}</span>
                </div>
                <div className="qstepflow-pills">
                  {workflowSteps.map((s, idx) => {
                    const isCurrent = idx === stepIndex;
                    const isDone = idx < stepIndex;
                    const shortNames = ["1. Customer", "2. Items", "3. Pricing", "4. Terms", "5. Preview"];
                    return (
                      <button
                        key={s}
                        type="button"
                        className={`qstepflow-dot ${isCurrent ? "active" : ""} ${isDone ? "done" : ""}`}
                        onClick={() => setTab(s)}
                        title={`Navigate to Step ${idx + 1}: ${s}`}
                      >
                        <span className="num">{isDone ? "✓" : idx + 1}</span>
                        <span className="pilltext">{shortNames[idx]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Next Step Button */}
              <div className="qstepflow-right">
                {stepIndex < workflowSteps.length - 1 ? (
                  <button
                    type="button"
                    className="qstepbtn next primary"
                    onClick={() => moveStep(1)}
                  >
                    <div className="btnlabel">
                      <small>Next Step {stepIndex + 2}</small>
                      <b>{workflowSteps[stepIndex + 1]}</b>
                    </div>
                    <span className="arrow">→</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="qstepbtn complete primary"
                    onClick={() => {
                      if (persist) persist();
                    }}
                  >
                    <div className="btnlabel">
                      <small>Step 5 of 5</small>
                      <b>✓ Proposal Complete</b>
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
      {tab !== "Preview & Send" && tab !== "Revisions" && (
        <aside>
          <Totals t={totals} role={role} dealerTier={dealerTier} snap={snap} set={change} locked={locked} />
          <div className="qvalid">
            <span>Validity</span>
            <b>{snap.details?.validUntil}</b>
          </div>
          <div className="qvalid">
            <span>Payment schedule</span>
            <b>
              {(snap.paymentPlan || []).reduce(
                (a: number, x: R) => a + Number(x.percent || 0),
                0,
              )}
              %
            </b>
          </div>
        </aside>
      )}
      {stepIndex >= 0 && (
        <div className="qworkflowfooter">
          <button
            disabled={stepIndex === 0}
            onClick={() => moveStep(-1)}
            title={stepIndex > 0 ? `Back to Step ${stepIndex}: ${workflowSteps[stepIndex - 1]}` : undefined}
          >
            ← {stepIndex > 0 ? workflowSteps[stepIndex - 1] : "Previous"}
          </button>
          <div className="qworkflowfooter-stepindicator">
            <span className="stepnum">Step {stepIndex + 1} of 5</span>
            <span className="stepname">{workflowSteps[stepIndex]}</span>
          </div>
          <button
            className="primary"
            disabled={stepIndex === 4}
            onClick={() => moveStep(1)}
            title={stepIndex < 4 ? `Proceed to Step ${stepIndex + 2}: ${workflowSteps[stepIndex + 1]}` : undefined}
          >
            {stepIndex < 4 ? `${workflowSteps[stepIndex + 1]} →` : "✓ Complete"}
          </button>
        </div>
      )}
      {picker && (
        <ItemPicker
          target={picker}
          role={role}
          dealerTier={dealerTier}
          quoteGrossValue={grossValue}
          taxMode={snap.taxMode || "GST"}
          floors={snap.floors || []}
          onSelectTarget={(t: R) => setPicker(t)}
          close={() => setPicker(null)}
          add={(item: any) => {
            const next = structuredClone(snap);
            if (!next.floors[picker.floor]) {
              next.floors[picker.floor] = { name: picker.floorName || "Ground Floor", rooms: [] };
            }
            const floor = next.floors[picker.floor];
            if (!floor.rooms[picker.room]) {
              floor.rooms[picker.room] = { name: picker.roomName || "Living Room", note: "", items: [] };
            }
            const room = floor.rooms[picker.room];
            if (!Array.isArray(room.items)) room.items = [];
            room.items.push(item);
            change(next);
          }}
          updateItems={(fn: (items: R[]) => void) => {
            const next = structuredClone(snap);
            const items = next.floors?.[picker.floor]?.rooms?.[picker.room]?.items;
            if (!Array.isArray(items)) return;
            fn(items);
            change(next);
          }}
        />
      )}
      <div className="qmobilebar">
        <div className="qmobilebar-info">
          <small>Total (Step {stepIndex + 1}/5)</small>
          <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
            <b>{money(totals?.grand || 0)}</b>
            {role === "dealer" && (
              <span style={{ fontSize: "11px", color: "#166534", fontWeight: 700 }}>
                ({totals?.dealerMargin || 0}% margin)
              </span>
            )}
          </div>
        </div>
        <div className="qmobilebar-actions">
          {tab === "Floors, Rooms & Items" && !locked && (
            <button
              type="button"
              className="qmobile-add-btn"
              onClick={() =>
                setPicker({
                  floor: 0,
                  room: 0,
                  floorName: snap?.floors?.[0]?.name || "Floor 1",
                  roomName: snap?.floors?.[0]?.rooms?.[0]?.name || "Room",
                })
              }
            >
              ＋ Item
            </button>
          )}
          {stepIndex > 0 && (
            <button
              type="button"
              className="qmobile-back-btn"
              disabled={stepIndex <= 0}
              onClick={() => moveStep(-1)}
            >
              ← Back
            </button>
          )}
          {stepIndex < 4 && (
            <button
              type="button"
              className="qmobile-next-btn"
              disabled={stepIndex >= 4}
              onClick={() => moveStep(1)}
            >
              Next →
            </button>
          )}
          {stepIndex === 4 && (
            <button
              type="button"
              className="qmobile-pdf-btn"
              onClick={() => {
                const btn = document.querySelector(".qexportbtn") as HTMLButtonElement;
                if (btn) btn.click();
              }}
            >
              📄 PDF
            </button>
          )}
          {!locked && (
            <button
              type="button"
              className="primary qmobile-save-btn"
              onClick={persist}
            >
              Save Draft
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
function NewQuote({
  snap,
  set,
  customers,
  sites,
  customerId,
  setCustomerId,
  siteId,
  setSiteId,
  create,
  creating,
  createError,
  close,
  currentUser,
  users,
  salesId,
  setSalesId,
  onCustomerCreated,
  onSiteCreated,
}: R) {
  const [showQCC, setShowQCC] = useState(false);
  const [showAddProject, setShowAddProject] = useState(false);
  return (
    <div className="newquote">
      {showQCC && (
        <QuickCreateCustomer
          onCreated={(c) => {
            setShowQCC(false);
            if (onCustomerCreated) onCustomerCreated(c);
            setCustomerId(String(c.id));
          }}
          onClose={() => setShowQCC(false)}
        />
      )}
      {showAddProject && (
        <QuickAddProject
          customerId={customerId}
          customerName={customers.find((c: R) => String(c.id) === String(customerId))?.name}
          onCreated={(newSite) => {
            setShowAddProject(false);
            if (onSiteCreated) onSiteCreated(newSite);
            setSiteId(String(newSite.id));
            if (!snap.details?.title || sites.some((s: R) => s.name === snap.details?.title)) {
              set({
                ...snap,
                details: { ...snap.details, title: newSite.name },
              });
            }
          }}
          onClose={() => setShowAddProject(false)}
        />
      )}
      <header>
        <button onClick={close}>← Back</button>
        <div>
          <small>NEW QUOTATION</small>
          <h1>Start a persistent draft</h1>
          <p>Customer → Project → Details → Rooms → Items → Payment → Preview</p>
        </div>
      </header>
      <div className="newquotecard">
        <div className="qcc-row">
          <label style={{ flex: 1 }}>
            <span>Customer *</span>
            <CustomerPicker customers={customers} value={customerId} onChange={setCustomerId} />
          </label>
          <button
            type="button"
            className="qcc-add-btn"
            title="Create a new customer on the spot"
            onClick={() => setShowQCC(true)}
          >
            ＋ New
          </button>
        </div>
        <div className="qcc-row">
          <label style={{ flex: 1 }}>
            <span>Project *</span>
            <select
              value={siteId}
              disabled={!customerId}
              onChange={(e) => {
                const selectedId = e.target.value;
                setSiteId(selectedId);
                const found = sites.find((s: R) => String(s.id) === selectedId);
                if (found && (!snap.details?.title || sites.some((s: R) => s.name === snap.details?.title))) {
                  set({
                    ...snap,
                    details: { ...snap.details, title: found.name },
                  });
                }
              }}
            >
              <option value="">{customerId ? (sites.length ? "Select project" : "No project found — click Add Project") : "Select customer first"}</option>
              {sites.map((s: R) => (
                <option value={s.id} key={s.id}>
                  {s.name} · {s.city || "Address saved"}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="qcc-add-btn"
            title="Add a new project for this customer"
            disabled={!customerId}
            onClick={() => setShowAddProject(true)}
          >
            ＋ Add project
          </button>
        </div>
        <label className="wide">
          <span>Project title *</span>
          <input
            value={snap.details.title}
            onChange={(e) =>
              set({
                ...snap,
                details: { ...snap.details, title: e.target.value },
              })
            }
          />
        </label>
        <label>
          <span>Quote type</span>
          <select
            value={snap.details.quoteType}
            onChange={(e) =>
              set({
                ...snap,
                details: { ...snap.details, quoteType: e.target.value },
              })
            }
          >
            {quotationTypes.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Project type</span>
          <select
            value={snap.details.projectType}
            onChange={(e) =>
              set({
                ...snap,
                details: { ...snap.details, projectType: e.target.value },
              })
            }
          >
            {[
              "Home",
              "Villa",
              "Apartment",
              "Office",
              "Hotel",
              "Commercial",
              "Other",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Quote date</span>
          <input
            type="date"
            value={snap.details.quoteDate}
            onChange={(e) =>
              set({
                ...snap,
                details: { ...snap.details, quoteDate: e.target.value },
              })
            }
          />
        </label>
        {(!currentUser || currentUser.role !== "dealer") && (users || []).length > 1 && (
          <label>
            <span>Quotation by</span>
            <select value={salesId} onChange={(e) => setSalesId(e.target.value)}>
              <option value="">Current user</option>
              {(users || []).map((user: R) => <option key={user.id} value={user.id}>{user.name} · {user.role}</option>)}
            </select>
          </label>
        )}
        <label>
          <span>Valid until</span>
          <input
            type="date"
            value={snap.details.validUntil}
            onChange={(e) =>
              set({
                ...snap,
                details: { ...snap.details, validUntil: e.target.value },
              })
            }
          />
        </label>
        {createError && (
          <div className="wide" style={{ background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: "8px", padding: "10px 14px", fontSize: "14px", fontWeight: 500, marginBottom: "8px" }}>
            ⚠️ {createError}
          </div>
        )}
        <div className="wide newquoteactions">
          <button onClick={close}>Cancel</button>
          <button
            className="primary"
            disabled={creating || !customerId || !siteId || !snap.details.title}
            onClick={create}
          >
            {creating ? "Creating…" : "Create quotation draft"}
          </button>
        </div>
      </div>
    </div>
  );
}
function Details({
  snap,
  set,
  quote,
  locked,
  customers,
  allSites,
  customerId,
  siteId,
  setCustomerId,
  setSiteId,
  onRelink,
  users,
  salesId,
  setSalesId,
  localCustomers,
  setLocalCustomers,
  onSiteCreated,
}: R) {
  const [showQCC, setShowQCC] = useState(false);
  const [showAddProject, setShowAddProject] = useState(false);
  const [showEditContact, setShowEditContact] = useState(false);
  const [localSites, setLocalSites] = useState<R[]>([]);
  const allCustomers = [...(customers || []), ...((localCustomers as R[] | undefined) || []).filter((lc: R) => !(customers || []).some((c: R) => String(c.id) === String(lc.id)))];
  const d = snap.details || {},
    change = (k: string, v: any) => set({ ...snap, details: { ...d, [k]: v } });

  const combinedSites = [...(allSites || []), ...localSites];
  const currCustomer = allCustomers.find((c: R) => String(c.id) === String(customerId));
  const cleanPhone = (p?: string) => (p || "").replace(/[^0-9]/g, "").slice(-10);
  const targetPhone = cleanPhone(currCustomer?.phone);

  const customerSites = combinedSites.filter((site: R) => {
    if (String(site.customer_id) === String(customerId)) return true;
    if (targetPhone) {
      if (site.contact_phone && cleanPhone(site.contact_phone) === targetPhone) return true;
      const owner = allCustomers.find((c: R) => String(c.id) === String(site.customer_id));
      if (owner && cleanPhone(owner.phone) === targetPhone) return true;
    }
    return false;
  });

  return (
    <>
    {showQCC && (
      <QuickCreateCustomer
        onCreated={(c) => {
          setShowQCC(false);
          if (setLocalCustomers) setLocalCustomers((prev: R[]) => [...prev.filter((x: R) => String(x.id) !== String(c.id)), c]);
          setCustomerId(String(c.id));
        }}
        onClose={() => setShowQCC(false)}
      />
    )}
    {showAddProject && (
      <QuickAddProject
        customerId={customerId}
        customerName={currCustomer?.name}
        onCreated={(newSite: R) => {
          setShowAddProject(false);
          setLocalSites((prev) => [...prev, newSite]);
          if (onSiteCreated) onSiteCreated(newSite);
          setSiteId(String(newSite.id));
          onRelink(customerId, String(newSite.id));
          if (!d.title || customerSites.some((cs: R) => cs.name === d.title)) {
            change("title", newSite.name);
          }
          const addr = [newSite.address, newSite.city, newSite.state, newSite.pincode].filter(Boolean).join(", ");
          if (addr) {
            change("installationAddress", addr);
          }
        }}
        onClose={() => setShowAddProject(false)}
      />
    )}
    {showEditContact && (
      <QuickEditContact
        customerId={customerId}
        initialContact={{
          name: d.contactName ?? quote.contact_name ?? currCustomer?.primary_contact ?? currCustomer?.name ?? "",
          phone: currCustomer?.phone ?? quote.phone ?? "",
          email: currCustomer?.email ?? "",
        }}
        onSaved={(updated) => {
          setShowEditContact(false);
          change("contactName", updated.name);
          if (setLocalCustomers) {
            setLocalCustomers((prev: R[]) => prev.map((c: R) => String(c.id) === String(customerId) ? { ...c, primary_contact: updated.name, phone: updated.phone || c.phone } : c));
          }
        }}
        onClose={() => setShowEditContact(false)}
      />
    )}
    <section className="qcard">
      <h2>Customer and project details</h2>
      <div className="qform">
        <label>
          <span>Quote number</span>
          <input disabled value={quote.number} />
        </label>
        <label>
          <span>Revision</span>
          <input disabled value={`Rev ${quote.revision || 0}`} />
        </label>
        <label className="wide">
          <span>Project title</span>
          <input disabled={locked} value={d.title || quote.title || ""} onChange={(e) => change("title", e.target.value)} />
        </label>
        <label>
          <span>Quote type</span>
          <select disabled={locked} value={d.quoteType || quote.quote_type || quotationTypes[0]} onChange={(e) => change("quoteType", e.target.value)}>
            {quotationTypes.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>
          <span>Project type</span>
          <select disabled={locked} value={d.projectType || "Other"} onChange={(e) => change("projectType", e.target.value)}>
            {["Home","Villa","Apartment","Office","Hotel","Commercial","Other"].map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>
          <span>Quote date</span>
          <input
            disabled={locked}
            type="date"
            value={d.quoteDate || quote.quote_date || ""}
            onChange={(e) => change("quoteDate", e.target.value)}
          />
        </label>
        <label>
          <span>Validity date</span>
          <input
            disabled={locked}
            type="date"
            value={d.validUntil || quote.valid_until || ""}
            onChange={(e) => change("validUntil", e.target.value)}
          />
        </label>
        <div className="qcc-row">
          <label style={{ flex: 1 }}>
            <span>Customer</span>
            <CustomerPicker customers={allCustomers} value={customerId} onChange={setCustomerId} disabled={locked} />
          </label>
          {!locked && (
            <button
              type="button"
              className="qcc-add-btn"
              title="Create a new customer on the spot"
              onClick={() => setShowQCC(true)}
            >
              ＋ New
            </button>
          )}
        </div>
        <div className="qcc-row">
          <label style={{ flex: 1 }}>
            <span>Project</span>
            <select
              disabled={locked || !customerId}
              value={siteId}
              onChange={(e) => {
                const value = e.target.value;
                setSiteId(value);
                if (value) {
                  onRelink(customerId, value);
                  const found = customerSites.find((site: R) => String(site.id) === value);
                  if (found && (!d.title || customerSites.some((cs: R) => cs.name === d.title))) {
                    change("title", found.name);
                  }
                  if (found) {
                    const addr = [found.address, found.city, found.state, found.pincode].filter(Boolean).join(", ");
                    if (addr) change("installationAddress", addr);
                  }
                }
              }}
            >
              <option value="">
                {customerId ? (customerSites.length ? "Select customer project" : "No project found — click Add Project") : "Select customer first"}
              </option>
              {customerSites.map((site: R) => (
                <option key={site.id} value={site.id}>
                  {site.name} · {site.city || site.address || "Address saved"}
                </option>
              ))}
            </select>
          </label>
          {!locked && (
            <button
              type="button"
              className="qcc-add-btn"
              title="Add a new project for this customer"
              disabled={!customerId}
              onClick={() => setShowAddProject(true)}
            >
              ＋ Add project
            </button>
          )}
        </div>
        {!locked && (
          <p className="qrelationhint">
            Changing the customer requires selecting one of that customer's
            saved projects. The quotation updates as soon as the project is selected.
          </p>
        )}
        <div className="qcc-row">
          <label style={{ flex: 1 }}>
            <span>Contact</span>
            <input
              disabled={locked}
              value={d.contactName ?? quote.contact_name ?? quote.primary_contact ?? ""}
              onChange={(e) => change("contactName", e.target.value)}
              placeholder="Primary contact name"
            />
          </label>
          {!locked && (
            <button
              type="button"
              className="qcc-add-btn"
              title="Edit contact details"
              disabled={!customerId}
              onClick={() => setShowEditContact(true)}
            >
              ✏️ Edit contact
            </button>
          )}
        </div>
        <label className="wide">
          <span>Project address</span>
          <textarea
            disabled={locked}
            value={d.installationAddress ?? `${quote.site_address || ""}, ${quote.city || ""}, ${quote.state || ""} ${quote.pincode || ""}`}
            onChange={(e) => change("installationAddress", e.target.value)}
          />
        </label>
        <label>
          <span>GSTIN</span>
          <input disabled={locked} value={d.gstin ?? quote.gstin ?? "Unregistered"} onChange={(e) => change("gstin", e.target.value)} />
        </label>
        <label>
          <span>Quotation tax mode</span>
          <select
            disabled={locked}
            value={snap.taxMode || "GST"}
            onChange={(e) => {
              const taxMode = e.target.value;
              const next = structuredClone(snap);
              next.taxMode = taxMode;
              for (const floor of next.floors || [])
                for (const room of floor.rooms || [])
                  for (const item of room.items || []) item.taxMode = taxMode;
              for (const item of next.projectItems || []) item.taxMode = taxMode;
              set(next);
            }}
          >
            <option value="GST">GST Bill</option>
            <option value="Non-GST">Non-GST Bill</option>
          </select>
        </label>
        <label>
          <span>Quotation by</span>
          <select disabled={locked} value={salesId} onChange={(e) => setSalesId(e.target.value)}>
            <option value="">Select employee</option>
            {(users || []).map((user: R) => <option key={user.id} value={user.id}>{user.name} · {user.role}</option>)}
          </select>
        </label>
        <label>
          <span>Interior / builder / architect</span>
          <input
            disabled={locked}
            value={d.reference || ""}
            onChange={(e) => change("reference", e.target.value)}
          />
        </label>
        <label>
          <span>Customer PO / reference</span>
          <input disabled={locked} value={d.customerReference || ""} onChange={(e) => change("customerReference", e.target.value)} />
        </label>
        <label>
          <span>Expected installation</span>
          <input
            disabled={locked}
            type="date"
            value={d.installationDate || ""}
            onChange={(e) => change("installationDate", e.target.value)}
          />
        </label>
        <label className="wide">
          <span>Customer proposal message</span>
          <textarea
            disabled={locked}
            value={d.introduction || ""}
            onChange={(e) => change("introduction", e.target.value)}
          />
        </label>
        <label className="wide internal">
          <span>Internal notes · never shown to customer</span>
          <textarea
            disabled={locked}
            value={d.internalNotes || ""}
            onChange={(e) => change("internalNotes", e.target.value)}
          />
        </label>
      </div>
    </section>

    <section className="qcard" style={{ marginTop: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px" }}>
            <span>🏢</span> Proposal Company &amp; Dealership Details
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#64748b" }}>
            Customize the company name, phone, email, address, and bank info printed on this quotation proposal header, footer, and remittance schedule.
          </p>
        </div>
        {!locked && (
          <button
            type="button"
            className="qcc-add-btn"
            style={{ fontSize: "11px", padding: "5px 12px", background: "#f1f5f9", color: "#334155", border: "1px solid #cbd5e1" }}
            onClick={() => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS } })}
            title="Reset this proposal's header & contact details to standard Techomie defaults"
          >
            ↺ Reset to Techomie Defaults
          </button>
        )}
      </div>

      <div className="qform">
        <label className="wide">
          <span>Company / Dealership display name ★</span>
          <input
            disabled={locked}
            value={snap.company?.displayName ?? "Techomie Smart Devices"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), displayName: e.target.value } })}
            placeholder="e.g. Apex Smart Living / Techomie Partner"
          />
        </label>
        <label>
          <span>Tagline / Subtitle</span>
          <input
            disabled={locked}
            value={snap.company?.tagline ?? "Smart Homes • Security • Automation • Gate Automation"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), tagline: e.target.value } })}
            placeholder="Smart Homes • Security • Automation"
          />
        </label>
        <label>
          <span>Phone / Contact number ★</span>
          <input
            disabled={locked}
            value={snap.company?.phone ?? "07598883121"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), phone: e.target.value } })}
            placeholder="e.g. 07598883121 or +91 98765 43210"
          />
        </label>
        <label>
          <span>WhatsApp number</span>
          <input
            disabled={locked}
            value={snap.company?.whatsapp ?? snap.company?.phone ?? "07598883121"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), whatsapp: e.target.value } })}
            placeholder="WhatsApp number"
          />
        </label>
        <label>
          <span>Official email address ★</span>
          <input
            disabled={locked}
            type="email"
            value={snap.company?.email ?? "info.techomie@gmail.com"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), email: e.target.value } })}
            placeholder="info@yourcompany.com"
          />
        </label>
        <label>
          <span>Website URL</span>
          <input
            disabled={locked}
            value={snap.company?.website ?? "https://www.techomie.com/"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), website: e.target.value } })}
            placeholder="https://www.yourcompany.com"
          />
        </label>
        <label>
          <span>Company GSTIN</span>
          <input
            disabled={locked}
            value={snap.company?.gstin ?? "33GIMPP4721H1Z2"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), gstin: e.target.value.toUpperCase() } })}
            placeholder="GSTIN number"
          />
        </label>
        <label className="wide">
          <span>Office / Store address ★</span>
          <input
            disabled={locked}
            value={snap.company?.address ?? "356/2, Church Rd, Sri Murugan Nagar, Phase II, Cheran ma Nagar"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), address: e.target.value } })}
            placeholder="Street address"
          />
        </label>
        <label>
          <span>City</span>
          <input
            disabled={locked}
            value={snap.company?.city ?? "Coimbatore"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), city: e.target.value } })}
            placeholder="City"
          />
        </label>
        <label>
          <span>State</span>
          <input
            disabled={locked}
            value={snap.company?.state ?? "Tamil Nadu"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), state: e.target.value } })}
            placeholder="State"
          />
        </label>
        <label>
          <span>Pincode</span>
          <input
            disabled={locked}
            value={snap.company?.pincode ?? "641048"}
            onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), pincode: e.target.value } })}
            placeholder="Pincode"
          />
        </label>
      </div>

      <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: "1px dashed #e2e8f0" }}>
        <h3 style={{ margin: "0 0 10px 0", fontSize: "14px", fontWeight: 600, color: "#334155" }}>
          💳 Proposal Bank &amp; Payment Remittance Details
        </h3>
        <div className="qform">
          <label>
            <span>Beneficiary / Account name</span>
            <input
              disabled={locked}
              value={snap.company?.bankAccountName ?? snap.company?.displayName ?? "Techomie Smart Devices"}
              onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), bankAccountName: e.target.value } })}
            />
          </label>
          <label>
            <span>Bank name</span>
            <input
              disabled={locked}
              value={snap.company?.bankName ?? "Bank of India"}
              onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), bankName: e.target.value } })}
            />
          </label>
          <label>
            <span>Account number</span>
            <input
              disabled={locked}
              value={snap.company?.bankAccountNumber ?? "824320110000389"}
              onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), bankAccountNumber: e.target.value } })}
            />
          </label>
          <label>
            <span>IFSC code</span>
            <input
              disabled={locked}
              value={snap.company?.bankIfsc ?? "BKID0008243"}
              onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), bankIfsc: e.target.value.toUpperCase() } })}
            />
          </label>
          <label>
            <span>Branch</span>
            <input
              disabled={locked}
              value={snap.company?.bankBranch ?? "Peelamedu, Coimbatore"}
              onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), bankBranch: e.target.value } })}
            />
          </label>
          <label>
            <span>Account type</span>
            <input
              disabled={locked}
              value={snap.company?.accountType ?? "Current Account"}
              onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), accountType: e.target.value } })}
            />
          </label>
          <label>
            <span>UPI ID / VPA</span>
            <input
              disabled={locked}
              value={snap.company?.upiId ?? "7598883121@ybl"}
              onChange={(e) => set({ ...snap, company: { ...DEFAULT_COMPANY_DETAILS, ...(snap.company || {}), upiId: e.target.value } })}
            />
          </label>
        </div>
      </div>
    </section>
    </>
  );
}
function Builder({ snap, set, locked, openPicker, role, dealerTier = "sub_dealer", grossValue = 0 }: R) {
  const [adding, setAdding] = useState<null | {
      kind: "room" | "floor";
      floor?: number;
      name: string;
    }>(null),
    [editingItem, setEditingItem] = useState(""),
    [draggedItem, setDraggedItem] = useState<{
      floorIndex: number;
      roomIndex: number;
      itemIndex: number;
    } | null>(null),
    [dragOverRoom, setDragOverRoom] = useState<{
      floorIndex: number;
      roomIndex: number;
    } | null>(null),
    [dragOverItem, setDragOverItem] = useState<{
      floorIndex: number;
      roomIndex: number;
      itemIndex: number;
      position: "before" | "after";
    } | null>(null),
    [draggedRoom, setDraggedRoom] = useState<{
      floorIndex: number;
      roomIndex: number;
    } | null>(null),
    [bulkSwitch, setBulkSwitch] = useState(false),
    [bulkDiscount, setBulkDiscount] = useState(""),
    // Last bulk change. Undo is offered only while nothing else has been edited since.
    [bulkUndo, setBulkUndo] = useState<{ before: R; after: R; text: string } | null>(null),
    [dragOverFloor, setDragOverFloor] = useState<number | null>(null),
    [dragOverRoomTarget, setDragOverRoomTarget] = useState<{
      floorIndex: number;
      roomIndex: number;
      position: "before" | "after";
    } | null>(null),
    floors = snap.floors || [],
    mut = (fn: (n: R) => void) => {
      const n = structuredClone(snap || {});
      if (!Array.isArray(n.floors)) n.floors = [];
      if (!Array.isArray(n.projectItems)) n.projectItems = [];
      for (const floor of n.floors) {
        if (!Array.isArray(floor.rooms)) floor.rooms = [];
        for (const room of floor.rooms) {
          if (!Array.isArray(room.items)) room.items = [];
        }
      }
      fn(n);
      set(n);
    };

  const applyBulk = (after: R, text: string) => {
    setBulkUndo({ before: snap, after, text });
    set(after);
  };
  const quoteItems: R[] = quoteLines(snap).map((l) => l.item);
  const switchLineCount = quoteItems.filter(isSwitchLine).length;
  const applyBulkDiscount = () => {
    if (bulkDiscount.trim() === "" || !quoteItems.length) return;
    const value = Math.min(100, Math.max(0, Number(bulkDiscount) || 0));
    applyBulk(setAllDiscounts(snap, value), `${value}% discount applied to ${quoteItems.length} item${quoteItems.length === 1 ? "" : "s"}.`);
    setBulkDiscount("");
  };

  const allRoomsList = useMemo(() => {
    const list: { floorIndex: number; roomIndex: number; label: string }[] = [];
    floors.forEach((fl: R, fIdx: number) => {
      (fl.rooms || []).forEach((rm: R, rIdx: number) => {
        list.push({
          floorIndex: fIdx,
          roomIndex: rIdx,
          label: `${rm.name || "Room"} (${fl.name || `Floor ${fIdx + 1}`})`,
        });
      });
    });
    return list;
  }, [floors]);

  const handleItemMove = (
    fromFloor: number,
    fromRoom: number,
    fromItem: number,
    toFloor: number,
    toRoom: number,
    toItem?: number,
    position?: "before" | "after",
  ) => {
    mut((n) => {
      const srcItems = n.floors?.[fromFloor]?.rooms?.[fromRoom]?.items;
      const destItems = n.floors?.[toFloor]?.rooms?.[toRoom]?.items;
      if (!srcItems || !destItems || !srcItems[fromItem]) return;

      const [item] = srcItems.splice(fromItem, 1);

      if (fromFloor === toFloor && fromRoom === toRoom) {
        let insertIndex = toItem !== undefined ? toItem : destItems.length;
        if (position === "after") {
          insertIndex = fromItem < insertIndex ? insertIndex : insertIndex + 1;
        } else if (position === "before") {
          insertIndex = fromItem < insertIndex ? Math.max(0, insertIndex) : insertIndex;
        }
        destItems.splice(Math.max(0, Math.min(insertIndex, destItems.length)), 0, item);
      } else {
        if (toItem === undefined) {
          destItems.push(item);
        } else {
          const insertIndex = position === "after" ? toItem + 1 : toItem;
          destItems.splice(Math.max(0, Math.min(insertIndex, destItems.length)), 0, item);
        }
      }
    });
  };

  const handleRoomMove = (
    fromFloor: number,
    fromRoom: number,
    toFloor: number,
    toRoom?: number,
    position?: "before" | "after",
  ) => {
    mut((n) => {
      const srcRooms = n.floors?.[fromFloor]?.rooms;
      const destRooms = n.floors?.[toFloor]?.rooms;
      if (!srcRooms || !destRooms || !srcRooms[fromRoom]) return;

      const [room] = srcRooms.splice(fromRoom, 1);

      if (fromFloor === toFloor) {
        let insertIndex = toRoom !== undefined ? toRoom : destRooms.length;
        if (position === "after") {
          insertIndex = fromRoom < insertIndex ? insertIndex : insertIndex + 1;
        } else if (position === "before") {
          insertIndex = fromRoom < insertIndex ? Math.max(0, insertIndex) : insertIndex;
        }
        destRooms.splice(Math.max(0, Math.min(insertIndex, destRooms.length)), 0, room);
      } else {
        if (toRoom === undefined) {
          destRooms.push(room);
        } else {
          const insertIndex = position === "after" ? toRoom + 1 : toRoom;
          destRooms.splice(Math.max(0, Math.min(insertIndex, destRooms.length)), 0, room);
        }
      }
    });
  };
  return (
    <div className="qbuilder">
      <section className="qtaxmodebar">
        <div>
          <b>Quotation billing mode</b>
          <span>Applies to every item in this quotation</span>
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <select
            disabled={locked}
            value={snap.taxMode || "GST"}
            onChange={(e) => {
              const taxMode = e.target.value;
              mut((next) => {
                next.taxMode = taxMode;
                for (const floor of next.floors || [])
                  for (const room of floor.rooms || [])
                    for (const item of room.items || []) item.taxMode = taxMode;
                for (const item of next.projectItems || []) item.taxMode = taxMode;
              });
            }}
          >
            <option value="GST">GST Bill</option>
            <option value="Non-GST">Non-GST Bill</option>
          </select>
          {!locked && (
            <>
              <button
                type="button"
                className="primary"
                style={{
                  padding: "9px 18px",
                  fontWeight: 700,
                  fontSize: "13px",
                  borderRadius: "8px",
                  background: "#0284c7",
                  color: "#ffffff",
                  border: "none",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  boxShadow: "0 2px 4px rgba(2, 132, 199, 0.2)",
                  whiteSpace: "nowrap",
                }}
                onClick={() => {
                  if (!floors || floors.length === 0) {
                    mut((n) => {
                      n.floors = [{ name: "Ground Floor", rooms: [{ name: "Living Room", note: "", items: [] }] }];
                    });
                    openPicker({ floor: 0, room: 0, floorName: "Ground Floor", roomName: "Living Room" });
                  } else if (!floors[0].rooms || floors[0].rooms.length === 0) {
                    mut((n) => {
                      n.floors[0].rooms = [{ name: "Living Room", note: "", items: [] }];
                    });
                    openPicker({ floor: 0, room: 0, floorName: floors[0].name, roomName: "Living Room" });
                  } else {
                    openPicker({ floor: 0, room: 0, floorName: floors[0].name, roomName: floors[0].rooms[0].name });
                  }
                }}
              >
                ＋ Add item
              </button>
              <button
                type="button"
                style={{
                  padding: "9px 14px",
                  fontWeight: 600,
                  fontSize: "13px",
                  borderRadius: "8px",
                  background: "#ffffff",
                  color: "#1e293b",
                  border: "1px solid #cbd5e1",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
                onClick={() =>
                  setAdding({
                    kind: "floor",
                    name: floors.length ? `Floor ${floors.length + 1}` : "Ground Floor",
                  })
                }
              >
                ＋ Add floor
              </button>
            </>
          )}
        </div>
      </section>
      {!locked && quoteItems.length > 0 && (
        <section className="qbulkbar" aria-label="Change all items">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyBulkDiscount();
            }}
          >
            <label htmlFor="qbulk-discount">
              <b>Discount on every item</b>
              <span>Replaces the discount % on each item</span>
            </label>
            <div className="qbulk-input">
              <input
                id="qbulk-discount"
                type="number"
                min="0"
                max="100"
                step="any"
                inputMode="decimal"
                placeholder="0"
                value={bulkDiscount}
                onChange={(e) => setBulkDiscount(e.target.value)}
              />
              <span>%</span>
            </div>
            <button type="submit" disabled={bulkDiscount.trim() === ""}>Apply to all</button>
          </form>
          {switchLineCount > 0 && (
            <div className="qbulk-switches">
              <div>
                <b>Switches</b>
                <span>Change all, or find and replace some</span>
              </div>
              <button type="button" onClick={() => setBulkSwitch(true)}>
                Change switches ({switchLineCount})
              </button>
            </div>
          )}
          {bulkUndo && bulkUndo.after === snap && (
            <p role="status">
              {bulkUndo.text}
              <button
                type="button"
                onClick={() => {
                  set(bulkUndo.before);
                  setBulkUndo(null);
                }}
              >
                Undo
              </button>
            </p>
          )}
        </section>
      )}
      {bulkSwitch && !locked && (
        <BulkSwitchModal
          snap={snap}
          resolveImage={resolveImageUrl}
          close={() => setBulkSwitch(false)}
          apply={(after: R, count: number) => {
            applyBulk(after, `${count} switch item${count === 1 ? "" : "s"} changed.`);
            setBulkSwitch(false);
          }}
        />
      )}
      {floors.map((f: R, fi: number) => {
        const isFloorDropTarget = dragOverFloor === fi && !!draggedRoom;
        return (
        <section
          className={`qfloor ${isFloorDropTarget ? "floor-drop-active" : ""}`}
          key={fi}
          onDragOver={(e) => {
            if (locked || !draggedRoom) return;
            e.preventDefault();
            e.stopPropagation();
            setDragOverFloor(fi);
          }}
          onDragLeave={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            if (
              e.clientX < rect.left ||
              e.clientX > rect.right ||
              e.clientY < rect.top ||
              e.clientY > rect.bottom
            ) {
              if (dragOverFloor === fi) setDragOverFloor(null);
            }
          }}
          onDrop={(e) => {
            if (locked || !draggedRoom) return;
            e.preventDefault();
            e.stopPropagation();
            handleRoomMove(draggedRoom.floorIndex, draggedRoom.roomIndex, fi);
            setDraggedRoom(null);
            setDragOverFloor(null);
            setDragOverRoomTarget(null);
          }}
        >
          <header>
            <input
              disabled={locked}
              value={f.name}
              onChange={(e) => mut((n) => (n.floors[fi].name = e.target.value))}
            />
            <b>
              {f.rooms.reduce(
                (a: number, r: R) => a + (r.items?.length || 0),
                0,
              )}{" "}
              items
            </b>
            {!locked && (
              <>
                <button
                  type="button"
                  style={{
                    background: "#0284c7",
                    color: "#ffffff",
                    fontWeight: 600,
                    border: "none",
                    borderRadius: "6px",
                    padding: "6px 12px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                  onClick={() => {
                    if (!f.rooms || f.rooms.length === 0) {
                      mut((n) => {
                        n.floors[fi].rooms = [{ name: "Living Room", note: "", items: [] }];
                      });
                      openPicker({ floor: fi, room: 0, floorName: f.name, roomName: "Living Room" });
                    } else {
                      openPicker({ floor: fi, room: 0, floorName: f.name, roomName: f.rooms[0].name });
                    }
                  }}
                >
                  ＋ Add item
                </button>
                <button
                  onClick={() => mut((n) => n.floors.push(structuredClone(f)))}
                >
                  Duplicate floor
                </button>
                <button
                  className="danger"
                  onClick={() => mut((n) => n.floors.splice(fi, 1))}
                >
                  Remove
                </button>
              </>
            )}
          </header>
          <div>
            {isFloorDropTarget && (!f.rooms || f.rooms.length === 0) && (
              <div className="qfloor-drop-indicator">
                <span>⇩ Drop room here to move into {f.name}</span>
              </div>
            )}
            {f.rooms.map((r: R, ri: number) => {
              const isRoomDragging =
                draggedRoom?.floorIndex === fi && draggedRoom?.roomIndex === ri;
              const isRoomDropTarget =
                dragOverRoom?.floorIndex === fi && dragOverRoom?.roomIndex === ri;
              const isTargetRoomPosition =
                dragOverRoomTarget?.floorIndex === fi &&
                dragOverRoomTarget?.roomIndex === ri;
              return (
              <article
                className={`qroom ${isRoomDragging ? "room-is-dragging" : ""} ${
                  isRoomDropTarget ? "drop-target-active" : ""
                } ${isTargetRoomPosition ? `drop-${dragOverRoomTarget.position}` : ""}`}
                key={ri}
                onDragOver={(e) => {
                  if (locked) return;
                  if (draggedRoom) {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const midY = rect.top + rect.height / 2;
                    const pos = e.clientY < midY ? "before" : "after";
                    setDragOverRoomTarget({ floorIndex: fi, roomIndex: ri, position: pos });
                    return;
                  }
                  if (draggedItem) {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverRoom({ floorIndex: fi, roomIndex: ri });
                  }
                }}
                onDragLeave={(e) => {
                  e.stopPropagation();
                  if (draggedRoom) {
                    if (
                      dragOverRoomTarget?.floorIndex === fi &&
                      dragOverRoomTarget?.roomIndex === ri
                    ) {
                      setDragOverRoomTarget(null);
                    }
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (
                    e.clientX < rect.left ||
                    e.clientX > rect.right ||
                    e.clientY < rect.top ||
                    e.clientY > rect.bottom
                  ) {
                    if (dragOverRoom?.floorIndex === fi && dragOverRoom?.roomIndex === ri) {
                      setDragOverRoom(null);
                    }
                  }
                }}
                onDrop={(e) => {
                  if (locked) return;
                  if (draggedRoom) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleRoomMove(
                      draggedRoom.floorIndex,
                      draggedRoom.roomIndex,
                      fi,
                      ri,
                      dragOverRoomTarget?.position || "after",
                    );
                    setDraggedRoom(null);
                    setDragOverFloor(null);
                    setDragOverRoomTarget(null);
                    return;
                  }
                  if (draggedItem) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleItemMove(
                      draggedItem.floorIndex,
                      draggedItem.roomIndex,
                      draggedItem.itemIndex,
                      fi,
                      ri,
                      undefined,
                      undefined,
                    );
                    setDraggedItem(null);
                    setDragOverRoom(null);
                    setDragOverItem(null);
                  }
                }}
              >
                <div className="qroomhead">
                  {!locked && (
                    <span
                      className="qroom-drag-handle"
                      title="Drag room to another floor or reorder"
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDraggedRoom({ floorIndex: fi, roomIndex: ri });
                        e.dataTransfer.setData(
                          "application/json",
                          JSON.stringify({ floorIndex: fi, roomIndex: ri }),
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDraggedRoom(null);
                        setDragOverFloor(null);
                        setDragOverRoomTarget(null);
                      }}
                    >
                      ⋮⋮ Room
                    </span>
                  )}
                  <input
                    disabled={locked}
                    value={r.name}
                    onChange={(e) =>
                      mut((n) => (n.floors[fi].rooms[ri].name = e.target.value))
                    }
                  />
                  <span>
                    {money(
                      (r.items || []).reduce(
                        (a: number, x: R) => a + line(x).taxable,
                        0,
                      ),
                    )}
                  </span>
                  {!locked && (
                    <>
                      <select
                        className="qroommoveselect"
                        value={fi}
                        title="Move this room to another floor"
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "new_floor") {
                            const newFloorName = prompt("Enter new floor name:", `Floor ${floors.length + 1}`);
                            if (!newFloorName?.trim()) return;
                            mut((n) => {
                              const [room] = n.floors[fi].rooms.splice(ri, 1);
                              n.floors.push({ name: newFloorName.trim(), rooms: [room] });
                            });
                          } else {
                            const targetFloor = parseInt(val, 10);
                            if (targetFloor !== fi) {
                              handleRoomMove(fi, ri, targetFloor);
                            }
                          }
                        }}
                      >
                        <option disabled value="">Move to floor…</option>
                        {floors.map((fl: R, flIdx: number) => (
                          <option key={flIdx} value={flIdx}>
                            Floor: {fl.name || `Floor ${flIdx + 1}`} {flIdx === fi ? "(Current)" : ""}
                          </option>
                        ))}
                        <option value="new_floor">＋ New floor…</option>
                      </select>
                      <button
                        onClick={() => openPicker({ floor: fi, room: ri, floorName: f.name, roomName: r.name })}
                      >
                        ＋ Add item
                      </button>
                      <button
                        onClick={() =>
                          mut((n) =>
                            n.floors[fi].rooms.push(structuredClone(r)),
                          )
                        }
                      >
                        Duplicate
                      </button>
                      <button
                        className="danger"
                        onClick={() => {
                          if (confirm(`Remove ${r.name} and all items inside it?`))
                            mut((n) => n.floors[fi].rooms.splice(ri, 1));
                        }}
                      >
                        Remove room
                      </button>
                    </>
                  )}
                </div>
                <input
                  className="roomnote"
                  disabled={locked}
                  placeholder="Room note"
                  value={r.note || ""}
                  onChange={(e) =>
                    mut((n) => (n.floors[fi].rooms[ri].note = e.target.value))
                  }
                />
                <div className="qitems">
                  {isRoomDropTarget && (!r.items || r.items.length === 0 || !dragOverItem) && (
                    <div className="qroom-drop-indicator">
                      <span>⇩ Drop item here to move into {r.name}</span>
                    </div>
                  )}
                  {(!r.items || r.items.length === 0) && (
                    <div className="qroom-empty-dropzone">
                      <span>No items in this room yet. Drag an item here or click "＋ Add item"</span>
                    </div>
                  )}
                  {(r.items || []).map((x: R, ii: number) => {
                    const itemKey = `${fi}-${ri}-${ii}`;
                    const isEditing = editingItem === itemKey;
                    const isItemDragging =
                      draggedItem?.floorIndex === fi &&
                      draggedItem?.roomIndex === ri &&
                      draggedItem?.itemIndex === ii;
                    const isOverThisItem =
                      dragOverItem?.floorIndex === fi &&
                      dragOverItem?.roomIndex === ri &&
                      dragOverItem?.itemIndex === ii;

                    return <article
                      className={`qitemcard ${isItemDragging ? "is-dragging" : ""} ${
                        isOverThisItem ? `drop-${dragOverItem.position}` : ""
                      } ${locked ? "locked" : ""}`}
                      key={itemKey}
                      draggable={!locked}
                      onDragStart={(e) => {
                        if (locked) return;
                        const tag = (e.target as HTMLElement).tagName.toLowerCase();
                        if (["input", "textarea", "select", "button", "label"].includes(tag)) {
                          e.preventDefault();
                          return;
                        }
                        setDraggedItem({ floorIndex: fi, roomIndex: ri, itemIndex: ii });
                        e.dataTransfer.setData(
                          "application/json",
                          JSON.stringify({ floorIndex: fi, roomIndex: ri, itemIndex: ii }),
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDraggedItem(null);
                        setDragOverRoom(null);
                        setDragOverItem(null);
                      }}
                      onDragOver={(e) => {
                        if (locked || !draggedItem) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const relY = e.clientY - rect.top;
                        const position = relY < rect.height / 2 ? "before" : "after";
                        setDragOverRoom({ floorIndex: fi, roomIndex: ri });
                        setDragOverItem({ floorIndex: fi, roomIndex: ri, itemIndex: ii, position });
                      }}
                      onDragLeave={(e) => {
                        e.stopPropagation();
                        if (
                          dragOverItem?.floorIndex === fi &&
                          dragOverItem?.roomIndex === ri &&
                          dragOverItem?.itemIndex === ii
                        ) {
                          setDragOverItem(null);
                        }
                      }}
                      onDrop={(e) => {
                        if (locked || !draggedItem) return;
                        e.preventDefault();
                        e.stopPropagation();
                        handleItemMove(
                          draggedItem.floorIndex,
                          draggedItem.roomIndex,
                          draggedItem.itemIndex,
                          fi,
                          ri,
                          ii,
                          dragOverItem?.position || "after",
                        );
                        setDraggedItem(null);
                        setDragOverRoom(null);
                        setDragOverItem(null);
                      }}
                    >
                    {/* ── Top row: drag handle / image / name / pills / qty / price / disc / total / actions ── */}
                    <div className="qitem">
                      {!locked && (
                        <div
                          className="qdrag-handle"
                          title="Drag to reorder or move across rooms"
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            setDraggedItem({ floorIndex: fi, roomIndex: ri, itemIndex: ii });
                            e.dataTransfer.setData(
                              "application/json",
                              JSON.stringify({ floorIndex: fi, roomIndex: ri, itemIndex: ii }),
                            );
                            e.dataTransfer.effectAllowed = "move";
                          }}
                        >
                          ⋮⋮
                        </div>
                      )}
                      <div className="qitem-thumb-wrapper" style={{ position: "relative", width: "46px", height: "46px", flexShrink: 0 }}>
                        <img
                          src={resolveImageUrl(x.image) || "/techomie-logo.jpg"}
                          alt=""
                          onError={onImageErrorFallback}
                          style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: "6px", background: "#f8fafc", border: "1px solid #e2e8f0" }}
                        />
                        {!locked && (
                          <label
                            title="Upload / Change Photo"
                            style={{
                              position: "absolute",
                              bottom: "-4px",
                              right: "-4px",
                              background: "#2563eb",
                              color: "#fff",
                              borderRadius: "50%",
                              width: "18px",
                              height: "18px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "10px",
                              cursor: "pointer",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
                            }}
                          >
                            📷
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: "none" }}
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const fd = new FormData();
                                fd.set("image", file);
                                const res = await fetch("/api/uploads", { method: "POST", body: fd });
                                const dat = await res.json();
                                if (res.ok && dat.url) {
                                  const key = dat.key || String(dat.url).split("/").pop();
                                  mut((n) => {
                                    n.floors[fi].rooms[ri].items[ii].image = dat.url;
                                  });
                                  if (x.variantId) {
                                    fetch("/api/products", {
                                      method: "PATCH",
                                      headers: { "content-type": "application/json" },
                                      body: JSON.stringify({ variantId: x.variantId, action: "update_image", imageKey: key }),
                                    }).catch(() => {});
                                  }
                                } else {
                                  alert(dat.error || "Unable to upload image");
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>
                      <span className="qitem-info">
                        {locked ? (
                          <b>
                            {x.name}
                            {x.series && <span className="item-pill-badge series">{x.series}</span>}
                            {x.technology && <span className="item-pill-badge tech">{x.technology}</span>}
                            {x.material && <span className="item-pill-badge mat">{x.material}</span>}
                            {x.edgeColor && <span className="item-pill-badge edge">{x.edgeColor}</span>}
                            {x.panelColor && <span className="item-pill-badge panel">{x.panelColor}</span>}
                            {x.module && <span className="item-pill-badge mod">{x.module}M</span>}
                          </b>
                        ) : (
                          <input
                            className="qitem-name-input"
                            value={x.name || ""}
                            placeholder="Item name"
                            onChange={(e) => mut((n) => n.floors[fi].rooms[ri].items[ii].name = e.target.value)}
                          />
                        )}
                        <small>
                          {x.brand} · {x.sku} · {x.variantSummary || ""}
                        </small>
                      </span>
                      <label className="qitem-num-field qitem-qty-field">
                        <small className="field-lbl">Qty</small>
                        <input
                          disabled={locked}
                          type="number"
                          min="1"
                          step="1"
                          value={wholeQty(x.qty)}
                          onChange={(e) =>
                            mut(
                              (n) =>
                                (n.floors[fi].rooms[ri].items[ii].qty = wholeQty(
                                  e.target.value,
                                )),
                            )
                          }
                        />
                      </label>
                      <label className="qitem-num-field qitem-rate-field">
                        <small className="field-lbl">Rate ₹</small>
                        <input
                          disabled={locked}
                          type="number"
                          step="any"
                          value={x.price}
                          onChange={(e) =>
                            mut(
                              (n) =>
                                (n.floors[fi].rooms[ri].items[ii].price =
                                  Number(e.target.value)),
                            )
                          }
                        />
                      </label>
                      <label className="qitem-num-field qitem-disc-field">
                        <small className="field-lbl">Disc %</small>
                        <input
                          disabled={locked}
                          type="number"
                          step="any"
                          min="0"
                          max="100"
                          value={x.discount || 0}
                          onChange={(e) =>
                            mut(
                              (n) =>
                                (n.floors[fi].rooms[ri].items[ii].discount =
                                  Number(e.target.value)),
                            )
                          }
                        />
                      </label>
                      <div className="qitem-num-field qitem-total-col">
                        <small className="field-lbl">Total</small>
                        <strong className="qitem-total-val">{money(line(x).taxable)}</strong>
                      </div>
                      {role === "admin" && (
                        <div
                          className={`qitem-num-field qitem-profit-badge ${(line(x).profit ?? 0) >= 0 ? "pos" : "neg"}`}
                          title={`Admin Only\nBuying Cost: ${money(line(x).cost)} (${money(line(x).unitCost)}/unit)\nProfit: ${money(line(x).profit)}\nMargin: ${line(x).margin}%`}
                        >
                          <small className="profit-lbl">PROFIT</small>
                          <b className="profit-val">{money(line(x).profit)}</b>
                          <span className="profit-sub">({line(x).margin}%)</span>
                        </div>
                      )}
                      {role === "dealer" && (() => {
                        const l = line(x);
                        const qty = wholeQty(x.qty) || 1;
                        const disc = x.dealerDiscount !== undefined
                          ? Number(x.dealerDiscount)
                          : getDealerItemDiscount(x, dealerTier, grossValue);
                        const unitDealerEx = Number(x.price || 0) * (1 - disc / 100);
                        const lineDealerCostEx = unitDealerEx * qty;
                        // Selling price is without GST; dealer margin is shown without GST:
                        const lineTaxable = l.taxable;
                        const lineProfit = Math.round(lineTaxable - lineDealerCostEx);
                        const lineMargin = lineTaxable > 0 ? Math.round((lineProfit / lineTaxable) * 100) : 0;
                        const gstRate = x.taxMode === "Non-GST" ? 0 : Number(x.gst || 18);
                        const unitDealerWithGst = unitDealerEx * (1 + gstRate / 100);
                        const lineDealerCostWithGst = unitDealerWithGst * qty;
                        return (
                          <div
                            className={`qitem-num-field qitem-profit-badge ${lineProfit >= 0 ? "pos" : "neg"}`}
                            style={{ background: "#f0fdf4", borderColor: "#86efac", color: "#166534" }}
                            title={`Your Purchase from Techomie (Excl. GST):\nRate: ${money(unitDealerEx)} / unit\nTotal Excl. GST: ${money(lineDealerCostEx)}\nYour Margin (Excl. GST): ${money(lineProfit)} (${lineMargin}%)\n\nGST (+${gstRate}%) added at billing:\nPurchase with GST: ${money(lineDealerCostWithGst)}`}
                          >
                            <small className="profit-lbl" style={{ color: "#15803d" }}>YOUR MARGIN</small>
                            <b className="profit-val" style={{ color: "#166534" }}>{money(lineProfit)}</b>
                            <span className="profit-sub" style={{ color: "#15803d" }}>({lineMargin}%)</span>
                          </div>
                        );
                      })()}
                      {!locked && (
                        <div className="qitemactions">
                          <button disabled={ii === 0} title="Move up" onClick={() => mut((n) => {const a=n.floors[fi].rooms[ri].items;[a[ii-1],a[ii]]=[a[ii],a[ii-1]]})}>↑</button>
                          <button disabled={ii === r.items.length - 1} title="Move down" onClick={() => mut((n) => {const a=n.floors[fi].rooms[ri].items;[a[ii],a[ii+1]]=[a[ii+1],a[ii]]})}>↓</button>
                          {allRoomsList.length > 1 && (
                            <select
                              className="qitemmoveselect"
                              title="Move item to another room"
                              value=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                const [targetF, targetR] = e.target.value.split(":").map(Number);
                                handleItemMove(fi, ri, ii, targetF, targetR);
                              }}
                            >
                              <option value="" disabled>Room ↷</option>
                              {allRoomsList.map((target) => (
                                <option
                                  key={`${target.floorIndex}:${target.roomIndex}`}
                                  value={`${target.floorIndex}:${target.roomIndex}`}
                                  disabled={target.floorIndex === fi && target.roomIndex === ri}
                                >
                                  {target.label}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            title={isEditing ? "Close edit details" : "Edit item details"}
                            className={`qitemeditbtn ${isEditing ? "active" : ""}`}
                            style={{
                              display: "inline-flex",
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "center",
                              whiteSpace: "nowrap",
                              gap: "4px",
                              padding: "0 10px",
                              height: "30px",
                              fontSize: "12px",
                              fontWeight: 600,
                              borderRadius: "6px",
                              background: isEditing ? "#eff6ff" : "#ffffff",
                              color: isEditing ? "#1d4ed8" : "#475467",
                              border: isEditing ? "1.5px solid #3b82f6" : "1px solid #cbd5e1",
                              cursor: "pointer",
                              minWidth: "64px",
                              boxSizing: "border-box",
                              flexShrink: 0,
                            }}
                            onClick={() => setEditingItem(isEditing ? "" : itemKey)}
                          >
                            <span style={{ fontSize: "12px", lineHeight: 1 }}>{isEditing ? "✓" : "✏️"}</span>
                            <span style={{ fontSize: "12px", lineHeight: 1 }}>{isEditing ? "Done" : "Edit"}</span>
                          </button>
                          <button className="danger" title="Remove item" onClick={() => mut((n) => n.floors[fi].rooms[ri].items.splice(ii, 1))}>×</button>
                        </div>
                      )}
                    </div>

                    {isEditing && !locked && (
                      <QuoteItemEditor
                        item={x}
                        role={role}
                        taxMode={snap.taxMode || "GST"}
                        update={(fn) => mut((n) => fn(n.floors[fi].rooms[ri].items[ii]))}
                        close={() => setEditingItem("")}
                        onRemove={() => mut((n) => n.floors[fi].rooms[ri].items.splice(ii, 1))}
                      />
                    )}
                    </article>
                  })}
                </div>
              </article>
            );
          })}
          </div>
          {!locked && (
            <div className="qflooractions">
              <button
                type="button"
                style={{
                  background: "#f0f9ff",
                  color: "#0284c7",
                  borderColor: "#bae6fd",
                  fontWeight: 600,
                }}
                onClick={() => {
                  if (!f.rooms || f.rooms.length === 0) {
                    mut((n) => {
                      n.floors[fi].rooms = [{ name: "Living Room", note: "", items: [] }];
                    });
                    openPicker({ floor: fi, room: 0, floorName: f.name, roomName: "Living Room" });
                  } else {
                    openPicker({ floor: fi, room: 0, floorName: f.name, roomName: f.rooms[0].name });
                  }
                }}
              >
                ＋ Add item to {f.name}
              </button>
              <button
                onClick={() =>
                  setAdding({ kind: "room", floor: fi, name: roomNames[0] })
                }
              >
                ＋ Add room
              </button>
            </div>
          )}
        </section>
        );
      })}
      {!locked && (
        <button
          className="addfloor"
          onClick={() =>
            setAdding({
              kind: "floor",
              name: floors.length
                ? `Floor ${floors.length + 1}`
                : "Ground Floor",
            })
          }
        >
          ＋ Add floor
        </button>
      )}
      {adding && (
        <div className="modalback">
          <form
            className="qnamemodal"
            onSubmit={(e) => {
              e.preventDefault();
              const name = adding.name.trim();
              if (!name) return;
              if (adding.kind === "room")
                mut((n) => {
                  if (!Array.isArray(n.floors)) n.floors = [];
                  const floorIdx = adding.floor ?? 0;
                  if (!n.floors[floorIdx]) {
                    n.floors[floorIdx] = { name: "Ground Floor", rooms: [] };
                  }
                  if (!Array.isArray(n.floors[floorIdx].rooms)) {
                    n.floors[floorIdx].rooms = [];
                  }
                  n.floors[floorIdx].rooms.push({
                    name,
                    note: "",
                    items: [],
                  });
                });
              else
                mut((n) => {
                  if (!Array.isArray(n.floors)) n.floors = [];
                  n.floors.push({
                    name,
                    rooms: [{ name: "Room", note: "", items: [] }],
                  });
                });
              setAdding(null);
            }}
          >
            <header>
              <div>
                <small>QUOTATION STRUCTURE</small>
                <h2>Add {adding.kind}</h2>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setAdding(null)}
              >
                &times;
              </button>
            </header>
            <label>
              <span>{adding.kind === "room" ? "Room name" : "Floor name"}</span>
              <input
                autoFocus
                list={
                  adding.kind === "room"
                    ? "standard-room-names"
                    : "standard-floor-names"
                }
                value={adding.name}
                onChange={(e) => setAdding({ ...adding, name: e.target.value })}
                placeholder={
                  adding.kind === "room" ? "Living Room" : "First Floor"
                }
              />
              <datalist id="standard-room-names">
                {roomNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <datalist id="standard-floor-names">
                {[
                  "Basement",
                  "Ground Floor",
                  "First Floor",
                  "Second Floor",
                  "Third Floor",
                  "Terrace",
                  "Outdoor",
                ].map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
            <div>
              <button type="button" onClick={() => setAdding(null)}>
                Cancel
              </button>
              <button
                type="submit"
                className="primary"
                disabled={!adding.name.trim()}
              >
                Add {adding.kind === "room" ? "Room" : "Floor"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
/* ─────────────────────────────────────────────────────────────────────────────
   Quotation line "Edit item" window.
   Opened from the Edit button on each line of the quotation item list. The
   general fields are shared by every line; the "options" section changes with
   the item's category (switch panels, door locks, curtains, gates, lighting…).
   ───────────────────────────────────────────────────────────────────────────── */
type ItemSpecField = { key: string; label: string; options?: string[]; placeholder?: string; suffix?: string };
type ItemCategoryProfile = { id: string; label: string; icon: string; match: RegExp; fields: ItemSpecField[] };

const QUOTE_ITEM_PROFILES: ItemCategoryProfile[] = [
  {
    id: "lock",
    label: "Door lock",
    icon: "🔐",
    match: /lock/i,
    fields: [
      { key: "doorType", label: "Door type", options: ["Wooden", "Metal", "Glass", "UPVC / Aluminium"] },
      { key: "handing", label: "Handing", options: ["Left hand", "Right hand"] },
      { key: "doorThickness", label: "Door thickness", placeholder: "e.g. 40-90", suffix: "mm" },
      { key: "finish", label: "Finish / colour", placeholder: "e.g. Matte black" },
    ],
  },
  {
    id: "curtain",
    label: "Curtain / window automation",
    icon: "🪟",
    match: /curtain|blind|window/i,
    fields: [
      { key: "trackLength", label: "Track length", placeholder: "e.g. 12", suffix: "ft" },
      { key: "opening", label: "Opening", options: ["Centre opening", "Left to right", "Right to left"] },
      { key: "mounting", label: "Mounting", options: ["Ceiling", "Wall"] },
      { key: "curtainType", label: "Curtain type", options: ["Ripple fold", "Pleated", "Roller blind", "Zebra blind", "Roman blind"] },
    ],
  },
  {
    id: "gate",
    label: "Gate / door automation",
    icon: "🚧",
    match: /gate|barrier|door automation/i,
    fields: [
      { key: "gateType", label: "Gate type", options: ["Sliding", "Swing (single leaf)", "Swing (double leaf)", "Boom barrier", "Rolling shutter"] },
      { key: "gateWeight", label: "Gate weight", placeholder: "e.g. 400", suffix: "kg" },
      { key: "gateLength", label: "Gate length / width", placeholder: "e.g. 18", suffix: "ft" },
    ],
  },
  {
    id: "lighting",
    label: "Lighting",
    icon: "💡",
    match: /light|lamp|led/i,
    fields: [
      { key: "colourTemp", label: "Colour temperature", options: ["Warm white (3000K)", "Neutral white (4000K)", "Cool white (6000K)", "Tunable white", "RGB / RGBW"] },
      { key: "wattage", label: "Wattage", placeholder: "e.g. 12", suffix: "W" },
      { key: "bodyColour", label: "Body colour", options: ["White", "Black", "Gold", "Grey"] },
    ],
  },
  {
    id: "connected",
    label: "Device / control",
    icon: "📡",
    match: /video|door ?phone|doorbell|sensor|gateway|hub|control|retrofit|camera|cctv|security|panel/i,
    fields: [
      { key: "connectivity", label: "Connectivity", options: ["Wi-Fi", "ZigBee", "Bluetooth", "Wired / PoE"] },
      { key: "mounting", label: "Mounting", options: ["Wall", "Ceiling", "Surface", "Flush"] },
      { key: "location", label: "Install location", placeholder: "e.g. Main door" },
    ],
  },
];

const quoteItemProfile = (x: R, category = ""): ItemCategoryProfile | null => {
  const text = `${category || x.category || ""}`;
  if (text) return QUOTE_ITEM_PROFILES.find((p) => p.match.test(text)) || null;
  return QUOTE_ITEM_PROFILES.find((p) => p.match.test(`${x.name || ""} ${x.description || ""}`)) || null;
};

const specLabel = (f: ItemSpecField, v: any) => (v === undefined || v === null || v === "" ? "" : `${v}${f.suffix ? ` ${f.suffix}` : ""}`);

const parseAttrs = (a: any): R => {
  if (!a) return {};
  if (typeof a === "string") {
    try { return JSON.parse(a || "{}"); } catch { return {}; }
  }
  return a;
};

function QuoteItemEditor({ item: x, update, close, role, taxMode, onRemove }: {
  item: R;
  update: (fn: (it: R) => void) => void;
  close: () => void;
  role: string;
  taxMode: string;
  onRemove?: () => void;
}) {
  const [catalog, setCatalog] = useState<{ category: string; subcategory: string; variants: R[] } | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const isSwitch = isSwitchLine(x);
  const isCustom = !!x.custom || !x.variantId;
  const category = x.category || catalog?.category || "";
  const profile = isSwitch ? null : quoteItemProfile(x, category);
  const specs: R = x.specs || {};

  // Look up the item's catalogue record so non-switch lines know their real
  // category and sibling variants (older lines were saved without a category).
  useEffect(() => {
    if (isSwitch || isCustom) return;
    let cancelled = false;
    setLoadingCatalog(true);
    fetch(`/api/products?id=${encodeURIComponent(x.variantId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.item) return;
        setCatalog({
          category: d.item.category || "",
          subcategory: d.item.subcategory || "",
          variants: (d.variants || []).filter((v: R) => v.active === undefined || !!Number(v.active) || v.id === x.variantId),
        });
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoadingCatalog(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x.variantId, isSwitch, isCustom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const set = (key: string, value: any) => update((it) => { it[key] = value; });

  const setSpec = (field: ItemSpecField, value: string) =>
    update((it) => {
      if (it.baseSummary === undefined) it.baseSummary = it.variantSummary || "";
      if (!it.category && catalog?.category) it.category = catalog.category;
      const next = { ...(it.specs || {}), [field.key]: value };
      if (!value) delete next[field.key];
      it.specs = next;
      const p = profile;
      const extra = p ? p.fields.map((f) => specLabel(f, next[f.key])).filter(Boolean) : [];
      it.variantSummary = [it.baseSummary, ...extra].filter(Boolean).join(" · ");
    });

  const applySwitchVariant = (match: R | undefined) => {
    if (!match) return;
    update((it) => {
      it.variantId = match.variantId;
      it.productId = match.productId || it.productId;
      it.sku = match.sku;
      it.price = match.price;
      it.purchaseCost = match.purchaseCost;
      it.series = match.series;
      it.technology = match.technology;
      it.material = match.material;
      if (match.image) it.image = match.image;
      it.variantSummary = switchSummary(it);
    });
  };

  const applyCatalogVariant = (v: R) =>
    update((it) => {
      const attrs = parseAttrs(v.attributes);
      it.variantId = v.id;
      it.sku = v.sku;
      it.price = Number(v.selling_price ?? it.price);
      if (v.purchase_cost !== undefined) it.purchaseCost = Number(v.purchase_cost || 0);
      if (v.tax_rate !== undefined && taxMode !== "Non-GST") it.gst = Number(v.tax_rate);
      if (v.warranty) it.warranty = v.warranty;
      if (v.image_key) it.image = resolveImageUrl(v.image_key);
      it.baseSummary = Object.values(attrs).filter(Boolean).join(" · ");
      const extra = profile ? profile.fields.map((f) => specLabel(f, (it.specs || {})[f.key])).filter(Boolean) : [];
      it.variantSummary = [it.baseSummary, ...extra].filter(Boolean).join(" · ");
    });

  const av: R[] = Array.isArray(x.availableVariants) ? x.availableVariants : [];
  const sectionTitle = isSwitch
    ? "Switch panel options"
    : profile
      ? `${profile.label} options`
      : isCustom
        ? "Custom item"
        : "Item options";

  const pill = (key: string, label: string, selected: boolean, onClick: () => void, opts: { disabled?: boolean; icon?: string; color?: string } = {}) => (
    <button
      key={key}
      type="button"
      className={`variantpill ${selected ? "active" : ""} ${opts.disabled ? "disabled" : ""}`}
      disabled={opts.disabled}
      onClick={onClick}
    >
      {opts.color && <span className="pillcolorindicator" style={{ backgroundColor: opts.color }} />}
      {opts.icon && <span className="pillicon">{opts.icon}</span>}
      <span className="pilllabel">{label}</span>
      {selected && <span className="pillcheck">✓</span>}
      {opts.disabled && <small className="pillna">(N/A)</small>}
    </button>
  );

  const body = (
    <div className="qie-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="qie" role="dialog" aria-modal="true" aria-label="Edit item">
        <header className="qie-head">
          <img src={resolveImageUrl(x.image) || "/techomie-logo.jpg"} alt="" onError={onImageErrorFallback} />
          <div>
            <small>
              {[x.brand, category, catalog?.subcategory].filter(Boolean).join(" · ") || "Quotation item"}
            </small>
            <h2>Edit item</h2>
            <p>{x.name || "Untitled item"}{x.sku ? ` · ${x.sku}` : ""}</p>
          </div>
          <button type="button" className="qie-x" onClick={close} aria-label="Close">×</button>
        </header>

        <div className="qie-body">
          <section className="qie-section">
            <h4>
              {isSwitch ? "🎛️" : profile?.icon || (isCustom ? "✍️" : "📦")} {sectionTitle}
            </h4>

            {isSwitch && (
              <div className="qitemeditvariantrows">
                {x.module && <p className="qie-hint">{x.module} module panel</p>}
                {av.length > 1 && (
                  <>
                    <div className="variantgroup">
                      <span className="variantgrouplabel">Series</span>
                      <div className="variantpills">
                        {SMART_SWITCH_SERIES.map((s) =>
                          pill(s.id, s.label, x.series === s.id, () =>
                            applySwitchVariant(
                              av.find((v) => v.series === s.id && v.technology === x.technology && v.material === x.material) ||
                              av.find((v) => v.series === s.id && v.technology === x.technology) ||
                              av.find((v) => v.series === s.id),
                            ), { disabled: !av.some((v) => v.series === s.id), icon: s.icon }),
                        )}
                      </div>
                    </div>
                    <div className="variantgroup">
                      <span className="variantgrouplabel">Technology</span>
                      <div className="variantpills">
                        {SMART_SWITCH_TECHNOLOGIES.map((t) =>
                          pill(t.id, t.label, x.technology === t.id, () =>
                            applySwitchVariant(
                              av.find((v) => (!x.series || v.series === x.series) && v.technology === t.id && v.material === x.material) ||
                              av.find((v) => (!x.series || v.series === x.series) && v.technology === t.id),
                            ), { disabled: !av.some((v) => (!x.series || v.series === x.series) && v.technology === t.id), icon: t.icon }),
                        )}
                      </div>
                    </div>
                    <div className="variantgroup">
                      <span className="variantgrouplabel">Material</span>
                      <div className="variantpills">
                        {SMART_SWITCH_MATERIALS.map((m) =>
                          pill(m.id, m.label, x.material === m.id, () =>
                            applySwitchVariant(
                              av.find((v) => (!x.series || v.series === x.series) && v.material === m.id && v.technology === x.technology) ||
                              av.find((v) => (!x.series || v.series === x.series) && v.material === m.id),
                            ), { disabled: !av.some((v) => (!x.series || v.series === x.series) && v.material === m.id), icon: m.icon }),
                        )}
                      </div>
                    </div>
                  </>
                )}
                <div className="variantgroup">
                  <span className="variantgrouplabel">Edge / bezel colour</span>
                  <div className="variantpills">
                    {SMART_SWITCH_EDGE_COLORS.map((ec) =>
                      pill(ec.id, ec.label, x.edgeColor === ec.id, () => update((it) => { it.edgeColor = ec.id; it.variantSummary = switchSummary(it); }), { icon: ec.icon, color: ec.colorCode }),
                    )}
                  </div>
                </div>
                <div className="variantgroup">
                  <span className="variantgrouplabel">Plate / panel colour</span>
                  <div className="variantpills">
                    {SMART_SWITCH_PANEL_COLORS.map((pc) =>
                      pill(pc.id, pc.label, x.panelColor === pc.id, () => update((it) => { it.panelColor = pc.id; it.variantSummary = switchSummary(it); }), { icon: pc.icon, color: pc.colorCode }),
                    )}
                  </div>
                </div>
              </div>
            )}

            {!isSwitch && !isCustom && (
              <div className="variantgroup">
                <span className="variantgrouplabel">Variant</span>
                {loadingCatalog && !catalog ? (
                  <p className="qie-hint">Loading variants…</p>
                ) : catalog && catalog.variants.length > 1 ? (
                  <div className="variantpills">
                    {catalog.variants.map((v) => {
                      const attrs = parseAttrs(v.attributes);
                      const label = v.name || Object.values(attrs).filter(Boolean).join(" · ") || v.sku;
                      return pill(String(v.id), `${label} · ${money(v.selling_price)}`, Number(v.id) === Number(x.variantId), () => applyCatalogVariant(v));
                    })}
                  </div>
                ) : (
                  <p className="qie-hint">{(x.baseSummary ?? x.variantSummary) || "This item has a single variant."}</p>
                )}
              </div>
            )}

            {profile && (
              <div className="qie-grid">
                {profile.fields.map((f) => (
                  <label key={f.key}>
                    <span>{f.label}{f.suffix ? ` (${f.suffix})` : ""}</span>
                    {f.options ? (
                      <select value={specs[f.key] || ""} onChange={(e) => setSpec(f, e.target.value)}>
                        <option value="">Not specified</option>
                        {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                        {specs[f.key] && !f.options.includes(specs[f.key]) && <option value={specs[f.key]}>{specs[f.key]}</option>}
                      </select>
                    ) : (
                      <input value={specs[f.key] || ""} placeholder={f.placeholder} onChange={(e) => setSpec(f, e.target.value)} />
                    )}
                  </label>
                ))}
              </div>
            )}

            {!isSwitch && !profile && (
              <p className="qie-hint">
                {isCustom
                  ? "Custom lines only use the details above."
                  : "No extra options for this category. Use the description and note for any specification."}
              </p>
            )}
            {!isSwitch && profile && <p className="qie-hint">Options you fill here are printed with the item on the quotation.</p>}
          </section>
          <section className="qie-section">
            <h4>Line details</h4>
            <div className="qie-grid">
              <label className="qie-wide"><span>Item name</span><input value={x.name || ""} onChange={(e) => set("name", e.target.value)} /></label>
              <label><span>Qty</span><input type="number" min="1" step="1" value={wholeQty(x.qty)} onChange={(e) => set("qty", wholeQty(e.target.value))} /></label>
              <label><span>Unit</span><input value={x.unit || "Nos"} onChange={(e) => set("unit", e.target.value)} /></label>
              <label><span>Rate ₹</span><input type="number" step="any" value={x.price ?? 0} onChange={(e) => set("price", Number(e.target.value))} /></label>
              <label><span>Discount %</span><input type="number" min="0" max="100" step="any" value={x.discount || 0} onChange={(e) => set("discount", Math.min(100, Math.max(0, Number(e.target.value) || 0)))} /></label>
              <label><span>GST %</span><input type="number" disabled={taxMode === "Non-GST"} value={x.gst || 0} onChange={(e) => set("gst", Number(e.target.value))} /></label>
              <label><span>Warranty</span><input value={x.warranty || ""} onChange={(e) => set("warranty", e.target.value)} /></label>
              {role === "admin" && (
                <label>
                  <span className="qie-admin">Buying cost ₹ (admin)</span>
                  <input
                    type="number"
                    step="any"
                    placeholder="0"
                    value={x.purchaseCost ?? x.purchase_cost ?? ""}
                    onChange={(e) => update((it) => { const v = Number(e.target.value); it.purchaseCost = v; it.purchase_cost = v; })}
                  />
                </label>
              )}
              <label className="qie-wide"><span>Description</span><textarea rows={2} value={x.description || ""} onChange={(e) => set("description", e.target.value)} /></label>
              <label className="qie-wide"><span>Line note / exclusions</span><textarea rows={2} value={x.note || ""} onChange={(e) => set("note", e.target.value)} /></label>
              <label className="qie-wide"><span>Photo URL / key</span><input placeholder="/products/... or filename" value={x.image || ""} onChange={(e) => set("image", e.target.value)} /></label>
              <label className="qie-check"><input type="checkbox" checked={!!x.optional} onChange={(e) => set("optional", e.target.checked)} /><span>Optional item (marked "Optional" on the quotation)</span></label>
            </div>
          </section>
        </div>

        <footer className="qie-foot">
          {onRemove && (
            <button type="button" className="qie-remove" onClick={() => { onRemove(); close(); }}>Remove item</button>
          )}
          <span className="qie-total">
            Line total {money(line(x).taxable)}
          </span>
          <button type="button" className="primary" onClick={close}>Done</button>
        </footer>
      </div>
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(body, document.body);
}

// The target room's current items, shown beside the item picker so lines can be
// checked and edited without closing it. On narrow screens it collapses to a bar.
function RoomItemsPanel({ room, roomName, floorName, role, taxMode, updateItems }: {
  room?: R;
  roomName: string;
  floorName: string;
  role: string;
  taxMode: string;
  updateItems: (fn: (items: R[]) => void) => void;
}) {
  const items: R[] = room?.items || [];
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const previousCount = useRef(items.length);

  // Bring a newly added line into view.
  useEffect(() => {
    if (items.length > previousCount.current && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
    previousCount.current = items.length;
  }, [items.length]);

  const set = (index: number, key: string, value: number) =>
    updateItems((list) => { list[index][key] = value; });
  const total = items.reduce((sum, x) => sum + line(x).taxable, 0);
  const editingItem = editing === null ? undefined : items[editing];

  return (
    <aside className={`qroompanel ${open ? "open" : ""}`} aria-label={`Items in ${roomName}`}>
      <div className="qroompanel-head">
        <div>
          <small>{floorName}</small>
          <h3>{roomName}</h3>
        </div>
        <div className="qroompanel-sum">
          <b>{money(total)}</b>
          <span>{items.length} item{items.length === 1 ? "" : "s"}</span>
        </div>
        <button type="button" className="qroompanel-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Hide items" : "Show items"}
        </button>
      </div>
      {items.length === 0 ? (
        <p className="qroompanel-empty">No items in this room yet. Items you add will appear here.</p>
      ) : (
        <ul ref={listRef} className="qroompanel-list">
          {items.map((x, index) => (
            <li key={index}>
              <div className="qroompanel-item">
                <img src={resolveImageUrl(x.image) || "/techomie-logo.jpg"} alt="" onError={onImageErrorFallback} />
                <div>
                  <b>{x.name || "Untitled item"}</b>
                  {x.variantSummary && <small>{x.variantSummary}</small>}
                </div>
                <strong>{money(line(x).taxable)}</strong>
              </div>
              <div className="qroompanel-fields">
                <label>
                  <span>Qty</span>
                  <input type="number" min="1" step="1" value={wholeQty(x.qty)} onChange={(e) => set(index, "qty", wholeQty(e.target.value))} />
                </label>
                <label>
                  <span>Rate ₹</span>
                  <input type="number" step="any" value={x.price ?? 0} onChange={(e) => set(index, "price", Number(e.target.value))} />
                </label>
                <label>
                  <span>Disc %</span>
                  <input type="number" min="0" max="100" step="any" value={x.discount || 0} onChange={(e) => set(index, "discount", Math.min(100, Math.max(0, Number(e.target.value) || 0)))} />
                </label>
                <button type="button" aria-label={`Edit ${x.name || "item"}`} onClick={() => setEditing(index)}>Edit</button>
                <button type="button" className="danger" aria-label={`Remove ${x.name || "item"}`} title="Remove item" onClick={() => updateItems((list) => { list.splice(index, 1); })}>×</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing !== null && editingItem && (
        <QuoteItemEditor
          item={editingItem}
          role={role}
          taxMode={taxMode}
          update={(fn) => updateItems((list) => fn(list[editing]))}
          close={() => setEditing(null)}
          onRemove={() => updateItems((list) => { list.splice(editing, 1); })}
        />
      )}
    </aside>
  );
}

function ItemPicker({ target, role, taxMode, close, add, updateItems, floors, onSelectTarget, dealerTier = "sub_dealer", quoteGrossValue = 0 }: R) {
  const [q, setQ] = useState(""),
    [items, setItems] = useState<R[]>([]),
    [loading, setLoading] = useState(false),
    [category, setCategory] = useState("Smart switches"),
    [seriesFilter, setSeriesFilter] = useState(""),
    [model, setModel] = useState(""),
    [technology, setTechnology] = useState(""),
    [material, setMaterial] = useState(""),
    [switchCount, setSwitchCount] = useState(""),
    [fanCount, setFanCount] = useState(""),
    [hvFilter, setHvFilter] = useState(""),
    [plugCount, setPlugCount] = useState(""),
    [moduleSize, setModuleSize] = useState(""),
    [added, setAdded] = useState(0),
    [showCustom, setShowCustom] = useState(false),
    [custom, setCustom] = useState<R>({ name: "", description: "", qty: 1, unit: "Nos", price: 0, discount: 0, gst: 18, warranty: "", note: "" }),
    [modelSelections, setModelSelections] = useState<Record<string, { series?: string; technology?: string; material?: string; edgeColor?: string; panelColor?: string; qty?: number }>>({});

  useEffect(() => {
    const t = setTimeout(async () => {
      setLoading(true);
      const query = encodeURIComponent(q.trim());
      // When a search term is entered, search across the entire catalog regardless of category
      const catParam = (q.trim() || !category) ? "" : `&category=${encodeURIComponent(category)}`;
      const limitParam = (category === "Smart switches" && !q.trim()) ? 3500 : 1500;
      try {
        const [masterResponse, legacyResponse] = await Promise.all([
          fetch(`/api/item-master?view=quotation&q=${query}`),
          fetch(`/api/products?q=${query}${catParam}&page=1&limit=${limitParam}&active=active`),
        ]);
        const [master, legacy] = await Promise.all([
          masterResponse.ok ? masterResponse.json() : { items: [] },
          legacyResponse.ok ? legacyResponse.json() : { items: [] },
        ]);
        const authoritative = master.items || [];
        const existing = legacy.items || [];
        setItems([...authoritative, ...existing.filter((item: R) => !authoritative.some((current: R) => current.sku === item.sku))]);
      } catch (err) {
        console.error("Failed to load products", err);
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [q, category]);

  const parsed: R[] = items.map((item: R): R => {
    let attrs: R = {};
    try {
      attrs = typeof item.attributes === "string" ? JSON.parse(item.attributes || "{}") : (item.attributes || {});
    } catch {
      attrs = {};
    }
    const normTech = normalizeSwitchTech(attrs.technology);
    const normMat = normalizeSwitchMat(attrs.material || attrs.finish);
    const normSeries = normalizeSwitchSeries(item.series || attrs.series || item.name);
    const switchSpecs = parseSwitchSpecs(item.name, attrs);
    return {
      ...item,
      parsedAttributes: attrs,
      normTech,
      normMat,
      normSeries,
      switchSpecs,
    };
  });

  const categories = [
    "Smart switches",
    "Door locks",
    "Security system",
    "Gate automation",
    "Smart curtains",
    "Lighting",
    "Others",
  ];

  const matchesPickerCategory = (itemCat: string, selectedCat: string): boolean => {
    if (!selectedCat) return true;
    const ic = (itemCat || "").toLowerCase();
    const sc = (selectedCat || "").toLowerCase();
    if (ic === sc) return true;
    if (sc.includes("doorlock") || sc.includes("door lock") || sc.includes("lock")) {
      return ic.includes("lock");
    }
    if (sc.includes("curtain")) {
      return ic.includes("curtain");
    }
    if (sc.includes("security")) {
      return ic.includes("security") || ic.includes("sensor") || ic.includes("doorbell") || ic.includes("vdp") || ic.includes("video") || ic.includes("panel");
    }
    if (sc.includes("gate")) {
      return ic.includes("gate") || ic.includes("barrier") || ic.includes("door automation") || ic.includes("window automation");
    }
    if (sc.includes("light")) {
      return ic.includes("light");
    }
    if (sc === "others") {
      return !["switch", "lock", "curtain", "gate", "light", "security"].some((c) => ic.includes(c));
    }
    return ic.includes(sc);
  };

  const switchModelsMap = new Map<string, R>();
  const regularItems: R[] = [];

  for (const item of parsed) {
    const isSwitch = item.category === "Smart switches";
    if (!isSwitch) {
      regularItems.push(item);
      continue;
    }
    const baseName = getSwitchBaseName(item.name);
    const mod = item.switchSpecs?.moduleSize || item.parsedAttributes.module || "std";
    const key = `${baseName}__${mod}`;
    if (!switchModelsMap.has(key)) {
      const displayName = baseName;
      const specs = parseSwitchSpecs(displayName, item.parsedAttributes);
      switchModelsMap.set(key, {
        key,
        productId: item.product_id,
        name: displayName,
        rawName: item.name,
        brand: item.brand,
        category: item.category,
        series: item.normSeries || item.series,
        module: specs.moduleSize || item.parsedAttributes.module || "",
        specs,
        shortDescription: item.short_description || item.description,
        description: item.description,
        unit: item.unit || "Nos",
        defaultTax: item.tax_rate || item.default_tax || 18,
        defaultWarranty: item.warranty || item.default_warranty || "",
        image: resolveImageUrl(item.image_key),
        variants: [],
      });
    }
    const m = switchModelsMap.get(key)!;
    if (!m.image && item.image_key) m.image = resolveImageUrl(item.image_key);
    m.variants.push(item);
  }

  const allSwitchModels = Array.from(switchModelsMap.values());

  const modelOptions = category === "Smart switches"
    ? allSwitchModels.map((m) => ({ id: m.key, name: `${m.name}${m.module ? ` (${m.module}M)` : ""}` }))
    : [...new Map(regularItems.map((item) => [String(item.product_id), { id: String(item.product_id), name: item.name }])).values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const techOptions = category === "Smart switches"
    ? SMART_SWITCH_TECHNOLOGIES.map((t) => t.id)
    : [...new Set(regularItems.map((item) => item.parsedAttributes.technology || item.normTech).filter(Boolean))].sort();

  const matOptions = category === "Smart switches"
    ? SMART_SWITCH_MATERIALS.map((m) => m.id)
    : [...new Set(regularItems.flatMap((item) => [item.parsedAttributes.material, item.parsedAttributes.finish, item.normMat]).filter(Boolean))].sort();

  const availableModules = Array.from(
    new Set(allSwitchModels.map((m) => m.module || m.specs?.moduleSize).filter(Boolean))
  ).sort((a, b) => Number(a) - Number(b));

  const availableSwitches = Array.from(
    new Set(allSwitchModels.map((m) => m.specs?.switches).filter((s) => s && s !== "0"))
  ).sort((a, b) => {
    const numA = Number(a), numB = Number(b);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    if (!isNaN(numA)) return -1;
    if (!isNaN(numB)) return 1;
    return String(a).localeCompare(String(b));
  });

  const activeSwitchFiltersCount = [
    seriesFilter,
    moduleSize,
    switchCount,
    fanCount,
    hvFilter,
    plugCount,
  ].filter(Boolean).length;

  const resetSwitchFilters = () => {
    setSeriesFilter("");
    setModuleSize("");
    setSwitchCount("");
    setFanCount("");
    setHvFilter("");
    setPlugCount("");
  };

  const filteredSwitchModels = allSwitchModels.filter((m) => {
    if (category && category !== "Smart switches") return false;
    if (seriesFilter) {
      const hasSeries = m.variants.some((v: R) => (v.normSeries || v.series) === seriesFilter);
      if (!hasSeries) return false;
    }
    if (model && m.key !== model && String(m.productId) !== model) return false;
    if (technology) {
      const hasTech = m.variants.some((v: R) => v.normTech === technology);
      if (!hasTech) return false;
    }
    if (material) {
      const hasMat = m.variants.some((v: R) => v.normMat === material);
      if (!hasMat) return false;
    }
    // Switch specifications filters:
    if (moduleSize && m.module !== moduleSize && m.specs?.moduleSize !== moduleSize) {
      return false;
    }
    if (switchCount && m.specs?.switches !== switchCount) {
      return false;
    }
    if (fanCount) {
      if (fanCount === "0" && m.specs?.fan !== "0") return false;
      if (fanCount === "with_fan" && m.specs?.fan === "0") return false;
      if (fanCount !== "0" && fanCount !== "with_fan" && m.specs?.fan !== fanCount) return false;
    }
    if (hvFilter) {
      if (hvFilter === "with_hv" && !m.specs?.hasHvSwitch) return false;
      if (hvFilter === "any_16a" && !m.specs?.hasAny16A) return false;
      if (hvFilter === "standard" && m.specs?.hasHvSwitch) return false;
    }
    if (plugCount) {
      if (plugCount === "0" && m.specs?.plugs !== "0") return false;
      if (plugCount === "with_plug" && m.specs?.plugs === "0") return false;
      if (plugCount !== "0" && plugCount !== "with_plug" && m.specs?.plugs !== plugCount) return false;
    }
    return true;
  });

  const rankModel = (name: string, series: string = "") => {
    if (!q.trim()) return 0;
    const nameLower = (name || "").toLowerCase();
    const seriesLower = (series || "").toLowerCase();
    const cleanQ = q.toLowerCase().trim();
    let score = 0;

    // 1. Exact full phrase match in product name:
    if (nameLower === cleanQ) score += 500;
    else if (nameLower.includes(cleanQ)) score += 250;

    // 2. Specific switch gang count (e.g. "8 switch", "6 switch", "10 switch"):
    const gangMatch = cleanQ.match(/(\d+)\s*switch/);
    if (gangMatch) {
      const desiredGang = gangMatch[1];
      const targetPattern = new RegExp(`\\b${desiredGang}\\s*switch\\b`, "i");
      if (targetPattern.test(nameLower)) {
        score += 200;
      } else {
        const actualGang = nameLower.match(/(\d+)\s*switch/);
        if (actualGang && actualGang[1] !== desiredGang) {
          score -= 160; // Heavily penalize wrong gang count (e.g. 10 switch when searching 8 switch)
        }
      }
    }

    // 3. Series matching:
    const userWantsColor = cleanQ.includes("color") || cleanQ.includes("colour");
    const itemHasColor = nameLower.includes("color") || seriesLower.includes("color");
    if (!userWantsColor && itemHasColor) {
      score -= 70; // Demote "Color" series if user didn't type "color"
    } else if (userWantsColor && itemHasColor) {
      score += 80;
    }

    const userWantsRoyal = cleanQ.includes("royal");
    const itemHasRoyal = nameLower.includes("royal") || seriesLower.includes("royal");
    if (!userWantsRoyal && itemHasRoyal) {
      score -= 25;
    } else if (userWantsRoyal && itemHasRoyal) {
      score += 80;
    }

    // 4. Token position & coverage in name:
    const terms = cleanQ.split(/\s+/).filter(Boolean);
    terms.forEach((term) => {
      if (nameLower.includes(term)) score += 25;
    });

    return score;
  };

  filteredSwitchModels.sort((a, b) => rankModel(b.name, b.series) - rankModel(a.name, a.series) || a.name.localeCompare(b.name));

  const filteredRegularItems = regularItems.filter((item) => {
    if (q.trim()) {
      const cleanQ = q.trim().toLowerCase();
      const name = (item.name || "").toLowerCase();
      const sku = (item.sku || "").toLowerCase();
      const brand = (item.brand || "").toLowerCase();
      const cat = (item.category || "").toLowerCase();
      const subcat = (item.subcategory || "").toLowerCase();
      const desc = (item.description || item.short_description || "").toLowerCase();
      const terms = cleanQ.split(/\s+/).filter(Boolean);
      const matchesAllTerms = terms.every((t) =>
        name.includes(t) || sku.includes(t) || brand.includes(t) || cat.includes(t) || subcat.includes(t) || desc.includes(t)
      );
      if (!matchesAllTerms) return false;
      // If user explicitly chose a specific category other than All/Switches, respect that category
      if (category && category !== "Smart switches" && !matchesPickerCategory(item.category, category)) return false;
    } else {
      if (category && !matchesPickerCategory(item.category, category)) return false;
    }
    if (model && String(item.product_id) !== model) return false;
    if (technology && item.normTech !== technology && item.parsedAttributes.technology !== technology) return false;
    if (material && item.normMat !== material && item.parsedAttributes.material !== material && item.parsedAttributes.finish !== material) return false;
    if (item.category === "Smart switches" && activeSwitchFiltersCount > 0) {
      const specs = item.switchSpecs;
      if (moduleSize && specs?.moduleSize !== moduleSize) return false;
      if (switchCount && specs?.switches !== switchCount) return false;
      if (fanCount) {
        if (fanCount === "0" && specs?.fan !== "0") return false;
        if (fanCount === "with_fan" && specs?.fan === "0") return false;
        if (fanCount !== "0" && fanCount !== "with_fan" && specs?.fan !== fanCount) return false;
      }
      if (hvFilter) {
        if (hvFilter === "with_hv" && !specs?.hasHvSwitch) return false;
        if (hvFilter === "any_16a" && !specs?.hasAny16A) return false;
        if (hvFilter === "standard" && specs?.hasHvSwitch) return false;
      }
      if (plugCount) {
        if (plugCount === "0" && specs?.plugs !== "0") return false;
        if (plugCount === "with_plug" && specs?.plugs === "0") return false;
        if (plugCount !== "0" && plugCount !== "with_plug" && specs?.plugs !== plugCount) return false;
      }
    }
    return true;
  });

  filteredRegularItems.sort((a, b) => rankModel(b.name, b.series) - rankModel(a.name, a.series) || a.name.localeCompare(b.name));

  const addAndContinue = (item: R) => { add(item); setAdded((count) => count + 1); };

  return (
    <div className="modalback">
      <div className="itemdrawer">
        <header>
          <div>
            <small>ITEMS MASTER</small>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginTop: "2px" }}>
              <h2 style={{ margin: 0 }}>Add item</h2>
              {floors && floors.length > 0 && onSelectTarget ? (
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#f8fafc", padding: "4px 10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
                  <span style={{ fontSize: "11px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Room:</span>
                  <select
                    style={{ background: "transparent", border: "none", outline: "none", fontSize: "13px", fontWeight: 700, color: "#0284c7", cursor: "pointer" }}
                    value={`${target?.floor ?? 0}-${target?.room ?? 0}`}
                    onChange={(e) => {
                      const [fi, ri] = e.target.value.split("-").map(Number);
                      const fl = floors[fi];
                      const rm = fl?.rooms?.[ri];
                      if (fl && rm) {
                        onSelectTarget({ floor: fi, room: ri, floorName: fl.name, roomName: rm.name });
                      }
                    }}
                  >
                    {floors.flatMap((fl: R, fi: number) =>
                      (fl.rooms || []).map((rm: R, ri: number) => (
                        <option key={`${fi}-${ri}`} value={`${fi}-${ri}`}>
                          {fl.name} → {rm.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : target?.roomName ? (
                <span className="itempicker-location" style={{ fontSize: "14px", fontWeight: 600, color: "#0284c7" }}>
                  → {target.floorName && <>{target.floorName} · </>}{target.roomName}
                </span>
              ) : null}
            </div>
          </div>
          <div className="itemdrawerclose">
            <span>{added ? `${added} item${added === 1 ? "" : "s"} added` : "Add multiple items, then close"}</span>
            <button onClick={close}>Done ×</button>
          </div>
        </header>

        <RoomItemsPanel
          key={`${target.floor}-${target.room}`}
          room={floors?.[target.floor]?.rooms?.[target.room]}
          roomName={floors?.[target.floor]?.rooms?.[target.room]?.name || target.roomName || "Room"}
          floorName={floors?.[target.floor]?.name || target.floorName || ""}
          role={role}
          taxMode={taxMode}
          updateItems={updateItems}
        />

        {/* Quick Category Navigation Bar */}
        <div style={{ display: "flex", gap: "6px", overflowX: "auto", padding: "6px 0 10px 0", flexWrap: "wrap", alignItems: "center" }}>
          {[
            { id: "", label: "All Items", icon: "📦" },
            { id: "Door locks", label: "Door Locks", icon: "🔐" },
            { id: "Smart switches", label: "Smart Switches", icon: "🔘" },
            { id: "Security system", label: "Security & VDP", icon: "📹" },
            { id: "Smart curtains", label: "Smart Curtains", icon: "🪟" },
            { id: "Gate automation", label: "Gate Automation", icon: "🚪" },
            { id: "Lighting", label: "Lighting", icon: "💡" },
            { id: "Others", label: "Others", icon: "⚙️" },
          ].map((cat) => {
            const isSel = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                style={{
                  padding: "6px 14px",
                  borderRadius: "20px",
                  border: isSel ? "1.5px solid #2563eb" : "1px solid #cbd5e1",
                  background: isSel ? "#eff6ff" : "#ffffff",
                  color: isSel ? "#1d4ed8" : "#334155",
                  fontWeight: isSel ? 700 : 500,
                  fontSize: "12px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  boxShadow: isSel ? "0 1px 3px rgba(37,99,235,0.15)" : "none",
                }}
                onClick={() => {
                  setCategory(cat.id);
                  setSeriesFilter("");
                  setModel("");
                  setTechnology("");
                  setMaterial("");
                  resetSwitchFilters();
                }}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <input
          className="itemsearch"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search Series 6, door locks, switch model, gang size, brand, SKU or category..."
        />

        <div className="itempickerfilters">
          <select value={category} onChange={(e) => {
            setCategory(e.target.value);
            setSeriesFilter("");
            setModel("");
            setTechnology("");
            setMaterial("");
            resetSwitchFilters();
          }}>
            <option value="">All categories</option>
            {categories.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          {(!category || category === "Smart switches") && (
            <select value={seriesFilter} onChange={(e) => setSeriesFilter(e.target.value)}>
              <option value="">All switch series</option>
              {SMART_SWITCH_SERIES.map((s) => (
                <option key={s.id} value={s.id}>{s.icon} {s.label}</option>
              ))}
            </select>
          )}
          <select value={model} onChange={(e) => { setModel(e.target.value); }}>
            <option value="">All models ({modelOptions.length})</option>
            {modelOptions.map((value) => <option key={value.id} value={value.id}>{value.name}</option>)}
          </select>
          <select value={technology} onChange={(e) => setTechnology(e.target.value)}>
            <option value="">All technologies</option>
            {techOptions.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select value={material} onChange={(e) => setMaterial(e.target.value)}>
            <option value="">All materials</option>
            {matOptions.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <button className="primary" onClick={() => setShowCustom((value) => !value)}>＋ Custom item</button>
        </div>

        {(!category || category === "Smart switches") && (
          <div className="switchspecsfilterbar">
            <div className="switchspecsfilterheader">
              <span>
                <b>Switch Board Filters</b>
                {activeSwitchFiltersCount > 0 && (
                  <span className="filtercountbadge">{activeSwitchFiltersCount} active</span>
                )}
                <small style={{ color: "#64748b", fontWeight: "normal" }}>
                  ({filteredSwitchModels.length} models)
                </small>
              </span>
              {activeSwitchFiltersCount > 0 && (
                <button
                  type="button"
                  className="switchspecsresetbtn"
                  onClick={resetSwitchFilters}
                >
                  ✕ Reset filters
                </button>
              )}
            </div>

            <div className="switchspecsgrid">
              <div className="switchspecitem">
                <label><span>📐 Module Size</span></label>
                <select
                  className={moduleSize ? "active-filter" : ""}
                  value={moduleSize}
                  onChange={(e) => setModuleSize(e.target.value)}
                >
                  <option value="">All modules</option>
                  {availableModules.map((m) => (
                    <option key={m} value={m}>{m} Module ({m}M)</option>
                  ))}
                </select>
              </div>

              <div className="switchspecitem">
                <label><span>🔘 No. of Switches</span></label>
                <select
                  className={switchCount ? "active-filter" : ""}
                  value={switchCount}
                  onChange={(e) => setSwitchCount(e.target.value)}
                >
                  <option value="">All switches</option>
                  {availableSwitches.map((sw) => {
                    const label = !isNaN(Number(sw))
                      ? `${sw} Switches`
                      : sw === "Bell"
                        ? "Door Bell"
                        : sw === "Curtain"
                          ? "Curtain Switch"
                          : sw === "Scene"
                            ? "Scene Controller"
                            : sw === "Dimmer"
                              ? "Dimmer Switch"
                              : sw;
                    return <option key={sw} value={sw}>{label}</option>;
                  })}
                  <option value="0">No Switches (0)</option>
                </select>
              </div>

              <div className="switchspecitem">
                <label><span>🌀 Fan (4-Speed)</span></label>
                <select
                  className={fanCount ? "active-filter" : ""}
                  value={fanCount}
                  onChange={(e) => setFanCount(e.target.value)}
                >
                  <option value="">All fans</option>
                  <option value="0">Without Fan (0)</option>
                  <option value="with_fan">With Fan (4-Speed)</option>
                  <option value="1">1 Fan (4-Speed)</option>
                  <option value="2">2 Fans (4-Speed)</option>
                </select>
              </div>

              <div className="switchspecitem">
                <label><span>⚡ HV Switch (16A)</span></label>
                <select
                  className={hvFilter ? "active-filter" : ""}
                  value={hvFilter}
                  onChange={(e) => setHvFilter(e.target.value)}
                >
                  <option value="">All HV options</option>
                  <option value="with_hv">⚡ 16A HV Switch</option>
                  <option value="any_16a">⚡ Any 16A (Switch/Socket)</option>
                  <option value="standard">Standard (6A only)</option>
                </select>
              </div>

              <div className="switchspecitem">
                <label><span>🔌 Plug / Socket</span></label>
                <select
                  className={plugCount ? "active-filter" : ""}
                  value={plugCount}
                  onChange={(e) => setPlugCount(e.target.value)}
                >
                  <option value="">All sockets / plugs</option>
                  <option value="0">Without Socket (0)</option>
                  <option value="with_plug">With Socket (Any)</option>
                  <option value="1">1 Socket</option>
                  <option value="2">2 Sockets</option>
                  <option value="3">3 Sockets</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {showCustom && (
          <div className="customquoteitem">
            <h3>Add an item not in Items Master</h3>
            <label><span>Item name *</span><input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} /></label>
            <label><span>Quantity</span><input type="number" min="1" step="1" value={wholeQty(custom.qty)} onChange={(e) => setCustom({ ...custom, qty: wholeQty(e.target.value) })} /></label>
            <label><span>Unit</span><input value={custom.unit} onChange={(e) => setCustom({ ...custom, unit: e.target.value })} /></label>
            <label><span>Rate</span><input type="number" min="0" value={custom.price} onChange={(e) => setCustom({ ...custom, price: Number(e.target.value) })} /></label>
            <label><span>Discount %</span><input type="number" min="0" max="100" value={custom.discount} onChange={(e) => setCustom({ ...custom, discount: Number(e.target.value) })} /></label>
            <label><span>GST %</span><input type="number" disabled={taxMode === "Non-GST"} value={custom.gst} onChange={(e) => setCustom({ ...custom, gst: Number(e.target.value) })} /></label>
            <label className="wide"><span>Description / specification</span><textarea value={custom.description} onChange={(e) => setCustom({ ...custom, description: e.target.value })} /></label>
            <label><span>Warranty</span><input value={custom.warranty} onChange={(e) => setCustom({ ...custom, warranty: e.target.value })} /></label>
            <label><span>Line note</span><input value={custom.note} onChange={(e) => setCustom({ ...custom, note: e.target.value })} /></label>
            <button className="primary" disabled={!custom.name.trim()} onClick={() => {
              const appliedDiscount = custom.discount ? Number(custom.discount) : 0;
              addAndContinue({ ...custom, discount: appliedDiscount, id: crypto.randomUUID(), custom: true, brand: "Custom", sku: "CUSTOM", taxMode });
              setCustom({ ...custom, name: "", description: "", note: "", price: 0, discount: 0 });
            }}>Add custom item</button>
          </div>
        )}

        <div className="pickeritems">
          {loading ? (
            <p style={{ padding: "20px", color: "#667085" }}>Searching Items…</p>
          ) : (
            <>
              {/* Render Smart Switch models with interactive Series, Technology, Material, Edge Colour & Panel Colour option pills */}
              {filteredSwitchModels.map((m) => {
                const curSel = modelSelections[m.key] || {};
                const availableSeries = new Set(m.variants.map((v: R) => v.normSeries || v.series).filter(Boolean));
                const availableTechs = new Set(m.variants.map((v: R) => v.normTech).filter(Boolean));
                const availableMats = new Set(m.variants.map((v: R) => v.normMat).filter(Boolean));

                // Determine active series
                const preferredSeriesOrder = ["Royal Edge", "Royal Edge Color", "Edge", "Edge Color", "Touch Panel", "Color Touch Panel", "Touch Plus", "Noviq Titan", "Noviq Luxeray"];
                let chosenSeries = curSel.series || (seriesFilter && availableSeries.has(seriesFilter) ? seriesFilter : "");
                if (!chosenSeries || !availableSeries.has(chosenSeries)) {
                  chosenSeries = ((preferredSeriesOrder.find((s) => availableSeries.has(s)) || Array.from(availableSeries)[0] || "") as unknown as string);
                }

                // Determine active tech and mat
                let chosenTech = curSel.technology || technology || "Wi-Fi";
                let chosenMat = curSel.material || material || "Acrylic";

                // Determine Edge colour and Panel colour
                const isEdgeSeries = /edge/i.test(chosenSeries);
                const chosenEdge = curSel.edgeColor || (isEdgeSeries ? "Rose Gold Edge" : "Rimless / Matching");
                const chosenPanel = curSel.panelColor || "Pure Black";

                let activeVariant = m.variants.find((v: R) =>
                  (!chosenSeries || (v.normSeries || v.series) === chosenSeries) &&
                  (!chosenTech || v.normTech === chosenTech) &&
                  (!chosenMat || v.normMat === chosenMat)
                );
                if (!activeVariant) {
                  activeVariant = m.variants.find((v: R) =>
                    (!chosenSeries || (v.normSeries || v.series) === chosenSeries) &&
                    (!chosenTech || v.normTech === chosenTech)
                  );
                }
                if (!activeVariant) {
                  activeVariant = m.variants.find((v: R) =>
                    (!chosenSeries || (v.normSeries || v.series) === chosenSeries) &&
                    (!chosenMat || v.normMat === chosenMat)
                  );
                }
                if (!activeVariant) {
                  activeVariant = m.variants.find((v: R) => (!chosenSeries || (v.normSeries || v.series) === chosenSeries));
                }
                if (!activeVariant) {
                  activeVariant = m.variants.find((v: R) => v.normTech === chosenTech && v.normMat === chosenMat);
                }
                if (!activeVariant) {
                  activeVariant = m.variants.find((v: R) => v.normTech === chosenTech);
                }
                if (!activeVariant) {
                  activeVariant = m.variants[0];
                }

                const currentSeries = activeVariant.normSeries || activeVariant.series || chosenSeries;
                const currentTech = activeVariant.normTech || chosenTech;
                const currentMat = activeVariant.normMat || chosenMat;

                const qty = curSel.qty || 1;
                const currentPrice = Number(activeVariant.selling_price || 0);
                const currentCost = Number(activeVariant.purchase_cost || 0);

                return (
                  <article key={m.key} className="switchmodelcard">
                    <div className="switchmodelhead">
                      <img
                        src={resolveImageUrl(activeVariant.image_key || m.image) || "/techomie-logo.jpg"}
                        alt={m.name}
                        onError={onImageErrorFallback}
                      />
                      <div className="switchmodeldetails">
                        <small>{m.brand} · {m.category}{currentSeries ? ` · ${currentSeries}` : ""}</small>
                        <b>{m.name || activeVariant.name || activeVariant.sku || "Smart Switch"}</b>
                        <div className="switchspecstags">
                          {m.module && <span className="modulebadge">{m.module} Module Panel</span>}
                          {m.specs?.switches && m.specs.switches !== "0" && (
                            <span className="specbadge switchbadge">🔘 {m.specs.switches} Switch</span>
                          )}
                          {m.specs?.fan && m.specs.fan !== "0" && (
                            <span className="specbadge fanbadge">🌀 {m.specs.fan} Fan (4-Speed)</span>
                          )}
                          {m.specs?.hasHvSwitch && (
                            <span className="specbadge hvbadge">⚡ 16A HV</span>
                          )}
                          {m.specs?.plugs && m.specs.plugs !== "0" && (
                            <span className="specbadge plugbadge">🔌 {m.specs.plugs} Socket</span>
                          )}
                        </div>
                        {m.shortDescription && <p>{m.shortDescription}</p>}
                      </div>
                    </div>

                    <div className="variantoptionscontainer">
                      <div className="variantgroup">
                        <span className="variantgrouplabel">Switch Variant / Series</span>
                        <div className="variantpills">
                          {SMART_SWITCH_SERIES.map((s) => {
                            const isAvail = availableSeries.has(s.id);
                            const isSelected = currentSeries === s.id;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                className={`variantpill ${isSelected ? "active" : ""} ${!isAvail ? "disabled" : ""}`}
                                disabled={!isAvail}
                                onClick={() =>
                                  setModelSelections((prev) => ({
                                    ...prev,
                                    [m.key]: { ...(prev[m.key] || {}), series: s.id },
                                  }))
                                }
                              >
                                <span className="pillicon">{s.icon}</span>
                                <span className="pilllabel">{s.label}</span>
                                {isSelected && <span className="pillcheck">✓</span>}
                                {!isAvail && <small className="pillna">(N/A)</small>}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="variantgroup">
                        <span className="variantgrouplabel">Technology Option</span>
                        <div className="variantpills">
                          {SMART_SWITCH_TECHNOLOGIES.map((t) => {
                            const isAvail = m.variants.some((v: R) => (!currentSeries || (v.normSeries || v.series) === currentSeries) && v.normTech === t.id);
                            const isSelected = currentTech === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                className={`variantpill ${isSelected ? "active" : ""} ${!isAvail ? "disabled" : ""}`}
                                disabled={!isAvail}
                                onClick={() =>
                                  setModelSelections((prev) => ({
                                    ...prev,
                                    [m.key]: { ...(prev[m.key] || {}), technology: t.id },
                                  }))
                                }
                              >
                                <span className="pillicon">{t.icon}</span>
                                <span className="pilllabel">{t.label}</span>
                                {isSelected && <span className="pillcheck">✓</span>}
                                {!isAvail && <small className="pillna">(N/A)</small>}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="variantgroup">
                        <span className="variantgrouplabel">Material Option</span>
                        <div className="variantpills">
                          {SMART_SWITCH_MATERIALS.map((mat) => {
                            const isAvail = m.variants.some((v: R) => (!currentSeries || (v.normSeries || v.series) === currentSeries) && v.normMat === mat.id);
                            const isSelected = currentMat === mat.id;
                            return (
                              <button
                                key={mat.id}
                                type="button"
                                className={`variantpill ${isSelected ? "active" : ""} ${!isAvail ? "disabled" : ""}`}
                                disabled={!isAvail}
                                onClick={() =>
                                  setModelSelections((prev) => ({
                                    ...prev,
                                    [m.key]: { ...(prev[m.key] || {}), material: mat.id },
                                  }))
                                }
                              >
                                <span className="pillicon">{mat.icon}</span>
                                <span className="pilllabel">{mat.label}</span>
                                {isSelected && <span className="pillcheck">✓</span>}
                                {!isAvail && <small className="pillna">(N/A)</small>}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="variantgroup">
                        <span className="variantgrouplabel">Edge / Bezel Colour</span>
                        <div className="variantpills">
                          {SMART_SWITCH_EDGE_COLORS.map((ec) => {
                            const isSelected = chosenEdge === ec.id;
                            return (
                              <button
                                key={ec.id}
                                type="button"
                                className={`variantpill ${isSelected ? "active" : ""}`}
                                onClick={() =>
                                  setModelSelections((prev) => ({
                                    ...prev,
                                    [m.key]: { ...(prev[m.key] || {}), edgeColor: ec.id },
                                  }))
                                }
                              >
                                <span className="pillcolorindicator" style={{ backgroundColor: ec.colorCode }} />
                                <span className="pillicon">{ec.icon}</span>
                                <span className="pilllabel">{ec.label}</span>
                                {isSelected && <span className="pillcheck">✓</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="variantgroup">
                        <span className="variantgrouplabel">Plate / Panel Colour</span>
                        <div className="variantpills">
                          {SMART_SWITCH_PANEL_COLORS.map((pc) => {
                            const isSelected = chosenPanel === pc.id;
                            return (
                              <button
                                key={pc.id}
                                type="button"
                                className={`variantpill ${isSelected ? "active" : ""}`}
                                onClick={() =>
                                  setModelSelections((prev) => ({
                                    ...prev,
                                    [m.key]: { ...(prev[m.key] || {}), panelColor: pc.id },
                                  }))
                                }
                              >
                                <span className="pillcolorindicator" style={{ backgroundColor: pc.colorCode }} />
                                <span className="pillicon">{pc.icon}</span>
                                <span className="pilllabel">{pc.label}</span>
                                {isSelected && <span className="pillcheck">✓</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="switchcardfooter">
                      <div className="switchpricing">
                        <strong>{money(currentPrice)}</strong>
                        {role === "admin" && (
                          <small>
                            Cost {money(currentCost)} · Margin {money(currentPrice - currentCost)}
                          </small>
                        )}
                        {role === "dealer" && (() => {
                          const disc = getDealerItemDiscount({ ...m, ...activeVariant, price: currentPrice }, dealerTier, quoteGrossValue + currentPrice * qty);
                          const buyExGst = currentPrice * (1 - disc / 100);
                          const margin = Math.round((currentPrice - buyExGst) * 100) / 100;
                          const marginPct = currentPrice > 0 ? Math.round((margin / currentPrice) * 100) : 0;
                          return (
                            <small style={{ color: "#166534", fontWeight: 600 }}>
                              Buy Ex-GST: {money(buyExGst)} · Margin: {money(margin)} ({marginPct}%)
                            </small>
                          );
                        })()}
                        <span className="skuinfo">{activeVariant.sku}</span>
                      </div>

                      <div className="switchcardcontrols">
                        <div className="switchqtywrap">
                          <span>Qty</span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={qty}
                            onChange={(e) => {
                              const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                              setModelSelections((prev) => ({
                                ...prev,
                                [m.key]: { ...(prev[m.key] || {}), qty: val },
                              }));
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          className="addbtn"
                          onClick={() =>
                            addAndContinue({
                              variantId: activeVariant.variant_id,
                              productId: activeVariant.product_id,
                              name: m.name,
                              brand: m.brand,
                              category: m.category,
                              series: currentSeries,
                              edgeColor: chosenEdge,
                              panelColor: chosenPanel,
                              sku: activeVariant.sku,
                              image: resolveImageUrl(activeVariant.image_key || m.image),
                              description: m.shortDescription || m.description || m.name,
                              technicalNotes: "",
                              technology: currentTech,
                              material: currentMat,
                              module: m.module,
                              variantSummary: `${currentSeries} · ${currentTech} · ${currentMat}${chosenEdge ? ` · ${chosenEdge}` : ""}${chosenPanel ? ` · ${chosenPanel}` : ""}${m.module ? ` · ${m.module} Module` : ""}`,
                              availableVariants: m.variants.map((v: R) => ({
                                variantId: v.variant_id,
                                productId: v.product_id,
                                sku: v.sku,
                                series: v.normSeries || v.series,
                                technology: v.normTech,
                                material: v.normMat,
                                price: Number(v.selling_price),
                                purchaseCost: Number(v.purchase_cost || 0),
                                taxRate: Number(v.tax_rate || 18),
                                warranty: v.warranty || "",
                                image: resolveImageUrl(v.image_key),
                              })),
                              qty,
                              unit: m.unit || "Nos",
                              price: currentPrice,
                              purchaseCost: currentCost,
                              discount: 0,
                              gst: Number(activeVariant.tax_rate || 18),
                              taxMode,
                              warranty:
                                activeVariant.warranty ||
                                m.defaultWarranty ||
                                (/edge/i.test(`${m.name} ${m.series || ""} ${activeVariant.series || ""}`)
                                  ? "10+10 Years"
                                  : "2+4 Years"),
                              optional: false,
                              note: "",
                            })
                          }
                        >
                          Add item
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}

              {/* Render regular non-switch items */}
              {filteredRegularItems.map((x) => {
                const attrs = x.parsedAttributes,
                  name = /^noviq\s/i.test(x.name)
                    ? x.name
                    : x.brand === "Noviq" || x.brand === "Noviq OEM"
                      ? `Noviq ${x.name}`
                      : x.name;
                return (
                  <article key={x.variant_id}>
                    <img
                      src={resolveImageUrl(x.image_key || x.image) || "/techomie-logo.jpg"}
                      alt=""
                      onError={onImageErrorFallback}
                    />
                    <div>
                      <small>
                        {x.brand} · {x.category}
                      </small>
                      <b>{name}</b>
                      <span>
                        {x.variant_name} · {x.sku}
                      </span>
                      <em>
                        {Object.entries(attrs)
                          .filter(([, v]) => v)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(" · ")}
                      </em>
                    </div>
                    <div>
                      <strong>{money(x.selling_price)}</strong>
                      {role === "admin" && (
                        <small>
                          Cost {money(x.purchase_cost)} · Margin {money(x.margin)}
                        </small>
                      )}
                      {role === "dealer" && (() => {
                        const disc = getDealerItemDiscount(x, dealerTier, quoteGrossValue + Number(x.selling_price));
                        const buyExGst = Number(x.selling_price) * (1 - disc / 100);
                        const margin = Math.round((Number(x.selling_price) - buyExGst) * 100) / 100;
                        const marginPct = Number(x.selling_price) > 0 ? Math.round((margin / Number(x.selling_price)) * 100) : 0;
                        return (
                          <small style={{ color: "#166534", fontWeight: 600 }}>
                            Buy Ex-GST: {money(buyExGst)} · Margin: {money(margin)} ({marginPct}%)
                          </small>
                        );
                      })()}
                      <button
                        onClick={() =>
                          addAndContinue({
                            variantId: x.variant_id,
                            productId: x.product_id,
                            name,
                            brand: x.brand,
                            category: x.category,
                            sku: x.sku,
                            image: resolveImageUrl(x.image_key),
                            description:
                              x.short_description || x.description || name,
                            technicalNotes: "",
                            variantSummary: Object.values(attrs)
                              .filter(Boolean)
                              .join(" · "),
                            qty: 1,
                            unit: x.unit || "Nos",
                            price: Number(x.selling_price),
                            purchaseCost: Number(x.purchase_cost || 0),
                            discount: 0,
                            gst: Number(x.tax_rate || 18),
                            taxMode,
                            warranty:
                              x.warranty ||
                              x.default_warranty ||
                              (/edge/i.test(`${x.name} ${x.series || ""}`) ? "10+10 Years" : "2+4 Years"),
                            optional: false,
                            note: "",
                          })
                        }
                      >
                        Add item
                      </button>
                    </div>
                  </article>
                );
              })}

              {filteredSwitchModels.length === 0 && filteredRegularItems.length === 0 && (
                <div style={{ padding: "40px 20px", textAlign: "center", color: "#667085" }}>
                  <p style={{ fontSize: "16px", fontWeight: 600 }}>No items found</p>
                  <p style={{ fontSize: "13px" }}>Try clearing your search or adjusting the technology / material filters.</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
function Payment({ snap, set, total, totals, role, locked, section }: R) {
  const plan = snap.paymentPlan || [],
    mut = (fn: (n: R) => void) => {
      const n = structuredClone(snap);
      fn(n);
      set(n);
    };
  return (
    <div className="qpay">
      {section !== "terms" && role === "admin" && (
        <section className="qcard qadmin-profit-card">
          <div className="qadmin-profit-card-head">
            <div>
              <small className="qadmin-badge-label">COMMERCIAL PROFITABILITY (ADMIN ONLY)</small>
              <h2>Quotation Profit &amp; Margin Summary</h2>
            </div>
            <span className="qadmin-badge-pill">🔒 Visible to you alone</span>
          </div>
          <div className="qadmin-metrics-grid">
            <div className="qmetric-card">
              <small>Taxable Revenue</small>
              <b>{money(totals?.taxable ?? 0)}</b>
            </div>
            <div className="qmetric-card">
              <small>Total Buying Cost</small>
              <b>{money(totals?.cost ?? 0)}</b>
            </div>
            <div className="qmetric-card highlight-profit">
              <small>Gross Profit</small>
              <b className={(totals?.profit ?? 0) >= 0 ? "pos" : "neg"}>{money(totals?.profit ?? 0)}</b>
            </div>
            <div className="qmetric-card highlight-margin">
              <small>Profit Margin</small>
              <b>{totals?.margin ?? 0}%</b>
            </div>
          </div>
        </section>
      )}
      {section !== "terms" && role === "dealer" && (
        <section className="qcard qadmin-profit-card" style={{ borderColor: "#86efac", background: "linear-gradient(to bottom right, #f0fdf4, #ffffff)" }}>
          <div className="qadmin-profit-card-head">
            <div>
              <small className="qadmin-badge-label" style={{ color: "#166534" }}>DEALER PURCHASE &amp; PROFIT MARGIN</small>
              <h2>Your Purchase from Techomie &amp; Margin Summary</h2>
            </div>
            <span className="qadmin-badge-pill" style={{ background: "#dcfce7", color: "#15803d", borderColor: "#bbf7d0" }}>
              🔒 Confirmed Dealer Rate (Excl. GST)
            </span>
          </div>
          <div className="qadmin-metrics-grid">
            <div className="qmetric-card">
              <small>Taxable Selling Value</small>
              <b>{money(totals?.taxable ?? 0)}</b>
              <span style={{ fontSize: "11px", color: "#64748b" }}>Excl. GST</span>
            </div>
            <div className="qmetric-card">
              <small>Your Purchase (Excl. GST)</small>
              <b>{money(totals?.dealerCostExGst ?? 0)}</b>
            </div>
            <div className="qmetric-card highlight-profit">
              <small>Your Net Profit (Excl. GST)</small>
              <b className={(totals?.dealerProfit ?? 0) >= 0 ? "pos" : "neg"}>{money(totals?.dealerProfit ?? 0)}</b>
            </div>
            <div className="qmetric-card highlight-margin">
              <small>Your Net Margin</small>
              <b>{totals?.dealerMargin ?? 0}%</b>
            </div>
            <div className="qmetric-card">
              <small>Purchase with GST</small>
              <b>{money(totals?.dealerCostWithGst ?? 0)}</b>
              <span style={{ fontSize: "11px", color: "#64748b" }}>incl. {money(totals?.dealerGst ?? 0)} GST</span>
            </div>
          </div>
          <p style={{ margin: "14px 0 0", fontSize: "11px", color: "#475569" }}>
            * Selling price is without GST. GST is added at the end on billing. Dealer profit and margin are calculated on the taxable (ex-GST) value.
          </p>
        </section>
      )}
      {section !== "terms" && <section className="qcard">
        <h2>Payment schedule</h2>
        {plan.map((m: R, i: number) => (
          <div className="milestone" key={i}>
            <input
              disabled={locked}
              value={m.name}
              onChange={(e) =>
                mut((n) => (n.paymentPlan[i].name = e.target.value))
              }
            />
            <input
              disabled={locked}
              type="number"
              value={m.percent || 0}
              onChange={(e) =>
                mut((n) => (n.paymentPlan[i].percent = Number(e.target.value)))
              }
            />
            <input
              disabled={locked}
              value={m.condition || ""}
              onChange={(e) =>
                mut((n) => (n.paymentPlan[i].condition = e.target.value))
              }
            />
            <b>{money((total * Number(m.percent || 0)) / 100)}</b>
            {!locked && (
              <button onClick={() => mut((n) => n.paymentPlan.splice(i, 1))}>
                ×
              </button>
            )}
          </div>
        ))}
        {!locked && (
          <button
            onClick={() =>
              mut((n) =>
                n.paymentPlan.push({
                  name: "Milestone",
                  percent: 0,
                  condition: "",
                }),
              )
            }
          >
            ＋ Add milestone
          </button>
        )}
      </section>}
      {section !== "pricing" && <section className="qcard">
        <h2>Warranty, exclusions and terms</h2>
        <label>
          <span>Warranty terms</span>
          <textarea
            disabled={locked}
            value={snap.warranty || ""}
            onChange={(e) => set({ ...snap, warranty: e.target.value })}
          />
        </label>
        <label>
          <span>Terms and conditions</span>
          <textarea
            disabled={locked}
            value={snap.terms || ""}
            onChange={(e) => set({ ...snap, terms: e.target.value })}
          />
        </label>
      </section>}
    </div>
  );
}
function ScopeTerms({ snap, set, locked }: R) {
  const mut = (fn: (next: R) => void) => {
      const next = structuredClone(snap);
      fn(next);
      set(next);
    },
    scope = snap.scope || {},
    scenes = snap.scenes || [];
  return (
    <div className="qscopeterms">
      <section className="qcard">
        <h2>Customer-facing scope</h2>
        <p className="qsectionhelp">Only include systems and categories present in this quotation.</p>
        <div className="qscopegrid">
          {Object.entries(scopeSectionLabels).map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <textarea
                disabled={locked}
                value={scope[key] || ""}
                onChange={(event) => mut((next) => {
                  next.scope = { ...(next.scope || {}), [key]: event.target.value };
                })}
              />
            </label>
          ))}
        </div>
      </section>
      <section className="qcard">
        <h2>Smart scenes</h2>
        {scenes.map((scene: R, index: number) => (
          <div className="qscenerow" key={scene.id || index}>
            <select disabled={locked} value={scene.name || "Welcome Home"} onChange={(event) => mut((next) => next.scenes[index].name = event.target.value)}>
              {["Welcome Home", "Good Night", "Away", "Movie", "Morning", "Security", "Custom scene"].map((name) => <option key={name}>{name}</option>)}
            </select>
            <input disabled={locked} value={scene.description || ""} placeholder="Customer-facing description" onChange={(event) => mut((next) => next.scenes[index].description = event.target.value)} />
            <input disabled={locked} value={scene.rooms || ""} placeholder="Rooms / actions" onChange={(event) => mut((next) => next.scenes[index].rooms = event.target.value)} />
            {!locked && <button onClick={() => mut((next) => next.scenes.splice(index, 1))}>×</button>}
          </div>
        ))}
        {!locked && <button onClick={() => mut((next) => {
          next.scenes = next.scenes || [];
          next.scenes.push({ id: crypto.randomUUID(), name: "Welcome Home", description: "", rooms: "" });
        })}>＋ Add scene</button>}
      </section>
      <section className="qcard qpay">
        <h2>Warranty and commercial terms</h2>
        <label><span>Warranty terms</span><textarea disabled={locked} value={snap.warranty || ""} onChange={(event) => set({ ...snap, warranty: event.target.value })} /></label>
        <label><span>Terms and conditions</span><textarea disabled={locked} value={snap.terms || ""} onChange={(event) => set({ ...snap, terms: event.target.value })} /></label>
      </section>
    </div>
  );
}
function QuotePaper({ quote, snap, totals }: R) {
  return (
    <article className="qpaper">
      <section className="qcover">
        {(snap.company?.logo || !snap.company?.dealer) && <img src={snap.company?.logo || "/techomie-logo.jpg"} alt={snap.company?.displayName || "Techomie"} />}
        <small>SMART HOME AUTOMATION PROPOSAL</small>
        <h1>{snap.details?.title}</h1>
        <p>Prepared for {quote.customer_name}</p>
        <b>
          {quote.number} · Rev {quote.revision || 0}
        </b>
        <span>
          {quote.site_name}, {quote.city}
        </span>
        <em>Valid until {snap.details?.validUntil || quote.valid_until}</em>
      </section>
      <section className="qintro">
        <h2>A smarter property, thoughtfully designed.</h2>
        <p>{snap.details?.introduction}</p>
      </section>
      {(snap.floors || []).map((f: R) => (
        <section className="qpaperscope" key={f.name}>
          <h2>{f.name}</h2>
          {f.rooms.map((r: R) => (
            <div key={r.name}>
              <h3>
                {r.name}
                <span>{r.note}</span>
              </h3>
              {r.items.map((x: R, i: number) => (
                <div className="qpaperline" key={i}>
                  <img
                    src={resolveImageUrl(x.image) || "/techomie-logo.jpg"}
                    alt=""
                    onError={onImageErrorFallback}
                  />
                  <span>
                    <b>
                      {x.name}
                      {x.optional ? " · Optional" : ""}
                    </b>
                    <small>{x.description}</small>
                    <em>
                      {x.sku} · {x.variantSummary}
                    </em>
                  </span>
                  <i>
                    {wholeQty(x.qty)} {x.unit}
                  </i>
                  <i>{money(x.price)}</i>
                  <strong>{money(line(x).taxable)}</strong>
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
      <section className="qpaperfinance">
        <h2>Commercial summary</h2>
        <p>
          <span>Subtotal</span>
          <b>{money(totals.subtotal)}</b>
        </p>
        <p>
          <span>Discount</span>
          <b>− {money(totals.discount)}</b>
        </p>
        <ExtraDiscountRow totals={totals} />
        <p>
          <span>Taxable value</span>
          <b>{money(totals.taxable)}</b>
        </p>
        <p>
          <span>CGST</span>
          <b>{money(totals.tax / 2)}</b>
        </p>
        <p>
          <span>SGST</span>
          <b>{money(totals.tax / 2)}</b>
        </p>
        <p className="grand">
          <span>Grand total</span>
          <b>{money(totals.grand)}</b>
        </p>
      </section>
      <section className="qpaperterms">
        <h2>Payment schedule</h2>
        {(snap.paymentPlan || []).map((m: R) => (
          <p key={m.name}>
            <b>
              {m.name} · {m.percent}%
            </b>
            <span>
              {m.condition} ·{" "}
              {money((totals.grand * Number(m.percent || 0)) / 100)}
            </span>
          </p>
        ))}
        <h2>Warranty</h2>
        <div style={{ whiteSpace: "pre-line" }}>
          {snap.warranty ? (
            snap.warranty.split("\n").map((line: string, i: number) => {
              const parts = line.split(/(\b\d+\s*Years?\b|\b\d+\+\d+\s*(?:Years?)?\b|\b\d+Y\s*\+\s*\d+Y\b)/gi);
              return (
                <p key={i} style={{ margin: "2px 0" }}>
                  {parts.map((p: string, j: number) =>
                    /(\b\d+\s*Years?\b|\b\d+\+\d+\s*(?:Years?)?\b|\b\d+Y\s*\+\s*\d+Y\b)/i.test(p) ? (
                      <strong key={j} className="qwarranty-years" style={{ fontWeight: 800 }}>{p}</strong>
                    ) : (
                      p
                    )
                  )}
                </p>
              );
            })
          ) : (
            <p>Standard product warranty applies.</p>
          )}
        </div>
        <h2>Terms & conditions</h2>
        <p>{snap.terms}</p>
        <footer>
          <span>{snap.company?.displayName || "Techomie Smart Devices"}</span>
          <b>Authorised Signatory</b>
        </footer>
      </section>
    </article>
  );
}

function inWords(num: number): string {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const n = Math.round(num);
  if (n === 0) return "Zero Rupees Only";
  const formatSection = (val: number): string => {
    let str = "";
    if (val >= 100) {
      str += a[Math.floor(val / 100)] + " Hundred ";
      val %= 100;
    }
    if (val >= 20) {
      str += b[Math.floor(val / 10)] + (val % 10 !== 0 ? " " + a[val % 10] : "") + " ";
    } else if (val > 0) {
      str += a[val] + " ";
    }
    return str;
  };
  let crore = Math.floor(n / 10000000);
  let lakh = Math.floor((n % 10000000) / 100000);
  let thousand = Math.floor((n % 100000) / 1000);
  let remainder = n % 1000;
  let res = "";
  if (crore) res += formatSection(crore) + "Crore ";
  if (lakh) res += formatSection(lakh) + "Lakh ";
  if (thousand) res += formatSection(thousand) + "Thousand ";
  if (remainder) res += formatSection(remainder);
  return res.trim() + " Rupees Only";
}

function QuotePaperPremium({ quote, snap, totals, branding: companyBranding = {} }: R) {
  // A dealer's quotation carries the dealer's own details only: no Techomie
  // fallbacks, header, footer or signature.
  const dealerDoc = !!snap.company?.dealer,
    branding: R = dealerDoc ? { ...companyBranding, header: "", footer: "", signature: "" } : companyBranding,
    fallback = (value: unknown, techomie: string) => String(value || (dealerDoc ? "" : techomie));
  const floors = snap.floors || [],
    rooms = floors.flatMap((floor: R) => floor.rooms || []),
    items = rooms.flatMap((room: R) => room.items || []),
    company = snap.company?.displayName || snap.company?.legalName || (dealerDoc ? "Dealership" : "Techomie Smart Devices"),
    brand = dealerDoc ? snap.company?.brandName || company : "Techomie",
    logo = fallback(snap.company?.logo, "/techomie-logo.jpg"),
    tagline = fallback(snap.company?.tagline, "Smart Homes • Security • Automation • Gate Automation"),
    phone = fallback(snap.company?.phone, "07598883121"),
    email = fallback(snap.company?.email, "info.techomie@gmail.com"),
    website = fallback(snap.company?.website, "https://www.techomie.com/"),
    gstin = fallback(snap.company?.gstin, "33GIMPP4721H1Z2"),
    address = [snap.company?.address, snap.company?.city, snap.company?.state, snap.company?.pincode].filter(Boolean).join(", ") || fallback(snap.company?.registeredAddress, "356/2, Church Rd, Sri Murugan Nagar, Phase II, Cheran ma Nagar, COIMBATORE 641048"),
    validity = snap.details?.validUntil || quote.valid_until,
    pdfFormat = quotePdfFormat(snap),
    detailed = pdfFormat !== "compact",
    templateId =
      snap.details?.templateId || branding.defaultQuoteTemplate || "luxury",
    designClass = templateId === "minimal" ? "qproposalclean" : "",
    templateStyle = {
      "--doc-primary": branding.primaryColour || "#0aa9e8",
      "--doc-secondary": branding.secondaryColour || "#071522",
      "--doc-accent": branding.accentColour || "#c8aa72",
      fontFamily: branding.pdfFont || "Arial",
    } as CSSProperties;
  const customerName = snap.details?.customerName || snap.details?.customer || quote.customer_name;
  const siteName = snap.details?.siteName || snap.details?.site || quote.site_name;
  const customerAddress = snap.details?.installationAddress || [quote.billing_address, quote.site_address, quote.city, quote.state, quote.pincode].filter(Boolean).join(", ");
  const customerPhone = snap.details?.customerPhone || quote.customer_phone || quote.phone;

  // Real row heights (mm) of every BOQ row, read from a hidden copy of the
  // tables. Pagination uses these so long names and wrapped badges never push
  // rows past the page footer (they would be cut off in the PDF).
  const [measuredRows, setMeasuredRows] = useState<Record<string, number>>({});
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => alive && setFontsReady((n) => n + 1));
    return () => { alive = false; };
  }, []);
  useLayoutEffect(() => {
    const box = measureRef.current;
    if (!box) return;
    const pxPerMm = 96 / 25.4;
    const next: Record<string, number> = {};
    box.querySelectorAll<HTMLElement>("tr[data-mkey]").forEach((row) => {
      next[row.dataset.mkey as string] = Math.round((row.getBoundingClientRect().height / pxPerMm) * 10) / 10;
    });
    setMeasuredRows((prev) => {
      const keys = Object.keys(next);
      const same = keys.length === Object.keys(prev).length && keys.every((k) => Math.abs((prev[k] || 0) - next[k]) < 0.3);
      return same ? prev : next;
    });
  });
  const customerEmail = snap.details?.customerEmail || quote.customer_email || quote.email;
  const customerGstin = snap.details?.gstin || quote.gstin;
  if (templateId === "minimal")
    return (
      <QuotePaperMinimal
        quote={quote}
        snap={snap}
        totals={totals}
        branding={branding}
      />
    );
  const head = (section: string) => (
    <header className="qpdfhead">
      <span>
        {logo && <img src={logo} alt={company} />}
        <b>{branding.header || company}</b>
      </span>
      <span>
        <small>{section}</small>
        <b>
          {quote.number} / REV {quote.revision || 0}
        </b>
      </span>
    </header>
  );
  const foot = (label: string, pageNum?: number, totalCount?: number) => (
    <footer className="qpdffoot">
      <span>{branding.contactFooter === false ? company : (branding.footer || company)}</span>
      <span>{label}</span>
      <span>
        {quote.number}
        {pageNum && totalCount ? `  ·  Page ${pageNum} of ${totalCount}` : ""}
      </span>
    </footer>
  );

function getRoomCapabilities(room: R): string[] {
  const items = room.items || [];
  const text = items
    .map((i: R) => `${i.name || ""} ${i.category || ""} ${i.description || ""}`)
    .join(" ")
    .toLowerCase();
  const caps: string[] = [];

  if (text.includes("curtain")) {
    caps.push("Motorized Curtain Schedules");
  }
  if (text.includes("dimmer") || text.includes("dimming")) {
    caps.push("Ambient Lighting Scenes");
  }
  if (text.includes("fan")) {
    caps.push("4-Speed Fan Regulation");
  }
  if (text.includes("lock")) {
    caps.push("Keyless Digital Access");
  }
  if (text.includes("gate") || text.includes("barrier")) {
    caps.push("Motorized Gate Access");
  }
  if (text.includes("switch") || items.length > 0) {
    if (!caps.includes("Ambient Lighting Scenes")) caps.push("Scene & Mood Controls");
    caps.push("App & Voice Control");
  }
  if (
    room.name?.toLowerCase().includes("bed") ||
    room.name?.toLowerCase().includes("master")
  ) {
    caps.push("Bedside Master All-Off");
  }
  return caps.slice(0, 3);
}

function getItemFeatureTag(item: R): string | null {
  const name = (item.name || "").toLowerCase();
  const desc = (item.description || "").toLowerCase();
  const cat = (item.category || "").toLowerCase();
  const full = `${name} ${desc} ${cat}`;

  if (full.includes("dimmer") || full.includes("dimming"))
    return "Smooth Dimming & Mood Control";
  if (full.includes("curtain")) return "Auto Open/Close & Timers";
  if (full.includes("fan")) return "4-Speed Hum-Free Regulation";
  if (full.includes("lock")) return "Biometric, PIN & App Access";
  if (full.includes("gate") || full.includes("barrier"))
    return "Remote & App Gate Operation";
  if (full.includes("gateway") || full.includes("hub"))
    return "High-Speed Mesh Central Hub";
  if (
    full.includes("motion") ||
    full.includes("radar") ||
    full.includes("sensor")
  )
    return "Presence-Based Auto-Trigger";
  if (
    full.includes("vdp") ||
    full.includes("doorbell") ||
    full.includes("intercom")
  )
    return "Two-Way Video & Remote Door Release";
  if (full.includes("switch")) return "Touch, Mobile App & Voice Control";
  return null;
}

interface SubsystemFeature {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  badge: string;
  icon: string;
  features: string[];
}

function getSnapAllItems(snap: R): R[] {
  const floors = snap.floors || [];
  return [
    ...floors.flatMap((f: R) => (f.rooms || []).flatMap((r: R) => r.items || [])),
    ...(snap.projectItems || []),
  ];
}

function checkItemMatchesType(item: R, type: string): boolean {
  const name = (item.name || "").toLowerCase();
  const desc = (item.description || "").toLowerCase();
  const cat = (item.category || "").toLowerCase();
  const subcat = (item.subcategory || "").toLowerCase();
  const series = (item.series || item.parsedAttributes?.series || "").toLowerCase();
  const tech = (item.technology || item.parsedAttributes?.technology || "").toLowerCase();
  const full = `${name} ${desc} ${cat} ${subcat} ${series} ${tech}`;

  switch (type) {
    case "lighting":
      return (
        cat.includes("light") ||
        cat.includes("switch") ||
        full.includes("switch") ||
        full.includes("dimmer") ||
        full.includes("dimming") ||
        full.includes("fan") ||
        full.includes("luxeray") ||
        full.includes("royal edge") ||
        full.includes("edge color") ||
        full.includes("edge") ||
        full.includes("touch") ||
        full.includes("light") ||
        full.includes("gang") ||
        full.includes("relay") ||
        full.includes("driver") ||
        full.includes("dali") ||
        full.includes("rgb") ||
        full.includes("bell")
      );
    case "curtains":
      return (
        cat.includes("curtain") ||
        full.includes("curtain") ||
        full.includes("tubular") ||
        full.includes("blind") ||
        full.includes("shade") ||
        full.includes("drape") ||
        full.includes("motorized track")
      );
    case "locks":
      return (
        cat.includes("lock") ||
        full.includes("lock") ||
        full.includes("deadbolt") ||
        full.includes("rim lock") ||
        full.includes("mortise") ||
        full.includes("biometric")
      );
    case "security":
      return (
        cat.includes("security") ||
        cat.includes("sensor") ||
        full.includes("sensor") ||
        full.includes("motion") ||
        full.includes("radar") ||
        full.includes("pir") ||
        full.includes("siren") ||
        full.includes("alarm") ||
        full.includes("detector") ||
        full.includes("vdp") ||
        full.includes("doorbell") ||
        full.includes("intercom")
      );
    case "cctv":
      return (
        cat.includes("cctv") ||
        cat.includes("camera") ||
        full.includes("cctv") ||
        full.includes("camera") ||
        full.includes("nvr") ||
        full.includes("dvr") ||
        full.includes("surveillance") ||
        full.includes("dome") ||
        full.includes("bullet")
      );
    case "gate":
      return (
        cat.includes("gate") ||
        cat.includes("barrier") ||
        full.includes("gate") ||
        full.includes("barrier") ||
        full.includes("sliding gate") ||
        full.includes("swing gate") ||
        full.includes("boom barrier") ||
        full.includes("gate motor")
      );
    case "network":
      return (
        cat.includes("network") ||
        full.includes("gateway") ||
        full.includes("hub") ||
        full.includes("zigbee") ||
        full.includes("router") ||
        full.includes("mesh") ||
        full.includes("access point") ||
        full.includes("poe") ||
        full.includes("repeater")
      );
    default:
      return false;
  }
}

function detectQuoteSubsystems(snap: R): SubsystemFeature[] {
  const items = getSnapAllItems(snap);
  const allSubsystems: SubsystemFeature[] = [
    {
      id: "lighting",
      category: "SMART LIGHTING",
      title: "Smart Lighting & Scene Control",
      subtitle: "Effortless ambiance, mobile touch & voice automation",
      badge: "Lighting",
      icon: "💡",
      features: [
        "Control lights from mobile",
        "Individual and group control",
        "Manual switch operation",
        "ON/OFF scheduling",
        "Scene-based control",
        "Voice control where supported",
        "Remote control when away from home",
        "Automation based on sensors and routines",
      ],
    },
    {
      id: "curtains",
      category: "SMART CURTAINS",
      title: "Smart Motorized Curtains",
      subtitle: "Automated sunlight management, privacy & quiet operation",
      badge: "Curtains",
      icon: "🪟",
      features: [
        "Open/close curtains remotely",
        "Scheduled opening and closing",
        "Scene-based curtain control",
        "Manual control",
        "Integration with other automation",
      ],
    },
    {
      id: "locks",
      category: "SMART DOOR LOCKS",
      title: "Smart Digital Door Locks",
      subtitle: "Bank-grade keyless entry, audit trail & multi-modal access",
      badge: "Door Locks",
      icon: "🔐",
      features: [
        "Keyless entry",
        "Fingerprint access",
        "PIN/password access",
        "RFID/card access where applicable",
        "Mobile/app access where supported",
        "Temporary access options",
        "Door status monitoring",
        "Mechanical key backup",
      ],
    },
    {
      id: "security",
      category: "INTEGRATED SECURITY",
      title: "Smart Security & Monitoring",
      subtitle: "24/7 proactive intrusion detection & instant mobile alerts",
      badge: "Security",
      icon: "🛡️",
      features: [
        "Door/window monitoring",
        "Motion detection",
        "Intrusion alerts",
        "Siren/alarm integration",
        "Mobile notifications",
        "CCTV integration where included",
        "Security automation scenarios",
      ],
    },
    {
      id: "gate",
      category: "GATE AUTOMATION",
      title: "Automated Gates & Boom Barriers",
      subtitle: "Driveway motorized operation, obstacle safety & long-range remotes",
      badge: "Gate Automation",
      icon: "⛩️",
      features: [
        "Automated gate opening/closing",
        "Remote operation",
        "Vehicle/person access control where applicable",
        "Safety features based on the selected controller",
        "Integration with smart-home controls where supported",
      ],
    },
  ];

  if (!items.length) {
    return [allSubsystems[0]];
  }

  const active = allSubsystems.filter((sub) =>
    items.some((item) => checkItemMatchesType(item, sub.id))
  );

  return active.length ? active : [allSubsystems[0]];
}

function synthesizeSmartScenes(subsystems: SubsystemFeature[]) {
  const ids = new Set(subsystems.map((s) => s.id));
  const hasLight = ids.has("lighting");
  const hasCurtain = ids.has("curtains");
  const hasLock = ids.has("locks");
  const hasGate = ids.has("gate");
  const hasSecurity = ids.has("security");

  const scenes = [];

  // 1. GOOD MORNING
  let morningSteps = "Lights ON → Curtains Open → Selected appliances ON";
  if (!hasCurtain) {
    morningSteps = "Warm Lights ON → Pathway Active → Water Heater ON";
  }
  scenes.push({
    name: "GOOD MORNING",
    time: "07:00 AM",
    icon: "🌅",
    steps: morningSteps,
    desc: "Awaken comfortably to gentle lighting and natural morning warmth automatically synchronized for your day.",
  });

  // 2. LEAVING HOME
  let awaySteps = "Lights OFF → Curtains Close → Security Mode ON";
  if (hasGate && hasLock) {
    awaySteps = "Lights OFF → Curtains Close → Doors Locked → Gate Closed → Security Mode ON";
  } else if (hasLock) {
    awaySteps = "Lights OFF → Curtains Close → Doors Checked & Locked → Security Mode ON";
  } else if (!hasCurtain && !hasSecurity) {
    awaySteps = "All Lights & Fans OFF → ACs OFF → Standby Power Saved";
  }
  scenes.push({
    name: "LEAVING HOME",
    time: "09:30 AM",
    icon: "🚪",
    steps: awaySteps,
    desc: "One touch near the main exit or on your phone puts the entire property into secure, power-saving away mode.",
  });

  // 3. MOVIE MODE
  let movieSteps = "Main Lights OFF → Accent Lights ON → Curtains Close";
  if (!hasCurtain) {
    movieSteps = "Main Lights OFF → Accent Lights Dimmed (20%) → Warm Ambiance ON";
  }
  scenes.push({
    name: "MOVIE MODE",
    time: "08:00 PM",
    icon: "🎬",
    steps: movieSteps,
    desc: "Dims the main lighting to warm cove tones and closes motorized window shades for an immersive private cinema feel.",
  });

  // 4. GOOD NIGHT
  let nightSteps = "Selected Lights OFF → Doors Checked → Security Mode ON";
  if (!hasLock && !hasSecurity) {
    nightSteps = "Selected Lights OFF → Bedside Master All-Off → Night Path Dim (10%)";
  }
  scenes.push({
    name: "GOOD NIGHT",
    time: "11:00 PM",
    icon: "🌙",
    steps: nightSteps,
    desc: "Turn off all active room switches and verify the home is safe and settled right from your bedside panel.",
  });

  // 5. WELCOME HOME (if gate or lock is present)
  if (hasGate || hasLock) {
    let welcomeSteps = "Gate Opens → Pathway Lights ON → Entrance Door Unlocked";
    if (!hasGate) {
      welcomeSteps = "Door Unlocked via Biometrics → Foyer Lights Welcome You";
    }
    scenes.push({
      name: "WELCOME HOME",
      time: "Arrival",
      icon: "🏡",
      steps: welcomeSteps,
      desc: "Drive up or walk through the entrance with automated entry and illuminated pathways welcoming you home.",
    });
  }

  return scenes.slice(0, 4);
}

const whyTechomiePoints = [
  "Professional installation",
  "Complete system configuration",
  "App setup",
  "Automation programming",
  "Customer demonstration",
  "User training",
  "Local technical support",
  "Product warranty",
  "After-sales service",
  "Integration of multiple systems",
  "Future expansion capability",
];


interface DecidedSwitchInfo {
  series: string;
  image: string;
  label: string;
  description: string;
}


interface ScopeCategoryItem {
  category: string;
  scope: string;
}

function detectScopeSummary(snap: R): ScopeCategoryItem[] {
  const items = getSnapAllItems(snap);
  const summary: ScopeCategoryItem[] = [];

  const hasLighting = items.some((i) => checkItemMatchesType(i, "lighting"));
  const hasCurtains = items.some((i) => checkItemMatchesType(i, "curtains"));
  const hasLocks = items.some((i) => checkItemMatchesType(i, "locks"));
  const hasSecurity = items.some((i) => checkItemMatchesType(i, "security"));
  const hasCctv = items.some((i) => checkItemMatchesType(i, "cctv"));
  const hasGate = items.some((i) => checkItemMatchesType(i, "gate"));
  const hasNetwork = items.some((i) => checkItemMatchesType(i, "network"));

  if (hasLighting) {
    summary.push({
      category: "Lighting Automation",
      scope: "Smart touch switches, dimmers, fan regulators and scene control",
    });
  }
  if (hasCurtains) {
    summary.push({
      category: "Curtain Automation",
      scope: "Motorized curtain track, tubular motors and automated scheduling",
    });
  }
  if (hasLocks || hasSecurity) {
    summary.push({
      category: "Security & Access",
      scope: "Smart biometric door locks, sensors, radar and siren integration",
    });
  }
  if (hasCctv) {
    summary.push({
      category: "CCTV & Surveillance",
      scope: "High-definition cameras, NVR recording and remote mobile live view",
    });
  }
  if (hasGate) {
    summary.push({
      category: "Gate Automation",
      scope: "Heavy-duty motor operator, controller, base plate and wireless remotes",
    });
  }
  if (hasNetwork) {
    summary.push({
      category: "Networking & Mesh",
      scope: "Wi-Fi, Zigbee 3.0 mesh gateway and local network infrastructure",
    });
  }

  if (summary.length === 0) {
    summary.push({
      category: "Smart Home Automation",
      scope: "Supply, installation, commissioning and smart app control",
    });
  }
  return summary;
}

function getDecidedSwitchSeries(snap: R): DecidedSwitchInfo | null {
  const allItems = getSnapAllItems(snap);

  const counts: Record<string, number> = {};
  for (const item of allItems) {
    const raw = (item.series || item.parsedAttributes?.series || item.name || "").toLowerCase();
    if (raw.includes("luxeray") || raw.includes("titan")) {
      counts["Noviq Luxeray"] = (counts["Noviq Luxeray"] || 0) + 1;
    } else if (raw.includes("royal edge color")) {
      counts["Royal Edge Color"] = (counts["Royal Edge Color"] || 0) + 1;
    } else if (raw.includes("royal edge")) {
      counts["Royal Edge"] = (counts["Royal Edge"] || 0) + 1;
    } else if (raw.includes("edge color")) {
      counts["Edge Color"] = (counts["Edge Color"] || 0) + 1;
    } else if (raw.includes("edge")) {
      counts["Edge"] = (counts["Edge"] || 0) + 1;
    } else if (raw.includes("touch plus") || raw.includes("color touch")) {
      counts["Touch Plus"] = (counts["Touch Plus"] || 0) + 1;
    } else if (raw.includes("touch panel") || raw.includes("touch")) {
      counts["Touch Panel"] = (counts["Touch Panel"] || 0) + 1;
    }
  }

  let bestSeries = "";
  let maxCount = 0;
  for (const [s, count] of Object.entries(counts)) {
    if (count > maxCount) {
      maxCount = count;
      bestSeries = s;
    }
  }

  if (!bestSeries) return null;

  switch (bestSeries) {
    case "Royal Edge":
      return {
        series: "Royal Edge",
        image: "/products/switches/royal-edge-series.png",
        label: "Noviq Royal Edge Collection",
        description: "Signature gold base accent bar with crystal tempered glass & multi-color icon illumination",
      };
    case "Royal Edge Color":
    case "Edge Color":
      return {
        series: "Edge Color",
        image: "/products/switches/edge-color-series.png",
        label: "Noviq Edge Color Series",
        description: "Ultra-slim metallic gold bezel with vibrant dual-color backlit touch icons & precision dimming",
      };
    case "Edge":
      return {
        series: "Edge",
        image: "/products/switches/edge-series.png",
        label: "Noviq Edge Series",
        description: "Minimalist circular ring touch sensors encased in an anodized champagne gold metallic frame",
      };
    case "Touch Plus":
    case "Touch Panel":
      return {
        series: "Touch Plus",
        image: "/products/switches/touch-plus-series.png",
        label: "Noviq Touch Plus Series",
        description: "Frameless pure black crystal glass with cyan glowing square capacitive touch points",
      };
    case "Noviq Luxeray":
    default:
      return {
        series: "Noviq Luxeray",
        image: "/products/switches/noviq-luxeray-series.png",
        label: "Noviq Luxeray Series",
        description: "Architectural luxury frameless glass with branded NOVIQ insignia & custom laser engraved icons",
      };
  }
}

  // One BOQ table row. Used by the real pages and by the hidden measuring
  // table, so pagination is based on the height rows actually render at.
  const renderBoqRow = (item: R, index: number, sno: number, measureKey?: string) => {
                        const isDuplicateDesc =
                          item.description &&
                          (item.description.trim() === item.name.trim() ||
                            item.name.toLowerCase().includes(item.description.trim().toLowerCase()) ||
                            item.description.toLowerCase().includes(item.name.trim().toLowerCase()));
                        const itemPrice = Number(item.price || 0);
                        const discPercent = Number(item.discount || 0);
                        const discPrice = itemPrice * (1 - discPercent / 100);
                        return (
                          <tr key={index} className="qboqrow" data-mkey={measureKey}>
                            <td className="td-sno">{sno}</td>
                            <td className="td-img">
                              <div className="qboqimgwrap">
                                <img
                                  src={resolveImageUrl(item.image) || logo}
                                  alt=""
                                  onError={(e) => onImageErrorFallback(e, logo)}
                                />
                              </div>
                            </td>
                            <td className="td-details">
                              <b>
                                {item.name} {item.optional ? "(Optional)" : ""}
                              </b>
                              {item.description && !isDuplicateDesc && (
                                <small>{item.description}</small>
                              )}
                              <div className="qitem-pills">
                                <span className="item-pill-badge noviq-badge"><span className="qpilltext">NOVIQ</span></span>
                                {item.series && <span className="item-pill-badge series"><span className="qpilltext">{item.series}</span></span>}
                                {item.technology && <span className="item-pill-badge tech"><span className="qpilltext">{item.technology}</span></span>}
                                {item.material && <span className="item-pill-badge mat"><span className="qpilltext">{item.material}</span></span>}
                                {item.edgeColor && <span className="item-pill-badge edge"><span className="qpilltext">{item.edgeColor}</span></span>}
                                {item.panelColor && <span className="item-pill-badge panel"><span className="qpilltext">{item.panelColor}</span></span>}
                                {item.module && (
                                  <span className="item-pill-badge mod">
                                    <span className="qpilltext">
                                      {String(item.module).toUpperCase().endsWith("M") ? item.module : `${item.module}M`}
                                    </span>
                                  </span>
                                )}
                                {getItemFeatureTag(item) && <span className="item-pill-badge feature"><span className="qpilltext">✦ {getItemFeatureTag(item)}</span></span>}
                                {item.sku && <span className="qitemsku"><span className="qpilltext">{item.sku}</span></span>}
                              </div>
                            </td>
                            <td className="td-qty">
                              {wholeQty(item.qty)}
                              <span className="qtyunit">{item.unit || "Nos"}</span>
                            </td>
                            <td className="td-rate">{money(itemPrice)}</td>
                            <td className="td-disc">
                              {discPercent > 0 ? `${discPercent}%` : "—"}
                            </td>
                            <td className="td-discamt">{money(discPrice)}</td>
                            <td className="td-amt">{money(line(item).taxable)}</td>
                          </tr>
                        );
  };

// Fallback height estimate (mm) for a BOQ row before it has been measured.
// Based on the product column width (~58mm) and the badge row layout.
function estimateBoqRowMm(item: R): number {
  const nameChars = String(item.name || "").length + (item.optional ? 11 : 0);
  const nameLines = Math.max(1, Math.ceil(nameChars / 34));
  const desc = String(item.description || "").trim();
  const descLines = desc && !String(item.name || "").toLowerCase().includes(desc.toLowerCase()) ? Math.ceil(desc.length / 52) : 0;
  const pills = ["NOVIQ", item.series, item.technology, item.material, item.edgeColor, item.panelColor, item.module ? `${item.module}M` : ""]
    .filter(Boolean)
    .map((t) => String(t).length * 5.2 + 18);
  if (item.sku) pills.push(String(item.sku).length * 5 + 16);
  let pillRows = 1, rowWidth = 0;
  for (const w of pills) {
    if (rowWidth && rowWidth + w > 215) { pillRows++; rowWidth = 0; }
    rowWidth += w + 4;
  }
  if (getItemFeatureTag(item)) pillRows++;
  const textPx = nameLines * 15 + descLines * 11.5 + pillRows * 21 + 14;
  return Math.max(24, textPx / (96 / 25.4)) + 1;
}

  const paginateFloor = (floor: R, floorIndex: number) => {
    const pages: R[] = [];
    let currentPageRooms: R[] = [];
    let currentUsed = 0;

    // Active room count determines floor map height on the first page
    const activeRooms = (floor.rooms || []).filter((r: R) => (r.items || []).length > 0);
    const activeRoomsCount = activeRooms.length;

    // Floor map height on first page (compact line spacing)
    const mapLines = activeRoomsCount > 0 ? Math.ceil(activeRoomsCount / 5) : 0;
    const mapHeightMm = activeRoomsCount > 0 ? Math.min(24, 10 + mapLines * 4.5) : 0;

    // Page budgets in mm, measured from the rendered A4 page (295.5mm tall,
    // 13mm top padding, 25mm reserved for the footer): about 255mm of usable
    // height after a small safety margin.
    // - First page of a floor: header + section title (~43mm) + floor map.
    // - Continuation pages: header + compact title (~34mm).
    const USABLE_MM = 255;
    const getBudget = (isFirst: boolean) => {
      if (isFirst) {
        return Math.max(110, USABLE_MM - (43 + mapHeightMm));
      }
      return USABLE_MM - 34;
    };

    // Uses the row's real rendered height when it has been measured, and a
    // text-length estimate otherwise (first render, or before fonts load).
    const getItemHeight = (item: R, key: string) => {
      const measured = measuredRows[key];
      if (measured) return measured + 0.5;
      return estimateBoqRowMm(item);
    };

    const pushCurrentPage = () => {
      if (currentPageRooms.length) {
        pages.push({ rooms: currentPageRooms, hasFloorSummary: false });
        currentPageRooms = [];
        currentUsed = 0;
      }
    };

    const rooms = floor.rooms || [];
    for (let rIdx = 0; rIdx < rooms.length; rIdx++) {
      const room = rooms[rIdx];
      const items = room.items || [];
      const budget = getBudget(pages.length === 0);

      if (!items.length) {
        const cost = 16;
        if (currentUsed + cost > budget) pushCurrentPage();
        currentPageRooms.push({
          ...room,
          items: [],
          originalItemCount: 0,
          continued: false,
          isChunkEnd: true,
          startSno: 1,
        });
        currentUsed += cost;
        continue;
      }

      let itemIdx = 0;
      let chunkIdx = 0;
      while (itemIdx < items.length) {
        const curBudget = getBudget(pages.length === 0);
        // Room banner with capability tags (~13mm) + table header (~7mm)
        // + gap below the table (~4mm). Continued chunks show the same banner.
        const overhead = 24;
        const firstItemH = getItemHeight(items[itemIdx], `${floorIndex}:${rIdx}:${itemIdx}`);

        // If starting a new room and remaining space cannot hold overhead + at least 1 item,
        // break to next page immediately so the room starts cleanly!
        if (chunkIdx === 0 && currentUsed > 0 && (curBudget - currentUsed < overhead + firstItemH)) {
          pushCurrentPage();
          continue;
        }

        const available = curBudget - currentUsed - overhead;
        if (available < firstItemH) {
          pushCurrentPage();
          continue;
        }

        // Greedily pick items that fit within available height
        let count = 0;
        let chunkItemHeight = 0;
        for (let i = itemIdx; i < items.length; i++) {
          const itmH = getItemHeight(items[i], `${floorIndex}:${rIdx}:${i}`);
          if (chunkItemHeight + itmH <= available) {
            chunkItemHeight += itmH;
            count++;
          } else {
            break;
          }
        }

        if (count < 1) {
          pushCurrentPage();
          continue;
        }

        const slice = items.slice(itemIdx, itemIdx + count);
        const isEnd = itemIdx + slice.length >= items.length;

        currentPageRooms.push({
          ...room,
          items: slice,
          originalItemCount: items.length,
          continued: chunkIdx > 0,
          chunkIndex: chunkIdx,
          isChunkEnd: isEnd,
          startSno: itemIdx + 1,
        });

        currentUsed += overhead + chunkItemHeight;
        itemIdx += slice.length;
        chunkIdx++;
      }
    }

    if (currentPageRooms.length) {
      pages.push({ rooms: currentPageRooms });
    }

    return pages.length ? pages : [{ rooms: [] }];
  };

  const scopePages = floors.flatMap((floor: R, floorIndex: number) => {
    const pages = paginateFloor(floor, floorIndex);
    return pages.map((page: R, pageIndex: number) => ({
      floor,
      floorIndex,
      pageIndex,
      pageCount: pages.length,
      rooms: page.rooms,
    }));
  });

  const subsystems = detectQuoteSubsystems(snap);
  const smartScenes = synthesizeSmartScenes(subsystems);
  const decidedSwitch = getDecidedSwitchSeries(snap);
  const scopeSummary = detectScopeSummary(snap);

  const hasSubsystems = detailed && subsystems.length > 0;
  const hasAdvantage = detailed;
  const hasIntro = detailed;

  let pageCounter = 1;
  const coverPageNum = 1;
  const featuresPageNum = hasSubsystems ? ++pageCounter : 0;
  const advantagePageNum = hasAdvantage ? ++pageCounter : 0;
  const introPageNum = hasIntro ? ++pageCounter : 0;

  const scopePageNums = scopePages.map(() => ++pageCounter);
  const financePageNum = ++pageCounter;
  const termsPageNum = ++pageCounter;
  const totalPages = pageCounter;

  return (
    <article
      className={`qpaper qpaperpremium ${designClass} qformat-${pdfFormat} qtemplate-${templateId} ${branding.showStandardImages === false ? "qhideimages" : ""}`}
      style={templateStyle}
    >
      {/* Hidden copy of every BOQ table, used only to measure row heights for
          pagination. It is a div, not a section, so it is never exported. */}
      <div className="qpaperscope qmeasure" ref={measureRef} aria-hidden="true" data-fonts={fontsReady}>
        {floors.map((floor: R, fIdx: number) =>
          (floor.rooms || []).map((room: R, rIdx: number) =>
            (room.items || []).length ? (
              <table className="qboqtable" key={`${fIdx}-${rIdx}`}>
                <colgroup>
                  <col className="col-sno" style={{ width: "32px" }} />
                  <col className="col-img" style={{ width: "112px" }} />
                  <col className="col-details" />
                  <col className="col-qty" style={{ width: "44px" }} />
                  <col className="col-rate" style={{ width: "66px" }} />
                  <col className="col-disc" style={{ width: "38px" }} />
                  <col className="col-discamt" style={{ width: "58px" }} />
                  <col className="col-amt" style={{ width: "76px" }} />
                </colgroup>
                <tbody>
                  {(room.items || []).map((item: R, iIdx: number) =>
                    renderBoqRow(item, iIdx, iIdx + 1, `${fIdx}:${rIdx}:${iIdx}`),
                  )}
                </tbody>
              </table>
            ) : null,
          ),
        )}
      </div>

      {/* PAGE 1: PROJECT COVER + CUSTOMER DETAILS */}
      <section className="qcover">
        <div className="qcoverglow" />
        <header>
          {logo && <img src={logo} alt={company} />}
          <span>
            <b>{company}</b>
            <small>{tagline}</small>
          </span>
        </header>
        <div className="qcoverbody">
          <small>{detailed ? "SMART HOME AUTOMATION PROPOSAL" : "COMMERCIAL QUOTATION"}</small>
          <h1>{customerName}</h1>
          <p>
            {siteName}{quote.city ? `, ${quote.city}` : ""}
          </p>
        </div>
        <div className="qcovermeta">
          <span>
            <small>PROPOSAL NUMBER</small>
            <b>{quote.number} · REV {quote.revision || 0}</b>
          </span>
          <span>
            <small>DATE OF ISSUE</small>
            <b>{snap.details?.quoteDate || quote.quote_date || new Date().toLocaleDateString("en-IN")}</b>
          </span>
          <span>
            <small>PROPOSAL VALIDITY</small>
            <b>{validity || "30 Calendar Days"}</b>
          </span>
          <span>
            <small>PROJECT NAME</small>
            <b>{siteName}</b>
          </span>
          <span>
            <small>PROJECT LOCATION</small>
            <b>{quote.city || "Tamil Nadu"}</b>
          </span>
          <span>
            <small>PREPARED BY</small>
            <b>{quote.sales_name || snap.company?.displayName || company}</b>
          </span>
        </div>

        {/* PROPOSAL PARTIES: ISSUED BY & CLIENT BILLING */}
        <div className="qcover-parties-grid">
          <div className="qparty-card">
            <small>PROPOSAL ISSUED BY</small>
            <b>{company}</b>
            <p>{address}</p>
            <div className="qparty-contacts">
              {gstin && <span>GSTIN: <strong>{gstin}</strong></span>}
              {phone && <span>Ph: <strong>{phone}</strong></span>}
              {email && <span>Email: <strong>{email}</strong></span>}
            </div>
          </div>
          <div className="qparty-card">
            <small>PREPARED FOR / CLIENT BILLING</small>
            <b>{customerName}</b>
            <p>{customerAddress || siteName || "Client Site"}</p>
            <div className="qparty-contacts">
              {customerGstin && <span>GSTIN: <strong>{customerGstin}</strong></span>}
              {customerPhone && <span>Ph: <strong>{customerPhone}</strong></span>}
              {customerEmail && <span>Email: <strong>{customerEmail}</strong></span>}
            </div>
          </div>
        </div>

        <div className="qcoverproposed">
          <small>PROPOSED AUTOMATION SCOPE</small>
          <div className="qcoverscopetags">
            {floors.map((f: R, i: number) => (
              <span key={i} className="qcoverscopetag">
                ✓ {f.name}
              </span>
            ))}
            <span className="qcoverscopetag">✓ Mobile App & Voice Assistant</span>
            <span className="qcoverscopetag">✓ Testing & Commissioning</span>
          </div>
        </div>
        <footer>
          <span>{company.toUpperCase()}</span>
          <small>{tagline}</small>
          <span style={{ marginLeft: "auto", fontSize: "8px", color: "rgba(255,255,255,0.7)" }}>
            Page 1 of {totalPages}
          </span>
        </footer>
      </section>

      {/* FEATURES & BENEFITS — WHAT YOU GET */}
      {hasSubsystems && (
        <section className="qpaperfeatures">
          {head("FEATURES & BENEFITS — WHAT YOU GET")}
          <div className="qsectiontitle">
            <small>SOLUTION ARCHITECTURE &amp; VALUE</small>
            <h2>What You Get With Your {brand} Smart Home</h2>
            <span>
              Personalized features &amp; everyday living experience engineered from your selected configuration
            </span>
          </div>

          <div className={`qsubsystemsgrid qcols-${Math.min(subsystems.length, 2)}`}>
            {subsystems.map((sub) => (
              <article key={sub.id} className="qsubsystemcard">

                <div className="qsubsystemhead">
                  <span className="qsubsystemicon">
                    <i className="qsubsystemicon-inner">{sub.icon}</i>
                  </span>
                  <div className="qsubsystemtitlewrap">
                    <span className="qsubsystembadge">{sub.category}</span>
                    <b>{sub.title}</b>
                    <small>{sub.subtitle}</small>
                  </div>
                </div>
                <ul className="qsubsystemfeaturelist">
                  {sub.features.map((feat, fIdx) => (
                    <li key={fIdx}>
                      <span className="qbulletcheck">✓</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <div className="qfeaturesfooterbar">
            <span>
              ✦ All hardware modules operate as a single unified ecosystem through the {brand} platform.
            </span>
          </div>

          {foot("Features & Benefits — What You Get", featuresPageNum, totalPages)}
        </section>
      )}

      {/* SYSTEM CAPABILITIES & THE TECHOMIE ADVANTAGE */}
      {hasAdvantage && (
        <section className="qpaperadvantage">
          {head(`YOUR ${brand.toUpperCase()} ADVANTAGE`)}
          <div className="qsectiontitle">
            <small>INTELLIGENT ROUTINES &amp; SERVICE ASSURANCE</small>
            <h2>Your {brand} Advantage &amp; Smart Scenes</h2>
            <span>
              Dynamic scene automations and our dedicated end-to-end service commitments
            </span>
          </div>

          {/* SMART SCENES */}
          <div className="qscenescapsblock">
            <div className="qscenescapstitle">
              <small>SYSTEM CAPABILITIES</small>
              <b>Smart Scenes (Example Automations)</b>
              <p>
                Tailored specifically for the modules in your proposal and programmed during on-site commissioning:
              </p>
            </div>
            <div className="qscenesgridnew">
              {smartScenes.map((scene, sIdx) => (
                <div key={sIdx} className="qscenecardnew">
                  <div className="qsceneheadnew">
                    <span className="qsceneicon">{scene.icon}</span>
                    <div>
                      <b>{scene.name}</b>
                      <small>{scene.time}</small>
                    </div>
                  </div>
                  <div className="qscenesteps">
                    <code>{scene.steps}</code>
                  </div>
                  <p className="qscenedesc">{scene.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* WHY TECHOMIE? */}
          <div className="qwhytechomieblock">
            <div className="qwhyhead">
              <div className="qwhybadge">THE {brand.toUpperCase()} ADVANTAGE</div>
              <b>Why {brand}?</b>
              <span>11 Core Service Deliverables Included in Every Project</span>
            </div>
            <div className="qwhygrid">
              {whyTechomiePoints.map((pt, pIdx) => (
                <div key={pIdx} className="qwhyitem">
                  <span className="qwhycheck">✓</span>
                  <span>{pt}</span>
                </div>
              ))}
            </div>
          </div>

          {/* LOCAL & RELIABLE CONTROL */}
          <div className="qlocalcontrolcard">
            <div className="qlocalicon">🛡️</div>
            <div className="qlocalcontent">
              <b>Local &amp; Reliable Control</b>
              <p>
                Selected systems can continue to provide local control even when internet connectivity is unavailable, depending on the products and architecture used.
              </p>
            </div>
          </div>

          {foot(`Your ${brand} Advantage`, advantagePageNum, totalPages)}
        </section>
      )}

      {/* PROPOSAL OVERVIEW + SYSTEM SUMMARY */}
      {hasIntro && (
        <section className="qintro">
          {head("PROPOSAL OVERVIEW")}
          <div className="qintrohero">
            <small>PROJECT OVERVIEW</small>
            <h2>
              A smarter property,
              <br />
              <span>thoughtfully designed.</span>
            </h2>
            <p>
              {snap.details?.introduction ||
                `This quotation covers the supply, installation, configuration and commissioning of smart home automation and security solutions for the proposed residence at ${siteName}${quote.city ? `, ${quote.city}` : ""}.`}
            </p>
          </div>

          {/* SCOPE SUMMARY TABLE */}
          <div className="qscopesummarybox">
            <div className="qscopesummaryhead">
              <small>EXECUTIVE SCOPE SUMMARY</small>
              <b>Project Categories &amp; Solution Scope</b>
            </div>
            <table className="qscopesummarytable">
              <thead>
                <tr>
                  <th style={{ width: "35%", textAlign: "left" }}>Category</th>
                  <th style={{ width: "65%", textAlign: "left" }}>Scope Description</th>
                </tr>
              </thead>
              <tbody>
                {scopeSummary.map((item, idx) => (
                  <tr key={idx}>
                    <td><b>{item.category}</b></td>
                    <td>{item.scope}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="qscopebrief">
            <div>
              <b>{floors.length}</b>
              <span>Floors</span>
            </div>
            <div>
              <b>{rooms.length}</b>
              <span>Rooms / Areas</span>
            </div>
            <div>
              <b>{items.length}</b>
              <span>Configured Points</span>
            </div>
            <div>
              <b>{money(totals.grand)}</b>
              <span>Proposal Value</span>
            </div>
          </div>
          {decidedSwitch && (
            <div className="qdecidedswitchshowcase">
              <div className="qdecidedswitchhead">
                <div>
                  <small>SELECTED HARDWARE AESTHETICS</small>
                  <b>{decidedSwitch.label}</b>
                </div>
                <span>{decidedSwitch.description}</span>
              </div>
              <div className="qdecidedswitchimgbox">
                <img src={decidedSwitch.image} alt={decidedSwitch.label} />
              </div>
            </div>
          )}
          {foot("Proposal overview", introPageNum, totalPages)}
        </section>
      )}

      {/* PAGES 3+: FLOOR-WISE & ROOM-WISE BOQ */}
      {scopePages.map((scope: R, pIdx: number) => {
        return (
          <section
            className="qpaperscope"
            key={`${scope.floor.name}-${scope.pageIndex}-${pIdx}`}
          >
            {head("ROOM-WISE SCOPE")}
            <div className={`qsectiontitle ${scope.pageIndex > 0 ? "qsectiontitlecompact" : ""}`}>
              <small>
                SCOPE {String(scope.floorIndex + 1).padStart(2, "0")}
                {scope.pageIndex > 0
                  ? ` · CONTINUED (PAGE ${scope.pageIndex + 1} OF ${scope.pageCount})`
                  : scope.pageCount > 1
                    ? ` · (PAGE 1 OF ${scope.pageCount})`
                    : ""}
              </small>
              <h2>{scope.floor.name}{scope.pageIndex > 0 ? " (Continued)" : ""}</h2>
              {scope.pageIndex === 0 && (
                <span>{(scope.floor.rooms || []).length} areas configured</span>
              )}
            </div>

            {/* Room mini-map / navigation pills - First page of floor only */}
            {scope.pageIndex === 0 && (
              <div className="qfloormap">
                <small>AREAS IN THIS FLOOR:</small>
                <div className="qfloormaptext">
                  {(scope.floor.rooms || [])
                    .filter((r: R) => (r.items || []).length > 0)
                    .map((r: R) => `${r.name} (${(r.items || []).length})`)
                    .join("  ·  ")}
                </div>
              </div>
            )}

            {/* Room items tables */}
            {scope.rooms.map((room: R, rIndex: number) => {
              return (
                <div
                  className="qpdfroom"
                  key={`${room.name}-${room.chunkIndex || 0}-${rIndex}`}
                >
                  <div className="qroombanner">
                    <div>
                      <b>
                        {room.name}
                        {room.continued ? " (continued)" : ""}
                      </b>
                      <div className="qroomcaps">
                        {getRoomCapabilities(room).map((cap: string, cIdx: number) => (
                          <span key={cIdx} className="qroomcap-tag">
                            ✓ {cap}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span>
                      {room.note ||
                        `${room.originalItemCount || (room.items || []).length} configured items`}
                    </span>
                  </div>
                  <table className="qboqtable">
                    <colgroup>
                      <col className="col-sno" style={{ width: "32px" }} />
                      <col className="col-img" style={{ width: "112px" }} />
                      <col className="col-details" />
                      <col className="col-qty" style={{ width: "44px" }} />
                      <col className="col-rate" style={{ width: "66px" }} />
                      <col className="col-disc" style={{ width: "38px" }} />
                      <col className="col-discamt" style={{ width: "58px" }} />
                      <col className="col-amt" style={{ width: "76px" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th className="th-sno" style={{ width: "32px", textAlign: "center" }}>#</th>
                        <th className="th-img" style={{ width: "112px", textAlign: "center" }}>PHOTO</th>
                        <th className="th-details" style={{ textAlign: "left" }}>ITEM NAME &amp; SPECIFICATIONS</th>
                        <th className="th-qty" style={{ width: "44px", textAlign: "center" }}>QTY</th>
                        <th className="th-rate" style={{ width: "66px", textAlign: "right" }}>PRICE</th>
                        <th className="th-disc" style={{ width: "38px", textAlign: "center" }}>DISC %</th>
                        <th className="th-discamt" style={{ width: "58px", textAlign: "right" }}>DISC. PRICE</th>
                        <th className="th-amt" style={{ width: "76px", textAlign: "right" }}>TOTAL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(room.items || []).map((item: R, index: number) =>
                        renderBoqRow(item, index, (room.startSno || 1) + index),
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })}

            {foot(
              `${scope.floor.name} scope${scope.pageCount > 1 ? ` · Page ${scope.pageIndex + 1}/${scope.pageCount}` : ""}`,
              scopePageNums[pIdx],
              totalPages,
            )}
          </section>
        );
      })}

      {/* COMMERCIAL & PAYMENT TERMS PAGE */}
      <section className="qpaperfinance">
        {head("COMMERCIAL & PAYMENT TERMS")}
        <div className="qsectiontitle">
          <small>INVESTMENT OVERVIEW &amp; PAYMENT SCHEDULE</small>
          <h2>Commercial Summary &amp; Payment Terms</h2>
          <span>All values in INR · Standard Commercial Proposal</span>
        </div>

        <div className="qfinance-grid-layout">
          {/* LEFT COLUMN: AREA SCOPE + PAYMENT MILESTONES + COMMERCIAL TERMS + TIMELINE */}
          <div className="qfinance-col">
            <div className="qfloortablebox">
              <table className="qfloortable">
                <colgroup>
                  <col style={{ width: "auto" }} />
                  <col style={{ width: "55px" }} />
                  <col style={{ width: "65px" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left" }}>Area / Scope Description</th>
                    <th style={{ width: "55px", textAlign: "center" }}>Rooms</th>
                    <th style={{ width: "65px", textAlign: "center" }}>Items</th>
                  </tr>
                </thead>
                <tbody>
                  {floors.map((f: R, fIdx: number) => {
                    const fItemCount = (f.rooms || []).reduce(
                      (acc: number, r: R) => acc + (r.items || []).length,
                      0,
                    );
                    return (
                      <tr key={fIdx}>
                        <td>
                          <b>{f.name}</b>
                          <small>
                            {(f.rooms || []).map((r: R) => r.name).join(", ")}
                          </small>
                        </td>
                        <td style={{ textAlign: "center" }}>{(f.rooms || []).length}</td>
                        <td style={{ textAlign: "center" }}>{fItemCount}</td>
                      </tr>
                    );
                  })}
                  {snap.projectItems && snap.projectItems.length > 0 && (
                    <tr>
                      <td>
                        <b>Project-Level Items &amp; Gate Automation</b>
                        <small>Shared controllers, gateways, and outdoor items</small>
                      </td>
                      <td style={{ textAlign: "center" }}>—</td>
                      <td style={{ textAlign: "center" }}>{snap.projectItems.length}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* PAYMENT MILESTONES */}
            <div className="qmilestones-block">
              <div className="qsubheading">
                <small>PAYMENT SCHEDULE</small>
                <h4>Payment Milestones</h4>
              </div>
              <div className="qmilestones">
                {(snap.paymentPlan && snap.paymentPlan.length
                  ? snap.paymentPlan
                  : [
                      { name: "Advance", percent: 50, condition: "Order confirmation & procurement" },
                      { name: "Installation Commencement", percent: 20, condition: "At commencement of installation" },
                      { name: "Handover", percent: 20, condition: "On commissioning & client handover" },
                      { name: "Retention", percent: 10, condition: "After 1 month from handover" },
                    ]
                ).map((m: R, index: number) => (
                  <article key={m.name || index}>
                    <i>{String(index + 1).padStart(2, "0")}</i>
                    <span>
                      <small>{m.percent}% MILESTONE</small>
                      <b>{m.name}</b>
                      {m.condition ? <em>{m.condition}</em> : null}
                    </span>
                    <strong>
                      {money((totals.grand * Number(m.percent || 0)) / 100)}
                    </strong>
                  </article>
                ))}
              </div>
            </div>

            {/* COMMERCIAL TERMS (CONCISE) */}
            <div className="qcommercialtermsbox">
              <small>COMMERCIAL TERMS</small>
              <p>
                {snap.terms ||
                  "1. Quotation validity is 30 calendar days from issue. 2. Payment follows the agreed milestone schedule. 3. GST 18% is billed in compliance with Indian tax laws. 4. Standard delivery lead time is 2 to 3 weeks upon confirmed advance."}
              </p>
            </div>
            {/* PROJECT TIMELINE */}
            <div className="qprojecttimelinebox">
              <span className="qtimelineicon">⏱️</span>
              <div>
                <b>Project Timeline</b>
                <p>
                  Estimated Duration: <b>3–5 working days</b> (subject to site electrical readiness).
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: PROJECT SUMMARY TABLE + INSTALLATION SCOPE */}
          <div className="qfinance-col">
            <div className="qprojectsummarytablebox">
              <table className="qprojectsummarytable">
                <thead>
                  <tr>
                    <th style={{ textAlign: "left" }}>Description</th>
                    <th style={{ textAlign: "right", width: "115px" }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <b>Products &amp; Hardware Supply</b>
                      <small>NOVIQ smart touch panels, controllers and sensors</small>
                    </td>
                    <td style={{ textAlign: "right" }}>{money(totals.subtotal)}</td>
                  </tr>
                  <tr>
                    <td>
                      <b>Installation &amp; Commissioning</b>
                      <small>Mounting, backbox termination, mesh pairing &amp; testing</small>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {snap.details?.installationFee ? money(Number(snap.details.installationFee)) : "Included in Package"}
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <b>Configuration &amp; Programming</b>
                      <small>App configuration, voice assistants, smart routines</small>
                    </td>
                    <td style={{ textAlign: "right" }}>Included</td>
                  </tr>
                  {totals.discount > 0 && (
                    <tr className="qdiscountrow">
                      <td>
                        <b>Special Project Discount</b>
                      </td>
                      <td style={{ textAlign: "right" }}>- {money(totals.discount)}</td>
                    </tr>
                  )}
                  <ExtraDiscountRow totals={totals} as="tr" />
                  <tr className="qsubtotalrow">
                    <td>
                      <b>Subtotal (Net Taxable Value)</b>
                    </td>
                    <td style={{ textAlign: "right" }}><b>{money(totals.taxable)}</b></td>
                  </tr>
                  {snap.taxMode !== "Non-GST" && (
                    <>
                      <tr>
                        <td>CGST (9%)</td>
                        <td style={{ textAlign: "right" }}>{money(totals.tax / 2)}</td>
                      </tr>
                      <tr>
                        <td>SGST (9%)</td>
                        <td style={{ textAlign: "right" }}>{money(totals.tax / 2)}</td>
                      </tr>
                    </>
                  )}
                  <tr className="qgrandtotalrow">
                    <td>
                      <strong>Grand Total ({snap.taxMode === "Non-GST" ? "Non-GST Commercial Total" : "Inclusive of 18% GST"})</strong>
                      <small>AMOUNT IN WORDS: {inWords(totals.grand)}</small>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <strong>{money(totals.grand)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* INSTALLATION CHARGES & SCOPE NOTE */}
            <div className="qinstallationchargesbox">
              <div className="qinstallicon">🔧</div>
              <div>
                <b>Installation &amp; Commissioning Scope</b>
                <p>
                  Installation includes mounting, wiring assistance, device configuration, system commissioning, testing and basic user handover.
                </p>
              </div>
            </div>

          </div>
        </div>

        {foot("Commercial & Payment Terms", financePageNum, totalPages)}
      </section>

      {/* EXECUTION STANDARDS, WARRANTY & SIGN-OFF PAGE */}
      <section className="qpaperterms qpaperclosing">
        {head("INSTALLATION & ACCEPTANCE")}
        <div className="qsectiontitle">
          <small>STANDARDS, WARRANTY &amp; ACCEPTANCE</small>
          <h2>Installation Scope, Warranty &amp; Customer Sign-Off</h2>
          <span>Standard Operating Procedures, What's Included / Excluded &amp; Authorization</span>
        </div>

        {/* Installation Policy */}
        <div className="qpolicybox">
          <div className="qpolicyicon">🔧</div>
          <div>
            <b>Installation &amp; Commissioning Policy</b>
            <p>
              {snap.details?.installationScope ||
                "Installation, configuration, testing and commissioning of the quoted automation products shall be carried out by " + brand + ". Product-wise installation will be coordinated room-wise and floor-wise. Gate automation installation includes motor mounting and commissioning, with required welding support to be arranged at site. Smart lock installation will be coordinated with the client's carpenter."}
            </p>
          </div>
        </div>

        {/* WHAT IS INCLUDED & WHAT IS NOT INCLUDED */}
        <div className="qscopetwocol">
          <article className="qscopebox qincludedbox">
            <small>WHAT IS INCLUDED</small>
            <ul className="qchecklist">
              <li><span className="qcheck">✓</span> Supply of quoted products</li>
              <li><span className="qcheck">✓</span> Installation</li>
              <li><span className="qcheck">✓</span> Configuration</li>
              <li><span className="qcheck">✓</span> App setup</li>
              <li><span className="qcheck">✓</span> Automation programming</li>
              <li><span className="qcheck">✓</span> Testing &amp; commissioning</li>
              <li><span className="qcheck">✓</span> Customer demonstration</li>
              <li><span className="qcheck">✓</span> Basic user training</li>
              <li><span className="qcheck">✓</span> Warranty support</li>
            </ul>
          </article>

          <article className="qscopebox qexcludedbox">
            <small>WHAT IS NOT INCLUDED (EXCLUSIONS)</small>
            <ul className="qcrosslist">
              <li><span className="qcross">✕</span> Civil work</li>
              <li><span className="qcross">✕</span> Painting work</li>
              <li><span className="qcross">✕</span> False ceiling modifications</li>
              <li><span className="qcross">✕</span> Electrical wiring unless specifically mentioned</li>
              <li><span className="qcross">✕</span> Internet connection</li>
              <li><span className="qcross">✕</span> Electrical DB modifications</li>
              <li><span className="qcross">✕</span> Carpenter work unless mentioned</li>
              <li><span className="qcross">✕</span> Welding work for gate automation unless mentioned</li>
              <li><span className="qcross">✕</span> Scaffolding / lifting equipment</li>
              <li><span className="qcross">✕</span> Any additional material not mentioned in quotation</li>
            </ul>
          </article>
        </div>

        {/* SITE READINESS / CLIENT RESPONSIBILITY */}
        <div className="qsitereadinessbox">
          <div className="qsitereadinessicon">📋</div>
          <div>
            <b>Site Readiness / Client Responsibility</b>
            <p>
              All required electrical points, power supply, conduits, network points and other site infrastructure shall be completed before installation. Any additional work required due to site conditions will be charged separately.
            </p>
          </div>
        </div>

        {/* WARRANTY ASSURANCE CARDS */}
        <div className="qwarrantygrid">
          <article className="qwarrantycard">
            <div className="qwarrantybadge"><strong>2+4 YR</strong></div>
            <div>
              <small>{brand.toUpperCase()} SMART PRODUCTS</small>
              <b>2+4 Years Warranty</b>
              <span>2 Years Full Replacement + 4 Years Service Warranty</span>
            </div>
          </article>

          <article className="qwarrantycard gold">
            <div className="qwarrantybadge"><strong>10+10 YR</strong></div>
            <div>
              <small>ROYAL EDGE &amp; EDGE VARIANT SWITCHES</small>
              <b>10+10 Year Warranty</b>
              <span>10 Years Full Replacement + 10 Years Service Warranty</span>
            </div>
          </article>
        </div>

        {/* Bank Details */}
        <div className="qbankcard">
          <div className="qbankhead">
            <b>{(snap.company?.displayName || company).toUpperCase()} OFFICIAL BANK ACCOUNT</b>
            <span>For RTGS / NEFT / IMPS / Net Banking Remittances</span>
          </div>
          <div className="qbankgrid">
            <div>
              <small>ACCOUNT NAME</small>
              <b>{snap.company?.bankAccountName || snap.company?.displayName || company}</b>
            </div>
            <div>
              <small>BANK NAME</small>
              <b>{fallback(snap.company?.bankName, "Bank of India")}</b>
            </div>
            <div>
              <small>ACCOUNT NUMBER</small>
              <b>{fallback(snap.company?.bankAccountNumber, "824320110000389")}</b>
            </div>
            <div>
              <small>IFSC CODE</small>
              <b>{fallback(snap.company?.bankIfsc, "BKID0008243")}</b>
            </div>
            <div>
              <small>BRANCH</small>
              <b>{fallback(snap.company?.bankBranch, "Peelamedu, Coimbatore")}</b>
            </div>
            <div>
              <small>ACCOUNT TYPE</small>
              <b>{snap.company?.accountType || "Current Account"}</b>
            </div>
            <div>
              <small>UPI ID</small>
              <b>{fallback(snap.company?.upiId, "7598883121@ybl")}</b>
            </div>
          </div>
        </div>

        {/* Acceptance & Signatures */}
        <div className="qacceptanceblock">
          <div className="qsignbox">
            <div className="qsigntitle">FOR {company.toUpperCase()}</div>
            <p className="qacceptancetext">
              Issued on behalf of {company} for execution upon order confirmation and milestone schedule.
            </p>
            <div className="qsignspace">
              {branding.signature && (
                <img src={branding.signature} alt="Sign" style={{ maxHeight: "32px" }} />
              )}
            </div>
            <div className="qsignline">
              <b>Authorised Signatory</b>
              <span>{company}</span>
            </div>
          </div>

          <div className="qsignbox">
            <div className="qsigntitle">CUSTOMER ACCEPTANCE &amp; APPROVAL</div>
            <p className="qacceptancetext">
              &quot;I / We hereby accept and approve Quotation <b>{quote.number}</b> (Revision {quote.revision || 0}) for <b>{money(totals.grand)}</b> and agree to the room-wise scope, payment schedule, and terms outlined above.&quot;
            </p>
            <div className="qsignspace" />
            <div className="qsignline">
              <b>{customerName}</b>
              <span>Signature &amp; Date</span>
            </div>
          </div>
        </div>

        <div className="qclosingbanner">
          <small>THANK YOU FOR CHOOSING {company.toUpperCase()}</small>
          <h2>Let&apos;s make your space smarter.</h2>
          <p>{tagline}</p>
        </div>

        <div className="qpreparedbyfoot">
          <span>
            <b>{company}</b>{address ? ` · ${address}` : ""}<br />
            {[
              gstin ? `GSTIN: ${gstin}` : null,
              phone ? `Ph: ${phone}` : null,
              email ? `Email: ${email}` : null,
              website ? `Web: ${website}` : null,
            ].filter(Boolean).join(" · ")}
          </span>
          <span><b>Consultant:</b> {snap.details?.quotationByName || quote.sales_name || quote.created_name || "Sales Team"}</span>
        </div>

        {foot("Acceptance & Sign-off", termsPageNum, totalPages)}
      </section>
    </article>
  );
}

function QuotePaperMinimal({ quote, snap, totals, branding: companyBranding = {} }: R) {
  const company = snap.company || {},
    dealerDoc = !!company.dealer,
    branding: R = dealerDoc ? { ...companyBranding, header: "", footer: "", signature: "" } : companyBranding,
    companyName = company.displayName || company.legalName || (dealerDoc ? "Dealership" : "Techomie Smart Devices"),
    logo = company.logo || (dealerDoc ? "" : "/techomie-logo.jpg"),
    customerName = snap.details?.customerName || snap.details?.customer || quote.customer_name,
    siteName = snap.details?.siteName || snap.details?.site || quote.site_name,
    address = [company.address, company.city, company.state, company.pincode]
      .filter(Boolean)
      .join(", ") || company.registeredAddress || (dealerDoc ? "" : "356/2, Church Rd, Sri Murugan Nagar, Phase II, Cheran ma Nagar, COIMBATORE 641048"),
    customerAddress = snap.details?.installationAddress || [quote.billing_address, quote.site_address, quote.city, quote.state, quote.pincode].filter(Boolean).join(", "),
    customerPhone = snap.details?.customerPhone || quote.customer_phone || quote.phone,
    customerEmail = snap.details?.customerEmail || quote.customer_email || quote.email,
    customerGstin = snap.details?.gstin || quote.gstin,
    items = (snap.floors || []).flatMap((floor: R) =>
      (floor.rooms || []).flatMap((room: R) =>
        (room.items || []).map((item: R) => ({ ...item, floorName: floor.name, roomName: room.name })),
      ),
    );

  // Rows per page, sized from the rendered A4 page (a row is about 8-11mm):
  // the first page also holds the party cards, and the summary block needs
  // room for about 8 rows. Earlier limits (8 rows, 4 with the summary) left
  // half of every page empty.
  const FIRST_PAGE_ROWS = 13,
    PAGE_ROWS = 20,
    SUMMARY_ROWS = 8;
  const pages: { items: R[]; showSummary: boolean; startSno: number }[] = [];
  let curIdx = 0;
  while (curIdx < items.length || !pages.length) {
    const capacity = pages.length ? PAGE_ROWS : FIRST_PAGE_ROWS;
    const remaining = items.length - curIdx;
    if (remaining <= capacity - SUMMARY_ROWS) {
      pages.push({ items: items.slice(curIdx), showSummary: true, startSno: curIdx + 1 });
      curIdx = items.length;
      break;
    }
    const take = Math.min(capacity, remaining);
    pages.push({ items: items.slice(curIdx, curIdx + take), showSummary: false, startSno: curIdx + 1 });
    curIdx += take;
    if (curIdx >= items.length) {
      pages.push({ items: [], showSummary: true, startSno: items.length + 1 });
    }
  }

  const header = (continued = false) => (
    <>
      <header className="qminimalhead">
        <span>
          {logo && <img src={logo} alt={companyName} />}
          <b>{companyName}</b>
        </span>
        <div>
          <small>{continued ? "QUOTATION — CONTINUED" : "COMMERCIAL QUOTATION"}</small>
          <strong>{quote.number}</strong>
          <em>REV {quote.revision || 0}</em>
        </div>
      </header>
      {!continued && (
        <>
          <div className="qcover-parties-grid" style={{ marginTop: "3mm", marginBottom: "3mm" }}>
            <div className="qparty-card" style={{ background: "#f8fafc", border: "1px solid #cbd5e1", color: "#0f172a" }}>
              <small style={{ color: "#0284c7" }}>PROPOSAL ISSUED BY</small>
              <b style={{ color: "#0f172a" }}>{companyName}</b>
              <p style={{ color: "#475569" }}>{address}</p>
              <div className="qparty-contacts" style={{ color: "#64748b" }}>
                {company.gstin && <span>GSTIN: <strong style={{ color: "#0f172a" }}>{company.gstin}</strong></span>}
                {company.phone && <span>Ph: <strong style={{ color: "#0f172a" }}>{company.phone}</strong></span>}
                {company.email && <span>Email: <strong style={{ color: "#0f172a" }}>{company.email}</strong></span>}
              </div>
            </div>
            <div className="qparty-card" style={{ background: "#f8fafc", border: "1px solid #cbd5e1", color: "#0f172a" }}>
              <small style={{ color: "#0284c7" }}>PREPARED FOR / CLIENT BILLING</small>
              <b style={{ color: "#0f172a" }}>{customerName}</b>
              <p style={{ color: "#475569" }}>{customerAddress || siteName || "Client Site"}</p>
              <div className="qparty-contacts" style={{ color: "#64748b" }}>
                {customerGstin && <span>GSTIN: <strong style={{ color: "#0f172a" }}>{customerGstin}</strong></span>}
                {customerPhone && <span>Ph: <strong style={{ color: "#0f172a" }}>{customerPhone}</strong></span>}
                {customerEmail && <span>Email: <strong style={{ color: "#0f172a" }}>{customerEmail}</strong></span>}
              </div>
            </div>
          </div>
          <div className="qminimalmeta">
            <span><small>QUOTE DATE</small><b>{snap.details?.quoteDate || quote.quote_date || new Date().toLocaleDateString("en-IN")}</b></span>
            <span><small>VALID UNTIL</small><b>{snap.details?.validUntil || quote.valid_until || "30 Calendar Days"}</b></span>
            <span><small>PLACE OF SUPPLY</small><b>{snap.placeOfSupply || quote.state || "Tamil Nadu"}</b></span>
            <span><small>PROJECT NAME</small><b>{siteName}</b></span>
          </div>
        </>
      )}
    </>
  );

  const table = (rows: R[], startSno: number = 1) => {
    if (!rows.length) return null;
    return (
      <table className="qminimalboqtable">
        <colgroup>
          <col style={{ width: "32px" }} />
          <col style={{ width: "auto" }} />
          <col style={{ width: "48px" }} />
          <col style={{ width: "68px" }} />
          <col style={{ width: "40px" }} />
          <col style={{ width: "58px" }} />
          <col style={{ width: "75px" }} />
        </colgroup>
        <thead>
          <tr>
            <th style={{ width: "32px", textAlign: "center" }}>#</th>
            <th style={{ textAlign: "left" }}>ITEM NAME &amp; SPECIFICATIONS</th>
            <th style={{ width: "48px", textAlign: "center" }}>QTY</th>
            <th style={{ width: "68px", textAlign: "right" }}>PRICE</th>
            <th style={{ width: "40px", textAlign: "center" }}>DISC %</th>
            <th style={{ width: "58px", textAlign: "right" }}>DISC. PRICE</th>
            <th style={{ width: "75px", textAlign: "right" }}>TOTAL</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item: R, index: number) => {
            const itemPrice = Number(item.price || 0);
            const discPercent = Number(item.discount || 0);
            const discPrice = itemPrice * (1 - discPercent / 100);
            return (
              <tr key={`${item.id || item.variantId || item.sku}-${index}`}>
                <td style={{ textAlign: "center", color: "#64748b" }}>{startSno + index}</td>
                <td>
                  <b style={{ display: "block", color: "#0f172a", fontSize: "9.5px" }}>{item.name}</b>
                  <small style={{ color: "#64748b", fontSize: "8px", display: "block", marginTop: "1px" }}>
                    {[item.floorName, item.roomName, item.sku, item.variantSummary].filter(Boolean).join(" · ")}
                  </small>
                </td>
                <td style={{ textAlign: "center", fontWeight: 600 }}>
                  {wholeQty(item.qty)} <span style={{ color: "#64748b", fontWeight: 400, fontSize: "8px" }}>{item.unit || "Nos"}</span>
                </td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(itemPrice)}</td>
                <td style={{ textAlign: "center", color: "#64748b" }}>{discPercent > 0 ? `${discPercent}%` : "—"}</td>
                <td style={{ textAlign: "right", color: "#334155", fontVariantNumeric: "tabular-nums" }}>
                  {money(discPrice)}
                </td>
                <td style={{ textAlign: "right", fontWeight: 700, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                  {money(line(item).taxable)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  const summary = () => (
    <div className="qminimalsummary">
      <section>
        <small>TOTAL IN WORDS</small>
        <b>{snap.details?.amountWords || inWords(totals.grand)}</b>
        <h3>Terms &amp; Conditions</h3>
        <p>
          {snap.terms ||
            "1. Quotation validity is 30 calendar days from issue. 2. Payment follows agreed project milestones. 3. GST 18% is billed in compliance with Indian tax laws. 4. Standard delivery lead time is 2 to 3 weeks upon confirmed advance."}
        </p>
      </section>
      <aside>
        <p><span>Subtotal</span><b>{money(totals.subtotal)}</b></p>
        {totals.discount > 0 && <p><span>Discount</span><b>- {money(totals.discount)}</b></p>}
        <ExtraDiscountRow totals={totals} />
        <p><span>Taxable Value</span><b>{money(totals.taxable)}</b></p>
        {snap.taxMode !== "Non-GST" && (
          <>
            <p><span>CGST (9%)</span><b>{money(totals.tax / 2)}</b></p>
            <p><span>SGST (9%)</span><b>{money(totals.tax / 2)}</b></p>
          </>
        )}
        <p className="qminimaltotal"><span>Total</span><b>{money(totals.grand)}</b></p>
        <div style={{ marginTop: "12px", borderTop: "1px dashed #cbd5e1", paddingTop: "8px", textAlign: "center", fontSize: "9px", color: "#64748b" }}>
          Authorised Signatory
        </div>
      </aside>
    </div>
  );

  const footer = (page: number, count: number) => (
    <footer className="qminimalfoot">
      <span>{branding.footer || companyName}</span>
      <span>{quote.number}</span>
      <span>Page {page} of {count}</span>
    </footer>
  );

  const totalPageCount = pages.length;

  return (
    <article
      className="qpaper qminimal"
      style={{ "--doc-primary": branding.primaryColour || "#2b6cb0" } as CSSProperties}
    >
      {pages.map((p, idx) => (
        <section key={idx}>
          {header(idx > 0)}
          {p.items.length > 0 && table(p.items, p.startSno)}
          {p.showSummary && (
            <>
              {p.items.length === 0 && (
                <div className="qminimalsummarytitle">
                  <small>COMMERCIAL SUMMARY</small>
                  <h2>{snap.details?.title || "Quotation Summary"}</h2>
                  <p>{customerName} — {siteName}</p>
                </div>
              )}
              {summary()}
            </>
          )}
          {footer(idx + 1, totalPageCount)}
        </section>
      ))}
    </article>
  );
}

function quotePdfFormat(snap: R) {
  const manual = snap?.details?.pdfFormat;
  if (manual === "compact") return "compact";
  // Always default to detailed proposal so every quotation includes the complete solution proposal structure
  return "detailed";
}

function Activity({ rows, revisions, current, viewing, onView, onClone }: R) {
  const currentRev = Number(current || 0);
  return (
    <div className="qactivity">
      <section className="qcard">
        <h2>Revision history</h2>
        {!revisions.length && <p className="qmuted">No revisions saved yet.</p>}
        {revisions.map((r: R) => {
          const rev = Number(r.revision || 0),
            isCurrent = rev === currentRev;
          return (
            <article key={r.id} className={`qrevrow ${viewing === rev ? "viewing" : ""}`}>
              <b>
                REV {rev} {isCurrent && <small className="qrevcurrent">Current</small>}
              </b>
              <span>{new Date(r.created_at).toLocaleString("en-IN")}</span>
              <em>{isCurrent ? "Editable version" : r.pdf_key ? "Read-only · permanent PDF saved" : "Read-only snapshot"}</em>
              <span className="qrevactions">
                <button type="button" onClick={() => onView?.(isCurrent ? null : rev)}>
                  {isCurrent ? "Open" : "View"}
                </button>
                <button type="button" onClick={() => onClone?.(rev)} title="Copy this revision into a new draft quotation">
                  ⧉ Clone
                </button>
              </span>
            </article>
          );
        })}
      </section>
      <section className="qcard">
        <h2>Activity timeline</h2>
        {rows.map((r: R) => (
          <article key={r.id}>
            <b>{r.type}</b>
            <span>{r.content}</span>
            <em>
              {r.user_name} · {new Date(r.created_at).toLocaleString("en-IN")}
            </em>
          </article>
        ))}
      </section>
    </div>
  );
}
function Files({ rows }: R) {
  return (
    <section className="qcard">
      <h2>Quote files and generated PDFs</h2>
      {rows.length ? (
        rows.map((x: R) => (
          <article className="qfile" key={x.id}>
            <b>{x.file_name}</b>
            <span>
              {x.kind} · Revision {x.revision}
            </span>
            <a
              href={`/api/quotations/files?key=${encodeURIComponent(x.file_key)}`}
              target="_blank"
            >
              Open
            </a>
          </article>
        ))
      ) : (
        <p>No files saved against this quotation yet.</p>
      )}
    </section>
  );
}
function AdditionalDiscountEditor({ snap, set, locked }: R) {
  const current = snap?.additionalDiscount || {};
  const type = current.type === "amount" ? "amount" : "percent";
  const update = (patch: R) => {
    const next = { type, value: Number(current.value) || 0, label: current.label || "", ...patch };
    set({ ...snap, additionalDiscount: next });
  };
  return (
    <div className="qextradiscount">
      <span className="qextradiscount-title">Additional discount</span>
      <div className="qextradiscount-row">
        <input
          type="number"
          min={0}
          max={type === "percent" ? 100 : undefined}
          step="any"
          inputMode="decimal"
          disabled={locked}
          aria-label="Additional discount value"
          placeholder="0"
          value={current.value ? current.value : ""}
          onChange={(e) => {
            let v = Math.max(0, Number(e.target.value) || 0);
            if (type === "percent") v = Math.min(100, v);
            update({ value: v });
          }}
        />
        <div className="qextradiscount-type" role="group" aria-label="Discount type">
          <button type="button" disabled={locked} className={type === "percent" ? "on" : ""} onClick={() => update({ type: "percent", value: Math.min(100, Number(current.value) || 0) })}>%</button>
          <button type="button" disabled={locked} className={type === "amount" ? "on" : ""} onClick={() => update({ type: "amount" })}>₹</button>
        </div>
      </div>
      <input
        className="qextradiscount-label"
        disabled={locked}
        maxLength={60}
        aria-label="Name shown on the quotation"
        placeholder="Name on quotation (e.g. Festive offer)"
        value={current.label || ""}
        onChange={(e) => update({ label: e.target.value })}
      />
    </div>
  );
}
/** "Additional discount" line for the customer-facing summaries; renders nothing when there is none. */
function ExtraDiscountRow({ totals, as = "p" }: R) {
  if (!(totals?.extraDiscount > 0)) return null;
  if (as === "tr")
    return (
      <tr className="qdiscountrow qextradiscountline">
        <td><b>{totals.extraDiscountLabel}</b></td>
        <td style={{ textAlign: "right" }}>- {money(totals.extraDiscount)}</td>
      </tr>
    );
  return (
    <p className="qextradiscountline">
      <span>{totals.extraDiscountLabel}</span>
      <b>− {money(totals.extraDiscount)}</b>
    </p>
  );
}
function Totals({ t, role, dealerTier, snap, set, locked }: R) {
  const isAdmin = role === "admin";
  const isDealer = role === "dealer";
  return (
    <div className="qtotals">
      <h3>Quotation total</h3>
      <p>
        <span>Subtotal</span>
        <b>{money(t.subtotal)}</b>
      </p>
      <p>
        <span>Discount</span>
        <b>− {money(t.discount)}</b>
      </p>
      {set && (!locked || readAdditionalDiscount(snap)) && (
        <AdditionalDiscountEditor snap={snap} set={set} locked={locked} />
      )}
      <ExtraDiscountRow totals={t} />
      <p>
        <span>Taxable</span>
        <b>{money(t.taxable)}</b>
      </p>
      <p>
        <span>GST</span>
        <b>{money(t.tax)}</b>
      </p>
      <p className="grand">
        <span>Grand total</span>
        <b>{money(t.grand)}</b>
      </p>

      {/* For Dealers: Show buying cost from Techomie (with GST) and net margin */}
      {isDealer && (
        <div
          className="qdealer-margin-box"
          style={{
            marginTop: "16px",
            padding: "14px",
            background: "#f0fdf4",
            border: "1.5px solid #86efac",
            borderRadius: "10px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "8px",
            }}
          >
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#166534",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              YOUR MARGIN &amp; PURCHASE
            </span>
            <span
              style={{
                fontSize: "10px",
                fontWeight: 700,
                padding: "2px 6px",
                borderRadius: "4px",
                background: "#dcfce7",
                color: "#15803d",
              }}
            >
              {dealerTier === "main_dealer" ? "Main Dealership" : dealerTier === "authorized" ? "Authorised Dealer" : "Sub Dealer"}
            </span>
          </div>

          <p style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", fontSize: "12px", color: "#475569" }}>
            <span>Taxable Selling Value</span>
            <b>{money(t.taxable)}</b>
          </p>
          <p style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", fontSize: "12px", color: "#475569" }}>
            <span>Purchase from Techomie (Excl. GST)</span>
            <b>{money(t.dealerCostExGst)}</b>
          </p>
          <div style={{ height: "1px", background: "#bbf7d0", margin: "6px 0" }} />
          <p style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", fontSize: "13.5px", fontWeight: 700 }}>
            <span style={{ color: "#166534" }}>Your Dealer Profit (Excl. GST)</span>
            <b style={{ color: (t.dealerProfit || 0) >= 0 ? "#15803d" : "#dc2626", fontSize: "15px" }}>
              {money(t.dealerProfit || 0)}
            </b>
          </p>
          <p style={{ display: "flex", justifyContent: "space-between", margin: "2px 0", fontSize: "13px", fontWeight: 700 }}>
            <span style={{ color: "#166534" }}>Your Net Margin</span>
            <b style={{ color: (t.dealerProfit || 0) >= 0 ? "#15803d" : "#dc2626" }}>
              {t.dealerMargin || 0}%
            </b>
          </p>
          <div style={{ height: "1px", background: "#e2e8f0", margin: "6px 0" }} />
          <p style={{ display: "flex", justifyContent: "space-between", margin: "3px 0", fontSize: "11.5px", color: "#64748b" }}>
            <span>GST on Purchase (+18%)</span>
            <b>+ {money(t.dealerGst)}</b>
          </p>
          <p
            style={{
              display: "flex",
              justifyContent: "space-between",
              margin: "3px 0",
              fontSize: "12px",
              fontWeight: 600,
              color: "#0f172a",
            }}
          >
            <span>Payable to Techomie (With GST)</span>
            <b style={{ color: "#0284c7" }}>{money(t.dealerCostWithGst)}</b>
          </p>
          <small style={{ display: "block", fontSize: "10.5px", color: "#64748b", marginTop: "6px", fontStyle: "italic" }}>
            * Selling price is without GST. GST is added at the end on billing. Dealer profit &amp; margin are calculated without GST.
          </small>
        </div>
      )}

      {/* For Admin: Show Admin Profit and Dealer Billing/Margin if applicable */}
      {isAdmin && (
        <div className="qadmin-profit-box">
          <div className="qadmin-profit-header">
            <span>PROFIT (ME ALONE)</span>
            <small>Admin only</small>
          </div>
          <p>
            <span>Total Buying Cost</span>
            <b>{money(t.cost || 0)}</b>
          </p>
          <p className="profit-row">
            <span>Gross Profit</span>
            <b className={(t.profit || 0) >= 0 ? "profit-pos" : "profit-neg"}>
              {money(t.profit || 0)}
            </b>
          </p>
          <p className="margin-row">
            <span>Profit Margin</span>
            <b>{t.margin || 0}%</b>
          </p>

          {t.dealerCostWithGst > 0 && (
            <div style={{ marginTop: "10px", paddingTop: "8px", borderTop: "1px dashed rgba(255,255,255,0.2)" }}>
              <div style={{ fontSize: "10px", fontWeight: 700, color: "#bae6fd", textTransform: "uppercase", marginBottom: "4px" }}>
                DEALER BILLING &amp; MARGIN
              </div>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "2px 0", fontSize: "11px", color: "#cbd5e1" }}>
                <span>Dealer Buy (Ex-GST):</span>
                <b style={{ color: "#fff" }}>{money(t.dealerCostExGst)}</b>
              </p>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "2px 0", fontSize: "11px", color: "#cbd5e1" }}>
                <span>Dealer Buy (with GST):</span>
                <b style={{ color: "#fff" }}>{money(t.dealerCostWithGst)}</b>
              </p>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "2px 0", fontSize: "11px", color: "#cbd5e1" }}>
                <span>Dealer Profit (Excl. GST):</span>
                <b style={{ color: "#86efac" }}>{money(t.dealerProfit)} ({t.dealerMargin}%)</b>
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
const getItemCost = (x: R) => {
  const c = x.purchaseCost ?? x.purchase_cost ?? x.buyingPrice ?? x.cost;
  if (c != null && c !== "") return Number(c) || 0;
  if (Array.isArray(x.availableVariants) && x.availableVariants.length) {
    const matched = x.availableVariants.find((v: R) =>
      (x.variantId && v.variantId === x.variantId) || (x.sku && v.sku === x.sku)
    );
    if (matched && (matched.purchaseCost != null || matched.purchase_cost != null)) {
      return Number(matched.purchaseCost ?? matched.purchase_cost) || 0;
    }
  }
  return 0;
};
const line = (x: R) => {
  const qty = wholeQty(x.qty),
    base = Number(x.price || 0) * qty,
    discount = (base * Number(x.discount || 0)) / 100,
    taxable = x.optional && x.excluded ? 0 : base - discount,
    tax = x.taxMode === "Non-GST" ? 0 : (taxable * Number(x.gst || 18)) / 100,
    unitCost = getItemCost(x),
    cost = x.optional && x.excluded ? 0 : unitCost * qty,
    profit = Math.round((taxable - cost) * 100) / 100,
    margin = taxable > 0 ? Math.round((profit / taxable) * 100) : 0;
  return { base, discount, taxable, tax, total: taxable + tax, unitCost, cost, profit, margin };
};
const calc = (s: R, dealerTier: string = "sub_dealer", role: string = "") => {
  const items = (s?.floors || [])
      .flatMap((f: R) => (f.rooms || []).flatMap((r: R) => r.items || []))
      .concat(s?.projectItems || []);

  const grossValue = items.reduce(
    (acc: number, it: R) => (it.optional && it.excluded ? acc : acc + Number(it.price || 0) * (wholeQty(it.qty) || 1)),
    0
  );

  let subtotal = 0, discount = 0, taxable = 0, tax = 0, cost = 0;
  let dealerCostExGst = 0, dealerGst = 0;

  for (const it of items) {
    const y = line(it);
    subtotal += y.base;
    discount += y.discount;
    taxable += y.taxable;
    tax += y.tax;
    cost += y.cost;

    if (!it.optional || !it.excluded) {
      const qty = wholeQty(it.qty);
      const disc = it.dealerDiscount !== undefined
        ? Number(it.dealerDiscount)
        : getDealerItemDiscount(it, dealerTier, grossValue);
      const unitBase = Number(it.price || 0);
      const unitDealerPrice = unitBase * (1 - disc / 100);
      const gstRate = Number(it.gst || 18);
      const lineCostEx = unitDealerPrice * qty;
      const lineGst = (lineCostEx * gstRate) / 100;
      dealerCostExGst += lineCostEx;
      dealerGst += lineGst;
    }
  }

  // Additional (quotation-level) discount: taken off the taxable value after
  // line discounts, with GST reduced in the same proportion.
  const taxableBeforeExtra = taxable;
  const extraDiscount = additionalDiscountAmount(s, taxableBeforeExtra);
  if (extraDiscount > 0) {
    const keep = 1 - extraDiscount / taxableBeforeExtra;
    taxable = taxableBeforeExtra - extraDiscount;
    tax = tax * keep;
  }

  const grand = Math.round((taxable + tax) * 100) / 100;
  const adminProfit = Math.round((taxable - cost) * 100) / 100;
  const adminMargin = taxable > 0 ? Math.round((adminProfit / taxable) * 100) : 0;

  const dealerCostWithGst = Math.round((dealerCostExGst + dealerGst) * 100) / 100;
  // Selling price is without GST; dealer profit & margin are shown without GST:
  const dealerProfit = Math.round((taxable - dealerCostExGst) * 100) / 100;
  const dealerMargin = taxable > 0 ? Math.round((dealerProfit / taxable) * 100) : 0;

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discount: Math.round(discount * 100) / 100,
    taxableBeforeExtra: Math.round(taxableBeforeExtra * 100) / 100,
    extraDiscount,
    extraDiscountLabel: additionalDiscountLabel(s),
    totalDiscount: Math.round((discount + extraDiscount) * 100) / 100,
    taxable: Math.round(taxable * 100) / 100,
    tax: Math.round(tax * 100) / 100,
    cost: Math.round(cost * 100) / 100,
    profit: adminProfit,
    margin: adminMargin,
    grand,
    dealerCostExGst: Math.round(dealerCostExGst * 100) / 100,
    dealerGst: Math.round(dealerGst * 100) / 100,
    dealerCostWithGst,
    dealerProfit,
    dealerMargin,
  };
};
