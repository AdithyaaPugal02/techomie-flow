"use client";

import React, { useState, useEffect, useMemo } from "react";

type R = Record<string, any>;

const money = (v: any) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));

export default function DealerReportsModule({
  role,
  currentUser,
}: {
  role: string;
  currentUser?: any;
}) {
  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState<R[]>([]);
  const [quotations, setQuotations] = useState<R[]>([]);
  const [customers, setCustomers] = useState<R[]>([]);
  const [period, setPeriod] = useState<"all" | "fy" | "month">("all");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [iRes, qRes, cRes] = await Promise.all([
          fetch("/api/invoices?limit=200"),
          fetch("/api/quotations?limit=200"),
          fetch("/api/customers?limit=100"),
        ]);
        if (iRes.ok) {
          const d = await iRes.json();
          setInvoices(d.invoices || []);
        }
        if (qRes.ok) {
          const d = await qRes.json();
          setQuotations(d.quotations || []);
        }
        if (cRes.ok) {
          const d = await cRes.json();
          setCustomers(d.customers || []);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const stats = useMemo(() => {
    const totalInvoiced = invoices.reduce((acc, i) => acc + (Number(i.total_amount) || 0), 0);
    const totalPaid = invoices.reduce((acc, i) => acc + (Number(i.paid_amount) || 0), 0);
    const totalBalance = invoices.reduce((acc, i) => acc + (Number(i.balance_due) || 0), 0);

    const totalQuoted = quotations.reduce((acc, q) => acc + (Number(q.total_amount) || 0), 0);
    const approvedQuotes = quotations.filter((q) => q.status === "approved");
    const approvedValue = approvedQuotes.reduce((acc, q) => acc + (Number(q.total_amount) || 0), 0);
    const winRate = quotations.length > 0 ? Math.round((approvedQuotes.length / quotations.length) * 100) : 0;

    // Monthly breakdown
    const monthsMap: Record<string, { month: string; count: number; invoiced: number; paid: number }> = {};
    invoices.forEach((inv) => {
      const dateStr = inv.created_at || inv.invoice_date || "";
      const d = dateStr ? new Date(dateStr) : new Date();
      const monthKey = d.toLocaleString("en-IN", { month: "short", year: "numeric" });
      if (!monthsMap[monthKey]) {
        monthsMap[monthKey] = { month: monthKey, count: 0, invoiced: 0, paid: 0 };
      }
      monthsMap[monthKey].count += 1;
      monthsMap[monthKey].invoiced += Number(inv.total_amount) || 0;
      monthsMap[monthKey].paid += Number(inv.paid_amount) || 0;
    });

    const monthlyList = Object.values(monthsMap);

    // Customer sales ranking
    const clientMap: Record<string, { name: string; quotes: number; invoiced: number; balance: number }> = {};
    invoices.forEach((inv) => {
      const cName = inv.customer_name || "General Client";
      if (!clientMap[cName]) {
        clientMap[cName] = { name: cName, quotes: 0, invoiced: 0, balance: 0 };
      }
      clientMap[cName].invoiced += Number(inv.total_amount) || 0;
      clientMap[cName].balance += Number(inv.balance_due) || 0;
    });

    quotations.forEach((q) => {
      const cName = q.customer_name || "General Client";
      if (!clientMap[cName]) {
        clientMap[cName] = { name: cName, quotes: 0, invoiced: 0, balance: 0 };
      }
      clientMap[cName].quotes += 1;
    });

    const topClients = Object.values(clientMap).sort((a, b) => b.invoiced - a.invoiced);

    return {
      totalInvoiced,
      totalPaid,
      totalBalance,
      totalQuoted,
      approvedValue,
      winRate,
      monthlyList,
      topClients,
    };
  }, [invoices, quotations]);

  return (
    <div style={{ padding: "24px", maxWidth: "1300px", margin: "0 auto" }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "24px",
          flexWrap: "wrap",
          gap: "16px",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "24px", fontWeight: 800, color: "#0f172a" }}>
            Dealership Sales & Financial Reports
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: "14px", color: "#64748b" }}>
            Real-time analytics on quotations, invoice turnover, collections, and client metrics
          </p>
        </div>

        <button
          onClick={() => window.print()}
          style={{
            background: "#f1f5f9",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            padding: "8px 16px",
            fontSize: "13px",
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          🖨️ Print Statement
        </button>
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
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Total Invoiced Turnover
          </small>
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {money(stats.totalInvoiced)}
          </div>
          <small style={{ color: "#64748b", marginTop: "4px", display: "block" }}>
            {invoices.length} total finalised invoices
          </small>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Total Collections Received
          </small>
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#16a34a", marginTop: "6px" }}>
            {money(stats.totalPaid)}
          </div>
          <small style={{ color: "#64748b", marginTop: "4px", display: "block" }}>
            {stats.totalInvoiced > 0
              ? `${Math.round((stats.totalPaid / stats.totalInvoiced) * 100)}% realization rate`
              : "0%"}
          </small>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Outstanding Balance Due
          </small>
          <div
            style={{
              fontSize: "28px",
              fontWeight: 800,
              color: stats.totalBalance > 0 ? "#dc2626" : "#16a34a",
              marginTop: "6px",
            }}
          >
            {money(stats.totalBalance)}
          </div>
          <small style={{ color: "#64748b", marginTop: "4px", display: "block" }}>
            Pending payments across clients
          </small>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
          }}
        >
          <small style={{ color: "#64748b", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>
            Quotation Win Rate
          </small>
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#7c3aed", marginTop: "6px" }}>
            {stats.winRate}%
          </div>
          <small style={{ color: "#64748b", marginTop: "4px", display: "block" }}>
            {quotations.length} total proposals generated
          </small>
        </div>
      </div>

      {/* Tables Section */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
        {/* Monthly Breakdown Table */}
        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
          }}
        >
          <h3 style={{ margin: "0 0 14px", fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
            Monthly Sales & Billing Performance
          </h3>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
            <thead>
              <tr style={{ background: "#f8fafc", borderBottom: "2px solid #e2e8f0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "8px 12px" }}>Month</th>
                <th style={{ padding: "8px 12px", textAlign: "right" }}>Invoices</th>
                <th style={{ padding: "8px 12px", textAlign: "right" }}>Invoiced Value</th>
                <th style={{ padding: "8px 12px", textAlign: "right" }}>Collected</th>
              </tr>
            </thead>
            <tbody>
              {stats.monthlyList.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: "20px", textAlign: "center", color: "#94a3b8" }}>
                    No billing activity yet.
                  </td>
                </tr>
              ) : (
                stats.monthlyList.map((m) => (
                  <tr key={m.month} style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "10px 12px", fontWeight: 600 }}>{m.month}</td>
                    <td style={{ padding: "10px 12px", textAlign: "right", color: "#64748b" }}>{m.count}</td>
                    <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 700, color: "#0f172a" }}>
                      {money(m.invoiced)}
                    </td>
                    <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 600, color: "#16a34a" }}>
                      {money(m.paid)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Top Clients Ranking */}
        <div
          style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: "14px",
            padding: "20px",
          }}
        >
          <h3 style={{ margin: "0 0 14px", fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
            Top Clients by Revenue
          </h3>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
            <thead>
              <tr style={{ background: "#f8fafc", borderBottom: "2px solid #e2e8f0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "8px 12px" }}>Client Name</th>
                <th style={{ padding: "8px 12px", textAlign: "right" }}>Quotes</th>
                <th style={{ padding: "8px 12px", textAlign: "right" }}>Invoiced Value</th>
                <th style={{ padding: "8px 12px", textAlign: "right" }}>Balance</th>
              </tr>
            </thead>
            <tbody>
              {stats.topClients.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: "20px", textAlign: "center", color: "#94a3b8" }}>
                    No client transactions yet.
                  </td>
                </tr>
              ) : (
                stats.topClients.slice(0, 8).map((c) => (
                  <tr key={c.name} style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "10px 12px", fontWeight: 600, color: "#0f172a" }}>{c.name}</td>
                    <td style={{ padding: "10px 12px", textAlign: "right", color: "#64748b" }}>{c.quotes}</td>
                    <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 700, color: "#16a34a" }}>
                      {money(c.invoiced)}
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        textAlign: "right",
                        fontWeight: 600,
                        color: c.balance > 0 ? "#dc2626" : "#64748b",
                      }}
                    >
                      {money(c.balance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
