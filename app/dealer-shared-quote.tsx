"use client";

/* eslint-disable @next/next/no-img-element -- product images come from uploads */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { additionalDiscountAmount, additionalDiscountLabel } from "../lib/quote-discount";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- quotation snapshots are untyped JSON
type R = Record<string, any>;
const money = (n: number) => {
  const v = Math.round((Number(n) || 0) * 100) / 100, cents = v % 1 ? 2 : 0;
  return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
};
const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");

function totalsOf(snap: R) {
  const lines: R[] = [
    ...(snap.floors || []).flatMap((f: R) => (f.rooms || []).flatMap((r: R) => r.items || [])),
    ...(snap.projectItems || []),
  ].filter((x) => !(x.optional && x.excluded));
  let taxable = 0, gst = 0;
  for (const x of lines) {
    const qty = Number(x.qty) || 1, rate = Number(x.price || 0);
    const line = (rate - (rate * Number(x.discount || 0)) / 100) * qty;
    taxable += line;
    gst += (line * (x.taxMode === "Non-GST" ? 0 : Number(x.gst ?? 18))) / 100;
  }
  const extra = additionalDiscountAmount(snap, taxable), keep = taxable > 0 ? 1 - extra / taxable : 1;
  return { before: taxable, extra, taxable: taxable - extra, gst: gst * keep, grand: (taxable - extra) + gst * keep, count: lines.length };
}

