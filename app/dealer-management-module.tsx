"use client";

import React, { useState, useEffect, useMemo } from "react";

type R = Record<string, any>;

const money = (v: any) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));

// Tier badge text and colours. Main dealerships get a flat rate on every product.
const tierName = (t: any) => (t === "main_dealer" ? "Main Dealership" : t === "authorized" ? "Authorised Dealer" : "Sub Dealer");
const tierShort = (t: any) => (t === "main_dealer" ? "Main" : t === "authorized" ? "Authorised" : "Sub Dealer");
const tierIcon = (t: any) => (t === "main_dealer" ? "👑" : t === "authorized" ? "🌟" : "🏷️");
const tierBg = (t: any) => (t === "main_dealer" ? "#fef3c7" : t === "authorized" ? "#fae8ff" : "#e0f2fe");
const tierFg = (t: any) => (t === "main_dealer" ? "#92400e" : t === "authorized" ? "#701a75" : "#0284c7");

export default function DealerManagementModule({
  role,
  currentUser,
}: {
  role: string;
  currentUser?: any;
}) {
  const [activeTab, setActiveTab] = useState<
    "overview" | "dealers" | "rules" | "quotations" | "invoices"
  >("overview");

  const [loading, setLoading] = useState(true);
  const [dealers, setDealers] = useState<R[]>([]);
  const [config, setConfig] = useState<R>({
    mainDealer: { discount: 45 },
    authorized: { phliptonDiscount: 40, varniDiscount: 30 },
    subDealer: { threshold: 200000, tier1Discount: 20, tier2Discount: 25 },
  });

  const [quotes, setQuotes] = useState<R[]>([]);
  const [quotesTotal, setQuotesTotal] = useState(0);
  const [quoteSearch, setQuoteSearch] = useState("");
  const [quoteDealerFilter, setQuoteDealerFilter] = useState("");
  const [quoteStatusFilter, setQuoteStatusFilter] = useState("");

  const [invoices, setInvoices] = useState<R[]>([]);
  const [invoicesTotal, setInvoicesTotal] = useState(0);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [invoiceDealerFilter, setInvoiceDealerFilter] = useState("");
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState("");

  const [dealerSearch, setDealerSearch] = useState("");
  const [dealerTierFilter, setDealerTierFilter] = useState("");
  const [dealerStatusFilter, setDealerStatusFilter] = useState("");

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedDealer, setSelectedDealer] = useState<R | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  // New dealer form state
  const blankForm = {
    name: "",
    email: "",
    password: "",
    phone: "",
    dealerTier: "authorized",
    dealership: {
      companyName: "",
      legalName: "",
      contactPerson: "",
      phone: "",
      email: "",
      gstin: "",
      pan: "",
      logoUrl: "",
      address: {
        street: "",
        city: "",
        state: "",
        pincode: "",
      },
      bankDetails: {
        bankName: "",
        accountNumber: "",
        ifsc: "",
        branch: "",
        upiId: "",
      },
    },
    customDiscounts: {
      phliptonDiscount: "",
      varniDiscount: "",
    },
  };

  const [form, setForm] = useState<any>(blankForm);

  const loadData = async () => {
    setLoading(true);
    try {
      const [dRes, cRes] = await Promise.all([
        fetch("/api/dealers"),
        fetch("/api/dealers?config=1"),
      ]);

      if (dRes.ok) {
        const dData = await dRes.json();
        setDealers(dData.dealers || []);
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        if (cData.config) setConfig(cData.config);
      }
    } catch (e) {
      console.error(e);
      showToast("Failed to load dealers");
    } finally {
      setLoading(false);
    }
  };

  const loadQuotes = async () => {
    try {
      const p = new URLSearchParams();
      if (quoteSearch) p.set("q", quoteSearch);
      if (quoteDealerFilter) p.set("dealerId", quoteDealerFilter);
      if (quoteStatusFilter) p.set("status", quoteStatusFilter);
      p.set("limit", "100");
      const r = await fetch(`/api/dealers/quotes?${p}`);
      if (r.ok) {
        const d = await r.json();
        setQuotes(d.quotations || []);
        setQuotesTotal(d.pagination?.total || 0);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const loadInvoices = async () => {
    try {
      const p = new URLSearchParams();
      if (invoiceSearch) p.set("q", invoiceSearch);
      if (invoiceDealerFilter) p.set("dealerId", invoiceDealerFilter);
      if (invoiceStatusFilter) p.set("status", invoiceStatusFilter);
      p.set("limit", "100");
      const r = await fetch(`/api/dealers/invoices?${p}`);
      if (r.ok) {
        const d = await r.json();
        setInvoices(d.invoices || []);
        setInvoicesTotal(d.pagination?.total || 0);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (activeTab === "quotations") loadQuotes();
    if (activeTab === "invoices") loadInvoices();
  }, [activeTab, quoteSearch, quoteDealerFilter, quoteStatusFilter, invoiceSearch, invoiceDealerFilter, invoiceStatusFilter]);

  // Handle Logo Upload
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>, isEdit = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("image", file);
    try {
      const r = await fetch("/api/uploads", { method: "POST", body: formData });
      const d = await r.json();
      if (r.ok && d.url) {
        if (isEdit) {
          setSelectedDealer((prev: any) => ({
            ...prev,
            dealership: {
              ...(prev?.dealership || {}),
              logoUrl: d.url,
            },
          }));
        } else {
          setForm((prev: any) => ({
            ...prev,
            dealership: {
              ...prev.dealership,
              logoUrl: d.url,
            },
          }));
        }
        showToast("Logo uploaded successfully");
      } else {
        showToast(d.error || "Failed to upload logo");
      }
    } catch (err) {
      showToast("Error uploading logo");
    }
  };

  // Create Dealer
  const handleCreateDealer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.email || !form.password || !form.name) {
      showToast("Please provide name, email and password");
      return;
    }

    try {
      const r = await fetch("/api/dealers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (r.ok) {
        showToast("Dealer account created successfully");
        setShowAddModal(false);
        setForm(blankForm);
        loadData();
      } else {
        showToast(d.error || "Failed to create dealer");
      }
    } catch (e) {
      showToast("Error creating dealer");
    }
  };

  // Save Dealer Edits
  const handleSaveDealer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDealer) return;

    try {
      const r = await fetch("/api/dealers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedDealer.id,
          name: selectedDealer.name,
          email: selectedDealer.email,
          phone: selectedDealer.phone,
          dealerTier: selectedDealer.dealerTier,
          dealership: selectedDealer.dealership,
          customDiscounts: selectedDealer.customDiscounts,
        }),
      });
      const d = await r.json();
      if (r.ok) {
        showToast("Dealer details updated");
        setShowEditModal(false);
        loadData();
      } else {
        showToast(d.error || "Failed to update dealer");
      }
    } catch (e) {
      showToast("Error updating dealer");
    }
  };

  // Toggle Active
  const handleToggleActive = async (dealer: R) => {
    const nextState = !dealer.active;
    if (
      !confirm(
        `Are you sure you want to ${nextState ? "activate" : "deactivate"} ${dealer.name}?`
      )
    )
      return;

    try {
      const r = await fetch("/api/dealers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: dealer.id, active: nextState }),
      });
      if (r.ok) {
        showToast(`Dealer ${nextState ? "activated" : "deactivated"}`);
        loadData();
      } else {
        const d = await r.json();
        showToast(d.error || "Failed to change status");
      }
    } catch (e) {
      showToast("Error updating status");
    }
  };

  // Reset Password
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDealer || !newPassword || newPassword.length < 6) {
      showToast("Password must be at least 6 characters");
      return;
    }

    try {
      const r = await fetch("/api/dealers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedDealer.id, password: newPassword }),
      });
      if (r.ok) {
        showToast("Password reset successfully");
        setShowPasswordModal(false);
        setNewPassword("");
      } else {
        const d = await r.json();
        showToast(d.error || "Failed to reset password");
      }
    } catch (e) {
      showToast("Error resetting password");
    }
  };

  // Save Global Config
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const r = await fetch("/api/dealers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "config", config }),
      });
      if (r.ok) {
        showToast("Global dealer discount rules saved");
      } else {
        const d = await r.json();
        showToast(d.error || "Failed to save configuration");
      }
    } catch (e) {
      showToast("Error saving configuration");
    } finally {
      setSavingConfig(false);
    }
  };

  // Filtered Dealers
  const filteredDealers = useMemo(() => {
    return dealers.filter((d) => {
      const q = dealerSearch.toLowerCase();
      const matchSearch =
        !q ||
        d.name?.toLowerCase().includes(q) ||
        d.email?.toLowerCase().includes(q) ||
        d.phone?.toLowerCase().includes(q) ||
        d.dealership?.companyName?.toLowerCase().includes(q) ||
        d.dealership?.city?.toLowerCase().includes(q) ||
        d.dealership?.gstin?.toLowerCase().includes(q);

      const matchTier =
        !dealerTierFilter || d.dealerTier === dealerTierFilter;
      const matchStatus =
        !dealerStatusFilter ||
        (dealerStatusFilter === "active" && d.active) ||
        (dealerStatusFilter === "inactive" && !d.active);

      return matchSearch && matchTier && matchStatus;
    });
  }, [dealers, dealerSearch, dealerTierFilter, dealerStatusFilter]);

  // Aggregate Metrics
  const metrics = useMemo(() => {
    const totalDealers = dealers.length;
    const activeDealers = dealers.filter((d) => d.active).length;
    const mainDealers = dealers.filter((d) => d.dealerTier === "main_dealer").length;
    const authDealers = dealers.filter((d) => d.dealerTier === "authorized").length;
    const subDealers = dealers.filter((d) => d.dealerTier === "sub_dealer").length;
    const totalQuoted = dealers.reduce((acc, d) => acc + (d.quoteTotal || 0), 0);
    const totalInvoiced = dealers.reduce((acc, d) => acc + (d.invoiceTotal || 0), 0);
    const totalQuotesCount = dealers.reduce((acc, d) => acc + (d.quoteCount || 0), 0);
    const totalInvoicesCount = dealers.reduce((acc, d) => acc + (d.invoiceCount || 0), 0);
    return {
      mainDealers,
      totalDealers,
      activeDealers,
      authDealers,
      subDealers,
      totalQuoted,
      totalInvoiced,
      totalQuotesCount,
      totalInvoicesCount,
    };
  }, [dealers]);

  return (
    <div style={{ padding: "24px", maxWidth: "1400px", margin: "0 auto" }}>
      {/* Toast */}
      {toast && (
        <div
          style={{
            position: "fixed",
            top: "24px",
            right: "24px",
            zIndex: 9999,
            background: "#0f172a",
            color: "#fff",
            padding: "12px 20px",
            borderRadius: "8px",
            boxShadow: "0 10px 25px rgba(0,0,0,0.2)",
            fontWeight: 600,
            fontSize: "14px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <span>ℹ️</span> {toast}
        </div>
      )}

      {/* Header */}
      <div
        className="dealerhero"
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
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              className="dealerhero-icon"
              style={{
                fontSize: "24px",
                background: "#f0fdf4",
                padding: "8px 12px",
                borderRadius: "10px",
                border: "1px solid #bbf7d0",
              }}
            >
              🤝
            </span>
            <div>
              <h1 style={{ fontSize: "24px", fontWeight: 800, margin: 0, color: "#0f172a" }}>
                Dealer Management Portal
              </h1>
              <p style={{ margin: "2px 0 0", fontSize: "14px", color: "#64748b" }}>
                Administer main, authorised & sub dealers, pricing rules, quotations, and sequential invoices
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: "12px" }}>
          <button
            onClick={() => {
              setForm(blankForm);
              setShowAddModal(true);
            }}
            style={{
              background: "#0284c7",
              color: "#fff",
              border: "none",
              borderRadius: "8px",
              padding: "10px 18px",
              fontWeight: 700,
              fontSize: "14px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              boxShadow: "0 2px 6px rgba(2, 132, 199, 0.3)",
            }}
          >
            <span>+</span> Register New Dealer
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        style={{
          display: "flex",
          gap: "8px",
          borderBottom: "1px solid #e2e8f0",
          marginBottom: "24px",
          overflowX: "auto",
        }}
      >
        {[
          { id: "overview", label: "📊 Sales Overview", count: null },
          { id: "dealers", label: "👥 Dealers Directory", count: dealers.length },
          { id: "rules", label: "⚙️ Discount & Pricing Rules", count: null },
          { id: "quotations", label: "📑 All Dealer Quotations", count: quotesTotal || metrics.totalQuotesCount },
          { id: "invoices", label: "🧾 All Dealer Invoices", count: invoicesTotal || metrics.totalInvoicesCount },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            style={{
              padding: "12px 18px",
              border: "none",
              background: "none",
              borderBottom: activeTab === tab.id ? "3px solid #0284c7" : "3px solid transparent",
              color: activeTab === tab.id ? "#0284c7" : "#64748b",
              fontWeight: activeTab === tab.id ? 700 : 500,
              fontSize: "14px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              whiteSpace: "nowrap",
            }}
          >
            {tab.label}
            {tab.count !== null && (
              <span
                style={{
                  background: activeTab === tab.id ? "#e0f2fe" : "#f1f5f9",
                  color: activeTab === tab.id ? "#0284c7" : "#64748b",
                  padding: "2px 8px",
                  borderRadius: "999px",
                  fontSize: "11px",
                  fontWeight: 700,
                }}
              >
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div>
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
                borderRadius: "12px",
                padding: "20px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              }}
            >
              <div style={{ color: "#64748b", fontSize: "13px", fontWeight: 600 }}>Total Dealers</div>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
                {metrics.totalDealers}
              </div>
              <div style={{ display: "flex", gap: "8px", marginTop: "6px", fontSize: "12px" }}>
                <span style={{ color: "#92400e", fontWeight: 600 }}>👑 {metrics.mainDealers} Main</span>
                <span style={{ color: "#701a75", fontWeight: 600 }}>🌟 {metrics.authDealers} Authorised</span>
                <span style={{ color: "#0284c7", fontWeight: 600 }}>🏷️ {metrics.subDealers} Sub</span>
              </div>
            </div>

            <div
              style={{
                background: "#fff",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "20px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              }}
            >
              <div style={{ color: "#64748b", fontSize: "13px", fontWeight: 600 }}>Active Network</div>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#16a34a", marginTop: "6px" }}>
                {metrics.activeDealers}
                <span style={{ fontSize: "16px", color: "#94a3b8", fontWeight: 500 }}> / {metrics.totalDealers}</span>
              </div>
              <div style={{ color: "#64748b", fontSize: "12px", marginTop: "6px" }}>
                {metrics.totalDealers > 0
                  ? `${Math.round((metrics.activeDealers / metrics.totalDealers) * 100)}% active status`
                  : "No dealers yet"}
              </div>
            </div>

            <div
              style={{
                background: "#fff",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "20px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              }}
            >
              <div style={{ color: "#64748b", fontSize: "13px", fontWeight: 600 }}>Total Dealer Quotes</div>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#0284c7", marginTop: "6px" }}>
                {money(metrics.totalQuoted)}
              </div>
              <div style={{ color: "#64748b", fontSize: "12px", marginTop: "6px" }}>
                {metrics.totalQuotesCount} total quotation proposals
              </div>
            </div>

            <div
              style={{
                background: "#fff",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "20px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              }}
            >
              <div style={{ color: "#64748b", fontSize: "13px", fontWeight: 600 }}>Total Invoiced Turnover</div>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#059669", marginTop: "6px" }}>
                {money(metrics.totalInvoiced)}
              </div>
              <div style={{ color: "#64748b", fontSize: "12px", marginTop: "6px" }}>
                {metrics.totalInvoicesCount} finalized sequential dealer invoices
              </div>
            </div>
          </div>

          {/* Dealer Sales Ranking / Summary Table */}
          <div
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "20px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0, color: "#0f172a" }}>
                Dealer Sales & Quotation Performance Ranking
              </h2>
              <button
                onClick={loadData}
                style={{
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  padding: "6px 12px",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                🔄 Refresh
              </button>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "2px solid #e2e8f0", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "10px 14px" }}>Dealer</th>
                    <th style={{ padding: "10px 14px" }}>Tier</th>
                    <th style={{ padding: "10px 14px" }}>Location</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Quotes</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Quoted Value</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Invoices</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Invoiced Value</th>
                    <th style={{ padding: "10px 14px", textAlign: "center" }}>Status</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {dealers.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: "24px", textAlign: "center", color: "#94a3b8" }}>
                        No dealers registered yet. Click &quot;Register New Dealer&quot; to add your first partner.
                      </td>
                    </tr>
                  ) : (
                    dealers
                      .sort((a, b) => (b.invoiceTotal || 0) - (a.invoiceTotal || 0))
                      .map((d) => (
                        <tr key={d.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "12px 14px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                              {d.dealership?.logoUrl ? (
                                <img
                                  src={d.dealership.logoUrl}
                                  alt=""
                                  style={{
                                    width: "36px",
                                    height: "36px",
                                    borderRadius: "8px",
                                    objectFit: "contain",
                                    border: "1px solid #e2e8f0",
                                  }}
                                />
                              ) : (
                                <div
                                  style={{
                                    width: "36px",
                                    height: "36px",
                                    borderRadius: "8px",
                                    background: "#f1f5f9",
                                    color: "#64748b",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontWeight: 700,
                                    fontSize: "14px",
                                  }}
                                >
                                  {d.name.charAt(0)}
                                </div>
                              )}
                              <div>
                                <b style={{ color: "#0f172a", display: "block" }}>
                                  {d.dealership?.companyName || d.name}
                                </b>
                                <small style={{ color: "#64748b" }}>{d.email} · {d.phone || "No phone"}</small>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: "12px 14px" }}>
                            <span
                              style={{
                                padding: "4px 8px",
                                borderRadius: "999px",
                                fontSize: "11px",
                                fontWeight: 700,
                                background: tierBg(d.dealerTier),
                                color: tierFg(d.dealerTier),
                              }}
                            >
                              {tierName(d.dealerTier)}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px", color: "#475569" }}>
                            {d.dealership?.city ? `${d.dealership.city}, ${d.dealership.state || ""}` : "—"}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 600 }}>
                            {d.quoteCount || 0}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: "#0f172a" }}>
                            {money(d.quoteTotal || 0)}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 600 }}>
                            {d.invoiceCount || 0}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: "#16a34a" }}>
                            {money(d.invoiceTotal || 0)}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center" }}>
                            <span
                              style={{
                                padding: "3px 8px",
                                borderRadius: "999px",
                                fontSize: "11px",
                                fontWeight: 700,
                                background: d.active ? "#dcfce7" : "#fee2e2",
                                color: d.active ? "#15803d" : "#b91c1c",
                              }}
                            >
                              {d.active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right" }}>
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                onClick={() => {
                                  setSelectedDealer(d);
                                  setShowDetailModal(true);
                                }}
                                style={{
                                  background: "#f1f5f9",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "6px",
                                  padding: "4px 8px",
                                  fontSize: "12px",
                                  cursor: "pointer",
                                }}
                                title="View dealer details & stats"
                              >
                                👁️ View
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedDealer(JSON.parse(JSON.stringify(d)));
                                  setShowEditModal(true);
                                }}
                                style={{
                                  background: "#f1f5f9",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "6px",
                                  padding: "4px 8px",
                                  fontSize: "12px",
                                  cursor: "pointer",
                                }}
                                title="Edit dealer info"
                              >
                                ✏️ Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEALERS DIRECTORY */}
      {activeTab === "dealers" && (
        <div>
          {/* Filters Bar */}
          <div
            style={{
              display: "flex",
              gap: "12px",
              marginBottom: "20px",
              flexWrap: "wrap",
              background: "#fff",
              padding: "16px",
              borderRadius: "12px",
              border: "1px solid #e2e8f0",
              alignItems: "center",
            }}
          >
            <div style={{ flex: 1, minWidth: "260px" }}>
              <input
                type="text"
                placeholder="Search dealers by name, company, email, phone, city, or GSTIN..."
                value={dealerSearch}
                onChange={(e) => setDealerSearch(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "14px",
                }}
              />
            </div>

            <select
              value={dealerTierFilter}
              onChange={(e) => setDealerTierFilter(e.target.value)}
              style={{
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "14px",
                background: "#fff",
              }}
            >
              <option value="">All Dealer Tiers</option>
              <option value="main_dealer">Main Dealership ({config.mainDealer?.discount ?? 45}% all products)</option>
              <option value="authorized">Authorised Dealer (40% / 30%)</option>
              <option value="sub_dealer">Sub Dealer (20% / 25%)</option>
            </select>

            <select
              value={dealerStatusFilter}
              onChange={(e) => setDealerStatusFilter(e.target.value)}
              style={{
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "14px",
                background: "#fff",
              }}
            >
              <option value="">All Status</option>
              <option value="active">Active Accounts</option>
              <option value="inactive">Inactive Accounts</option>
            </select>

            {(dealerSearch || dealerTierFilter || dealerStatusFilter) && (
              <button
                onClick={() => {
                  setDealerSearch("");
                  setDealerTierFilter("");
                  setDealerStatusFilter("");
                }}
                style={{
                  background: "#f1f5f9",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "10px 14px",
                  fontSize: "13px",
                  cursor: "pointer",
                }}
              >
                Clear Filters
              </button>
            )}
          </div>

          {/* Dealers Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
              gap: "20px",
            }}
          >
            {filteredDealers.length === 0 ? (
              <div
                style={{
                  gridColumn: "1 / -1",
                  background: "#fff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  padding: "40px",
                  textAlign: "center",
                  color: "#94a3b8",
                }}
              >
                No dealers match your search criteria.
              </div>
            ) : (
              filteredDealers.map((d) => (
                <div
                  key={d.id}
                  style={{
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "14px",
                    padding: "20px",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    {/* Top Row: Logo, Name, Tier */}
                    <div style={{ display: "flex", gap: "14px", alignItems: "flex-start", marginBottom: "14px" }}>
                      {d.dealership?.logoUrl ? (
                        <img
                          src={d.dealership.logoUrl}
                          alt=""
                          style={{
                            width: "52px",
                            height: "52px",
                            borderRadius: "10px",
                            objectFit: "contain",
                            border: "1px solid #e2e8f0",
                            padding: "2px",
                            background: "#fff",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: "52px",
                            height: "52px",
                            borderRadius: "10px",
                            background: tierBg(d.dealerTier),
                            color: tierFg(d.dealerTier),
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 800,
                            fontSize: "20px",
                          }}
                        >
                          {d.name.charAt(0)}
                        </div>
                      )}

                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                          <h3 style={{ margin: "0 0 2px", fontSize: "16px", color: "#0f172a", fontWeight: 700 }}>
                            {d.dealership?.companyName || d.name}
                          </h3>
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: "999px",
                              fontSize: "11px",
                              fontWeight: 700,
                              background: d.active ? "#dcfce7" : "#fee2e2",
                              color: d.active ? "#15803d" : "#b91c1c",
                            }}
                          >
                            {d.active ? "Active" : "Inactive"}
                          </span>
                        </div>

                        <span
                          style={{
                            display: "inline-block",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: 700,
                            background: tierBg(d.dealerTier),
                            color: tierFg(d.dealerTier),
                            marginTop: "4px",
                          }}
                        >
                          {tierIcon(d.dealerTier)} {tierName(d.dealerTier)}
                        </span>
                      </div>
                    </div>

                    {/* Contact & Legal Info */}
                    <div
                      style={{
                        fontSize: "12px",
                        color: "#475569",
                        background: "#f8fafc",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        marginBottom: "14px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <div>
                        <b>Login:</b> {d.email}
                      </div>
                      <div>
                        <b>Phone:</b> {d.phone || d.dealership?.phone || "—"}
                      </div>
                      {d.dealership?.gstin && (
                        <div>
                          <b>GSTIN:</b> {d.dealership.gstin}
                        </div>
                      )}
                      {d.dealership?.city && (
                        <div>
                          <b>Location:</b> {d.dealership.city}, {d.dealership.state || ""}
                        </div>
                      )}
                    </div>

                    {/* Metrics Row */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: "8px",
                        marginBottom: "16px",
                      }}
                    >
                      <div
                        style={{
                          background: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          padding: "8px 10px",
                        }}
                      >
                        <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Quotations</small>
                        <b style={{ color: "#0f172a", fontSize: "13px" }}>
                          {money(d.quoteTotal || 0)}
                        </b>
                        <small style={{ color: "#94a3b8", display: "block", fontSize: "10px" }}>
                          {d.quoteCount || 0} quotes
                        </small>
                      </div>

                      <div
                        style={{
                          background: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          padding: "8px 10px",
                        }}
                      >
                        <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Invoiced</small>
                        <b style={{ color: "#16a34a", fontSize: "13px" }}>
                          {money(d.invoiceTotal || 0)}
                        </b>
                        <small style={{ color: "#94a3b8", display: "block", fontSize: "10px" }}>
                          {d.invoiceCount || 0} invoices
                        </small>
                      </div>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div
                    style={{
                      borderTop: "1px solid #f1f5f9",
                      paddingTop: "12px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      onClick={() => {
                        setSelectedDealer(d);
                        setShowDetailModal(true);
                      }}
                      style={{
                        flex: 1,
                        background: "#f8fafc",
                        border: "1px solid #cbd5e1",
                        borderRadius: "6px",
                        padding: "6px 10px",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      View Details
                    </button>

                    <button
                      onClick={() => {
                        setSelectedDealer(JSON.parse(JSON.stringify(d)));
                        setShowEditModal(true);
                      }}
                      style={{
                        flex: 1,
                        background: "#0284c7",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        padding: "6px 10px",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Edit
                    </button>

                    <button
                      onClick={() => {
                        setSelectedDealer(d);
                        setNewPassword("");
                        setShowPasswordModal(true);
                      }}
                      style={{
                        background: "#f1f5f9",
                        border: "1px solid #cbd5e1",
                        borderRadius: "6px",
                        padding: "6px 10px",
                        fontSize: "12px",
                        cursor: "pointer",
                      }}
                      title="Reset dealer password"
                    >
                      🔑
                    </button>

                    <button
                      onClick={() => handleToggleActive(d)}
                      style={{
                        background: d.active ? "#fee2e2" : "#dcfce7",
                        color: d.active ? "#dc2626" : "#16a34a",
                        border: `1px solid ${d.active ? "#fca5a5" : "#86efac"}`,
                        borderRadius: "6px",
                        padding: "6px 10px",
                        fontSize: "12px",
                        cursor: "pointer",
                      }}
                      title={d.active ? "Deactivate account" : "Activate account"}
                    >
                      {d.active ? "Pause" : "Resume"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DISCOUNT & PRICING RULES */}
      {activeTab === "rules" && (
        <div style={{ maxWidth: "850px" }}>
          <form
            onSubmit={handleSaveConfig}
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: "14px",
              padding: "24px",
              boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
            }}
          >
            <div style={{ marginBottom: "20px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: 800, margin: "0 0 6px", color: "#0f172a" }}>
                Global Dealer Discount & Tier Engine
              </h2>
              <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
                Configure global server-side discount percentages and thresholds. These rules are enforced directly on the backend and cannot be tampered with by dealers or clients.
              </p>
            </div>

            {/* Main Dealership Configuration */}
            <div
              style={{
                background: "#fffbeb",
                border: "1px solid #fde68a",
                borderRadius: "10px",
                padding: "18px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                <span style={{ fontSize: "16px" }}>👑</span>
                <b style={{ color: "#92400e", fontSize: "15px" }}>Main Dealership Discount</b>
              </div>
              <p style={{ margin: "0 0 14px", fontSize: "12px", color: "#92400e" }}>
                One flat discount on every product, for main dealerships only. Authorised and sub dealers are not affected.
              </p>
              <div style={{ maxWidth: "260px" }}>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "6px" }}>
                  Discount on all products %
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={config.mainDealer?.discount ?? 45}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      mainDealer: { ...config.mainDealer, discount: Number(e.target.value) },
                    })
                  }
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    fontSize: "15px",
                    fontWeight: 700,
                  }}
                />
                <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
                  Default: 45% discount
                </small>
              </div>
            </div>

            {/* Authorised Dealer Configuration */}
            <div
              style={{
                background: "#faf5ff",
                border: "1px solid #f3e8ff",
                borderRadius: "10px",
                padding: "18px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                <span style={{ fontSize: "16px" }}>🌟</span>
                <b style={{ color: "#701a75", fontSize: "15px" }}>Authorised Dealer Category Discounts</b>
              </div>
              <p style={{ margin: "0 0 14px", fontSize: "12px", color: "#6b21a8" }}>
                Internal categories (Phlipton: Touch panels & switch modules; Varni: Smart fans & automation). Supplier names remain confidential on the server and are strictly never shown to dealers or end customers.
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "6px" }}>
                    Category A (Internal Phlipton) Discount %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={config.authorized?.phliptonDiscount ?? 40}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        authorized: {
                          ...config.authorized,
                          phliptonDiscount: Number(e.target.value),
                        },
                      })
                    }
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "15px",
                      fontWeight: 700,
                    }}
                  />
                  <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
                    Default standard: 40% discount
                  </small>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "6px" }}>
                    Category B (Internal Varni Fans) Discount %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={config.authorized?.varniDiscount ?? 30}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        authorized: {
                          ...config.authorized,
                          varniDiscount: Number(e.target.value),
                        },
                      })
                    }
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "15px",
                      fontWeight: 700,
                    }}
                  />
                  <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
                    Default standard: 30% discount
                  </small>
                </div>
              </div>
            </div>

            {/* Sub Dealer Configuration */}
            <div
              style={{
                background: "#f0f9ff",
                border: "1px solid #e0f2fe",
                borderRadius: "10px",
                padding: "18px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                <span style={{ fontSize: "16px" }}>🏷️</span>
                <b style={{ color: "#0369a1", fontSize: "15px" }}>Sub Dealer Order Volume Tiers</b>
              </div>
              <p style={{ margin: "0 0 14px", fontSize: "12px", color: "#0284c7" }}>
                Sub dealers receive 20% discount on products from Techomie for orders below ₹2,00,000, and unlock 25% volume discount when the order total exceeds ₹2,00,000.
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "6px" }}>
                    Volume Threshold (₹)
                  </label>
                  <input
                    type="number"
                    min="10000"
                    step="10000"
                    value={config.subDealer?.threshold ?? 200000}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        subDealer: {
                          ...config.subDealer,
                          threshold: Number(e.target.value),
                        },
                      })
                    }
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "15px",
                      fontWeight: 700,
                    }}
                  />
                  <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
                    Default: ₹2,00,000 (2 Lakhs)
                  </small>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "6px" }}>
                    Tier 1 (≤ Threshold) %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={config.subDealer?.tier1Discount ?? 20}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        subDealer: {
                          ...config.subDealer,
                          tier1Discount: Number(e.target.value),
                        },
                      })
                    }
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "15px",
                      fontWeight: 700,
                    }}
                  />
                  <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
                    Default standard: 20% discount (orders below ₹2,00,000)
                  </small>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "6px" }}>
                    Tier 2 (&gt; Threshold) %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={config.subDealer?.tier2Discount ?? 25}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        subDealer: {
                          ...config.subDealer,
                          tier2Discount: Number(e.target.value),
                        },
                      })
                    }
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "15px",
                      fontWeight: 700,
                    }}
                  />
                  <small style={{ color: "#64748b", display: "block", marginTop: "4px" }}>
                    Default standard: 25% discount
                  </small>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="submit"
                disabled={savingConfig}
                style={{
                  background: "#0284c7",
                  color: "#fff",
                  border: "none",
                  borderRadius: "8px",
                  padding: "12px 24px",
                  fontWeight: 700,
                  fontSize: "14px",
                  cursor: savingConfig ? "not-allowed" : "pointer",
                }}
              >
                {savingConfig ? "Saving Rules..." : "Save Discount Configuration"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: ALL DEALER QUOTATIONS */}
      {activeTab === "quotations" && (
        <div>
          {/* Filter Row */}
          <div
            style={{
              display: "flex",
              gap: "12px",
              marginBottom: "20px",
              flexWrap: "wrap",
              background: "#fff",
              padding: "16px",
              borderRadius: "12px",
              border: "1px solid #e2e8f0",
              alignItems: "center",
            }}
          >
            <div style={{ flex: 1, minWidth: "260px" }}>
              <input
                type="text"
                placeholder="Search quotations by quote #, client name, site, or phone..."
                value={quoteSearch}
                onChange={(e) => setQuoteSearch(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "14px",
                }}
              />
            </div>

            <select
              value={quoteDealerFilter}
              onChange={(e) => setQuoteDealerFilter(e.target.value)}
              style={{
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "14px",
                background: "#fff",
              }}
            >
              <option value="">All Dealers</option>
              {dealers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.dealership?.companyName || d.name} ({tierShort(d.dealerTier)})
                </option>
              ))}
            </select>

            <select
              value={quoteStatusFilter}
              onChange={(e) => setQuoteStatusFilter(e.target.value)}
              style={{
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "14px",
                background: "#fff",
              }}
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="expired">Expired</option>
            </select>

            <button
              onClick={loadQuotes}
              style={{
                background: "#f1f5f9",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                padding: "10px 16px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              🔄 Refresh
            </button>
          </div>

          {/* Quotations Table */}
          <div
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "20px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
            }}
          >
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "2px solid #e2e8f0", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "10px 14px" }}>Quote #</th>
                    <th style={{ padding: "10px 14px" }}>Dealer</th>
                    <th style={{ padding: "10px 14px" }}>Client & Site</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Base MRP Value</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Dealer Discount</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Final Net Total</th>
                    <th style={{ padding: "10px 14px", textAlign: "center" }}>Status</th>
                    <th style={{ padding: "10px 14px" }}>Created</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {quotes.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: "30px", textAlign: "center", color: "#94a3b8" }}>
                        No quotations found.
                      </td>
                    </tr>
                  ) : (
                    quotes.map((q) => {
                      const gross = Number(q.gross_amount || q.total_amount || 0);
                      const net = Number(q.total_amount || 0);
                      const discount = gross > net ? gross - net : 0;
                      return (
                        <tr key={q.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "12px 14px" }}>
                            <b style={{ color: "#0284c7" }}>{q.number || q.id.slice(0, 8)}</b>
                            <small style={{ display: "block", color: "#94a3b8" }}>v{q.version || 1}</small>
                          </td>
                          <td style={{ padding: "12px 14px" }}>
                            <b style={{ color: "#0f172a", display: "block" }}>{q.dealer_name || "Dealer"}</b>
                            <span
                              style={{
                                fontSize: "10px",
                                fontWeight: 700,
                                padding: "2px 6px",
                                borderRadius: "999px",
                                background: tierBg(q.dealer_tier),
                                color: tierFg(q.dealer_tier),
                              }}
                            >
                              {tierShort(q.dealer_tier)}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px" }}>
                            <b style={{ color: "#0f172a", display: "block" }}>{q.customer_name || "—"}</b>
                            <small style={{ color: "#64748b" }}>{q.site_name || q.phone || ""}</small>
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", color: "#64748b" }}>
                            {money(gross)}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", color: "#7c3aed", fontWeight: 600 }}>
                            {discount > 0 ? `-${money(discount)}` : "—"}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: "#16a34a", fontSize: "14px" }}>
                            {money(net)}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center" }}>
                            <span
                              style={{
                                padding: "3px 8px",
                                borderRadius: "999px",
                                fontSize: "11px",
                                fontWeight: 700,
                                textTransform: "uppercase",
                                background:
                                  q.status === "approved"
                                    ? "#dcfce7"
                                    : q.status === "sent"
                                    ? "#e0f2fe"
                                    : "#f1f5f9",
                                color:
                                  q.status === "approved"
                                    ? "#15803d"
                                    : q.status === "sent"
                                    ? "#0284c7"
                                    : "#475569",
                              }}
                            >
                              {q.status || "draft"}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px", color: "#64748b", fontSize: "12px" }}>
                            {q.created_at ? new Date(q.created_at).toLocaleDateString("en-IN") : "—"}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right" }}>
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <a
                                href={`/?module=Quotations&id=${encodeURIComponent(q.id)}`}
                                style={{
                                  background: "#f1f5f9",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "6px",
                                  padding: "4px 8px",
                                  fontSize: "12px",
                                  textDecoration: "none",
                                  color: "#0f172a",
                                  fontWeight: 600,
                                }}
                              >
                                View
                              </a>
                              <a
                                href={`/api/quotations?id=${encodeURIComponent(q.id)}&format=pdf`}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  background: "#e0f2fe",
                                  border: "1px solid #bae6fd",
                                  borderRadius: "6px",
                                  padding: "4px 8px",
                                  fontSize: "12px",
                                  textDecoration: "none",
                                  color: "#0284c7",
                                  fontWeight: 600,
                                }}
                              >
                                📄 PDF
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: ALL DEALER INVOICES */}
      {activeTab === "invoices" && (
        <div>
          {/* Filter Row */}
          <div
            style={{
              display: "flex",
              gap: "12px",
              marginBottom: "20px",
              flexWrap: "wrap",
              background: "#fff",
              padding: "16px",
              borderRadius: "12px",
              border: "1px solid #e2e8f0",
              alignItems: "center",
            }}
          >
            <div style={{ flex: 1, minWidth: "260px" }}>
              <input
                type="text"
                placeholder="Search invoices by invoice #, customer name, site, or phone..."
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "14px",
                }}
              />
            </div>

            <select
              value={invoiceDealerFilter}
              onChange={(e) => setInvoiceDealerFilter(e.target.value)}
              style={{
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "14px",
                background: "#fff",
              }}
            >
              <option value="">All Dealers</option>
              {dealers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.dealership?.companyName || d.name}
                </option>
              ))}
            </select>

            <select
              value={invoiceStatusFilter}
              onChange={(e) => setInvoiceStatusFilter(e.target.value)}
              style={{
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "14px",
                background: "#fff",
              }}
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="finalised">Finalised</option>
              <option value="paid">Paid</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="overdue">Overdue</option>
            </select>

            <button
              onClick={loadInvoices}
              style={{
                background: "#f1f5f9",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                padding: "10px 16px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              🔄 Refresh
            </button>
          </div>

          {/* Invoices Table */}
          <div
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "20px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
            }}
          >
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "2px solid #e2e8f0", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "10px 14px" }}>Invoice #</th>
                    <th style={{ padding: "10px 14px" }}>Dealer</th>
                    <th style={{ padding: "10px 14px" }}>Customer</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Total Amount</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Amount Paid</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Balance Due</th>
                    <th style={{ padding: "10px 14px", textAlign: "center" }}>Status</th>
                    <th style={{ padding: "10px 14px" }}>Date</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: "30px", textAlign: "center", color: "#94a3b8" }}>
                        No invoices found.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => (
                      <tr key={inv.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "12px 14px" }}>
                          <b style={{ color: "#0284c7" }}>{inv.invoice_number || inv.id.slice(0, 8)}</b>
                        </td>
                        <td style={{ padding: "12px 14px" }}>
                          <b style={{ color: "#0f172a", display: "block" }}>{inv.dealer_name || "Dealer"}</b>
                        </td>
                        <td style={{ padding: "12px 14px" }}>
                          <b style={{ color: "#0f172a", display: "block" }}>{inv.customer_name || "—"}</b>
                          <small style={{ color: "#64748b" }}>{inv.phone || ""}</small>
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: "#0f172a" }}>
                          {money(inv.total_amount)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 600, color: "#16a34a" }}>
                          {money(inv.paid_amount || 0)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: (inv.balance_due || 0) > 0 ? "#dc2626" : "#16a34a" }}>
                          {money(inv.balance_due || 0)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center" }}>
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: "999px",
                              fontSize: "11px",
                              fontWeight: 700,
                              textTransform: "uppercase",
                              background:
                                inv.status === "paid"
                                  ? "#dcfce7"
                                  : inv.status === "partially_paid"
                                  ? "#fef9c3"
                                  : inv.status === "finalised"
                                  ? "#e0f2fe"
                                  : "#f1f5f9",
                              color:
                                inv.status === "paid"
                                  ? "#15803d"
                                  : inv.status === "partially_paid"
                                  ? "#a16207"
                                  : inv.status === "finalised"
                                  ? "#0284c7"
                                  : "#475569",
                            }}
                          >
                            {inv.status || "draft"}
                          </span>
                        </td>
                        <td style={{ padding: "12px 14px", color: "#64748b", fontSize: "12px" }}>
                          {inv.invoice_date || (inv.created_at ? new Date(inv.created_at).toLocaleDateString("en-IN") : "—")}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            <a
                              href={`/?module=Invoices&id=${encodeURIComponent(inv.id)}`}
                              style={{
                                background: "#f1f5f9",
                                border: "1px solid #cbd5e1",
                                borderRadius: "6px",
                                padding: "4px 8px",
                                fontSize: "12px",
                                textDecoration: "none",
                                color: "#0f172a",
                                fontWeight: 600,
                              }}
                            >
                              View
                            </a>
                            <a
                              href={`/api/invoices?id=${encodeURIComponent(inv.id)}&format=pdf`}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                background: "#e0f2fe",
                                border: "1px solid #bae6fd",
                                borderRadius: "6px",
                                padding: "4px 8px",
                                fontSize: "12px",
                                textDecoration: "none",
                                color: "#0284c7",
                                fontWeight: 600,
                              }}
                            >
                              📄 PDF
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD NEW DEALER */}
      {showAddModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "700px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)",
              padding: "24px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                Register New Dealer Account
              </h2>
              <button
                onClick={() => setShowAddModal(false)}
                style={{ background: "none", border: "none", fontSize: "20px", cursor: "pointer", color: "#64748b" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateDealer}>
              {/* Login Credentials */}
              <div style={{ background: "#f8fafc", padding: "16px", borderRadius: "10px", marginBottom: "16px" }}>
                <h4 style={{ margin: "0 0 12px", fontSize: "14px", color: "#0f172a", fontWeight: 700 }}>
                  1. Login Credentials & Role
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Contact Name *
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. Ramesh Kumar"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Email Address (Login ID) *
                    </label>
                    <input
                      required
                      type="email"
                      placeholder="dealer@company.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Password *
                    </label>
                    <input
                      required
                      type="password"
                      placeholder="Min 6 characters"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Phone / Mobile *
                    </label>
                    <input
                      required
                      type="tel"
                      placeholder="10 digit mobile"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>
                </div>

                <div style={{ marginTop: "12px" }}>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#86198f", marginBottom: "4px" }}>
                    Dealer Tier & Discount Rules *
                  </label>
                  <select
                    value={form.dealerTier}
                    onChange={(e) => setForm({ ...form, dealerTier: e.target.value })}
                    style={{ width: "100%", padding: "10px 12px", borderRadius: "6px", border: "1px solid #cbd5e1", fontWeight: 600 }}
                  >
                    <option value="main_dealer">👑 Main Dealership ({config.mainDealer?.discount ?? 45}% on all products)</option>
                    <option value="authorized">🌟 Authorised Dealer (40% Category A, 30% Category B)</option>
                    <option value="sub_dealer">🏷️ Sub Dealer (20% up to ₹2L, 25% over ₹2L)</option>
                  </select>
                </div>
              </div>

              {/* Dealership Branding & Identity */}
              <div style={{ background: "#f8fafc", padding: "16px", borderRadius: "10px", marginBottom: "16px" }}>
                <h4 style={{ margin: "0 0 12px", fontSize: "14px", color: "#0f172a", fontWeight: 700 }}>
                  2. Dealership Profile & Branding
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Company / Dealership Name *
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. Pinnacle Automation"
                      value={form.dealership.companyName}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dealership: { ...form.dealership, companyName: e.target.value },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      GSTIN
                    </label>
                    <input
                      type="text"
                      placeholder="15-digit GSTIN"
                      value={form.dealership.gstin}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dealership: { ...form.dealership, gstin: e.target.value.toUpperCase() },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      City
                    </label>
                    <input
                      type="text"
                      placeholder="City"
                      value={form.dealership.address.city}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dealership: {
                            ...form.dealership,
                            address: { ...form.dealership.address, city: e.target.value },
                          },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      State
                    </label>
                    <input
                      type="text"
                      placeholder="State"
                      value={form.dealership.address.state}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dealership: {
                            ...form.dealership,
                            address: { ...form.dealership.address, state: e.target.value },
                          },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Full Address
                    </label>
                    <input
                      type="text"
                      placeholder="Building, street, area, pincode"
                      value={form.dealership.address.street}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dealership: {
                            ...form.dealership,
                            address: { ...form.dealership.address, street: e.target.value },
                          },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Company Logo (Appears on Quotations & Invoices)
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleLogoUpload(e, false)}
                      style={{ fontSize: "12px" }}
                    />
                    {form.dealership.logoUrl && (
                      <div style={{ marginTop: "6px" }}>
                        <img
                          src={form.dealership.logoUrl}
                          alt="Logo Preview"
                          style={{ height: "40px", objectFit: "contain", border: "1px solid #cbd5e1", borderRadius: "4px", padding: "2px" }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  style={{
                    padding: "10px 18px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "10px 22px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#0284c7",
                    color: "#fff",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Create Dealer Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT DEALER */}
      {showEditModal && selectedDealer && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "700px",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "24px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                Edit Dealer: {selectedDealer.dealership?.companyName || selectedDealer.name}
              </h2>
              <button
                onClick={() => setShowEditModal(false)}
                style={{ background: "none", border: "none", fontSize: "20px", cursor: "pointer", color: "#64748b" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDealer}>
              <div style={{ background: "#f8fafc", padding: "16px", borderRadius: "10px", marginBottom: "16px" }}>
                <h4 style={{ margin: "0 0 12px", fontSize: "14px", color: "#0f172a", fontWeight: 700 }}>
                  Account & Dealership Details
                </h4>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Dealer Contact Name
                    </label>
                    <input
                      type="text"
                      value={selectedDealer.name || ""}
                      onChange={(e) => setSelectedDealer({ ...selectedDealer, name: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Login Email
                    </label>
                    <input
                      type="email"
                      value={selectedDealer.email || ""}
                      onChange={(e) => setSelectedDealer({ ...selectedDealer, email: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Phone / Mobile
                    </label>
                    <input
                      type="text"
                      value={selectedDealer.phone || ""}
                      onChange={(e) => setSelectedDealer({ ...selectedDealer, phone: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#86198f", marginBottom: "4px" }}>
                      Dealer Tier
                    </label>
                    <select
                      value={selectedDealer.dealerTier || "authorized"}
                      onChange={(e) => setSelectedDealer({ ...selectedDealer, dealerTier: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1", fontWeight: 600 }}
                    >
                      <option value="main_dealer">👑 Main Dealership ({config.mainDealer?.discount ?? 45}% all products)</option>
                      <option value="authorized">🌟 Authorised Dealer (40% / 30%)</option>
                      <option value="sub_dealer">🏷️ Sub Dealer (20% / 25%)</option>
                    </select>
                  </div>

                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Company / Dealership Name
                    </label>
                    <input
                      type="text"
                      value={selectedDealer.dealership?.companyName || ""}
                      onChange={(e) =>
                        setSelectedDealer({
                          ...selectedDealer,
                          dealership: { ...(selectedDealer.dealership || {}), companyName: e.target.value },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      GSTIN
                    </label>
                    <input
                      type="text"
                      value={selectedDealer.dealership?.gstin || ""}
                      onChange={(e) =>
                        setSelectedDealer({
                          ...selectedDealer,
                          dealership: { ...(selectedDealer.dealership || {}), gstin: e.target.value.toUpperCase() },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      PAN
                    </label>
                    <input
                      type="text"
                      value={selectedDealer.dealership?.pan || ""}
                      onChange={(e) =>
                        setSelectedDealer({
                          ...selectedDealer,
                          dealership: { ...(selectedDealer.dealership || {}), pan: e.target.value.toUpperCase() },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      City
                    </label>
                    <input
                      type="text"
                      value={selectedDealer.dealership?.city || selectedDealer.dealership?.address?.city || ""}
                      onChange={(e) =>
                        setSelectedDealer({
                          ...selectedDealer,
                          dealership: { ...(selectedDealer.dealership || {}), city: e.target.value },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      State
                    </label>
                    <input
                      type="text"
                      value={selectedDealer.dealership?.state || selectedDealer.dealership?.address?.state || ""}
                      onChange={(e) =>
                        setSelectedDealer({
                          ...selectedDealer,
                          dealership: { ...(selectedDealer.dealership || {}), state: e.target.value },
                        })
                      }
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      Logo Image
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleLogoUpload(e, true)}
                      style={{ fontSize: "12px" }}
                    />
                    {selectedDealer.dealership?.logoUrl && (
                      <div style={{ marginTop: "6px" }}>
                        <img
                          src={selectedDealer.dealership.logoUrl}
                          alt="Logo Preview"
                          style={{ height: "40px", objectFit: "contain", border: "1px solid #cbd5e1", borderRadius: "4px", padding: "2px" }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  style={{
                    padding: "10px 18px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "10px 22px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#0284c7",
                    color: "#fff",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD */}
      {showPasswordModal && selectedDealer && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "440px",
              padding: "24px",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)",
            }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
              Reset Password for {selectedDealer.name}
            </h3>
            <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#64748b" }}>
              Enter a new secure password for dealer account: <b>{selectedDealer.email}</b>
            </p>

            <form onSubmit={handleResetPassword}>
              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                  New Password (min 6 characters)
                </label>
                <input
                  required
                  type="password"
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "8px 18px",
                    borderRadius: "6px",
                    border: "none",
                    background: "#0284c7",
                    color: "#fff",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Set New Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW DEALER DETAIL & PROFILE */}
      {showDetailModal && selectedDealer && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "600px",
              padding: "24px",
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                {selectedDealer.dealership?.logoUrl ? (
                  <img
                    src={selectedDealer.dealership.logoUrl}
                    alt=""
                    style={{ width: "48px", height: "48px", borderRadius: "8px", objectFit: "contain", border: "1px solid #e2e8f0" }}
                  />
                ) : (
                  <div
                    style={{
                      width: "48px",
                      height: "48px",
                      borderRadius: "8px",
                      background: "#e0f2fe",
                      color: "#0284c7",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 800,
                      fontSize: "18px",
                    }}
                  >
                    {selectedDealer.name.charAt(0)}
                  </div>
                )}
                <div>
                  <h3 style={{ margin: "0", fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                    {selectedDealer.dealership?.companyName || selectedDealer.name}
                  </h3>
                  <span
                    style={{
                      display: "inline-block",
                      padding: "2px 8px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: 700,
                      marginTop: "4px",
                      background: tierBg(selectedDealer.dealerTier),
                      color: tierFg(selectedDealer.dealerTier),
                    }}
                  >
                    {tierIcon(selectedDealer.dealerTier)} {tierName(selectedDealer.dealerTier)}
                  </span>
                </div>
              </div>

              <button
                onClick={() => setShowDetailModal(false)}
                style={{ background: "none", border: "none", fontSize: "20px", cursor: "pointer", color: "#64748b" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", fontSize: "13px", color: "#475569", marginBottom: "18px" }}>
              <div><b>Contact:</b> {selectedDealer.name}</div>
              <div><b>Login ID:</b> {selectedDealer.email}</div>
              <div><b>Phone:</b> {selectedDealer.phone || "—"}</div>
              <div><b>GSTIN:</b> {selectedDealer.dealership?.gstin || "—"}</div>
              <div><b>PAN:</b> {selectedDealer.dealership?.pan || "—"}</div>
              <div><b>City:</b> {selectedDealer.dealership?.city || "—"}</div>
              <div style={{ gridColumn: "1 / -1" }}>
                <b>Address:</b> {selectedDealer.dealership?.street || selectedDealer.dealership?.address?.street || "—"}
              </div>
            </div>

            <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "10px", marginBottom: "16px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", textAlign: "center" }}>
                <div>
                  <small style={{ color: "#64748b" }}>Total Quoted Value</small>
                  <div style={{ fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                    {money(selectedDealer.quoteTotal || 0)}
                  </div>
                  <small style={{ color: "#94a3b8" }}>{selectedDealer.quoteCount || 0} quotes</small>
                </div>
                <div>
                  <small style={{ color: "#64748b" }}>Total Invoiced Turnover</small>
                  <div style={{ fontSize: "18px", fontWeight: 800, color: "#16a34a" }}>
                    {money(selectedDealer.invoiceTotal || 0)}
                  </div>
                  <small style={{ color: "#94a3b8" }}>{selectedDealer.invoiceCount || 0} invoices</small>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                onClick={() => setShowDetailModal(false)}
                style={{
                  padding: "8px 16px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
