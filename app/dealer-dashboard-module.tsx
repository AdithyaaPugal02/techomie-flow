"use client";

import React, { useState, useEffect, useMemo } from "react";

type R = Record<string, any>;

const money = (v: any) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));

export default function DealerDashboardModule({
  role,
  currentUser,
  viewMode = "dashboard",
  onNavigate,
}: {
  role: string;
  currentUser?: any;
  viewMode?: "dashboard" | "reports";
  onNavigate?: (module: string, filter?: Record<string, string>) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [quotations, setQuotations] = useState<R[]>([]);
  const [invoices, setInvoices] = useState<R[]>([]);
  const [customers, setCustomers] = useState<R[]>([]);
  const [settings, setSettings] = useState<R | null>(null);

  const userPerms = typeof currentUser?.permissions === "string"
    ? (() => { try { return JSON.parse(currentUser.permissions); } catch { return {}; } })()
    : currentUser?.permissions || {};
  const dealerTier = settings?.dealer?.dealerTier || currentUser?.dealerTier || userPerms?.dealerTier || "sub_dealer";
  const isMainDealer = dealerTier === "main_dealer";
  // Main dealerships share the premium (authorised) styling.
  const isAuthorized = isMainDealer || dealerTier === "authorized";

  const loadDealerData = async () => {
    setLoading(true);
    try {
      const [qRes, iRes, cRes, sRes] = await Promise.all([
        fetch("/api/quotations?limit=100"),
        fetch("/api/invoices?limit=100"),
        fetch("/api/customers?limit=100"),
        fetch("/api/settings"),
      ]);

      if (qRes.ok) {
        const qData = await qRes.json();
        setQuotations(qData.quotations || []);
      }
      if (iRes.ok) {
        const iData = await iRes.json();
        setInvoices(iData.invoices || []);
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        setCustomers(cData.customers || []);
      }
      if (sRes.ok) {
        const sData = await sRes.json();
        setSettings(sData);
      }
    } catch (e) {
      console.error("Failed to load dealer data", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDealerData();
  }, []);

  // Compute dealer analytics
  const analytics = useMemo(() => {
    const totalQuotes = quotations.length;
    const totalQuotedValue = quotations.reduce(
      (acc, q) => acc + (Number(q.total_amount) || 0),
      0
    );
    const approvedQuotes = quotations.filter((q) => q.status === "approved").length;
    const conversionRate =
      totalQuotes > 0 ? Math.round((approvedQuotes / totalQuotes) * 100) : 0;

    const totalInvoices = invoices.length;
    const totalInvoicedValue = invoices.reduce(
      (acc, inv) => acc + (Number(inv.total_amount) || 0),
      0
    );
    const totalPaid = invoices.reduce(
      (acc, inv) => acc + (Number(inv.paid_amount) || 0),
      0
    );
    const totalBalance = invoices.reduce(
      (acc, inv) => acc + (Number(inv.balance_due) || 0),
      0
    );

    // This month metrics
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const monthlyInvoices = invoices.filter((inv) => {
      const d = new Date(inv.created_at || inv.invoice_date);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });
    const monthlySales = monthlyInvoices.reduce(
      (acc, inv) => acc + (Number(inv.total_amount) || 0),
      0
    );

    return {
      totalQuotes,
      totalQuotedValue,
      approvedQuotes,
      conversionRate,
      totalInvoices,
      totalInvoicedValue,
      totalPaid,
      totalBalance,
      monthlySales,
      customersCount: customers.length,
    };
  }, [quotations, invoices, customers]);

  const dealership = settings?.dealership || {};
  const companyName = dealership.companyName || currentUser?.name || "Dealership";
  const logoUrl = dealership.logoUrl || "";

  return (
    <div style={{ padding: "24px", maxWidth: "1400px", margin: "0 auto" }}>
      {/* Dealership Welcome Banner */}
      <div
        style={{
          background: isAuthorized
            ? "linear-gradient(135deg, #1e1b4b 0%, #311042 50%, #581c87 100%)"
            : "linear-gradient(135deg, #0f172a 0%, #0369a1 50%, #0284c7 100%)",
          borderRadius: "16px",
          padding: "28px 32px",
          color: "#fff",
          marginBottom: "24px",
          boxShadow: "0 10px 25px -5px rgba(0,0,0,0.15)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              style={{
                width: "72px",
                height: "72px",
                borderRadius: "14px",
                objectFit: "contain",
                background: "#fff",
                padding: "4px",
                boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
              }}
            />
          ) : (
            <div
              style={{
                width: "72px",
                height: "72px",
                borderRadius: "14px",
                background: "rgba(255,255,255,0.15)",
                backdropFilter: "blur(8px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "28px",
                fontWeight: 800,
                border: "1px solid rgba(255,255,255,0.2)",
              }}
            >
              {companyName.charAt(0)}
            </div>
          )}

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "26px", fontWeight: 800 }}>
                {companyName}
              </h1>
              <span
                style={{
                  background: isAuthorized ? "#fae8ff" : "#e0f2fe",
                  color: isAuthorized ? "#701a75" : "#0284c7",
                  padding: "4px 12px",
                  borderRadius: "999px",
                  fontSize: "12px",
                  fontWeight: 800,
                  letterSpacing: "0.5px",
                }}
              >
                {isMainDealer ? "👑 MAIN DEALERSHIP" : isAuthorized ? "★ AUTHORISED DEALER" : "🏷️ SUB DEALER"}
              </span>
            </div>

            <p style={{ margin: "6px 0 0", color: isAuthorized ? "#f5d0fe" : "#bae6fd", fontSize: "14px" }}>
              {isMainDealer
                ? `Official NOVIQ Main Dealership · ${settings?.dealer?.discountRules?.rate ?? 45}% Discount on Every NOVIQ Product`
                : isAuthorized
                ? "Official NOVIQ Authorised Partner · Up to 40% Tiered Discount on Eligible NOVIQ Categories"
                : "Official NOVIQ Sub-Dealer Partner · 20% Standard Tier (≤ ₹2L) · 25% Volume Tier (> ₹2L)"}
            </p>
          </div>
        </div>

        {/* Quick Launch Buttons */}
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            onClick={() => onNavigate?.("Quotations", { action: "create" })}
            style={{
              background: "#fff",
              color: isAuthorized ? "#701a75" : "#0284c7",
              border: "none",
              borderRadius: "10px",
              padding: "12px 20px",
              fontWeight: 800,
              fontSize: "14px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
            }}
          >
            <span>✦</span> Create Quotation
          </button>

          <button
            onClick={() => onNavigate?.("Invoices", { action: "create" })}
            style={{
              background: "rgba(255,255,255,0.15)",
              color: "#fff",
              border: "1px solid rgba(255,255,255,0.3)",
              borderRadius: "10px",
              padding: "12px 18px",
              fontWeight: 700,
              fontSize: "14px",
              cursor: "pointer",
              backdropFilter: "blur(8px)",
            }}
          >
            <span>🧾</span> Create Invoice
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Total Invoiced Turnover
          </small>
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#16a34a", marginTop: "6px" }}>
            {money(analytics.totalInvoicedValue)}
          </div>
          <div style={{ color: "#64748b", fontSize: "12px", marginTop: "4px" }}>
            {analytics.totalInvoices} sequential dealer invoices
          </div>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Quotations Pipeline
          </small>
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#0284c7", marginTop: "6px" }}>
            {money(analytics.totalQuotedValue)}
          </div>
          <div style={{ color: "#64748b", fontSize: "12px", marginTop: "4px" }}>
            {analytics.totalQuotes} total proposals generated
          </div>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Payment Collected
          </small>
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#059669", marginTop: "6px" }}>
            {money(analytics.totalPaid)}
          </div>
          <div style={{ color: analytics.totalBalance > 0 ? "#dc2626" : "#64748b", fontSize: "12px", marginTop: "4px", fontWeight: 600 }}>
            {analytics.totalBalance > 0 ? `Balance Due: ${money(analytics.totalBalance)}` : "All invoices settled"}
          </div>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Quote Conversion
          </small>
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#7c3aed", marginTop: "6px" }}>
            {analytics.conversionRate}%
          </div>
          <div style={{ color: "#64748b", fontSize: "12px", marginTop: "4px" }}>
            {analytics.approvedQuotes} of {analytics.totalQuotes} quotes converted
          </div>
        </div>
      </div>

      {/* Quick Access Tiles */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "14px",
          marginBottom: "28px",
        }}
      >
        <div
          onClick={() => onNavigate?.("Items")}
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "16px",
            cursor: "pointer",
            transition: "transform 0.15s, box-shadow 0.15s",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>◫</div>
          <b style={{ color: "#0f172a", fontSize: "14px", display: "block" }}>NOVIQ Product Catalogue</b>
          <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
            Browse smart switches, panels & fans with dealer net prices
          </small>
        </div>

        <div
          onClick={() => onNavigate?.("Quotations")}
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "16px",
            cursor: "pointer",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>📑</div>
          <b style={{ color: "#0f172a", fontSize: "14px", display: "block" }}>My Quotations</b>
          <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
            Manage proposals, download branded PDFs & convert
          </small>
        </div>

        <div
          onClick={() => onNavigate?.("Invoices")}
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "16px",
            cursor: "pointer",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>🧾</div>
          <b style={{ color: "#0f172a", fontSize: "14px", display: "block" }}>My Invoices</b>
          <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
            Sequential DLR invoices, tax compliance & payment history
          </small>
        </div>

        <div
          onClick={() => onNavigate?.("Customers")}
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "16px",
            cursor: "pointer",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>♙</div>
          <b style={{ color: "#0f172a", fontSize: "14px", display: "block" }}>Clients & Sites</b>
          <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
            Maintain customer records, sites & quotation history
          </small>
        </div>

        <div
          onClick={() => onNavigate?.("Settings")}
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "16px",
            cursor: "pointer",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>🏢</div>
          <b style={{ color: "#0f172a", fontSize: "14px", display: "block" }}>Dealership Branding</b>
          <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
            Update company logo, GSTIN, address & bank details
          </small>
        </div>
      </div>

      {/* Main Content Area: Split between Recent Quotes and Recent Invoices */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
        {/* Recent Quotations */}
        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
            <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
              Recent Quotations
            </h3>
            <button
              onClick={() => onNavigate?.("Quotations")}
              style={{
                background: "none",
                border: "none",
                color: "#0284c7",
                fontWeight: 600,
                fontSize: "12px",
                cursor: "pointer",
              }}
            >
              View all →
            </button>
          </div>

          {quotations.length === 0 ? (
            <div style={{ padding: "30px", textAlign: "center", color: "#94a3b8", fontSize: "13px" }}>
              No quotations created yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {quotations.slice(0, 5).map((q) => (
                <div
                  key={q.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid #f1f5f9",
                    background: "#f8fafc",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <b style={{ color: "#0284c7", fontSize: "13px" }}>{q.number || q.id.slice(0, 8)}</b>
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: "999px",
                          background: q.status === "approved" ? "#dcfce7" : "#f1f5f9",
                          color: q.status === "approved" ? "#15803d" : "#475569",
                          textTransform: "uppercase",
                        }}
                      >
                        {q.status || "draft"}
                      </span>
                    </div>
                    <small style={{ color: "#64748b", display: "block", marginTop: "2px" }}>
                      {q.customer_name || "Client"} · {q.site_name || "Main Site"}
                    </small>
                  </div>

                  <div style={{ textAlign: "right" }}>
                    <b style={{ color: "#0f172a", fontSize: "14px" }}>{money(q.total_amount)}</b>
                    <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
                      <a
                        href={`/api/quotations?id=${encodeURIComponent(q.id)}&format=pdf`}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          fontSize: "11px",
                          color: "#0284c7",
                          textDecoration: "none",
                          fontWeight: 600,
                        }}
                      >
                        📄 PDF
                      </a>
                      <span style={{ color: "#cbd5e1" }}>·</span>
                      <a
                        href={`/?module=Quotations&id=${encodeURIComponent(q.id)}`}
                        style={{
                          fontSize: "11px",
                          color: "#0284c7",
                          textDecoration: "none",
                          fontWeight: 600,
                        }}
                      >
                        Edit
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Invoices */}
        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
            <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
              Recent Invoices
            </h3>
            <button
              onClick={() => onNavigate?.("Invoices")}
              style={{
                background: "none",
                border: "none",
                color: "#0284c7",
                fontWeight: 600,
                fontSize: "12px",
                cursor: "pointer",
              }}
            >
              View all →
            </button>
          </div>

          {invoices.length === 0 ? (
            <div style={{ padding: "30px", textAlign: "center", color: "#94a3b8", fontSize: "13px" }}>
              No invoices created yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {invoices.slice(0, 5).map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid #f1f5f9",
                    background: "#f8fafc",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <b style={{ color: "#0284c7", fontSize: "13px" }}>{inv.invoice_number || inv.id.slice(0, 8)}</b>
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: "999px",
                          background: inv.status === "paid" ? "#dcfce7" : "#fef9c3",
                          color: inv.status === "paid" ? "#15803d" : "#a16207",
                          textTransform: "uppercase",
                        }}
                      >
                        {inv.status || "draft"}
                      </span>
                    </div>
                    <small style={{ color: "#64748b", display: "block", marginTop: "2px" }}>
                      {inv.customer_name || "Customer"}
                    </small>
                  </div>

                  <div style={{ textAlign: "right" }}>
                    <b style={{ color: "#0f172a", fontSize: "14px" }}>{money(inv.total_amount)}</b>
                    <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
                      <a
                        href={`/api/invoices?id=${encodeURIComponent(inv.id)}&format=pdf`}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          fontSize: "11px",
                          color: "#0284c7",
                          textDecoration: "none",
                          fontWeight: 600,
                        }}
                      >
                        📄 PDF
                      </a>
                      <span style={{ color: "#cbd5e1" }}>·</span>
                      <a
                        href={`/?module=Invoices&id=${encodeURIComponent(inv.id)}`}
                        style={{
                          fontSize: "11px",
                          color: "#0284c7",
                          textDecoration: "none",
                          fontWeight: 600,
                        }}
                      >
                        Details
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