/** Page a dealer opens from a Techomie quotation link, to copy it into their own account. */
export default function DealerSharedQuote({ token }: { token: string }) {
  const [state, setState] = useState<"loading" | "ready" | "signin" | "error">("loading");
  const [error, setError] = useState("");
  const [data, setData] = useState<R | null>(null);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [form, setForm] = useState({ name: "", phone: "", siteName: "" });
  const [customerId, setCustomerId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    fetch(`/api/quotations/share?t=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (off) return;
        if (r.status === 401) return setState("signin");
        if (!r.ok) {
          setError(d.error || "This quotation link is not available.");
          return setState("error");
        }
        setData(d);
        setForm({ name: d.quotation.customerName || "", phone: d.quotation.customerPhone || "", siteName: d.quotation.siteName || "" });
        setState("ready");
      })
      .catch(() => {
        if (!off) {
          setError("Could not reach the server. Check your connection and try again.");
          setState("error");
        }
      });
    return () => {
      off = true;
    };
  }, [token]);

  const q = data?.quotation;
  const snap: R = useMemo(() => q?.snapshot || {}, [q]);
  const totals = useMemo(() => totalsOf(snap), [snap]);
  const isDealer = data?.viewer?.role === "dealer";
  const sites = (data?.sites || []).filter((s: R) => String(s.customer_id) === customerId);

  const copy = async () => {
    setError("");
    if (mode === "existing" && (!customerId || !siteId)) return setError("Choose your customer and their project.");
    if (mode === "new" && !form.name.trim()) return setError("Enter the customer's name.");
    setBusy(true);
    try {
      const r = await fetch("/api/quotations/share", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          mode === "existing"
            ? { action: "copy", t: token, customerId, siteId }
            : { action: "copy", t: token, newCustomer: form },
        ),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Unable to copy the quotation");
      window.location.href = `/quotations/${d.id}/edit`;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to copy the quotation");
      setBusy(false);
    }
  };

  if (state === "loading") return <div className="dsq-center"><p>Opening the quotation…</p></div>;
  if (state === "signin")
    return (
      <div className="dsq-center">
        <div className="dsq-card dsq-message">
          <img src="/techomie-logo.jpg" alt="" />
          <h1>Sign in to open this quotation</h1>
          <p>Techomie shared a quotation with you. Sign in with your dealer account to view it and copy it into your account.</p>
          <a className="dsq-primary" href={`/?portal=dealer&next=${encodeURIComponent(`/quotations/shared/${token}`)}`}>Sign in as dealer</a>
        </div>
      </div>
    );
  if (state === "error" || !q)
    return (
      <div className="dsq-center">
        <div className="dsq-card dsq-message">
          <h1>Link not available</h1>
          <p>{error}</p>
          <Link className="dsq-secondary" href="/">Go to dashboard</Link>
        </div>
      </div>
    );

  return (
    <div className="dsq-page">
      <header className="dsq-top">
        <Link href="/" className="dsq-back">← Dashboard</Link>
        <div>
          <small>SHARED BY {String(q.issuedBy).toUpperCase()} · {q.number}</small>
          <h1>{q.title}</h1>
          <p>
            {q.customerName}
            {q.siteName ? ` · ${q.siteName}` : ""}
            {q.city ? ` · ${q.city}` : ""} · Valid until {fmtDate(q.validUntil)}
          </p>
        </div>
        <div className="dsq-grand">
          <small>Customer total (incl. GST)</small>
          <b>{money(totals.grand)}</b>
          <span>{totals.count} items</span>
        </div>
      </header>

      <div className="dsq-body">
        <main className="dsq-card dsq-items">
          <h2>Items in this quotation</h2>
          {(snap.floors || []).map((f: R, fi: number) => (
            <section key={fi}>
              {(f.rooms || []).filter((r: R) => (r.items || []).length).map((r: R, ri: number) => (
                <div key={ri} className="dsq-room">
                  <h3>{[f.name, r.name].filter(Boolean).join(" · ")}</h3>
                  <table>
                    <thead>
                      <tr><th>Item</th><th>Qty</th><th>Price</th><th>Disc</th><th>Amount</th></tr>
                    </thead>
                    <tbody>
                      {(r.items || []).map((x: R, xi: number) => {
                        const qty = Number(x.qty) || 1, price = Number(x.price || 0), disc = Number(x.discount || 0);
                        return (
                          <tr key={xi} className={x.optional ? "dsq-optional" : ""}>
                            <td>
                              <b>{x.name}</b>
                              {(x.variantSummary || x.description) && <small>{x.variantSummary || x.description}</small>}
                              {x.optional && <em>Optional</em>}
                            </td>
                            <td>{qty}</td>
                            <td>{money(price)}</td>
                            <td>{disc ? `${disc}%` : "—"}</td>
                            <td>{money((price - (price * disc) / 100) * qty)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          ))}
          {(snap.projectItems || []).length > 0 && (
            <div className="dsq-room">
              <h3>Project items</h3>
              <table>
                <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Disc</th><th>Amount</th></tr></thead>
                <tbody>
                  {snap.projectItems.map((x: R, xi: number) => {
                    const qty = Number(x.qty) || 1, price = Number(x.price || 0), disc = Number(x.discount || 0);
                    return (
                      <tr key={xi}>
                        <td><b>{x.name}</b>{x.description && <small>{x.description}</small>}</td>
                        <td>{qty}</td><td>{money(price)}</td><td>{disc ? `${disc}%` : "—"}</td>
                        <td>{money((price - (price * disc) / 100) * qty)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <dl className="dsq-totals">
            <div><dt>Subtotal (after line discounts)</dt><dd>{money(totals.before)}</dd></div>
            {totals.extra > 0 && <div><dt>{additionalDiscountLabel(snap)}</dt><dd>− {money(totals.extra)}</dd></div>}
            <div><dt>GST</dt><dd>{money(totals.gst)}</dd></div>
            <div className="dsq-total"><dt>Grand total</dt><dd>{money(totals.grand)}</dd></div>
          </dl>
        </main>

        <aside className="dsq-card dsq-copy">
          <h2>Make it your quotation</h2>
          <ul>
            <li>A new draft in <b>your</b> account with its own number.</li>
            <li>Your company name, logo, contact and bank details on the PDF.</li>
            <li>Your buying price and margin are worked out from your dealer discounts.</li>
            <li>Change items, quantities and the discounts you give your customer, then send it.</li>
          </ul>

          {!isDealer ? (
            <p className="dsq-note">This is how dealers see this link. Only a dealer account can copy it.</p>
          ) : (
            <>
              <div className="dsq-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={mode === "new"} className={mode === "new" ? "on" : ""} onClick={() => setMode("new")}>
                  Add as new customer
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "existing"}
                  className={mode === "existing" ? "on" : ""}
                  onClick={() => setMode("existing")}
                  disabled={!(data?.customers || []).length}
                  title={(data?.customers || []).length ? "" : "You have no customers yet"}
                >
                  My existing customer
                </button>
              </div>
              {mode === "new" ? (
                <div className="dsq-fields">
                  <label><span>Customer name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                  <label><span>Phone</span><input value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
                  <label><span>Project / site</span><input value={form.siteName} onChange={(e) => setForm({ ...form, siteName: e.target.value })} /></label>
                  <small>If you already have a customer with this phone number, the copy goes to them.</small>
                </div>
              ) : (
                <div className="dsq-fields">
                  <label>
                    <span>Customer</span>
                    <select value={customerId} onChange={(e) => { setCustomerId(e.target.value); setSiteId(""); }}>
                      <option value="">Choose customer…</option>
                      {(data?.customers || []).map((c: R) => (
                        <option key={c.id} value={String(c.id)}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Project / site</span>
                    <select value={siteId} onChange={(e) => setSiteId(e.target.value)} disabled={!customerId}>
                      <option value="">{customerId && !sites.length ? "This customer has no project yet" : "Choose project…"}</option>
                      {sites.map((s: R) => (
                        <option key={s.id} value={String(s.id)}>{s.name}{s.city ? ` · ${s.city}` : ""}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {error && <p className="dsq-error">{error}</p>}
              <button type="button" className="dsq-primary" disabled={busy} onClick={copy}>
                {busy ? "Copying…" : "⧉ Copy to my account"}
              </button>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
