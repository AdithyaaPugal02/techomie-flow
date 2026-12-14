"use client";
import { useEffect, useRef, useState } from "react";

type R = Record<string, any>;

const inr = (v: any) =>
  `₹ ${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v: any) => {
  const s = String(v || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split("-").reverse().join("/") : s;
};
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Preset = "this-month" | "last-month" | "this-fy" | "last-fy" | "all" | "custom";
const presetLabels: [Preset, string][] = [
  ["this-month", "This month"],
  ["last-month", "Last month"],
  ["this-fy", "This financial year"],
  ["last-fy", "Last financial year"],
  ["all", "All time"],
  ["custom", "Custom dates"],
];
function rangeOf(p: Preset): { from: string; to: string } {
  const now = new Date(),
    y = now.getFullYear(),
    m = now.getMonth(),
    fy = m < 3 ? y - 1 : y;
  if (p === "this-month") return { from: iso(new Date(y, m, 1)), to: iso(now) };
  if (p === "last-month") return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (p === "last-fy") return { from: `${fy - 1}-04-01`, to: `${fy}-03-31` };
  if (p === "all") return { from: "all", to: iso(now) };
  return { from: `${fy}-04-01`, to: iso(now) };
}

export default function CustomerStatement({ customerId, canRecord, onRecordPayment }: { customerId: any; canRecord: boolean; onRecordPayment: () => void }) {
  const [preset, setPreset] = useState<Preset>("this-fy"),
    [custom, setCustom] = useState(() => rangeOf("this-fy")),
    [data, setData] = useState<R | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState<"" | "pdf" | "share">("");
  const paperRef = useRef<HTMLDivElement>(null),
    scrollRef = useRef<HTMLDivElement>(null),
    [zoom, setZoom] = useState(1);
  // On a phone the A4 paper is shrunk to fit the screen instead of scrolling sideways.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const cs = getComputedStyle(box);
      const inner = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setZoom(Math.min(1, Math.max(0.3, inner / 700)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [data]);
  const range = preset === "custom" ? custom : rangeOf(preset);

  useEffect(() => {
    let live = true;
    if (range.from !== "all" && (!range.from || !range.to || range.from > range.to)) {
      setError("Choose a start date on or before the end date");
      return;
    }
    setLoading(true);
    setError("");
    fetch(`/api/customers/statement?${new URLSearchParams({ id: String(customerId), from: range.from, to: range.to })}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) setError(d.error || `Unable to load the statement (${r.status})`);
        else setData(d);
      })
      .catch((e) => live && setError(e?.message || "Unable to reach the server"))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [customerId, range.from, range.to]);

  const fileName = () => {
    const name = String(data?.customer?.display_name || data?.customer?.name || "Customer").replace(/[^\w-]+/g, "-").replace(/-+/g, "-");
    return `Statement-${name}-${data?.statement?.from || ""}-to-${data?.statement?.to || ""}.pdf`;
  };
  const makePdf = async () => {
    const el = paperRef.current;
    if (!el) return null;
    el.classList.add("pdfexporting");
    el.style.zoom = "1";
    try {
      const html2pdf = (await import("html2pdf.js")).default;
      return await html2pdf()
        .set({
          margin: [8, 8, 8, 8],
          filename: fileName(),
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", logging: false, scrollX: 0, scrollY: 0, windowWidth: 900 },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait", compress: true },
          pagebreak: { mode: ["css", "legacy"], avoid: ["tr", ".stmt-summary", ".stmt-bank", ".stmt-head"] },
        })
        .from(el)
        .outputPdf("blob");
    } finally {
      el.classList.remove("pdfexporting");
      el.style.zoom = String(zoom);
    }
  };
  const download = async () => {
    setBusy("pdf");
    try {
      const blob = await makePdf();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName();
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e: any) {
      setError(e?.message || "Unable to create the PDF");
    } finally {
      setBusy("");
    }
  };
  const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";
  const share = async () => {
    setBusy("share");
    try {
      const blob = await makePdf();
      if (!blob) return;
      const file = new File([blob], fileName(), { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Statement of Accounts" });
      } else {
        await download();
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") setError(e?.message || "Unable to share the PDF");
    } finally {
      setBusy("");
    }
  };

  const s = data?.statement,
    co = data?.company || {},
    cu = data?.customer || {},
    bank = data?.bank,
    outstanding: R[] = data?.outstanding || [];
  const closing = Number(s?.closingBalance || 0);
  // Wordmark beside the logo, e.g. "TECHOMIE" over "SMART DEVICES".
  const fullName = String(co.displayName || co.legalName || "");
  const brand = String(co.brandName || fullName.split(/\s+/)[0] || "");
  const brandTail = fullName.toLowerCase().startsWith(brand.toLowerCase()) ? fullName.slice(brand.length).trim() : "";
  const coAddress = [co.address, [co.city, co.state, co.pincode].filter(Boolean).join(" "), co.country].filter(Boolean);
  const cuAddress = [cu.billing_address, [cu.city, cu.state, cu.pincode].filter(Boolean).join(" ")].filter(Boolean);

  return (
    <div className="stmt-wrap">
      <div className="stmt-bar">
        <div className="stmt-range">
          <select value={preset} onChange={(e) => setPreset(e.target.value as Preset)} aria-label="Statement period">
            {presetLabels.map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
          {preset === "custom" && (
            <>
              <input type="date" aria-label="From" value={custom.from === "all" ? "" : custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              <span>to</span>
              <input type="date" aria-label="To" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </>
          )}
        </div>
        <div className="stmt-actions">
          {canRecord && (
            <button type="button" onClick={onRecordPayment}>＋ Record payment</button>
          )}
          {canShareFiles && (
            <button type="button" className="stmt-share" disabled={!s || !!busy} onClick={share}>
              {busy === "share" ? "Preparing…" : "Share PDF"}
            </button>
          )}
          <button type="button" className="primary" disabled={!s || !!busy} onClick={download}>
            {busy === "pdf" ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>
      </div>
      {error && <div className="stmt-error" role="alert">{error}</div>}
      {loading && !s && <div className="stmt-loading">Building statement…</div>}
      {s && (
        <div className={`stmt-scroll ${loading ? "stmt-dim" : ""}`} ref={scrollRef}>
          <div className="stmt-paper" ref={paperRef} style={zoom < 1 ? { zoom, minWidth: 700 } : undefined}>
            <header className="stmt-head">
              <div className="stmt-brand">
                {co.logo && (
                  <div className="stmt-logo">
                    <img src={co.logo} alt="" crossOrigin="anonymous" />
                  </div>
                )}
                <div className="stmt-word">
                  <b>{brand}</b>
                  {brandTail && <span>{brandTail}</span>}
                </div>
              </div>
              <address>
                <b>{co.legalName || co.displayName}</b>
                {coAddress.map((l) => <span key={l}>{l}</span>)}
                {co.gstin && <span>GSTIN {co.gstin}</span>}
                {co.phone && <span>{co.phone}</span>}
                {co.email && <span>{co.email}</span>}
                {co.website && <span>{String(co.website).replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>}
              </address>
            </header>
            <div className="stmt-rule" />
            <section className="stmt-meta">
              <div className="stmt-to">
                <small>Statement for</small>
                <b>{cu.display_name || cu.name}</b>
                {cuAddress.map((l) => <span key={l}>{l}</span>)}
                {cu.gstin && <span>GSTIN {cu.gstin}</span>}
                {cu.phone && cu.phone !== "0000000000" && <span>{cu.phone}</span>}
                {cu.customer_code && <span className="stmt-code">{cu.customer_code}</span>}
              </div>
              <div className="stmt-titleblock">
                <h2>Statement of Accounts</h2>
                <p>{dmy(s.from)} To {dmy(s.to)}</p>
                <div className="stmt-summary">
                  <h3>Account Summary</h3>
                  <dl>
                    <div><dt>Opening Balance</dt><dd>{inr(s.openingBalance)}</dd></div>
                    <div><dt>Invoiced Amount</dt><dd>{inr(s.invoiced)}</dd></div>
                    <div><dt>Amount Received</dt><dd>{inr(s.received)}</dd></div>
                    {Number(s.credits) > 0 && <div><dt>Credit Notes</dt><dd>{inr(s.credits)}</dd></div>}
                    <div className="total">
                      <dt>{closing < 0 ? "Advance in Credit" : "Balance Due"}</dt>
                      <dd>{inr(Math.abs(closing))}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </section>

            <table className="stmt-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Transactions</th>
                  <th>Details</th>
                  <th className="num">Amount</th>
                  <th className="num">Payments</th>
                  <th className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {s.lines.map((l: R) => (
                  <tr key={l.id} className={`k-${l.kind}`}>
                    <td>{dmy(l.date)}</td>
                    <td>{l.kind === "opening" ? <i>*** Opening Balance ***</i> : l.transaction}</td>
                    <td>{l.details}</td>
                    <td className="num">{l.kind === "payment" || l.kind === "credit_note" ? "" : Number(l.amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="num">{l.payment ? Number(l.payment).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ""}</td>
                    <td className="num">{Number(l.balance).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  </tr>
                ))}
                {s.lines.length === 1 && (
                  <tr className="stmt-empty">
                    <td colSpan={6}>No invoices or payments in this period.</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4} />
                  <th>{closing < 0 ? "Advance in Credit" : "Balance Due"}</th>
                  <th className="num">{inr(Math.abs(closing))}</th>
                </tr>
              </tfoot>
            </table>

            {outstanding.length > 0 && (
              <section className="stmt-outstanding">
                <h3>Outstanding invoices as of {dmy(String(data?.generatedAt || "").slice(0, 10))}</h3>
                <table>
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Date</th>
                      <th>Due date</th>
                      <th className="num">Amount</th>
                      <th className="num">Paid</th>
                      <th className="num">Balance</th>
                      <th className="num">Overdue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outstanding.map((x) => (
                      <tr key={x.id}>
                        <td>{x.number}</td>
                        <td>{dmy(x.invoice_date)}</td>
                        <td>{dmy(x.due_date) || "—"}</td>
                        <td className="num">{inr(x.total)}</td>
                        <td className="num">{inr(x.paid)}</td>
                        <td className="num"><b>{inr(x.balance)}</b></td>
                        <td className={`num ${x.days_overdue > 0 ? "late" : ""}`}>{x.days_overdue > 0 ? `${x.days_overdue} days` : "Not due"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {bank && closing > 0 && (
              <section className="stmt-bank">
                <h3>Payment details</h3>
                <dl>
                  {bank.accountName && <div><dt>Account name</dt><dd>{bank.accountName}</dd></div>}
                  {bank.bankName && <div><dt>Bank</dt><dd>{bank.bankName}{bank.branch ? `, ${bank.branch}` : ""}</dd></div>}
                  {bank.accountNumber && <div><dt>Account no.</dt><dd>{bank.accountNumber}</dd></div>}
                  {bank.ifsc && <div><dt>IFSC</dt><dd>{bank.ifsc}</dd></div>}
                  {bank.upi && <div><dt>UPI</dt><dd>{bank.upi}</dd></div>}
                </dl>
              </section>
            )}
            <footer className="stmt-foot">
              This is a computer-generated statement and does not need a signature. Please let us know within 7 days if anything does not match your records.
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
