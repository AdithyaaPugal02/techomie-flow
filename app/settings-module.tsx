"use client";
import { useEffect, useMemo, useState } from "react";
import {
  CompanyProfileManager,
  TermsTemplatesManager,
  PaymentTermsManager,
  WarrantyTemplatesManager,
  TaxRulesManager,
  NumberingRulesManager,
  MastersSettingsManager,
  WorkflowSettingsManager,
  NotificationSettingsManager,
  IntegrationSettingsManager,
  DangerZoneManager,
} from "./settings-visual-editors";
type R = Record<string, any>;

const adminSections = [
  ["company", "Company Profile"],
  ["branding", "Branding and PDF Design"],
  ["banks", "Bank and Payment Details"],
  ["tax", "GST, Tax, HSN and Invoice Rules"],
  ["numbering", "Quote and Invoice Numbering"],
  ["paymentTerms", "Payment Terms"],
  ["warranty", "Warranty and Service Templates"],
  ["terms", "Terms and Conditions Templates"],
  ["users", "Manage Employees & Dealers"],
  ["masters", "Items, Categories, Suppliers and Price Rules"],
  ["workflows", "Workflow and Status Settings"],
  ["notifications", "Notifications and Reminders"],
  ["integrations", "Integrations"],
  ["security", "Data Backup, Security and Audit Logs"],
  ["production", "Domain and Production Settings"],
  ["danger", "Advanced / Danger Zone"],
  ["profile", "My Profile & Password"],
] as const;

const dealerSections = [
  ["dealer_profile", "Dealership Profile & Quotation Details"],
  ["dealer_tier", "Dealer Tier & Discount Rules"],
  ["profile", "My Account & Password"],
] as const;

const staffSections = [
  ["profile", "My Profile & Password"],
] as const;

const labels: R = {
  legalName: "Company legal name",
  displayName: "Display name",
  brandName: "Brand name",
  gstin: "GSTIN",
  pan: "PAN",
  address: "Registered address",
  placeOfSupply: "Default place of supply",
  financialYearStart: "Financial year starts",
  financialYearEnd: "Financial year ends",
  timeZone: "Time zone",
  primaryColour: "Primary colour",
  secondaryColour: "Secondary colour",
  pdfFont: "PDF font",
  showBank: "Show bank details",
  showStandardImages: "Show product images",
  quotePrefix: "Quotation prefix",
  invoicePrefix: "Invoice prefix",
  creditPrefix: "Credit note prefix",
  debitPrefix: "Debit note prefix",
  quoteStart: "Quotation starting number",
  invoiceStart: "Invoice starting number",
  quoteValidity: "Default quote validity (days)",
  pricingMode: "Default GST pricing",
  dueDays: "Default invoice due days",
  rounding: "Rounding rule",
  employeeDiscountLimit: "Employee discount limit (%)",
  approvalDiscountLimit: "Approval-required discount (%)",
  defaultFollowupDays: "Default follow-up days",
  url: "Production URL",
  sslStatus: "SSL status",
  lastBackup: "Last successful backup",
  lastRestoreTest: "Last restore test",
  applicationVersion: "Application version",
  databaseStatus: "Database status",
  storageStatus: "File storage status",
  backupFrequency: "Backup frequency",
};
const title = (key: string) =>
  labels[key] ||
  key.replace(/([A-Z])/g, " $1").replace(/^./, (x) => x.toUpperCase());

export default function SettingsModule({
  role,
  currentEmail,
  currentUser,
}: {
  role: string;
  currentEmail: string;
  currentUser?: any;
}) {
  const isDealer = role === "dealer";
  const isAdmin = role === "admin";
  const sections = useMemo(() => {
    if (isAdmin) return adminSections;
    if (isDealer) return dealerSections;
    return staffSections;
  }, [isAdmin, isDealer]);

  const [active, setActive] = useState(
    isAdmin ? "company" : isDealer ? "dealer_profile" : "profile"
  );
  const [settings, setSettings] = useState<R>({});
  const [profile, setProfile] = useState<R>({});
  const [dealerInfo, setDealerInfo] = useState<R>({});
  const [dealerForm, setDealerForm] = useState<R>({});
  const [audit, setAudit] = useState<R[]>([]);
  const [system, setSystem] = useState<R>({});
  const [users, setUsers] = useState<R[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = async () => {
    const r = await fetch(
        `/api/settings?audit=${active === "security" ? 1 : 0}`,
      ),
      d = await r.json();
    if (!r.ok) {
      setNotice(d.error);
      return;
    }
    setSettings(d.settings || {});
    setProfile(d.profile || {});
    setAudit(d.audit || []);
    setSystem(d.system || {});
    if (d.dealer) {
      setDealerInfo(d.dealer);
      setDealerForm(d.dealer.dealership || d.profile?.dealership || {});
    } else if (d.profile?.dealership) {
      setDealerForm(d.profile.dealership);
      setDealerInfo({
        dealerTier: d.profile.dealerTier || "sub_dealer",
        dealership: d.profile.dealership,
      });
    }
    if (isAdmin) {
      const ur = await fetch("/api/users"),
        ud = await ur.json();
      if (ur.ok) setUsers(ud.users || []);
    }
  };

  useEffect(() => {
    load();
  }, [active]);

  const save = async () => {
    setBusy(true);
    let body: any;
    if (active === "profile") {
      body = {
        action: "profile",
        profile,
        password: profile.password || undefined,
      };
    } else if (active === "dealer_profile") {
      body = {
        action: "dealer_profile",
        dealership: dealerForm,
      };
    } else {
      body = { action: "save", key: active, value: settings[active] };
    }
    const r = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    setBusy(false);
    setNotice(
      r.ok
        ? active === "profile"
          ? "Profile and login credentials updated successfully"
          : active === "dealer_profile"
          ? "Dealership details saved and applied to your quotations and invoices"
          : "Settings saved and applied"
        : d.error || "Unable to save",
    );
    if (r.ok) {
      if (active === "profile") setProfile((p) => ({ ...p, password: "" }));
      load();
    }
  };
  const setValue = (key: string, value: any) =>
    setSettings({
      ...settings,
      [active]: { ...settings[active], [key]: value },
    });
  const upload = async (key: string, file?: File) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("image", file);
    const r = await fetch("/api/uploads", { method: "POST", body: fd }),
      d = await r.json();
    if (r.ok) setValue(key, d.url);
    else setNotice(d.error || "Upload failed");
  };
  const value = settings[active] || {};
  return (
    <div className="settingspage">
      <header>
        <div>
          <small>{isAdmin ? "ADMIN CONTROL CENTRE" : isDealer ? "DEALERSHIP PREFERENCES" : "USER PREFERENCES"}</small>
          <h1>{isDealer ? "Dealership Settings" : "Settings"}</h1>
          <p>
            {isDealer
              ? "Manage your dealership profile, proposal contact information, and review your authorized discount tier."
              : "Company-wide rules, templates, master items, access and profile controls."}
          </p>
        </div>
        {active === "profile" ? (
          <button className="primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </button>
        ) : active === "dealer_profile" ? (
          <button className="primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save dealership"}
          </button>
        ) : isAdmin &&
          active !== "users" &&
          active !== "security" &&
          active !== "production" ? (
          <button className="primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        ) : null}
        {isAdmin && active !== "users" && <button onClick={() => setActive("users")}>View employees & dealers</button>}
      </header>
      {notice && <div className="settingsnotice">{notice}</div>}
      <div className="settingslayout">
        <nav>
          {sections.map(([k, n]) => (
            <button
              key={k}
              className={active === k ? "active" : ""}
              onClick={() => setActive(k)}
            >
              <span>{sections.findIndex((x) => x[0] === k) + 1}</span>
              {n}
            </button>
          ))}
        </nav>
        <main>
          <div className="settingssectionhead">
            <h2>{sections.find((x) => x[0] === active)?.[1]}</h2>
            <span>
              {active === "profile"
                ? "Your personal account profile and password"
                : active === "dealer_profile"
                ? "Dealership contact and bank details printed on your quotations"
                : active === "dealer_tier"
                ? "Your official dealership discount entitlements"
                : isAdmin
                ? active === "integrations"
                  ? "Credentials are stored only in server environment variables"
                  : "Database-backed · audited"
                : "Company-wide master configuration · view access"}
            </span>
          </div>
          {active === "dealer_profile" ? (
            <DealerProfileManager
              value={dealerForm}
              change={(k, v) => setDealerForm((prev: R) => ({ ...prev, [k]: v }))}
              upload={upload}
              onSave={save}
              busy={busy}
            />
          ) : active === "dealer_tier" ? (
            <DealerTierView dealerInfo={dealerInfo} />
          ) : active === "profile" ? (
            <div className="settingscard settingsform">
              <Field label="Name">
                <input
                  value={profile.name || ""}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                />
              </Field>
              <Field label="Email">
                <input disabled value={profile.email || currentEmail} />
              </Field>
              <Field label="Phone">
                <input
                  value={profile.phone || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, phone: e.target.value })
                  }
                />
              </Field>
              <Field label="New password">
                <input
                  type="password"
                  minLength={10}
                  value={profile.password || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, password: e.target.value })
                  }
                  placeholder="Leave blank to keep current password (min 10 characters)"
                />
              </Field>
              <Field label="Profile image">
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const fd = new FormData();
                    fd.append("image", f);
                    const r = await fetch("/api/uploads", {
                        method: "POST",
                        body: fd,
                      }),
                      d = await r.json();
                    if (r.ok) setProfile({ ...profile, profile_image: d.url });
                  }}
                />
              </Field>
              <Field label="Notifications">
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={profile.notification_preferences?.inApp !== false}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        notification_preferences: {
                          ...profile.notification_preferences,
                          inApp: e.target.checked,
                        },
                      })
                    }
                  />{" "}
                  In-app reminders
                </label>
              </Field>

              {/* Danger Zone: Delete Profile */}
              <div
                style={{
                  gridColumn: "1 / -1",
                  marginTop: "24px",
                  padding: "16px 20px",
                  border: "1px solid #fecaca",
                  borderRadius: "10px",
                  background: "#fff1f2",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "16px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <h4 style={{ margin: "0 0 4px", color: "#991b1b", fontSize: "14px", fontWeight: 700 }}>
                    Danger Zone: Delete Profile & Account
                  </h4>
                  <p style={{ margin: 0, color: "#b91c1c", fontSize: "12px", lineHeight: 1.4 }}>
                    Permanently delete your user profile account and sign out immediately. This action cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const confirmMsg = `Are you sure you want to permanently delete your account (${profile.email || currentEmail})? This action cannot be undone and you will be signed out immediately.`;
                    if (!confirm(confirmMsg)) return;
                    const targetId = profile.id || users.find((u) => u.email === (profile.email || currentEmail))?.id;
                    if (!targetId) {
                      return setNotice("Unable to locate profile identifier. Please refresh the page.");
                    }
                    const r = await fetch(`/api/users?id=${encodeURIComponent(targetId)}`, {
                      method: "DELETE",
                    });
                    const d = await r.json();
                    if (r.ok) {
                      alert("Your profile has been deleted. Redirecting to home...");
                      window.location.href = "/";
                    } else {
                      setNotice(d.error || "Failed to delete profile");
                    }
                  }}
                  style={{
                    padding: "9px 18px",
                    borderRadius: "8px",
                    border: "1px solid #dc2626",
                    background: "#dc2626",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "13px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  🗑 Delete Profile & Account
                </button>
              </div>
            </div>
          ) : active === "users" ? (
            <Users
              users={users}
              currentEmail={currentEmail}
              reload={load}
              notice={setNotice}
              isAdmin={role === "admin"}
            />
          ) : active === "security" ? (
            <Security
              value={value}
              audit={audit}
              system={system}
              notice={setNotice}
            />
          ) : active === "production" ? (
            <Production value={value} />
          ) : active === "banks" ? (
            <Banks
              value={value}
              change={(v) => setSettings({ ...settings, banks: v })}
              upload={upload}
            />
          ) : active === "branding" ? (
            <DocumentTemplates value={value} change={setValue} />
          ) : active === "company" ? (
            <CompanyProfileManager
              value={value}
              change={setValue}
              upload={upload}
            />
          ) : active === "terms" ? (
            <TermsTemplatesManager
              value={value}
              change={(newVal) => setSettings({ ...settings, terms: newVal })}
            />
          ) : active === "paymentTerms" ? (
            <PaymentTermsManager
              value={value}
              change={(newVal) => setSettings({ ...settings, paymentTerms: newVal })}
            />
          ) : active === "warranty" ? (
            <WarrantyTemplatesManager
              value={value}
              change={(newVal) => setSettings({ ...settings, warranty: newVal })}
            />
          ) : active === "tax" ? (
            <TaxRulesManager
              value={value}
              change={(newVal) => setSettings({ ...settings, tax: newVal })}
            />
          ) : active === "numbering" ? (
            <NumberingRulesManager
              value={value}
              change={(newVal) => setSettings({ ...settings, numbering: newVal })}
            />
          ) : active === "masters" ? (
            <MastersSettingsManager
              value={value}
              change={(newVal) => setSettings({ ...settings, masters: newVal })}
            />
          ) : active === "workflows" ? (
            <WorkflowSettingsManager
              value={value}
              change={(newVal) => setSettings({ ...settings, workflows: newVal })}
            />
          ) : active === "notifications" ? (
            <NotificationSettingsManager
              value={value}
              change={(newVal) => setSettings({ ...settings, notifications: newVal })}
            />
          ) : active === "integrations" ? (
            <IntegrationSettingsManager
              value={value}
              change={(newVal) => setSettings({ ...settings, integrations: newVal })}
            />
          ) : active === "danger" ? (
            <DangerZoneManager
              value={value}
              change={(newVal) => setSettings({ ...settings, danger: newVal })}
            />
          ) : (
            <Editor value={value} change={setValue} upload={upload} />
          )}
        </main>
      </div>
    </div>
  );
}
function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={wide ? "wide" : ""}>
      <span>{label}</span>
      {children}
    </label>
  );
}
function Editor({
  value,
  change,
  upload,
}: {
  value: R;
  change: (k: string, v: any) => void;
  upload: (k: string, f?: File) => void;
}) {
  return (
    <div className="settingscard settingsform">
      {Object.entries(value).map(([k, v]) => (
        <Field key={k} label={title(k)} wide={typeof v === "object"}>
          {typeof v === "boolean" ? (
            <label className="switch">
              <input
                type="checkbox"
                checked={v}
                onChange={(e) => change(k, e.target.checked)}
              />{" "}
              Enabled
            </label>
          ) : typeof v === "object" ? (
            <textarea
              value={JSON.stringify(v, null, 2)}
              onChange={(e) => {
                try {
                  change(k, JSON.parse(e.target.value));
                } catch {}
              }}
              rows={Math.min(
                16,
                Math.max(5, JSON.stringify(v, null, 2).split("\n").length),
              )}
            />
          ) : String(k).toLowerCase().includes("colour") ? (
            <input
              type="color"
              value={String(v)}
              onChange={(e) => change(k, e.target.value)}
            />
          ) : String(k).match(/logo|signature|seal|image/i) ? (
            <div className="assetfield">
              <input
                value={String(v || "")}
                onChange={(e) => change(k, e.target.value)}
              />
              <input
                type="file"
                accept="image/*"
                onChange={(e) => upload(k, e.target.files?.[0])}
              />
            </div>
          ) : typeof v === "number" ? (
            <input
              type="number"
              value={v}
              onChange={(e) => change(k, Number(e.target.value))}
            />
          ) : (
            <input
              value={String(v ?? "")}
              onChange={(e) => change(k, e.target.value)}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

function DocumentTemplates({ value, change }: { value: R; change: (k: string, v: any) => void }) {
  const quote = value.quoteTemplates || [], invoice = value.invoiceTemplates || [];
  const toggle = (kind: "quoteTemplates" | "invoiceTemplates", id: string) =>
    change(kind, (value[kind] || []).map((x: R) => x.id === id ? { ...x, active: !x.active } : x));
  return <div className="settingsstack documenttemplates">
    <div className="settingscard templateeditgrid">
      <Field label="Primary colour"><input type="color" value={value.primaryColour || "#0aa9e8"} onChange={e => change("primaryColour", e.target.value)} /></Field>
      <Field label="Secondary colour"><input type="color" value={value.secondaryColour || "#071522"} onChange={e => change("secondaryColour", e.target.value)} /></Field>
      <Field label="Luxury accent"><input type="color" value={value.accentColour || "#c8aa72"} onChange={e => change("accentColour", e.target.value)} /></Field>
      <Field label="PDF font"><select value={value.pdfFont || "Arial"} onChange={e => change("pdfFont", e.target.value)}><option>Arial</option><option>Inter</option><option>Georgia</option><option>Helvetica</option></select></Field>
      <Field label="Document header"><input value={value.header || ""} onChange={e => change("header", e.target.value)} /></Field>
      <Field label="Footer text"><input value={value.footer || ""} onChange={e => change("footer", e.target.value)} /></Field>
    </div>
    <div className="settingscard templateoptions">
      <label className="switch"><input type="checkbox" checked={value.showStandardImages !== false} onChange={e => change("showStandardImages", e.target.checked)} /> Show product images</label>
      <label className="switch"><input type="checkbox" checked={value.showBank !== false} onChange={e => change("showBank", e.target.checked)} /> Show bank details</label>
      <label className="switch"><input type="checkbox" checked={value.contactFooter !== false} onChange={e => change("contactFooter", e.target.checked)} /> Show contact footer</label>
    </div>
    <TemplateGroup heading="Quotation templates" rows={quote} selected={value.defaultQuoteTemplate || "luxury"} select={id => change("defaultQuoteTemplate", id)} toggle={id => toggle("quoteTemplates", id)} />
    <TemplateGroup heading="Invoice templates" rows={invoice} selected={value.defaultInvoiceTemplate || "executive"} select={id => change("defaultInvoiceTemplate", id)} toggle={id => toggle("invoiceTemplates", id)} />
    <p className="templatehint">A quotation remembers its selected design. A finalised invoice keeps the chosen design in its locked snapshot and permanent PDF.</p>
  </div>;
}

function TemplateGroup({ heading, rows, selected, select, toggle }: { heading: string; rows: R[]; selected: string; select: (id: string) => void; toggle: (id: string) => void }) {
  return <section className="settingscard templategroup"><div><h3>{heading}</h3><span>Select the company default. Individual documents can use another active design.</span></div><div className="templatecards">{rows.map(x => <article key={x.id} className={`${x.id} ${selected === x.id ? "selected" : ""} ${x.active === false ? "inactive" : ""}`}><div className="templatemock"><i /><i /><i /></div><b>{x.name}</b><p>{x.description}</p><div><button onClick={() => select(x.id)} disabled={x.active === false}>{selected === x.id ? "Default" : "Make default"}</button><label className="switch"><input type="checkbox" checked={x.active !== false} onChange={() => toggle(x.id)} /> Active</label></div></article>)}</div></section>;
}
function Banks({
  value,
  change,
  upload,
}: {
  value: R;
  change: (v: R) => void;
  upload: (k: string, f?: File) => void;
}) {
  const accounts = value.accounts || [],
    set = (i: number, k: string, v: any) =>
      change({
        ...value,
        accounts: accounts.map((a: R, n: number) =>
          n === i
            ? { ...a, [k]: v, ...(k === "default" && v ? {} : {}) }
            : k === "default" && v
              ? { ...a, default: false }
              : a,
        ),
      });
  return (
    <div className="settingsstack">
      {accounts.map((a: R, i: number) => (
        <div className="settingscard bankcard" key={a.id || i}>
          <div className="bankhead">
            <h3>{a.bankName || `Bank account ${i + 1}`}</h3>
            <label className="switch">
              <input
                type="checkbox"
                checked={!!a.active}
                onChange={(e) => set(i, "active", e.target.checked)}
              />{" "}
              Active
            </label>
            <label className="switch">
              <input
                type="radio"
                checked={!!a.default}
                onChange={() => set(i, "default", true)}
              />{" "}
              Default
            </label>
          </div>
          <div className="settingsform">
            {[
              "accountName",
              "bankName",
              "accountNumber",
              "ifsc",
              "branch",
              "accountType",
              "upi",
            ].map((k) => (
              <Field key={k} label={title(k)}>
                <input
                  value={a[k] || ""}
                  onChange={(e) => set(i, k, e.target.value)}
                />
              </Field>
            ))}
          </div>
        </div>
      ))}
      <button
        onClick={() =>
          change({
            ...value,
            accounts: [
              ...accounts,
              {
                id: crypto.randomUUID(),
                accountName: "",
                bankName: "",
                accountNumber: "",
                ifsc: "",
                branch: "",
                accountType: "Current",
                upi: "",
                active: true,
                default: !accounts.length,
              },
            ],
          })
        }
      >
        ＋ Add bank account
      </button>
    </div>
  );
}

function DealerProfileManager({
  value,
  change,
  upload,
  onSave,
  busy,
}: {
  value: R;
  change: (key: string, val: any) => void;
  upload: (key: string, file?: File) => void;
  onSave: () => void;
  busy: boolean;
}) {
  return (
    <div className="settingscard settingsform">
      <div style={{ gridColumn: "1 / -1", borderBottom: "1px solid #e2e8f0", paddingBottom: "14px", marginBottom: "10px" }}>
        <h3 style={{ margin: "0 0 4px", fontSize: "16px", color: "#0f172a" }}>Dealership Identity & Proposal Details</h3>
        <p style={{ margin: 0, fontSize: "12.5px", color: "#64748b" }}>
          These dealership details, contacts, and bank accounts are automatically printed on your proposals and invoices.
        </p>
      </div>

      <Field label="Dealership Display Name *">
        <input
          value={value.displayName || ""}
          onChange={(e) => change("displayName", e.target.value)}
          placeholder="e.g. Vetri Smart Automation"
        />
      </Field>

      <Field label="Legal / Registered Business Name">
        <input
          value={value.legalName || ""}
          onChange={(e) => change("legalName", e.target.value)}
          placeholder="e.g. Vetri Smart Automation Private Limited"
        />
      </Field>

      <Field label="Tagline / Proposal Header">
        <input
          value={value.tagline || ""}
          onChange={(e) => change("tagline", e.target.value)}
          placeholder="e.g. Authorised Smart Home Automation Partner"
        />
      </Field>

      <Field label="Brand / Trading Name">
        <input
          value={value.brandName || ""}
          onChange={(e) => change("brandName", e.target.value)}
          placeholder="e.g. Vetri Smart"
        />
      </Field>

      <div style={{ gridColumn: "1 / -1", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginTop: "14px" }}>
        <h4 style={{ margin: "0 0 2px", fontSize: "14px", color: "#0f172a" }}>Contact & Proposal Representative</h4>
      </div>

      <Field label="Representative / Contact Name *">
        <input
          value={value.contactPerson || ""}
          onChange={(e) => change("contactPerson", e.target.value)}
          placeholder="e.g. Suresh Babu"
        />
      </Field>

      <Field label="Contact Phone Number *">
        <input
          value={value.phone || ""}
          onChange={(e) => change("phone", e.target.value)}
          placeholder="e.g. 9876543210"
        />
      </Field>

      <Field label="WhatsApp Number">
        <input
          value={value.whatsapp || ""}
          onChange={(e) => change("whatsapp", e.target.value)}
          placeholder="e.g. 9876543210"
        />
      </Field>

      <Field label="Dealership Email Address *">
        <input
          value={value.email || ""}
          onChange={(e) => change("email", e.target.value)}
          placeholder="e.g. contact@vetrismart.com"
        />
      </Field>

      <Field label="Website URL">
        <input
          value={value.website || ""}
          onChange={(e) => change("website", e.target.value)}
          placeholder="https://www.vetrismart.com"
        />
      </Field>

      <div style={{ gridColumn: "1 / -1", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginTop: "14px" }}>
        <h4 style={{ margin: "0 0 2px", fontSize: "14px", color: "#0f172a" }}>Dealership Address</h4>
      </div>

      <Field label="Registered Address">
        <input
          value={value.address || ""}
          onChange={(e) => change("address", e.target.value)}
          placeholder="Street address, shop / office number"
        />
      </Field>

      <Field label="City">
        <input
          value={value.city || ""}
          onChange={(e) => change("city", e.target.value)}
          placeholder="e.g. Coimbatore"
        />
      </Field>

      <Field label="State">
        <input
          value={value.state || "Tamil Nadu"}
          onChange={(e) => change("state", e.target.value)}
          placeholder="e.g. Tamil Nadu"
        />
      </Field>

      <Field label="Pincode">
        <input
          value={value.pincode || ""}
          onChange={(e) => change("pincode", e.target.value)}
          placeholder="e.g. 641012"
        />
      </Field>

      <div style={{ gridColumn: "1 / -1", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginTop: "14px" }}>
        <h4 style={{ margin: "0 0 2px", fontSize: "14px", color: "#0f172a" }}>Taxation & Compliance</h4>
      </div>

      <Field label="GSTIN">
        <input
          value={value.gstin || ""}
          onChange={(e) => change("gstin", e.target.value.toUpperCase())}
          placeholder="15-character GSTIN (optional if unregistered)"
        />
      </Field>

      <Field label="PAN Number">
        <input
          value={value.pan || ""}
          onChange={(e) => change("pan", e.target.value.toUpperCase())}
          placeholder="10-character PAN"
        />
      </Field>

      <div style={{ gridColumn: "1 / -1", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginTop: "14px" }}>
        <h4 style={{ margin: "0 0 2px", fontSize: "14px", color: "#0f172a" }}>Bank Details for Customer Payments</h4>
        <small style={{ color: "#64748b" }}>These payment coordinates will be printed on your quotation and tax invoice documents.</small>
      </div>

      <Field label="Beneficiary / Account Name">
        <input
          value={value.bankAccountName || ""}
          onChange={(e) => change("bankAccountName", e.target.value)}
          placeholder="Account holder name"
        />
      </Field>

      <Field label="Bank Name">
        <input
          value={value.bankName || ""}
          onChange={(e) => change("bankName", e.target.value)}
          placeholder="e.g. HDFC Bank / SBI / ICICI"
        />
      </Field>

      <Field label="Account Number">
        <input
          value={value.accountNumber || value.bankAccountNumber || ""}
          onChange={(e) => {
            change("accountNumber", e.target.value);
            change("bankAccountNumber", e.target.value);
          }}
          placeholder="Bank account number"
        />
      </Field>

      <Field label="IFSC Code">
        <input
          value={value.ifsc || value.bankIfsc || ""}
          onChange={(e) => {
            change("ifsc", e.target.value.toUpperCase());
            change("bankIfsc", e.target.value.toUpperCase());
          }}
          placeholder="e.g. HDFC0001234"
        />
      </Field>

      <Field label="Branch">
        <input
          value={value.branch || value.bankBranch || ""}
          onChange={(e) => {
            change("branch", e.target.value);
            change("bankBranch", e.target.value);
          }}
          placeholder="Branch name"
        />
      </Field>

      <Field label="Account Type">
        <select
          value={value.accountType || "Current Account"}
          onChange={(e) => change("accountType", e.target.value)}
        >
          <option value="Current Account">Current Account</option>
          <option value="Savings Account">Savings Account</option>
        </select>
      </Field>

      <Field label="UPI ID / VPA">
        <input
          value={value.upiId || value.upi || ""}
          onChange={(e) => {
            change("upiId", e.target.value);
            change("upi", e.target.value);
          }}
          placeholder="e.g. vetri@hdfcbank"
        />
      </Field>

      <Field label="Default Quotation Note">
        <textarea
          rows={3}
          value={value.notes || ""}
          onChange={(e) => change("notes", e.target.value)}
          placeholder="Custom quotation note or payment instruction"
        />
      </Field>

      <div style={{ gridColumn: "1 / -1", marginTop: "16px", display: "flex", justifyContent: "flex-end" }}>
        <button className="primary" onClick={onSave} disabled={busy}>
          {busy ? "Saving…" : "Save Dealership Details"}
        </button>
      </div>
    </div>
  );
}

function MainDealerTierView({ dealerInfo }: { dealerInfo: R }) {
  const rate = Number(dealerInfo.discountRules?.rate ?? 45);
  const [simValue, setSimValue] = useState<number>(250000);
  const savings = (simValue * rate) / 100;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div
        style={{
          background: "linear-gradient(135deg, #451a03 0%, #92400e 100%)",
          borderRadius: "16px",
          padding: "26px",
          color: "#fff",
          border: "1px solid #f59e0b",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "16px",
        }}
      >
        <div>
          <span style={{ background: "#f59e0b", color: "#451a03", fontSize: "11px", fontWeight: 800, padding: "4px 10px", borderRadius: "999px", letterSpacing: "0.5px" }}>
            👑 MAIN DEALERSHIP
          </span>
          <h2 style={{ margin: "12px 0 6px", fontSize: "22px", color: "#fff" }}>Main Dealership Tier</h2>
          <p style={{ margin: 0, color: "#fde68a", fontSize: "14px", maxWidth: "600px", lineHeight: 1.5 }}>
            You get a flat {rate}% discount on every NOVIQ product, applied automatically in the Quotation Builder.
          </p>
        </div>
        <div style={{ textAlign: "right", minWidth: "200px" }}>
          <small style={{ color: "#fde68a", display: "block", fontSize: "11px", textTransform: "uppercase", letterSpacing: "1px", fontWeight: 700 }}>
            Primary Entitlement
          </small>
          <b style={{ fontSize: "24px", display: "block", marginTop: "4px" }}>{rate}% Off</b>
          <span style={{ fontSize: "12px", color: "#fbbf24" }}>All products</span>
        </div>
      </div>
      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "20px" }}>
        <label style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", fontSize: "13px", fontWeight: 600, color: "#475569" }}>
          Quotation value (₹)
          <input
            type="number"
            value={simValue}
            onChange={(e) => setSimValue(Number(e.target.value) || 0)}
            style={{ padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", minWidth: "200px" }}
          />
        </label>
        <p style={{ margin: "12px 0 0", fontSize: "14px", color: "#0f172a" }}>
          Save <b style={{ color: "#16a34a" }}>₹{savings.toLocaleString("en-IN")}</b> · Net cost <b>₹{(simValue - savings).toLocaleString("en-IN")}</b>
        </p>
      </div>
    </div>
  );
}

function DealerTierView({ dealerInfo }: { dealerInfo: R }) {
  if (dealerInfo.dealerTier === "main_dealer") return <MainDealerTierView dealerInfo={dealerInfo} />;
  return <PartnerTierView dealerInfo={dealerInfo} />;
}

function PartnerTierView({ dealerInfo }: { dealerInfo: R }) {
  const tier = dealerInfo.dealerTier || "sub_dealer";
  const isAuthorized = tier === "authorized";
  const [simValue, setSimValue] = useState<number>(250000);

  const subDiscountRate = simValue > 200000 ? 25 : 20;
  const subSavings = (simValue * subDiscountRate) / 100;
  const subNet = simValue - subSavings;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Tier Status Hero Card */}
      <div
        style={{
          background: isAuthorized
            ? "linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #311042 100%)"
            : "linear-gradient(135deg, #092c3e 0%, #0f172a 50%, #172554 100%)",
          color: "#fff",
          borderRadius: "16px",
          padding: "28px 32px",
          border: isAuthorized ? "1px solid #c084fc" : "1px solid #38bdf8",
          boxShadow: "0 10px 30px rgba(0,0,0,0.2)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "16px" }}>
          <div>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 14px",
                borderRadius: "999px",
                background: isAuthorized ? "linear-gradient(90deg, #f59e0b, #d97706)" : "linear-gradient(90deg, #0284c7, #0369a1)",
                color: "#fff",
                fontWeight: 800,
                fontSize: "12px",
                letterSpacing: "0.5px",
                textTransform: "uppercase",
                boxShadow: "0 2px 10px rgba(0,0,0,0.25)",
              }}
            >
              {isAuthorized ? "★ AUTHORISED DEALER" : "🏷️ SUB DEALER"}
            </span>
            <h2 style={{ fontSize: "26px", fontWeight: 800, margin: "14px 0 6px", color: "#fff" }}>
              {isAuthorized ? "Authorised Dealership Tier" : "Sub Dealer Partner Tier"}
            </h2>
            <p style={{ margin: 0, color: isAuthorized ? "#e9d5ff" : "#bae6fd", fontSize: "14px", maxWidth: "600px", lineHeight: 1.5 }}>
              {isAuthorized
                ? "You are an accredited Authorised Dealer with direct OEM partner discount privileges up to 40% across NOVIQ smart living categories."
                : "You receive official sub-dealer margin discounts based on quotation value (20% up to ₹2,00,000 and 25% for values exceeding ₹2,00,000)."}
            </p>
          </div>

          <div
            style={{
              background: "rgba(255,255,255,0.08)",
              backdropFilter: "blur(8px)",
              padding: "16px 20px",
              borderRadius: "12px",
              border: "1px solid rgba(255,255,255,0.15)",
              textAlign: "right",
              minWidth: "220px",
            }}
          >
            <small style={{ color: "#94a3b8", display: "block", fontSize: "11px", textTransform: "uppercase", letterSpacing: "1px", fontWeight: 700 }}>
              Primary Entitlements
            </small>
            <b style={{ fontSize: "20px", color: "#fff", display: "block", marginTop: "4px" }}>
              {isAuthorized ? "40% & 30% Off" : "20% / 25% Off"}
            </b>
            <span style={{ fontSize: "12px", color: isAuthorized ? "#fbbf24" : "#38bdf8" }}>
              {isAuthorized ? "Category A (40%) · Category B (30%)" : "Till 2L (20%) · >2L (25%)"}
            </span>
          </div>
        </div>
      </div>

      {/* Entitlement Breakdown Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px" }}>
        {isAuthorized ? (
          <>
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "14px",
                padding: "22px",
                boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Category Entitlement</span>
                <span style={{ background: "#ecfdf5", color: "#059669", fontWeight: 800, fontSize: "13px", padding: "4px 10px", borderRadius: "999px", border: "1px solid #a7f3d0" }}>
                  40% DISCOUNT
                </span>
              </div>
              <h3 style={{ margin: "0", fontSize: "18px", color: "#0f172a" }}>NOVIQ Category A (Smart Panels & Switches)</h3>
              <p style={{ margin: 0, fontSize: "13px", color: "#475569", lineHeight: 1.5 }}>
                Enjoy flat <strong>40% discount</strong> on all NOVIQ smart switch panels, Titan series, Luxeray series, Zigbee switch modules, smart door locks, and accessories.
              </p>
              <div style={{ marginTop: "auto", paddingTop: "10px", borderTop: "1px solid #f1f5f9", fontSize: "12px", color: "#0284c7", fontWeight: 600 }}>
                ✓ Pre-applied automatically in Quotation Builder
              </div>
            </div>

            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "14px",
                padding: "22px",
                boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Category Entitlement</span>
                <span style={{ background: "#ecfdf5", color: "#059669", fontWeight: 800, fontSize: "13px", padding: "4px 10px", borderRadius: "999px", border: "1px solid #a7f3d0" }}>
                  30% DISCOUNT
                </span>
              </div>
              <h3 style={{ margin: "0", fontSize: "18px", color: "#0f172a" }}>NOVIQ Category B (Smart Fans & Controllers)</h3>
              <p style={{ margin: 0, fontSize: "13px", color: "#475569", lineHeight: 1.5 }}>
                Enjoy flat <strong>30% discount</strong> on all NOVIQ smart fans, fan controllers, Royal Edge smart switches, touch panels, and touch controllers.
              </p>
              <div style={{ marginTop: "auto", paddingTop: "10px", borderTop: "1px solid #f1f5f9", fontSize: "12px", color: "#0284c7", fontWeight: 600 }}>
                ✓ Pre-applied automatically in Quotation Builder
              </div>
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "14px",
                padding: "22px",
                boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Base Tier</span>
                <span style={{ background: "#eff6ff", color: "#1d4ed8", fontWeight: 800, fontSize: "13px", padding: "4px 10px", borderRadius: "999px", border: "1px solid #bfdbfe" }}>
                  20% DISCOUNT
                </span>
              </div>
              <h3 style={{ margin: "0", fontSize: "18px", color: "#0f172a" }}>Up to ₹2,00,000 Value</h3>
              <p style={{ margin: 0, fontSize: "13px", color: "#475569", lineHeight: 1.5 }}>
                Sub dealers receive a guaranteed <strong>20% discount</strong> on all standard products for orders and quotation gross values up to ₹2,00,000 (2 Lakhs).
              </p>
              <div style={{ marginTop: "auto", paddingTop: "10px", borderTop: "1px solid #f1f5f9", fontSize: "12px", color: "#0284c7", fontWeight: 600 }}>
                ✓ Default base margin discount
              </div>
            </div>

            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "14px",
                padding: "22px",
                boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Volume Tier</span>
                <span style={{ background: "#ecfdf5", color: "#059669", fontWeight: 800, fontSize: "13px", padding: "4px 10px", borderRadius: "999px", border: "1px solid #a7f3d0" }}>
                  25% DISCOUNT
                </span>
              </div>
              <h3 style={{ margin: "0", fontSize: "18px", color: "#0f172a" }}>More than ₹2,00,000 Value</h3>
              <p style={{ margin: 0, fontSize: "13px", color: "#475569", lineHeight: 1.5 }}>
                Reach over ₹2,00,000 (2 Lakhs) total quotation gross value to automatically unlock an elevated <strong>25% volume discount</strong> across the quotation.
              </p>
              <div style={{ marginTop: "auto", paddingTop: "10px", borderTop: "1px solid #f1f5f9", fontSize: "12px", color: "#16a34a", fontWeight: 600 }}>
                ⚡ Automatically upgrades when quote crosses ₹2 Lakhs
              </div>
            </div>
          </>
        )}
      </div>

      {/* Simulator Widget */}
      <div
        style={{
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          borderRadius: "14px",
          padding: "22px",
        }}
      >
        <h3 style={{ margin: "0 0 6px", fontSize: "16px", color: "#0f172a" }}>
          🧮 Dealership Discount Simulator
        </h3>
        <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#64748b" }}>
          Simulate quotation totals and preview your exact tier savings.
        </p>

        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Quotation Value (₹)</span>
            <input
              type="number"
              step="10000"
              min="10000"
              value={simValue}
              onChange={(e) => setSimValue(Number(e.target.value) || 0)}
              style={{
                fontSize: "16px",
                fontWeight: 700,
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                minWidth: "200px",
              }}
            />
          </label>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            {!isAuthorized ? (
              <div
                style={{
                  background: "#fff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "10px 16px",
                  display: "flex",
                  alignItems: "center",
                  gap: "14px",
                }}
              >
                <div>
                  <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Applicable Rate</small>
                  <b style={{ color: subDiscountRate === 25 ? "#16a34a" : "#0284c7", fontSize: "16px" }}>
                    {subDiscountRate}% Discount
                  </b>
                </div>
                <div style={{ borderLeft: "1px solid #e2e8f0", paddingLeft: "14px" }}>
                  <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Total Savings</small>
                  <b style={{ color: "#16a34a", fontSize: "16px" }}>
                    ₹{subSavings.toLocaleString("en-IN")}
                  </b>
                </div>
                <div style={{ borderLeft: "1px solid #e2e8f0", paddingLeft: "14px" }}>
                  <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Net Cost</small>
                  <b style={{ color: "#0f172a", fontSize: "16px" }}>
                    ₹{subNet.toLocaleString("en-IN")}
                  </b>
                </div>
              </div>
            ) : (
              <div
                style={{
                  background: "#fff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "10px 16px",
                  display: "flex",
                  alignItems: "center",
                  gap: "14px",
                }}
              >
                <div>
                  <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Category A (40%)</small>
                  <b style={{ color: "#16a34a", fontSize: "15px" }}>
                    Save ₹{((simValue * 0.4)).toLocaleString("en-IN")}
                  </b>
                </div>
                <div style={{ borderLeft: "1px solid #e2e8f0", paddingLeft: "14px" }}>
                  <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Category B (30%)</small>
                  <b style={{ color: "#0284c7", fontSize: "15px" }}>
                    Save ₹{((simValue * 0.3)).toLocaleString("en-IN")}
                  </b>
                </div>
              </div>
            )}
          </div>
        </div>

        {!isAuthorized && simValue <= 200000 && (
          <p style={{ margin: "12px 0 0", fontSize: "12px", color: "#0284c7", fontWeight: 600 }}>
            💡 Tip: Add ₹{(200000 - simValue).toLocaleString("en-IN")} more to quotation to reach ₹2,00,000 and unlock 25% discount across the whole quote!
          </p>
        )}
      </div>
    </div>
  );
}

function Users({
  users,
  currentEmail,
  reload,
  notice,
  isAdmin = true,
}: {
  users: R[];
  currentEmail: string;
  reload: () => void;
  notice: (s: string) => void;
  isAdmin?: boolean;
}) {
  const [filter, setFilter] = useState<"all" | "employees" | "dealers">("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<R | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<R>({
    name: "",
    email: "",
    phone: "",
    role: "sales",
    dealerTier: "sub_dealer",
    password: "",
    active: true,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  const roleStyle: Record<string, { bg: string; color: string; border: string }> = {
    admin: { bg: "#ecfdf5", color: "#065f46", border: "#a7f3d0" },
    crm: { bg: "#f5f3ff", color: "#5b21b6", border: "#ddd6fe" },
    sales: { bg: "#eff6ff", color: "#1e40af", border: "#bfdbfe" },
    technician: { bg: "#fffbeb", color: "#92400e", border: "#fde68a" },
    dealer: { bg: "#fdf4ff", color: "#86198f", border: "#f5d0fe" },
  };

  const getInitials = (name: string) => {
    return (
      name
        .split(/\s+/)
        .map((n) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "U"
    );
  };

  const openAdd = () => {
    setIsNew(true);
    setEditingUser(null);
    setForm({
      name: "",
      email: "",
      phone: "",
      role: "sales",
      dealerTier: "sub_dealer",
      password: "",
      active: true,
    });
    setShowPassword(false);
    setModalError("");
    setModalOpen(true);
  };

  const openEdit = (u: R, focusPassword = false) => {
    setIsNew(false);
    setEditingUser(u);
    const perms = typeof u.permissions === "string" ? JSON.parse(u.permissions) : (u.permissions || {});
    setForm({
      id: u.id,
      name: u.name || "",
      email: u.email || "",
      phone: u.phone || "",
      role: u.role || "sales",
      dealerTier: perms.dealerTier || "sub_dealer",
      password: "",
      active: typeof u.active === "boolean" ? u.active : true,
    });
    setShowPassword(focusPassword);
    setModalError("");
    setModalOpen(true);
  };

  const toggleDealerTier = async (u: R) => {
    const perms = typeof u.permissions === "string" ? JSON.parse(u.permissions) : (u.permissions || {});
    const currentTier = perms.dealerTier || "sub_dealer";
    const order = ["main_dealer", "authorized", "sub_dealer"];
    const nextTier = order[(order.indexOf(currentTier) + 1) % order.length];
    const r = await fetch("/api/users", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: u.id, dealerTier: nextTier }),
    });
    const d = await r.json();
    notice(r.ok ? `${u.name} tier switched to ${nextTier === "main_dealer" ? "Main Dealership" : nextTier === "authorized" ? "Authorised Dealer" : "Sub Dealer"}` : (d.error || "Failed to switch tier"));
    if (r.ok) reload();
  };

  const generatePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    let pass = "Tech@";
    for (let i = 0; i < 5; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setForm((prev: R) => ({ ...prev, password: pass }));
    setShowPassword(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError("");
    if (!form.name?.trim()) {
      setModalError("Employee full name is required");
      return;
    }
    if (!form.email?.trim() || !form.email.includes("@")) {
      setModalError("A valid work email is required");
      return;
    }
    if (isNew && (!form.password || form.password.length < 6)) {
      setModalError("Password must be at least 6 characters");
      return;
    }
    if (!isNew && form.password && form.password.length < 6) {
      setModalError("New password must be at least 6 characters");
      return;
    }

    setBusy(true);
    try {
      if (isNew) {
        const r = await fetch("/api/users", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: form.name.trim(),
            email: form.email.toLowerCase().trim(),
            phone: form.phone?.trim() || undefined,
            role: form.role,
            dealerTier: form.role === "dealer" ? form.dealerTier || "sub_dealer" : undefined,
            password: form.password,
            active: form.active,
          }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Failed to create employee");
        notice(`Employee ${form.name} created successfully`);
        setModalOpen(false);
        reload();
      } else {
        const payload: R = {
          id: editingUser?.id,
          name: form.name.trim(),
          email: form.email.toLowerCase().trim(),
          phone: form.phone?.trim() || "",
          role: form.role,
          dealerTier: form.role === "dealer" ? form.dealerTier || "sub_dealer" : undefined,
          active: form.active,
        };
        if (form.password) {
          payload.password = form.password;
        }
        const r = await fetch("/api/users", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Failed to update employee");
        notice(
          `Employee details updated for ${form.name}${form.password ? " (including new password)" : ""}`,
        );
        setModalOpen(false);
        reload();
      }
    } catch (err: any) {
      setModalError(err?.message || "An error occurred");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (u: R) => {
    const r = await fetch("/api/users", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: u.id, active: !u.active }),
    });
    const d = await r.json();
    notice(
      r.ok
        ? `Employee ${u.name} ${u.active ? "deactivated" : "activated"}`
        : d.error,
    );
    if (r.ok) reload();
  };

  const deleteEmployee = async (u: R) => {
    const isMe = u.email === currentEmail;
    const confirmMsg = isMe
      ? `Are you sure you want to permanently delete your own account "${u.name}" (${u.email})? You will be immediately signed out and lose access.`
      : `Are you sure you want to permanently delete employee profile "${u.name}" (${u.email})? This action cannot be undone.`;
    if (!confirm(confirmMsg)) return;

    const r = await fetch(`/api/users?id=${encodeURIComponent(u.id)}`, {
      method: "DELETE",
    });
    const d = await r.json();
    if (r.ok) {
      notice(`Employee profile ${u.name} deleted`);
      if (modalOpen) setModalOpen(false);
      if (d.selfDeleted || isMe) {
        window.location.href = "/";
      } else {
        reload();
      }
    } else {
      notice(d.error || "Failed to delete employee");
      if (modalOpen) setModalError(d.error || "Failed to delete employee");
    }
  };

  return (
    <div className="settingscard">
      <div className="settingsactions">
        <div>
          <b style={{ fontSize: "15px", color: "#0f172a" }}>
            {users.length} Staff & Dealer Accounts
          </b>
          <span style={{ fontSize: "12px", color: "#64748b" }}>
            {isAdmin
              ? "Manage staff and dealer profiles, assign roles, update contact info, and set login passwords."
              : "Company directory and team contact details."}
          </span>
        </div>
        {isAdmin && (
          <button className="primary" onClick={openAdd}>
            ＋ Add staff or dealer
          </button>
        )}
      </div>

      <div style={{ display: "flex", gap: "8px", margin: "14px 0" }}>
        {[
          ["all", `All Accounts (${users.length})`],
          ["employees", `Employees (${users.filter((x) => x.role !== "dealer").length})`],
          ["dealers", `Dealers (${users.filter((x) => x.role === "dealer").length})`],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key as any)}
            style={{
              padding: "6px 14px",
              borderRadius: "999px",
              fontSize: "12px",
              fontWeight: 600,
              border: filter === key ? "1px solid #0284c7" : "1px solid #e2e8f0",
              background: filter === key ? "#f0f9ff" : "#ffffff",
              color: filter === key ? "#0284c7" : "#475569",
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="settingstable">
        <div className="settingsrow head">
          <span>Employee / Contact</span>
          <span>Role</span>
          <span>Status</span>
          <span>Last Login</span>
          <span style={{ textAlign: "right" }}>Actions</span>
        </div>

        {users
          .filter((u) => {
            if (filter === "employees") return u.role !== "dealer";
            if (filter === "dealers") return u.role === "dealer";
            return true;
          })
          .map((u) => {
          const style = roleStyle[u.role] || {
            bg: "#f1f5f9",
            color: "#475569",
            border: "#cbd5e1",
          };
          const isMe = u.email === currentEmail;

          return (
            <div className="settingsrow" key={u.id} style={{ alignItems: "center" }}>
              <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "34px",
                    height: "34px",
                    borderRadius: "50%",
                    background: style.bg,
                    color: style.color,
                    border: `1.5px solid ${style.border}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: "12px",
                    flexShrink: 0,
                  }}
                >
                  {getInitials(u.name || "")}
                </div>
                <div>
                  <b style={{ color: "#0f172a", fontSize: "13px" }}>
                    {u.name} {isMe && <small style={{ color: "#0284c7" }}>(You)</small>}
                  </b>
                  <small style={{ color: "#64748b", display: "block" }}>{u.email}</small>
                  {u.phone && (
                    <small style={{ color: "#475569", display: "block", fontSize: "11px" }}>
                      📞 {u.phone}
                    </small>
                  )}
                </div>
              </span>

              <span>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "inline-block",
                      padding: "3px 10px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.5px",
                      background: style.bg,
                      color: style.color,
                      border: `1px solid ${style.border}`,
                    }}
                  >
                    {u.role}
                  </span>
                  {u.role === "dealer" && (() => {
                    const perms = typeof u.permissions === "string" ? JSON.parse(u.permissions) : (u.permissions || {});
                    const tier = perms.dealerTier || "sub_dealer";
                    const isMain = tier === "main_dealer";
                    const isAuth = tier === "authorized";
                    return (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          fontSize: "10.5px",
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: "4px",
                          background: isMain ? "#fed7aa" : isAuth ? "#fef3c7" : "#e0f2fe",
                          color: isMain ? "#7c2d12" : isAuth ? "#92400e" : "#0369a1",
                          border: `1px solid ${isMain ? "#fdba74" : isAuth ? "#fde68a" : "#bae6fd"}`,
                        }}
                      >
                        {isMain ? "👑 Main Dealership (45%)" : isAuth ? "★ Authorised (40% / 30%)" : "🏷️ Sub Dealer (20% / 25%)"}
                      </span>
                    );
                  })()}
                </div>
              </span>

              <span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: u.active ? "#16a34a" : "#94a3b8",
                  }}
                >
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      backgroundColor: u.active ? "#16a34a" : "#cbd5e1",
                    }}
                  />
                  {u.active ? "Active" : "Inactive"}
                </span>
              </span>

              <span style={{ fontSize: "12px", color: "#64748b" }}>
                {u.lastLogin
                  ? new Date(u.lastLogin).toLocaleString("en-IN", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })
                  : "Never logged in"}
              </span>

              <div
                style={{
                  display: "flex",
                  gap: "6px",
                  justifyContent: "flex-end",
                  flexWrap: "wrap",
                }}
              >
                {isAdmin ? (
                  <>
                    {u.role === "dealer" && (
                      <button
                        type="button"
                        onClick={() => toggleDealerTier(u)}
                        title="Cycle dealer tier: Main Dealership → Authorised Dealer → Sub Dealer"
                        style={{
                          padding: "6px 10px",
                          fontSize: "12px",
                          fontWeight: 600,
                          borderRadius: "6px",
                          border: "1px solid #f5d0fe",
                          background: "#fdf4ff",
                          color: "#86198f",
                          cursor: "pointer",
                        }}
                      >
                        ⚡ Switch Tier
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      title="Edit employee details and password"
                      style={{
                        padding: "6px 12px",
                        fontSize: "12px",
                        fontWeight: 600,
                        borderRadius: "6px",
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        color: "#0f172a",
                        cursor: "pointer",
                      }}
                    >
                      ✎ Edit Details & Password
                    </button>

                    <button
                      type="button"
                      disabled={isMe}
                      onClick={() => toggle(u)}
                      title={u.active ? "Deactivate employee" : "Activate employee"}
                      style={{
                        padding: "6px 10px",
                        fontSize: "12px",
                        borderRadius: "6px",
                        border: "1px solid #e2e8f0",
                        background: u.active ? "#fef2f2" : "#f0fdf4",
                        color: u.active ? "#dc2626" : "#16a34a",
                        cursor: isMe ? "not-allowed" : "pointer",
                      }}
                    >
                      {u.active ? "Deactivate" : "Activate"}
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteEmployee(u)}
                      title={isMe ? "Delete my account" : "Delete employee account"}
                      style={{
                        padding: "6px 10px",
                        fontSize: "12px",
                        fontWeight: 600,
                        borderRadius: "6px",
                        border: "1px solid #fecaca",
                        background: "#fff",
                        color: "#dc2626",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      🗑 Delete
                    </button>
                  </>
                ) : isMe ? (
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      title="Edit my details and password"
                      style={{
                        padding: "6px 12px",
                        fontSize: "12px",
                        fontWeight: 600,
                        borderRadius: "6px",
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        color: "#0f172a",
                        cursor: "pointer",
                      }}
                    >
                      ✎ Edit My Details
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteEmployee(u)}
                      title="Delete my account"
                      style={{
                        padding: "6px 10px",
                        fontSize: "12px",
                        fontWeight: 600,
                        borderRadius: "6px",
                        border: "1px solid #fecaca",
                        background: "#fff",
                        color: "#dc2626",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      🗑 Delete
                    </button>
                  </div>
                ) : (
                  <span style={{ fontSize: "12px", color: "#94a3b8" }}>Team member</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modern Edit Details & Password Modal */}
      {modalOpen && (
        <div className="modalback">
          <div className="modal" style={{ maxWidth: "560px", width: "100%" }}>
            <div className="modalhead">
              <div>
                <small style={{ color: "#0284c7", fontWeight: 700, letterSpacing: "1px" }}>
                  {isNew ? "NEW EMPLOYEE" : "MANAGE EMPLOYEE"}
                </small>
                <h2 style={{ fontSize: "18px", margin: "4px 0 0", color: "#0f172a" }}>
                  {isNew ? "Add Employee Account" : `Edit Details: ${editingUser?.name}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                style={{
                  border: 0,
                  background: "#f1f5f9",
                  borderRadius: "50%",
                  width: "32px",
                  height: "32px",
                  fontSize: "18px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="formgrid" style={{ padding: "20px 24px" }}>
                {modalError && (
                  <div
                    style={{
                      gridColumn: "1 / -1",
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      color: "#b91c1c",
                      padding: "10px 14px",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  >
                    {modalError}
                  </div>
                )}

                <label className="wide">
                  <span>Full Name *</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Harish Kumar"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </label>

                <label>
                  <span>Work Email *</span>
                  <input
                    type="email"
                    required
                    placeholder="name@techomie.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </label>

                <label>
                  <span>Phone / Mobile</span>
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </label>

                <label>
                  <span>Assigned Role *</span>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                  >
                    <option value="sales">Sales Executive</option>
                    <option value="crm">CRM / Customer Success</option>
                    <option value="technician">Field Technician / Engineer</option>
                    <option value="dealer">Dealer / Channel Partner</option>
                    <option value="admin">Administrator (Full Access)</option>
                  </select>
                </label>

                {form.role === "dealer" && (
                  <label className="wide" style={{ background: "#fdf4ff", padding: "12px 14px", borderRadius: "8px", border: "1px solid #f5d0fe" }}>
                    <span style={{ color: "#86198f", fontWeight: 700 }}>Dealer Type & Discount Tier *</span>
                    <select
                      value={form.dealerTier || "sub_dealer"}
                      onChange={(e) => setForm({ ...form, dealerTier: e.target.value })}
                      style={{ marginTop: "6px" }}
                    >
                      <option value="main_dealer">👑 Main Dealership (45% on all products)</option>
                      <option value="authorized">🌟 Authorised Dealer (40% Category A, 30% Category B)</option>
                      <option value="sub_dealer">🏷️ Sub Dealer (20% up to 2L, 25% over 2L)</option>
                    </select>
                    <small style={{ color: "#701a75", display: "block", marginTop: "4px" }}>
                      {form.dealerTier === "main_dealer"
                        ? "Main dealerships receive a flat 45% discount on every product."
                        : form.dealerTier === "authorized"
                        ? "Authorised dealers receive 40% discount on Category A items and 30% discount on Category B items."
                        : "Sub dealers receive 20% discount on orders up to ₹2,00,000 and 25% discount on orders exceeding ₹2,00,000."}
                    </small>
                  </label>
                )}

                <label style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                  <span>Account Status</span>
                  <label className="switch" style={{ marginTop: "6px", display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={!!form.active}
                      onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    />
                    <span style={{ fontSize: "12px", fontWeight: 600, color: form.active ? "#16a34a" : "#64748b" }}>
                      {form.active ? "Account is Active" : "Account is Inactive / Disabled"}
                    </span>
                  </label>
                </label>

                <div
                  className="wide"
                  style={{
                    borderTop: "1px solid #e2e8f0",
                    paddingTop: "16px",
                    marginTop: "4px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: "6px",
                    }}
                  >
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "#0f172a" }}>
                      {isNew ? "Login Password *" : "Update Login Password"}
                    </span>
                    <button
                      type="button"
                      onClick={generatePassword}
                      style={{
                        border: "1px solid #cbd5e1",
                        background: "#f8fafc",
                        borderRadius: "6px",
                        padding: "3px 8px",
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#0284c7",
                        cursor: "pointer",
                      }}
                    >
                      🎲 Generate Password
                    </button>
                  </div>

                  <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder={
                        isNew
                          ? "Enter password (min. 6 characters)"
                          : "Leave blank to keep existing password, or type new password"
                      }
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      style={{ width: "100%", paddingRight: "45px" }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      title={showPassword ? "Hide password" : "Show password"}
                      style={{
                        position: "absolute",
                        right: "8px",
                        background: "transparent",
                        border: 0,
                        cursor: "pointer",
                        fontSize: "13px",
                        color: "#64748b",
                        padding: "4px",
                      }}
                    >
                      {showPassword ? "🙈" : "👁️"}
                    </button>
                  </div>

                  <small style={{ color: "#64748b", fontSize: "11px", display: "block", marginTop: "5px" }}>
                    {isNew
                      ? "Min. 6 characters. The employee can use this password to sign in immediately."
                      : "Leave this field empty to keep their current password unchanged. Enter at least 6 characters to set a new password."}
                  </small>
                </div>
              </div>

              <div
                className="modalactions"
                style={{
                  display: "flex",
                  justifyContent: !isNew && editingUser ? "space-between" : "flex-end",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                {!isNew && editingUser && (
                  <button
                    type="button"
                    onClick={() => deleteEmployee(editingUser)}
                    disabled={busy}
                    style={{
                      border: "1px solid #fecaca",
                      background: "#fff1f2",
                      color: "#dc2626",
                      borderRadius: "8px",
                      padding: "9px 16px",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    🗑 Delete Profile
                  </button>
                )}
                <div style={{ display: "flex", gap: "10px" }}>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    disabled={busy}
                    style={{
                      border: "1px solid #cbd5e1",
                      background: "#ffffff",
                      borderRadius: "8px",
                      padding: "9px 18px",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="primary"
                    style={{
                      background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
                      color: "#ffffff",
                      border: 0,
                      borderRadius: "8px",
                      padding: "9px 22px",
                      fontSize: "13px",
                      fontWeight: 700,
                      cursor: busy ? "wait" : "pointer",
                    }}
                  >
                    {busy ? "Saving…" : isNew ? "Create Employee" : "Save Changes"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
function Security({
  value,
  audit,
  system,
  notice,
}: {
  value: R;
  audit: R[];
  system: R;
  notice: (s: string) => void;
}) {
  const backup = async () => {
    const r = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "backup" }),
    });
    if (!r.ok) {
      notice("Backup failed");
      return;
    }
    const b = await r.blob(),
      a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `Techomie-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    notice("Encrypted workspace export prepared");
  };
  return (
    <div className="settingsstack">
      <div className="healthgrid">
        {[
          ["Database", system.database],
          ["File storage", system.storage],
          ["Last backup", value.lastBackup],
          ["Restore test", value.lastRestoreTest],
        ].map((x) => (
          <article key={x[0]}>
            <small>{x[0]}</small>
            <b>{x[1] || "—"}</b>
          </article>
        ))}
      </div>
      <div className="settingscard settingsactions">
        <div>
          <b>Data backup</b>
          <span>
            Exports customers, leads, quotes, invoices, projects, payments,
            expenses and Items.
          </span>
        </div>
        <button className="primary" onClick={backup}>
          Create export
        </button>
      </div>
      <div className="settingscard">
        <h3>Permanent audit log</h3>
        <div className="auditlist">
          {audit.map((a) => (
            <div key={a.id}>
              <b>{a.action.replaceAll("_", " ")}</b>
              <span>
                {a.user_name || "System"} · {a.entity_type} {a.entity_id}
              </span>
              <time>{new Date(a.created_at).toLocaleString("en-IN")}</time>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
function Production({ value }: { value: R }) {
  return (
    <div className="healthgrid productiongrid">
      {Object.entries(value).map(([k, v]) => (
        <article key={k}>
          <small>{title(k)}</small>
          <b>{String(v)}</b>
        </article>
      ))}
    </div>
  );
}
