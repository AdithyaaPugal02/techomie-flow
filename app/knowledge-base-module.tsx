"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import "./knowledge-base.css";
import {
  KbCategory,
  KbDevice,
  KbInstallationGuide,
  KbInstallationStep,
  KbTroubleshootingArticle,
  KbSubmission,
  KbFeedbackItem,
} from "@/lib/kb";

interface KbModuleProps {
  role: string;
  currentUser?: {
    id?: string;
    name: string;
    email: string;
    role: string;
  } | null;
  initialFilter?: Record<string, string>;
  onNavigate?: (module: string, filter?: Record<string, string>) => void;
}

export default function KnowledgeBaseModule({
  role,
  currentUser,
  initialFilter,
  onNavigate,
}: KbModuleProps) {
  // Navigation tabs: 'search' | 'guides' | 'troubleshooting' | 'devices' | 'submit' | 'contributions' | 'admin'
  const [activeTab, setActiveTab] = useState<string>(
    initialFilter?.tab || (initialFilter?.device ? "devices" : initialFilter?.guide ? "guides" : "search")
  );

  // Core Data States
  const [categories, setCategories] = useState<KbCategory[]>([]);
  const [devices, setDevices] = useState<KbDevice[]>([]);
  const [guides, setGuides] = useState<KbInstallationGuide[]>([]);
  const [troubleshooting, setTroubleshooting] = useState<KbTroubleshootingArticle[]>([]);
  const [submissions, setSubmissions] = useState<KbSubmission[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [feedbackList, setFeedbackList] = useState<KbFeedbackItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState<string>(initialFilter?.search || "");
  const [selectedCategory, setSelectedCategory] = useState<string>(initialFilter?.category || "All");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("All");

  // Selection / Detail Modals
  const [selectedDevice, setSelectedDevice] = useState<KbDevice | null>(null);
  const [deviceDetailTab, setDeviceDetailTab] = useState<"overview" | "installation" | "troubleshooting" | "documents">("overview");
  const [selectedGuide, setSelectedGuide] = useState<any | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<any | null>(null);
  const [viewingQrDevice, setViewingQrDevice] = useState<KbDevice | null>(null);

  // Interactive Checklist State (stored per guide in memory and localStorage)
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  // Offline Saved Guides (stored in localStorage)
  const [offlineGuides, setOfflineGuides] = useState<Record<string, any>>({});
  const [showOfflineModal, setShowOfflineModal] = useState<boolean>(false);

  // Admin Modals
  const [showAddDeviceModal, setShowAddDeviceModal] = useState<boolean>(false);
  const [showAddGuideModal, setShowAddGuideModal] = useState<boolean>(false);
  const [showAddCategoryModal, setShowAddCategoryModal] = useState<boolean>(false);
  const [showAddArticleModal, setShowAddArticleModal] = useState<boolean>(false);
  const [reviewingSubmission, setReviewingSubmission] = useState<KbSubmission | null>(null);

  // Submission Form State
  const [subForm, setSubForm] = useState({
    title: "",
    device_category: "Smart Switches",
    device_model: "",
    project_customer_ref: "",
    problem_description: "",
    symptoms: "",
    possible_cause: "",
    troubleshooting_steps: "",
    final_solution: "",
    tools_materials: "",
    media_urls: [] as string[],
    additional_notes: "",
  });
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Feedback State
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<Record<string, boolean>>({});
  const [feedbackText, setFeedbackText] = useState<string>("");
  const [showFeedbackInput, setShowFeedbackInput] = useState<boolean>(false);

  // Toast / Notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const isAdmin = role === "admin";

  // Load offline guides from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem("techomie_kb_offline_guides");
      if (saved) setOfflineGuides(JSON.parse(saved));
    } catch {}
  }, []);

  // Fetch all initial data
  const fetchData = async () => {
    setLoading(true);
    try {
      const [catsRes, devsRes, gdsRes, tbRes, statsRes] = await Promise.all([
        fetch("/api/kb/categories").then((r) => r.json()),
        fetch("/api/kb/devices").then((r) => r.json()),
        fetch("/api/kb/guides").then((r) => r.json()),
        fetch("/api/kb/troubleshooting").then((r) => r.json()),
        fetch("/api/kb/stats").then((r) => r.json()),
      ]);

      if (catsRes?.categories) setCategories(catsRes.categories);
      if (devsRes?.devices) setDevices(devsRes.devices);
      if (gdsRes?.guides) setGuides(gdsRes.guides);
      if (tbRes?.articles) setTroubleshooting(tbRes.articles);
      if (statsRes) setStats(statsRes);

      // If initialFilter had a device, find and open it
      if (initialFilter?.device && devsRes?.devices) {
        const found = devsRes.devices.find((d: any) => d.id === initialFilter.device || d.model_number === initialFilter.device);
        if (found) openDeviceModal(found.id);
      }
      // If initialFilter had a guide, open it
      if (initialFilter?.guide && gdsRes?.guides) {
        const foundG = gdsRes.guides.find((g: any) => g.id === initialFilter.guide);
        if (foundG) openGuideModal(foundG.id);
      }
    } catch (err) {
      console.error("Failed to load KB data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Fetch submissions when navigating to contributions or admin tab
  const fetchSubmissions = async () => {
    try {
      const url = isAdmin && activeTab === "admin" ? "/api/kb/submissions" : "/api/kb/submissions?mine=true";
      const res = await fetch(url).then((r) => r.json());
      if (res?.submissions) setSubmissions(res.submissions);

      if (isAdmin) {
        const fbRes = await fetch("/api/kb/feedback").then((r) => r.json());
        if (fbRes?.feedback) setFeedbackList(fbRes.feedback);
      }
    } catch (err) {
      console.error("Failed to load submissions:", err);
    }
  };

  useEffect(() => {
    if (activeTab === "contributions" || activeTab === "admin") {
      fetchSubmissions();
    }
  }, [activeTab]);

  // Open Device Details Modal
  const openDeviceModal = async (deviceId: string) => {
    try {
      const res = await fetch(`/api/kb/devices/${deviceId}`).then((r) => r.json());
      if (res?.device) {
        setSelectedDevice({
          ...res.device,
          relatedGuides: res.guides || [],
          relatedTb: res.troubleshooting || [],
        } as any);
        setDeviceDetailTab("overview");
      }
    } catch (err) {
      showToast("Unable to load device details");
    }
  };

  // Open Guide Details Modal
  const openGuideModal = async (guideId: string) => {
    try {
      // Check offline first if offline
      if (offlineGuides[guideId]) {
        setSelectedGuide(offlineGuides[guideId]);
        return;
      }
      const res = await fetch(`/api/kb/guides/${guideId}`).then((r) => r.json());
      if (res?.guide) {
        setSelectedGuide({
          ...res.guide,
          steps: res.steps || [],
          versions: res.versions || [],
          troubleshooting: res.troubleshooting || [],
        });
      }
    } catch (err) {
      showToast("Unable to load installation guide");
    }
  };

  // Open Troubleshooting Article Modal
  const openArticleModal = async (articleId: string) => {
    try {
      const res = await fetch(`/api/kb/troubleshooting/${articleId}`).then((r) => r.json());
      if (res?.article) {
        setSelectedArticle({
          ...res.article,
          related: res.related || [],
        });
        setShowFeedbackInput(false);
      }
    } catch (err) {
      showToast("Unable to load troubleshooting article");
    }
  };

  // Save Guide for Offline
  const toggleSaveOffline = (guide: any) => {
    const updated = { ...offlineGuides };
    if (updated[guide.id]) {
      delete updated[guide.id];
      showToast("Removed from offline storage");
    } else {
      updated[guide.id] = guide;
      showToast("Saved for offline site access! Available without internet.");
    }
    setOfflineGuides(updated);
    try {
      localStorage.setItem("techomie_kb_offline_guides", JSON.stringify(updated));
    } catch {}
  };

  // Toggle Checklist Item
  const toggleChecklistItem = (itemKey: string) => {
    setCheckedItems((prev) => ({
      ...prev,
      [itemKey]: !prev[itemKey],
    }));
  };

  // Submit Feedback (Helpful Yes/No)
  const handleFeedback = async (articleType: "installation_guide" | "troubleshooting_article", articleId: string, articleTitle: string, isHelpful: boolean) => {
    try {
      await fetch("/api/kb/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article_type: articleType,
          article_id: articleId,
          article_title: articleTitle,
          is_helpful: isHelpful,
          feedback_text: feedbackText,
        }),
      });
      setFeedbackSubmitted((prev) => ({ ...prev, [articleId]: true }));
      setShowFeedbackInput(false);
      setFeedbackText("");
      showToast(isHelpful ? "Thank you for your feedback!" : "Feedback submitted to technical admin team.");
      // Refresh
      fetchData();
    } catch {
      showToast("Failed to record feedback");
    }
  };

  // Handle Employee Problem Submission
  const handleSubmitProblem = async (isDraft = false) => {
    if (!subForm.title.trim() || !subForm.problem_description.trim() || !subForm.final_solution.trim()) {
      showToast("Please complete the required problem title, description, and solution.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/kb/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...subForm,
          is_draft: isDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Submission failed");

      showToast(isDraft ? "Draft saved successfully!" : "Problem & Solution submitted for Admin review!");
      setSubForm({
        title: "",
        device_category: "Smart Switches",
        device_model: "",
        project_customer_ref: "",
        problem_description: "",
        symptoms: "",
        possible_cause: "",
        troubleshooting_steps: "",
        final_solution: "",
        tools_materials: "",
        media_urls: [],
        additional_notes: "",
      });
      setActiveTab("contributions");
      fetchSubmissions();
    } catch (err: any) {
      showToast(err.message || "Failed to submit problem");
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered Troubleshooting
  const filteredTroubleshooting = useMemo(() => {
    return troubleshooting.filter((item) => {
      const matchCat = selectedCategory === "All" || item.device_category === selectedCategory;
      const matchSev = selectedSeverity === "All" || item.severity === selectedSeverity;
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.device_model.toLowerCase().includes(q) ||
        item.symptoms.toLowerCase().includes(q) ||
        item.solution.toLowerCase().includes(q) ||
        (item.error_codes && item.error_codes.toLowerCase().includes(q)) ||
        (item.device_name && item.device_name.toLowerCase().includes(q));
      return matchCat && matchSev && matchQuery;
    });
  }, [troubleshooting, selectedCategory, selectedSeverity, searchQuery]);

  // Filtered Guides
  const filteredGuides = useMemo(() => {
    return guides.filter((g) => {
      const matchCat = selectedCategory === "All" || g.device_category === selectedCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        g.title.toLowerCase().includes(q) ||
        g.device_model.toLowerCase().includes(q) ||
        (g.device_name && g.device_name.toLowerCase().includes(q));
      return matchCat && matchQuery;
    });
  }, [guides, selectedCategory, searchQuery]);

  // Filtered Devices
  const filteredDevices = useMemo(() => {
    return devices.filter((d) => {
      const matchCat = selectedCategory === "All" || d.category_name === selectedCategory || d.category_id === selectedCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.model_number.toLowerCase().includes(q) ||
        (d.description && d.description.toLowerCase().includes(q));
      return matchCat && matchQuery;
    });
  }, [devices, selectedCategory, searchQuery]);

  // Multi-index Smart Search results for the Search Hero
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const q = searchQuery.toLowerCase().trim();
    const matchedDevs = devices.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.model_number.toLowerCase().includes(q) ||
        (d.description && d.description.toLowerCase().includes(q))
    );
    const matchedGuides = guides.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.device_model.toLowerCase().includes(q) ||
        (g.device_name && g.device_name.toLowerCase().includes(q))
    );
    const matchedTb = troubleshooting.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.device_model.toLowerCase().includes(q) ||
        t.symptoms.toLowerCase().includes(q) ||
        t.solution.toLowerCase().includes(q) ||
        (t.error_codes && t.error_codes.toLowerCase().includes(q))
    );
    return {
      devices: matchedDevs,
      guides: matchedGuides,
      troubleshooting: matchedTb,
      totalCount: matchedDevs.length + matchedGuides.length + matchedTb.length,
    };
  }, [searchQuery, devices, guides, troubleshooting]);

  // Quick search suggestions
  const quickSuggestions = [
    "Switch is not responding in the app",
    "Smart lock not detecting fingerprint",
    "Camera IP not detected",
    "Gate motor not responding",
    "Curtain motor not calibrating",
    "Zigbee switch offline",
    "NVR unable to find network host",
  ];

  return (
    <div className="kb-container">
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{
          position: "fixed",
          bottom: 28,
          right: 28,
          background: "#0f172a",
          color: "#ffffff",
          padding: "12px 20px",
          borderRadius: 10,
          boxShadow: "0 10px 25px rgba(0,0,0,0.3)",
          fontSize: 13,
          fontWeight: 600,
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          gap: 10,
          animation: "kbFadeIn 0.2s ease"
        }}>
          <span style={{ color: "#38bdf8" }}>✓</span> {toastMessage}
        </div>
      )}

      {/* Main Header & Sub-Navigation */}
      <header className="kb-header">
        <div className="kb-header-top">
          <div className="kb-title-group">
            <small>
              <span>🛠️</span> Techomie Operations Platform
            </small>
            <h1>Technical Knowledge Base</h1>
            <p>Installation guides, troubleshooting procedures, device manuals, and field solutions.</p>
          </div>

          <div className="kb-header-actions">
            {Object.keys(offlineGuides).length > 0 && (
              <button
                className="kb-btn kb-btn-outline kb-btn-sm"
                onClick={() => setShowOfflineModal(true)}
                title="View saved offline installation guides"
              >
                💾 Offline Saved ({Object.keys(offlineGuides).length})
              </button>
            )}

            <button
              className="kb-btn kb-btn-primary"
              onClick={() => {
                setActiveTab("submit");
                if (searchQuery) setSubForm((prev) => ({ ...prev, title: searchQuery }));
              }}
            >
              <span>✍️</span> Submit a Problem
            </button>

            {isAdmin && (
              <button
                className="kb-btn kb-btn-outline"
                onClick={() => setShowAddDeviceModal(true)}
              >
                <span>+</span> Add Device
              </button>
            )}
          </div>
        </div>

        {/* Sub-menu Tabs */}
        <nav className="kb-nav-tabs">
          <button
            className={`kb-tab-item ${activeTab === "search" ? "active" : ""}`}
            onClick={() => setActiveTab("search")}
          >
            <span>🔍</span> Overview & Search
          </button>
          <button
            className={`kb-tab-item ${activeTab === "guides" ? "active" : ""}`}
            onClick={() => setActiveTab("guides")}
          >
            <span>📖</span> Installation Guides
            <span className="kb-tab-badge">{guides.length}</span>
          </button>
          <button
            className={`kb-tab-item ${activeTab === "troubleshooting" ? "active" : ""}`}
            onClick={() => setActiveTab("troubleshooting")}
          >
            <span>🛠️</span> Troubleshooting
            <span className="kb-tab-badge">{troubleshooting.length}</span>
          </button>
          <button
            className={`kb-tab-item ${activeTab === "devices" ? "active" : ""}`}
            onClick={() => setActiveTab("devices")}
          >
            <span>📱</span> Device Catalogue
            <span className="kb-tab-badge">{devices.length}</span>
          </button>
          <button
            className={`kb-tab-item ${activeTab === "submit" ? "active" : ""}`}
            onClick={() => setActiveTab("submit")}
          >
            <span>✍️</span> Submit a Problem
          </button>
          <button
            className={`kb-tab-item ${activeTab === "contributions" ? "active" : ""}`}
            onClick={() => setActiveTab("contributions")}
          >
            <span>👤</span> My Contributions
          </button>
          {isAdmin && (
            <button
              className={`kb-tab-item ${activeTab === "admin" ? "active" : ""}`}
              onClick={() => setActiveTab("admin")}
            >
              <span>⚙️</span> Manage Knowledge Base
              {stats?.counts?.submissions_pending > 0 && (
                <span className="kb-tab-badge kb-tab-badge-pending">
                  {stats.counts.submissions_pending} pending
                </span>
              )}
            </button>
          )}
        </nav>
      </header>

      {/* Main Body View */}
      <main className="kb-body">
        {/* ========================================================================= */}
        {/* TAB 1: OVERVIEW & SMART SEARCH */}
        {/* ========================================================================= */}
        {activeTab === "search" && (
          <div>
            {/* Search Hero */}
            <div className="kb-hero">
              <div className="kb-hero-content">
                <div className="kb-hero-badge">
                  <span>⚡</span> Instant Field Technician Search
                </div>
                <h2>Search Knowledge Base & Troubleshooting</h2>
                <p>
                  Type natural symptoms or error messages encountered at customer sites to instantly retrieve verified solutions and step-by-step installation guides.
                </p>

                <div className="kb-search-box">
                  <span className="kb-search-icon">🔍</span>
                  <input
                    type="text"
                    className="kb-search-input"
                    placeholder="E.g. Smart lock not detecting fingerprint, Zigbee switch offline, Camera IP..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button
                      className="kb-btn kb-btn-outline kb-btn-sm"
                      onClick={() => setSearchQuery("")}
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="kb-quick-tags">
                  <span>Common site issues:</span>
                  {quickSuggestions.map((tag) => (
                    <button
                      key={tag}
                      className="kb-quick-tag-btn"
                      onClick={() => setSearchQuery(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Search Results if search query is active */}
            {searchResults ? (
              <div style={{ marginBottom: 32 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 750, margin: 0 }}>
                    Search Results ({searchResults.totalCount} found)
                  </h3>
                  {searchResults.totalCount === 0 && (
                    <button
                      className="kb-btn kb-btn-primary"
                      onClick={() => {
                        setActiveTab("submit");
                        setSubForm((prev) => ({ ...prev, title: searchQuery, symptoms: searchQuery }));
                      }}
                    >
                      Can't find a solution? Submit a New Problem
                    </button>
                  )}
                </div>

                {searchResults.totalCount === 0 ? (
                  <div className="kb-card" style={{ padding: 40, textAlign: "center" }}>
                    <div style={{ fontSize: 42, marginBottom: 12 }}>🔍</div>
                    <h4 style={{ fontSize: 17, fontWeight: 750, margin: "0 0 8px 0" }}>No matching procedures found</h4>
                    <p style={{ color: "#64748b", maxWidth: 520, margin: "0 auto 20px auto", fontSize: 13 }}>
                      We couldn't find an existing troubleshooting article or installation guide matching "<b>{searchQuery}</b>".
                      Field technicians are encouraged to submit new findings so the engineering team can review and publish an official solution.
                    </p>
                    <button
                      className="kb-btn kb-btn-primary"
                      onClick={() => {
                        setActiveTab("submit");
                        setSubForm((prev) => ({ ...prev, title: searchQuery, symptoms: searchQuery }));
                      }}
                    >
                      ✍️ Submit This New Problem & Solution
                    </button>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                    {/* Matching Troubleshooting Articles */}
                    {searchResults.troubleshooting.length > 0 && (
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 750, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 12 }}>
                          🛠️ Troubleshooting Articles ({searchResults.troubleshooting.length})
                        </div>
                        <div className="kb-grid">
                          {searchResults.troubleshooting.map((art) => (
                            <div
                              key={art.id}
                              className={`kb-card kb-tb-card severity-${art.severity}`}
                              style={{ cursor: "pointer" }}
                              onClick={() => openArticleModal(art.id)}
                            >
                              <div className="kb-card-body">
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                  <span className="kb-card-model">{art.device_model} · {art.device_category}</span>
                                  <span className={`kb-severity-badge ${art.severity}`}>{art.severity}</span>
                                </div>
                                <h4 className="kb-card-title">{art.title}</h4>
                                <div className="kb-symptom-box">
                                  <small>Symptoms Observed</small>
                                  <p>{art.symptoms.slice(0, 160)}...</p>
                                </div>
                                <div className="kb-card-footer">
                                  <div className="kb-card-metrics">
                                    <span>👁️ {art.views} views</span>
                                    <span>👍 {art.helpful_count} helpful</span>
                                  </div>
                                  <span style={{ color: "#2563eb", fontWeight: 700, fontSize: 12 }}>View Solution →</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Matching Installation Guides */}
                    {searchResults.guides.length > 0 && (
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 750, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 12 }}>
                          📖 Installation Guides ({searchResults.guides.length})
                        </div>
                        <div className="kb-grid">
                          {searchResults.guides.map((g) => (
                            <div
                              key={g.id}
                              className="kb-card"
                              style={{ cursor: "pointer" }}
                              onClick={() => openGuideModal(g.id)}
                            >
                              <div className="kb-card-body">
                                <span className="kb-card-model">{g.device_model} · {g.device_category}</span>
                                <h4 className="kb-card-title">{g.title}</h4>
                                <div style={{ display: "flex", gap: 8, margin: "10px 0", flexWrap: "wrap" }}>
                                  <span style={{ fontSize: 11, background: "#f1f5f9", padding: "3px 8px", borderRadius: 6, fontWeight: 600 }}>
                                    ⏱️ ~{g.estimated_time_minutes} mins
                                  </span>
                                  <span style={{ fontSize: 11, background: "#ecfdf5", color: "#065f46", padding: "3px 8px", borderRadius: 6, fontWeight: 600 }}>
                                    ✓ Checklist included
                                  </span>
                                </div>
                                <div className="kb-card-footer">
                                  <span style={{ fontSize: 11, color: "#64748b" }}>v{g.version}.0 Official Guide</span>
                                  <span style={{ color: "#2563eb", fontWeight: 700, fontSize: 12 }}>Open Guide →</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Matching Devices */}
                    {searchResults.devices.length > 0 && (
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 750, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 12 }}>
                          📱 Devices in Catalogue ({searchResults.devices.length})
                        </div>
                        <div className="kb-grid">
                          {searchResults.devices.map((d) => (
                            <div
                              key={d.id}
                              className="kb-card"
                              style={{ cursor: "pointer" }}
                              onClick={() => openDeviceModal(d.id)}
                            >
                              <div className="kb-card-body">
                                <span className="kb-card-model">{d.model_number} · {d.category_name}</span>
                                <h4 className="kb-card-title">{d.name}</h4>
                                <p className="kb-card-desc">{d.description}</p>
                                <div className="kb-card-footer">
                                  <span style={{ fontSize: 11, color: "#64748b" }}>{d.manufacturer}</span>
                                  <span style={{ color: "#2563eb", fontWeight: 700, fontSize: 12 }}>View Specs & Docs →</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Knowledge Base Overview Cards & Category Explorer */}
                <div style={{ marginBottom: 28 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                    <div>
                      <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Browse by Device Category</h3>
                      <p style={{ fontSize: 12.5, color: "#64748b", margin: "2px 0 0 0" }}>Explore installation procedures and manuals organized by hardware family.</p>
                    </div>
                    <button
                      className="kb-btn kb-btn-outline kb-btn-sm"
                      onClick={() => setActiveTab("devices")}
                    >
                      View All Devices →
                    </button>
                  </div>

                  <div className="kb-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
                    {categories.slice(0, 8).map((cat) => (
                      <div
                        key={cat.id}
                        className="kb-card"
                        style={{ cursor: "pointer", padding: "16px 20px", display: "flex", flexDirection: "row", alignItems: "center", gap: 14 }}
                        onClick={() => {
                          setSelectedCategory(cat.name);
                          setActiveTab("devices");
                        }}
                      >
                        <div style={{ fontSize: 28, background: "#f1f5f9", width: 50, height: 50, borderRadius: 12, display: "grid", placeItems: "center", flexShrink: 0 }}>
                          {cat.icon || "📦"}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h4 style={{ fontSize: 14, fontWeight: 750, margin: "0 0 4px 0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {cat.name}
                          </h4>
                          <span style={{ fontSize: 11, color: "#64748b" }}>
                            {cat.device_count || 0} devices · {cat.article_count || 0} solutions
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Frequently Encountered Site Problems (Top Helpful Articles) */}
                <div style={{ marginBottom: 32 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                    <div>
                      <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Frequently Encountered Field Issues</h3>
                      <p style={{ fontSize: 12.5, color: "#64748b", margin: "2px 0 0 0" }}>Most searched and highest voted troubleshooting solutions across projects.</p>
                    </div>
                    <button
                      className="kb-btn kb-btn-outline kb-btn-sm"
                      onClick={() => setActiveTab("troubleshooting")}
                    >
                      View All Troubleshooting →
                    </button>
                  </div>

                  <div className="kb-grid">
                    {troubleshooting.slice(0, 4).map((art) => (
                      <div
                        key={art.id}
                        className={`kb-card kb-tb-card severity-${art.severity}`}
                        style={{ cursor: "pointer" }}
                        onClick={() => openArticleModal(art.id)}
                      >
                        <div className="kb-card-body">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                            <span className="kb-card-model">{art.device_model} · {art.device_category}</span>
                            <span className={`kb-severity-badge ${art.severity}`}>{art.severity}</span>
                          </div>
                          <h4 className="kb-card-title">{art.title}</h4>
                          <div className="kb-symptom-box">
                            <small>Diagnostic Preview</small>
                            <p>{art.solution.slice(0, 150)}...</p>
                          </div>
                          <div className="kb-card-footer">
                            <div className="kb-card-metrics">
                              <span>👁️ {art.views}</span>
                              <span>👍 {art.helpful_count}</span>
                            </div>
                            <span style={{ color: "#2563eb", fontWeight: 700, fontSize: 12 }}>Open Solution →</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: INSTALLATION GUIDES */}
        {/* ========================================================================= */}
        {activeTab === "guides" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Installation Guides</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: "3px 0 0 0" }}>
                  Official step-by-step procedures, wiring diagrams, and commissioning checklists for field technicians.
                </p>
              </div>

              {isAdmin && (
                <button
                  className="kb-btn kb-btn-primary"
                  onClick={() => setShowAddGuideModal(true)}
                >
                  <span>+</span> New Installation Guide
                </button>
              )}
            </div>

            {/* Category Filter Chips */}
            <div className="kb-cat-bar">
              <button
                className={`kb-cat-chip ${selectedCategory === "All" ? "active" : ""}`}
                onClick={() => setSelectedCategory("All")}
              >
                All Categories <span className="kb-cat-count">{guides.length}</span>
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  className={`kb-cat-chip ${selectedCategory === c.name ? "active" : ""}`}
                  onClick={() => setSelectedCategory(c.name)}
                >
                  <span>{c.icon || "⚡"}</span> {c.name}
                </button>
              ))}
            </div>

            {/* Search Input for Guides */}
            <div style={{ marginBottom: 20 }}>
              <input
                type="text"
                placeholder="Filter guides by model or title..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: "100%",
                  maxWidth: 420,
                  padding: "9px 14px",
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  fontSize: 13,
                  outline: "none"
                }}
              />
            </div>

            {/* Guides Grid */}
            {filteredGuides.length === 0 ? (
              <div className="kb-card" style={{ padding: 40, textAlign: "center" }}>
                <p style={{ color: "#64748b", margin: 0 }}>No installation guides found for this selection.</p>
              </div>
            ) : (
              <div className="kb-grid">
                {filteredGuides.map((guide) => (
                  <div
                    key={guide.id}
                    className="kb-card"
                    style={{ cursor: "pointer" }}
                    onClick={() => openGuideModal(guide.id)}
                  >
                    {guide.device_image && (
                      <div className="kb-card-media">
                        <img src={guide.device_image} alt={guide.title} />
                        <div className="kb-card-cat-badge">{guide.device_category}</div>
                      </div>
                    )}
                    <div className="kb-card-body">
                      <span className="kb-card-model">{guide.device_model}</span>
                      <h4 className="kb-card-title">{guide.title}</h4>
                      <div style={{ display: "flex", gap: 8, margin: "10px 0", flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, background: "#f1f5f9", padding: "3px 8px", borderRadius: 6, fontWeight: 600 }}>
                          ⏱️ ~{guide.estimated_time_minutes} mins
                        </span>
                        <span style={{ fontSize: 11, background: "#ecfdf5", color: "#065f46", padding: "3px 8px", borderRadius: 6, fontWeight: 600 }}>
                          ✓ Checklist
                        </span>
                        {offlineGuides[guide.id] && (
                          <span style={{ fontSize: 11, background: "#eff6ff", color: "#1d4ed8", padding: "3px 8px", borderRadius: 6, fontWeight: 600 }}>
                            💾 Offline Saved
                          </span>
                        )}
                      </div>
                      <div className="kb-card-footer">
                        <span style={{ fontSize: 11, color: "#64748b" }}>v{guide.version}.0 Official</span>
                        <span style={{ color: "#2563eb", fontWeight: 700, fontSize: 12 }}>Open Guide →</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: TROUBLESHOOTING DATABASE */}
        {/* ========================================================================= */}
        {activeTab === "troubleshooting" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Troubleshooting Database</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: "3px 0 0 0" }}>
                  Verified company solutions, symptom diagnostics, and escalation procedures for all hardware.
                </p>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="kb-btn kb-btn-outline"
                  onClick={() => {
                    setActiveTab("submit");
                    if (searchQuery) setSubForm((prev) => ({ ...prev, title: searchQuery }));
                  }}
                >
                  Can't find a solution? Submit One
                </button>
                {isAdmin && (
                  <button
                    className="kb-btn kb-btn-primary"
                    onClick={() => setShowAddArticleModal(true)}
                  >
                    <span>+</span> New Article
                  </button>
                )}
              </div>
            </div>

            {/* Severity Filter and Search */}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 18 }}>
              <input
                type="text"
                placeholder="Search symptoms, causes, or error codes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 260,
                  maxWidth: 440,
                  padding: "9px 14px",
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  fontSize: 13,
                  outline: "none"
                }}
              />

              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}>
                <span>Severity:</span>
                {["All", "Critical", "High", "Medium", "Low"].map((sev) => (
                  <button
                    key={sev}
                    onClick={() => setSelectedSeverity(sev)}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 6,
                      border: "1px solid",
                      borderColor: selectedSeverity === sev ? "#2563eb" : "#cbd5e1",
                      background: selectedSeverity === sev ? "#2563eb" : "#ffffff",
                      color: selectedSeverity === sev ? "#ffffff" : "#475569",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer"
                    }}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            </div>

            {/* Category Filter Bar */}
            <div className="kb-cat-bar">
              <button
                className={`kb-cat-chip ${selectedCategory === "All" ? "active" : ""}`}
                onClick={() => setSelectedCategory("All")}
              >
                All Categories <span className="kb-cat-count">{troubleshooting.length}</span>
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  className={`kb-cat-chip ${selectedCategory === c.name ? "active" : ""}`}
                  onClick={() => setSelectedCategory(c.name)}
                >
                  <span>{c.icon || "⚡"}</span> {c.name}
                </button>
              ))}
            </div>

            {/* Articles Grid */}
            {filteredTroubleshooting.length === 0 ? (
              <div className="kb-card" style={{ padding: 40, textAlign: "center" }}>
                <p style={{ color: "#64748b", margin: 0 }}>No troubleshooting articles found matching the criteria.</p>
              </div>
            ) : (
              <div className="kb-grid">
                {filteredTroubleshooting.map((art) => (
                  <div
                    key={art.id}
                    className={`kb-card kb-tb-card severity-${art.severity}`}
                    style={{ cursor: "pointer" }}
                    onClick={() => openArticleModal(art.id)}
                  >
                    <div className="kb-card-body">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <span className="kb-card-model">{art.device_model} · {art.device_category}</span>
                        <span className={`kb-severity-badge ${art.severity}`}>{art.severity}</span>
                      </div>
                      <h4 className="kb-card-title">{art.title}</h4>
                      <div className="kb-symptom-box">
                        <small>Observed Symptoms</small>
                        <p>{art.symptoms.slice(0, 150)}...</p>
                      </div>
                      <div className="kb-card-footer">
                        <div className="kb-card-metrics">
                          <span>👁️ {art.views}</span>
                          <span>👍 {art.helpful_count} helpful</span>
                        </div>
                        <span style={{ color: "#2563eb", fontWeight: 700, fontSize: 12 }}>View Diagnostic & Solution →</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: DEVICE CATALOGUE */}
        {/* ========================================================================= */}
        {activeTab === "devices" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Device Catalogue</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: "3px 0 0 0" }}>
                  Complete catalogue of all hardware devices, technical specifications, wiring pinouts, and PDF manuals.
                </p>
              </div>

              {isAdmin && (
                <button
                  className="kb-btn kb-btn-primary"
                  onClick={() => setShowAddDeviceModal(true)}
                >
                  <span>+</span> Add New Device
                </button>
              )}
            </div>

            {/* Category Filter Chips */}
            <div className="kb-cat-bar">
              <button
                className={`kb-cat-chip ${selectedCategory === "All" ? "active" : ""}`}
                onClick={() => setSelectedCategory("All")}
              >
                All Categories <span className="kb-cat-count">{devices.length}</span>
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  className={`kb-cat-chip ${selectedCategory === c.name ? "active" : ""}`}
                  onClick={() => setSelectedCategory(c.name)}
                >
                  <span>{c.icon || "📦"}</span> {c.name}
                </button>
              ))}
            </div>

            {/* Filter Search */}
            <div style={{ marginBottom: 20 }}>
              <input
                type="text"
                placeholder="Search devices by name, model number, or brand..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: "100%",
                  maxWidth: 420,
                  padding: "9px 14px",
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  fontSize: 13,
                  outline: "none"
                }}
              />
            </div>

            {/* Devices Grid */}
            {filteredDevices.length === 0 ? (
              <div className="kb-card" style={{ padding: 40, textAlign: "center" }}>
                <p style={{ color: "#64748b", margin: 0 }}>No devices found matching your selection.</p>
              </div>
            ) : (
              <div className="kb-grid">
                {filteredDevices.map((dev) => (
                  <div
                    key={dev.id}
                    className="kb-card"
                    style={{ cursor: "pointer" }}
                    onClick={() => openDeviceModal(dev.id)}
                  >
                    <div className="kb-card-media">
                      <img
                        src={dev.image_url || "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=600&q=80"}
                        alt={dev.name}
                      />
                      <div className="kb-card-cat-badge">
                        <span>{dev.category_icon || "📱"}</span> {dev.category_name}
                      </div>
                      <button
                        className="kb-card-qr-quick"
                        title="View Device QR Code"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingQrDevice(dev);
                        }}
                      >
                        📷 QR
                      </button>
                    </div>
                    <div className="kb-card-body">
                      <span className="kb-card-model">{dev.model_number}</span>
                      <h4 className="kb-card-title">{dev.name}</h4>
                      <p className="kb-card-desc">{dev.description || "Official Techomie hardware model."}</p>
                      <div className="kb-card-footer">
                        <span style={{ fontSize: 11, color: "#64748b" }}>{dev.manufacturer}</span>
                        <div style={{ display: "flex", gap: 10, fontSize: 11, color: "#2563eb", fontWeight: 700 }}>
                          <span>📖 {dev.guide_count || 0} Guides</span>
                          <span>🛠️ {dev.article_count || 0} Issues</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: SUBMIT A PROBLEM (Field Technician Form) */}
        {/* ========================================================================= */}
        {activeTab === "submit" && (
          <div style={{ maxWidth: 840, margin: "0 auto" }}>
            <div className="kb-card" style={{ padding: 28 }}>
              <div style={{ marginBottom: 20 }}>
                <small style={{ color: "#2563eb", fontWeight: 750, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  Field Technician Knowledge Contribution
                </small>
                <h2 style={{ fontSize: 22, fontWeight: 800, margin: "4px 0 6px 0" }}>Submit a Problem & Solution</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
                  Did you solve a tricky technical issue at a customer site? Document it here. Once verified by the technical admin team, your solution will become an official company procedure accessible to all technicians.
                </p>
              </div>

              {/* Form Grid */}
              <div className="kb-form-group">
                <label>Problem Title *</label>
                <input
                  type="text"
                  placeholder="E.g. Motorized curtain track stuck at 80% during calibration"
                  value={subForm.title}
                  onChange={(e) => setSubForm((prev) => ({ ...prev, title: e.target.value }))}
                />
              </div>

              <div className="kb-form-row">
                <div className="kb-form-group">
                  <label>Device Category *</label>
                  <select
                    value={subForm.device_category}
                    onChange={(e) => setSubForm((prev) => ({ ...prev, device_category: e.target.value }))}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="kb-form-group">
                  <label>Device Model / Name *</label>
                  <input
                    type="text"
                    placeholder="E.g. CT-M80-ZB or Noviq Switch 4-Gang"
                    value={subForm.device_model}
                    onChange={(e) => setSubForm((prev) => ({ ...prev, device_model: e.target.value }))}
                  />
                </div>
              </div>

              <div className="kb-form-group">
                <label>Customer or Project Reference (Optional)</label>
                <input
                  type="text"
                  placeholder="E.g. PRJ-2026-CHENN-042 (Mr. Senthil Residence)"
                  value={subForm.project_customer_ref}
                  onChange={(e) => setSubForm((prev) => ({ ...prev, project_customer_ref: e.target.value }))}
                />
              </div>

              <div className="kb-form-group">
                <label>Symptoms Observed *</label>
                <textarea
                  rows={3}
                  placeholder="What was happening? E.g. Switch backlight turns blue but does not trigger relay; motor makes straining noise..."
                  value={subForm.symptoms}
                  onChange={(e) => setSubForm((prev) => ({ ...prev, symptoms: e.target.value }))}
                />
              </div>

              <div className="kb-form-group">
                <label>Detailed Problem Description *</label>
                <textarea
                  rows={3}
                  placeholder="Explain the background and condition under which the issue was discovered at site..."
                  value={subForm.problem_description}
                  onChange={(e) => setSubForm((prev) => ({ ...prev, problem_description: e.target.value }))}
                />
              </div>

              <div className="kb-form-group">
                <label>Possible Root Cause</label>
                <textarea
                  rows={2}
                  placeholder="What caused this? E.g. Track splice joiner misaligned by 1mm; loose neutral terminal; WiFi channel conflict..."
                  value={subForm.possible_cause}
                  onChange={(e) => setSubForm((prev) => ({ ...prev, possible_cause: e.target.value }))}
                />
              </div>

              <div className="kb-form-group">
                <label>Troubleshooting Steps Performed</label>
                <textarea
                  rows={3}
                  placeholder="What diagnostic steps did you perform to isolate the failure?"
                  value={subForm.troubleshooting_steps}
                  onChange={(e) => setSubForm((prev) => ({ ...prev, troubleshooting_steps: e.target.value }))}
                />
              </div>

              <div className="kb-form-group">
                <label>Final Solution & Corrective Action *</label>
                <textarea
                  rows={4}
                  placeholder="Provide the step-by-step resolution that solved the issue so another technician can replicate it..."
                  value={subForm.final_solution}
                  onChange={(e) => setSubForm((prev) => ({ ...prev, final_solution: e.target.value }))}
                />
              </div>

              <div className="kb-form-row">
                <div className="kb-form-group">
                  <label>Tools or Materials Required</label>
                  <input
                    type="text"
                    placeholder="E.g. Flat needle file, 4mm Hex key, multimeter..."
                    value={subForm.tools_materials}
                    onChange={(e) => setSubForm((prev) => ({ ...prev, tools_materials: e.target.value }))}
                  />
                </div>

                <div className="kb-form-group">
                  <label>Additional Field Advice</label>
                  <input
                    type="text"
                    placeholder="E.g. Always manually glide curtain carrier before powering motor."
                    value={subForm.additional_notes}
                    onChange={(e) => setSubForm((prev) => ({ ...prev, additional_notes: e.target.value }))}
                  />
                </div>
              </div>

              {/* Photo Upload Attachment */}
              <div className="kb-form-group">
                <label>Attach Site Photos / Evidence</label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const fd = new FormData();
                    fd.append("file", file);
                    showToast("Uploading attachment...");
                    try {
                      const res = await fetch("/api/uploads", { method: "POST", body: fd });
                      const d = await res.json();
                      if (d?.url) {
                        setSubForm((prev) => ({
                          ...prev,
                          media_urls: [...prev.media_urls, d.url],
                        }));
                        showToast("Photo uploaded successfully!");
                      }
                    } catch {
                      showToast("Upload failed");
                    }
                  }}
                />
                {subForm.media_urls.length > 0 && (
                  <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                    {subForm.media_urls.map((url, idx) => (
                      <img
                        key={idx}
                        src={url}
                        alt="Evidence"
                        style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 8, border: "1px solid #cbd5e1" }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 24 }}>
                <button
                  className="kb-btn kb-btn-outline"
                  disabled={submitting}
                  onClick={() => handleSubmitProblem(true)}
                >
                  Save as Draft
                </button>
                <button
                  className="kb-btn kb-btn-primary"
                  disabled={submitting}
                  onClick={() => handleSubmitProblem(false)}
                >
                  {submitting ? "Submitting..." : "Submit for Admin Review"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: MY CONTRIBUTIONS */}
        {/* ========================================================================= */}
        {activeTab === "contributions" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>My Knowledge Contributions</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: "3px 0 0 0" }}>
                  Track problems and solutions you have submitted from customer visits.
                </p>
              </div>
              <button
                className="kb-btn kb-btn-primary"
                onClick={() => setActiveTab("submit")}
              >
                + Submit New Problem
              </button>
            </div>

            {submissions.length === 0 ? (
              <div className="kb-card" style={{ padding: 40, textAlign: "center" }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>✍️</div>
                <h4 style={{ fontSize: 16, fontWeight: 750, margin: "0 0 8px 0" }}>No submissions yet</h4>
                <p style={{ color: "#64748b", maxWidth: 440, margin: "0 auto 16px auto", fontSize: 13 }}>
                  Whenever you resolve a device or wiring challenge on site, submit it here so the team can build an official troubleshooting procedure.
                </p>
                <button
                  className="kb-btn kb-btn-primary"
                  onClick={() => setActiveTab("submit")}
                >
                  Submit Your First Solution
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {submissions.map((sub) => (
                  <div key={sub.id} className="kb-card" style={{ padding: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 10 }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                          <span className={`kb-status-badge kb-status-${sub.status.replace(/\s+/g, "_")}`}>
                            {sub.status}
                          </span>
                          <span style={{ fontSize: 12, color: "#64748b" }}>
                            Submitted {new Date(sub.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <h4 style={{ fontSize: 16, fontWeight: 750, margin: "0 0 4px 0" }}>{sub.title}</h4>
                        <span style={{ fontSize: 12, color: "#2563eb", fontWeight: 600 }}>
                          {sub.device_model} · {sub.device_category}
                          {sub.project_customer_ref && ` · Ref: ${sub.project_customer_ref}`}
                        </span>
                      </div>

                      {sub.published_article_id && (
                        <button
                          className="kb-btn kb-btn-outline kb-btn-sm"
                          onClick={() => openArticleModal(sub.published_article_id!)}
                        >
                          View Official Article →
                        </button>
                      )}
                    </div>

                    <p style={{ fontSize: 13, color: "#334155", margin: "8px 0", lineHeight: 1.5 }}>
                      <b>Solution:</b> {sub.final_solution}
                    </p>

                    {sub.admin_notes && (
                      <div className="kb-alert-box kb-alert-info" style={{ marginTop: 12 }}>
                        <b>Admin Feedback:</b> {sub.admin_notes}
                      </div>
                    )}
                    {sub.rejection_reason && (
                      <div className="kb-alert-box kb-alert-danger" style={{ marginTop: 12 }}>
                        <b>Reason for return:</b> {sub.rejection_reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 7: MANAGE KNOWLEDGE BASE (Admin Center) */}
        {/* ========================================================================= */}
        {activeTab === "admin" && isAdmin && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Knowledge Base Administration</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: "3px 0 0 0" }}>
                  Review employee contributions, approve official company standards, and track platform metrics.
                </p>
              </div>

              <div style={{ display: "flex", gap: 10 }}>
                <button
                  className="kb-btn kb-btn-outline"
                  onClick={() => setShowAddCategoryModal(true)}
                >
                  + Add Category
                </button>
                <button
                  className="kb-btn kb-btn-outline"
                  onClick={() => setShowAddDeviceModal(true)}
                >
                  + Add Device
                </button>
                <button
                  className="kb-btn kb-btn-primary"
                  onClick={() => setShowAddGuideModal(true)}
                >
                  + New Installation Guide
                </button>
              </div>
            </div>

            {/* KPI Stat Cards */}
            <div className="kb-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", marginBottom: 28 }}>
              <div className="kb-card" style={{ padding: 18 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Total Devices</span>
                <b style={{ fontSize: 24, color: "#0f172a", marginTop: 4, display: "block" }}>{stats?.counts?.devices || 0}</b>
              </div>
              <div className="kb-card" style={{ padding: 18 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Installation Guides</span>
                <b style={{ fontSize: 24, color: "#2563eb", marginTop: 4, display: "block" }}>{stats?.counts?.guides || 0}</b>
              </div>
              <div className="kb-card" style={{ padding: 18 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Troubleshooting Articles</span>
                <b style={{ fontSize: 24, color: "#10b981", marginTop: 4, display: "block" }}>{stats?.counts?.troubleshooting || 0}</b>
              </div>
              <div className="kb-card" style={{ padding: 18 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Pending Submissions</span>
                <b style={{ fontSize: 24, color: "#f59e0b", marginTop: 4, display: "block" }}>{stats?.counts?.submissions_pending || 0}</b>
              </div>
              <div className="kb-card" style={{ padding: 18 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Published Solutions</span>
                <b style={{ fontSize: 24, color: "#059669", marginTop: 4, display: "block" }}>{stats?.counts?.submissions_published || 0}</b>
              </div>
            </div>

            {/* Employee Submissions Review Queue */}
            <div style={{ marginBottom: 36 }}>
              <h3 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 14px 0" }}>
                Employee Submissions Queue ({submissions.filter((s) => ["Submitted", "Under Review"].includes(s.status)).length} Pending Review)
              </h3>

              {submissions.filter((s) => ["Submitted", "Under Review"].includes(s.status)).length === 0 ? (
                <div className="kb-card" style={{ padding: 30, textAlign: "center" }}>
                  <p style={{ color: "#64748b", margin: 0 }}>No pending employee submissions. All solutions have been reviewed!</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {submissions
                    .filter((s) => ["Submitted", "Under Review"].includes(s.status))
                    .map((sub) => (
                      <div key={sub.id} className="kb-card" style={{ padding: 20 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                              <span className={`kb-status-badge kb-status-${sub.status.replace(/\s+/g, "_")}`}>
                                {sub.status}
                              </span>
                              <span style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>
                                By <b>{sub.employee_name}</b> · {new Date(sub.created_at).toLocaleDateString()}
                              </span>
                            </div>
                            <h4 style={{ fontSize: 16, fontWeight: 750, margin: "0 0 4px 0" }}>{sub.title}</h4>
                            <span style={{ fontSize: 12, color: "#2563eb", fontWeight: 600 }}>
                              {sub.device_model} · {sub.device_category}
                            </span>
                          </div>

                          <button
                            className="kb-btn kb-btn-primary kb-btn-sm"
                            onClick={() => setReviewingSubmission(sub)}
                          >
                            Review & Publish →
                          </button>
                        </div>

                        <div style={{ marginTop: 12, background: "#f8fafc", padding: 12, borderRadius: 8 }}>
                          <div style={{ fontSize: 12, color: "#475569", marginBottom: 6 }}>
                            <b>Symptoms:</b> {sub.symptoms}
                          </div>
                          <div style={{ fontSize: 12, color: "#0f172a" }}>
                            <b>Proposed Solution:</b> {sub.final_solution}
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Contributor Leaderboard */}
            {stats?.contributors?.length > 0 && (
              <div style={{ marginBottom: 36 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 14px 0" }}>Employee Knowledge Contributors Leaderboard</h3>
                <div className="kb-card" style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                    <thead>
                      <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", color: "#64748b" }}>
                        <th style={{ padding: "12px 16px" }}>Employee</th>
                        <th style={{ padding: "12px 16px" }}>Total Submissions</th>
                        <th style={{ padding: "12px 16px" }}>Published to KB</th>
                        <th style={{ padding: "12px 16px" }}>Approved</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.contributors.map((c: any) => (
                        <tr key={c.employee_id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "12px 16px", fontWeight: 600 }}>{c.employee_name}</td>
                          <td style={{ padding: "12px 16px" }}>{c.total_submissions}</td>
                          <td style={{ padding: "12px 16px", color: "#059669", fontWeight: 700 }}>{c.published_count}</td>
                          <td style={{ padding: "12px 16px", color: "#2563eb" }}>{c.approved_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Article Feedback from Technicians */}
            {feedbackList.length > 0 && (
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 14px 0" }}>Recent Technician Feedback</h3>
                <div className="kb-card" style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                    <thead>
                      <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", color: "#64748b" }}>
                        <th style={{ padding: "12px 16px" }}>Article</th>
                        <th style={{ padding: "12px 16px" }}>Helpful?</th>
                        <th style={{ padding: "12px 16px" }}>Feedback Notes</th>
                        <th style={{ padding: "12px 16px" }}>Technician</th>
                        <th style={{ padding: "12px 16px" }}>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feedbackList.slice(0, 15).map((f) => (
                        <tr key={f.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "12px 16px", fontWeight: 600 }}>{f.article_title}</td>
                          <td style={{ padding: "12px 16px" }}>
                            {f.is_helpful ? (
                              <span style={{ color: "#16a34a", fontWeight: 700 }}>👍 Yes</span>
                            ) : (
                              <span style={{ color: "#dc2626", fontWeight: 700 }}>👎 No</span>
                            )}
                          </td>
                          <td style={{ padding: "12px 16px", color: "#475569" }}>{f.feedback_text || "—"}</td>
                          <td style={{ padding: "12px 16px" }}>{f.submitted_by_name}</td>
                          <td style={{ padding: "12px 16px", color: "#64748b" }}>{new Date(f.created_at).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* MODAL: DEVICE DETAILS VIEW (Overview | Installation | Troubleshooting | Documents) */}
      {/* ========================================================================= */}
      {selectedDevice && (
        <div className="kb-modal-backdrop" onClick={() => setSelectedDevice(null)}>
          <div className="kb-modal kb-modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="kb-modal-header">
              <div>
                <small style={{ color: "#2563eb", fontWeight: 750, textTransform: "uppercase" }}>
                  {selectedDevice.category_name} · Model: {selectedDevice.model_number}
                </small>
                <h3>{selectedDevice.name}</h3>
              </div>
              <button className="kb-modal-close" onClick={() => setSelectedDevice(null)}>
                ×
              </button>
            </div>

            {/* 4 Dedicated Tabs */}
            <div style={{ padding: "0 24px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
              <div className="kb-detail-tabs" style={{ margin: 0 }}>
                <button
                  className={`kb-detail-tab-btn ${deviceDetailTab === "overview" ? "active" : ""}`}
                  onClick={() => setDeviceDetailTab("overview")}
                >
                  Overview & Specs
                </button>
                <button
                  className={`kb-detail-tab-btn ${deviceDetailTab === "installation" ? "active" : ""}`}
                  onClick={() => setDeviceDetailTab("installation")}
                >
                  Installation Guides ({(selectedDevice as any).relatedGuides?.length || 0})
                </button>
                <button
                  className={`kb-detail-tab-btn ${deviceDetailTab === "troubleshooting" ? "active" : ""}`}
                  onClick={() => setDeviceDetailTab("troubleshooting")}
                >
                  Troubleshooting ({(selectedDevice as any).relatedTb?.length || 0})
                </button>
                <button
                  className={`kb-detail-tab-btn ${deviceDetailTab === "documents" ? "active" : ""}`}
                  onClick={() => setDeviceDetailTab("documents")}
                >
                  Technical Documents & QR
                </button>
              </div>
            </div>

            <div className="kb-modal-body">
              {/* TAB 1: OVERVIEW */}
              {deviceDetailTab === "overview" && (
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: 24, marginBottom: 24 }}>
                    <img
                      src={selectedDevice.image_url || "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=600&q=80"}
                      alt={selectedDevice.name}
                      style={{ width: "100%", height: 180, objectFit: "cover", borderRadius: 12, border: "1px solid #e2e8f0" }}
                    />
                    <div>
                      <h4 style={{ fontSize: 16, fontWeight: 750, margin: "0 0 8px 0" }}>Description</h4>
                      <p style={{ fontSize: 13, color: "#334155", lineHeight: 1.6, margin: "0 0 16px 0" }}>
                        {selectedDevice.description || "Official Techomie hardware module."}
                      </p>
                      <div style={{ display: "flex", gap: 12 }}>
                        <button
                          className="kb-btn kb-btn-outline kb-btn-sm"
                          onClick={() => setViewingQrDevice(selectedDevice)}
                        >
                          📷 View Device QR Code
                        </button>
                        {selectedDevice.pdf_manual_url && (
                          <a
                            href={selectedDevice.pdf_manual_url}
                            target="_blank"
                            rel="noreferrer"
                            className="kb-btn kb-btn-outline kb-btn-sm"
                          >
                            📄 Download PDF Manual
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Safety Precautions Warning */}
                  {selectedDevice.safety_precautions && (
                    <div className="kb-alert-box kb-alert-warning">
                      <span style={{ fontSize: 20 }}>⚠️</span>
                      <div>
                        <b>Safety Precautions:</b>
                        <p style={{ margin: "4px 0 0 0", fontSize: 12.5, whiteSpace: "pre-line" }}>
                          {selectedDevice.safety_precautions}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Connection & Wiring Details */}
                  {selectedDevice.connection_details && (
                    <div style={{ marginBottom: 24 }}>
                      <h4 style={{ fontSize: 15, fontWeight: 750, margin: "0 0 8px 0" }}>Wiring & Terminal Connections</h4>
                      <pre style={{
                        background: "#0f172a",
                        color: "#38bdf8",
                        padding: 14,
                        borderRadius: 10,
                        fontSize: 12.5,
                        fontFamily: "monospace",
                        whiteSpace: "pre-wrap",
                        margin: 0
                      }}>
                        {selectedDevice.connection_details}
                      </pre>
                    </div>
                  )}

                  {/* Specifications Table */}
                  <div>
                    <h4 style={{ fontSize: 15, fontWeight: 750, margin: "0 0 10px 0" }}>Technical Specifications</h4>
                    {(() => {
                      try {
                        const specs = typeof selectedDevice.specifications === "string"
                          ? JSON.parse(selectedDevice.specifications)
                          : selectedDevice.specifications || {};
                        return (
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, border: "1px solid #e2e8f0", borderRadius: 8 }}>
                            <tbody>
                              {Object.entries(specs).map(([k, v], idx) => (
                                <tr key={idx} style={{ background: idx % 2 === 0 ? "#f8fafc" : "#ffffff", borderBottom: "1px solid #e2e8f0" }}>
                                  <td style={{ padding: "10px 14px", fontWeight: 700, color: "#475569", width: "40%" }}>{k}</td>
                                  <td style={{ padding: "10px 14px", color: "#0f172a" }}>{String(v)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        );
                      } catch {
                        return <p style={{ fontSize: 13, color: "#64748b" }}>Specifications unavailable</p>;
                      }
                    })()}
                  </div>
                </div>
              )}

              {/* TAB 2: INSTALLATION GUIDES LINKED */}
              {deviceDetailTab === "installation" && (
                <div>
                  {(selectedDevice as any).relatedGuides?.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 30, color: "#64748b" }}>
                      No installation guides currently linked to this device.
                    </div>
                  ) : (
                    <div className="kb-grid">
                      {(selectedDevice as any).relatedGuides.map((g: any) => (
                        <div
                          key={g.id}
                          className="kb-card"
                          style={{ cursor: "pointer", padding: 18 }}
                          onClick={() => {
                            setSelectedDevice(null);
                            openGuideModal(g.id);
                          }}
                        >
                          <span className="kb-card-model">{g.device_model}</span>
                          <h4 style={{ fontSize: 15, fontWeight: 750, margin: "4px 0 8px 0" }}>{g.title}</h4>
                          <span style={{ fontSize: 12, color: "#64748b" }}>⏱️ ~{g.estimated_time_minutes} mins · v{g.version}.0</span>
                          <span style={{ color: "#2563eb", fontWeight: 700, fontSize: 12, display: "block", marginTop: 12 }}>Open Step-by-Step Procedure →</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: TROUBLESHOOTING LINKED */}
              {deviceDetailTab === "troubleshooting" && (
                <div>
                  {(selectedDevice as any).relatedTb?.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 30, color: "#64748b" }}>
                      No troubleshooting problems documented for this model yet.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {(selectedDevice as any).relatedTb.map((t: any) => (
                        <div
                          key={t.id}
                          className={`kb-card kb-tb-card severity-${t.severity}`}
                          style={{ cursor: "pointer", padding: 18 }}
                          onClick={() => {
                            setSelectedDevice(null);
                            openArticleModal(t.id);
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                            <span className="kb-card-model">{t.device_model}</span>
                            <span className={`kb-severity-badge ${t.severity}`}>{t.severity}</span>
                          </div>
                          <h4 style={{ fontSize: 15, fontWeight: 750, margin: "0 0 6px 0" }}>{t.title}</h4>
                          <p style={{ fontSize: 12.5, color: "#475569", margin: 0 }}><b>Symptoms:</b> {t.symptoms.slice(0, 150)}...</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: TECHNICAL DOCUMENTS */}
              {deviceDetailTab === "documents" && (
                <div>
                  <div className="kb-grid">
                    <div className="kb-card" style={{ padding: 20 }}>
                      <div style={{ fontSize: 32, marginBottom: 8 }}>📄</div>
                      <h4 style={{ fontSize: 15, fontWeight: 750, margin: "0 0 4px 0" }}>PDF Installation Manual</h4>
                      <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px 0" }}>
                        {selectedDevice.pdf_manual_name || "Factory specification manual & dimensions."}
                      </p>
                      {selectedDevice.pdf_manual_url ? (
                        <a
                          href={selectedDevice.pdf_manual_url}
                          target="_blank"
                          rel="noreferrer"
                          className="kb-btn kb-btn-primary kb-btn-sm"
                        >
                          View PDF Manual
                        </a>
                      ) : (
                        <span style={{ fontSize: 11, color: "#94a3b8" }}>Manual not uploaded yet</span>
                      )}
                    </div>

                    <div className="kb-card" style={{ padding: 20 }}>
                      <div style={{ fontSize: 32, marginBottom: 8 }}>⚡</div>
                      <h4 style={{ fontSize: 15, fontWeight: 750, margin: "0 0 4px 0" }}>Wiring Schematic</h4>
                      <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px 0" }}>
                        High-resolution electrical wiring and connection diagram.
                      </p>
                      {selectedDevice.wiring_diagram_url ? (
                        <a
                          href={selectedDevice.wiring_diagram_url}
                          target="_blank"
                          rel="noreferrer"
                          className="kb-btn kb-btn-outline kb-btn-sm"
                        >
                          View Diagram
                        </a>
                      ) : (
                        <span style={{ fontSize: 11, color: "#94a3b8" }}>Diagram not uploaded yet</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="kb-modal-footer">
              <button className="kb-btn kb-btn-outline" onClick={() => setSelectedDevice(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: STEP-BY-STEP INSTALLATION GUIDE VIEWER */}
      {/* ========================================================================= */}
      {selectedGuide && (
        <div className="kb-modal-backdrop" onClick={() => setSelectedGuide(null)}>
          <div className="kb-modal kb-modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="kb-modal-header">
              <div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                  <span className="kb-card-model">{selectedGuide.device_model} · {selectedGuide.device_category}</span>
                  <span style={{ fontSize: 11, background: "#f1f5f9", padding: "2px 6px", borderRadius: 4, fontWeight: 700 }}>
                    v{selectedGuide.version}.0
                  </span>
                </div>
                <h3>{selectedGuide.title}</h3>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button
                  className="kb-btn kb-btn-outline kb-btn-sm"
                  onClick={() => toggleSaveOffline(selectedGuide)}
                  title="Store guide locally for poor connectivity areas"
                >
                  {offlineGuides[selectedGuide.id] ? "💾 Saved Offline" : "💾 Save Offline"}
                </button>
                <button
                  className="kb-btn kb-btn-outline kb-btn-sm"
                  onClick={() => window.print()}
                >
                  🖨️ Print
                </button>
                <button className="kb-modal-close" onClick={() => setSelectedGuide(null)}>
                  ×
                </button>
              </div>
            </div>

            <div className="kb-modal-body">
              {/* Safety Precaution Banner */}
              {selectedGuide.safety_precautions && (
                <div className="kb-alert-box kb-alert-danger">
                  <span style={{ fontSize: 22 }}>⚠️</span>
                  <div>
                    <b>CRITICAL SAFETY PRECAUTION:</b>
                    <p style={{ margin: "4px 0 0 0", fontSize: 13, whiteSpace: "pre-line" }}>
                      {selectedGuide.safety_precautions}
                    </p>
                  </div>
                </div>
              )}

              {/* Tools & Materials Badges */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
                <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                  <b style={{ fontSize: 12, textTransform: "uppercase", color: "#64748b", display: "block", marginBottom: 8 }}>
                    🛠️ Required Tools
                  </b>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(() => {
                      try {
                        const tools = typeof selectedGuide.required_tools === "string"
                          ? JSON.parse(selectedGuide.required_tools)
                          : selectedGuide.required_tools || [];
                        return tools.map((t: string, i: number) => (
                          <span key={i} style={{ fontSize: 11, background: "#ffffff", border: "1px solid #cbd5e1", padding: "3px 8px", borderRadius: 6, fontWeight: 600 }}>
                            {t}
                          </span>
                        ));
                      } catch {
                        return <span style={{ fontSize: 12, color: "#64748b" }}>Standard electrician kit</span>;
                      }
                    })()}
                  </div>
                </div>

                <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                  <b style={{ fontSize: 12, textTransform: "uppercase", color: "#64748b", display: "block", marginBottom: 8 }}>
                    📦 Required Materials & Accessories
                  </b>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(() => {
                      try {
                        const mats = typeof selectedGuide.required_materials === "string"
                          ? JSON.parse(selectedGuide.required_materials)
                          : selectedGuide.required_materials || [];
                        return mats.map((m: string, i: number) => (
                          <span key={i} style={{ fontSize: 11, background: "#ffffff", border: "1px solid #cbd5e1", padding: "3px 8px", borderRadius: 6, fontWeight: 600 }}>
                            {m}
                          </span>
                        ));
                      } catch {
                        return <span style={{ fontSize: 12, color: "#64748b" }}>Standard supplied screws & anchors</span>;
                      }
                    })()}
                  </div>
                </div>
              </div>

              {/* Prerequisites */}
              {selectedGuide.prerequisites && (
                <div className="kb-alert-box kb-alert-info">
                  <span style={{ fontSize: 20 }}>ℹ️</span>
                  <div>
                    <b>Site Prerequisites:</b>
                    <p style={{ margin: "4px 0 0 0", fontSize: 12.5, whiteSpace: "pre-line" }}>
                      {selectedGuide.prerequisites}
                    </p>
                  </div>
                </div>
              )}

              {/* Step by Step Procedures */}
              <h4 style={{ fontSize: 17, fontWeight: 800, margin: "24px 0 16px 0" }}>
                Step-by-Step Installation Procedure ({selectedGuide.steps?.length || 0} Steps)
              </h4>

              {selectedGuide.steps?.map((step: KbInstallationStep) => (
                <div key={step.id} className="kb-step-card">
                  <div className="kb-step-header">
                    <div className="kb-step-num">{step.step_number}</div>
                    <h5 className="kb-step-title">{step.title}</h5>
                  </div>

                  <p className="kb-step-instructions">{step.instructions}</p>

                  {step.warning_message && (
                    <div className="kb-alert-box kb-alert-danger" style={{ margin: "10px 0" }}>
                      <span>⚠️</span>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>{step.warning_message}</span>
                    </div>
                  )}

                  {step.important_notes && (
                    <div className="kb-alert-box kb-alert-info" style={{ margin: "10px 0" }}>
                      <span>💡</span>
                      <span style={{ fontSize: 12.5 }}>{step.important_notes}</span>
                    </div>
                  )}

                  {step.image_url && (
                    <img src={step.image_url} alt={step.title} className="kb-step-image" />
                  )}
                </div>
              ))}

              {/* Interactive Testing & Commissioning Checklist */}
              {selectedGuide.testing_checklist && (
                <div className="kb-checklist-group">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                    <div>
                      <h4 style={{ fontSize: 15, fontWeight: 800, margin: 0 }}>
                        📋 Testing & Commissioning Checklist
                      </h4>
                      <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0 0" }}>
                        Tick off items on site before handing over to the customer.
                      </p>
                    </div>
                    {/* Completion progress */}
                    {(() => {
                      try {
                        const items = JSON.parse(selectedGuide.testing_checklist);
                        const total = items.length;
                        const checkedCount = items.filter((_: any, i: number) => checkedItems[`${selectedGuide.id}_${i}`]).length;
                        const pct = total ? Math.round((checkedCount / total) * 100) : 0;
                        return (
                          <div style={{ textAlign: "right" }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: pct === 100 ? "#10b981" : "#2563eb" }}>
                              {checkedCount} / {total} Checked ({pct}%)
                            </span>
                          </div>
                        );
                      } catch {
                        return null;
                      }
                    })()}
                  </div>

                  {(() => {
                    try {
                      const items = JSON.parse(selectedGuide.testing_checklist);
                      return (
                        <div>
                          {items.map((itemText: string, idx: number) => {
                            const key = `${selectedGuide.id}_${idx}`;
                            const isChecked = !!checkedItems[key];
                            return (
                              <label key={idx} className={`kb-checklist-item ${isChecked ? "checked" : ""}`}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleChecklistItem(key)}
                                />
                                <span>{itemText}</span>
                              </label>
                            );
                          })}
                        </div>
                      );
                    } catch {
                      return null;
                    }
                  })()}
                </div>
              )}

              {/* Common Mistakes & Handover */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 20 }}>
                {selectedGuide.common_mistakes && (
                  <div style={{ background: "#fff7ed", padding: 16, borderRadius: 10, border: "1px solid #ffedd5" }}>
                    <b style={{ color: "#c2410c", fontSize: 13, display: "block", marginBottom: 6 }}>
                      ⚠️ Common Mistakes to Avoid
                    </b>
                    <p style={{ fontSize: 12.5, color: "#7c2d12", margin: 0, whiteSpace: "pre-line", lineHeight: 1.5 }}>
                      {selectedGuide.common_mistakes}
                    </p>
                  </div>
                )}

                {selectedGuide.handover_procedure && (
                  <div style={{ background: "#f0fdf4", padding: 16, borderRadius: 10, border: "1px solid #dcfce7" }}>
                    <b style={{ color: "#15803d", fontSize: 13, display: "block", marginBottom: 6 }}>
                      🤝 Final Handover Procedure
                    </b>
                    <p style={{ fontSize: 12.5, color: "#14532d", margin: 0, whiteSpace: "pre-line", lineHeight: 1.5 }}>
                      {selectedGuide.handover_procedure}
                    </p>
                  </div>
                )}
              </div>

              {/* Helpful Feedback Voting Box */}
              <div className="kb-feedback-card">
                <h5 style={{ fontSize: 14, fontWeight: 750, margin: "0 0 6px 0" }}>Was this installation guide helpful?</h5>
                <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px 0" }}>Help us keep Techomie field procedures accurate and updated.</p>

                {feedbackSubmitted[selectedGuide.id] ? (
                  <div style={{ color: "#16a34a", fontWeight: 700, fontSize: 13 }}>
                    ✓ Thank you for submitting your feedback!
                  </div>
                ) : (
                  <div>
                    <div style={{ display: "flex", justifyContent: "center", gap: 12 }}>
                      <button
                        className="kb-btn kb-btn-outline kb-btn-sm"
                        onClick={() => handleFeedback("installation_guide", selectedGuide.id, selectedGuide.title, true)}
                      >
                        👍 Yes, it was clear
                      </button>
                      <button
                        className="kb-btn kb-btn-outline kb-btn-sm"
                        onClick={() => setShowFeedbackInput(true)}
                      >
                        👎 No, information is missing
                      </button>
                    </div>

                    {showFeedbackInput && (
                      <div style={{ marginTop: 14, maxWidth: 440, margin: "14px auto 0 auto" }}>
                        <textarea
                          rows={3}
                          placeholder="What information was missing or incorrect? Let us know..."
                          value={feedbackText}
                          onChange={(e) => setFeedbackText(e.target.value)}
                          style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                        />
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                          <button
                            className="kb-btn kb-btn-outline kb-btn-sm"
                            onClick={() => setShowFeedbackInput(false)}
                          >
                            Cancel
                          </button>
                          <button
                            className="kb-btn kb-btn-primary kb-btn-sm"
                            onClick={() => handleFeedback("installation_guide", selectedGuide.id, selectedGuide.title, false)}
                          >
                            Submit Feedback
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="kb-modal-footer">
              <button className="kb-btn kb-btn-outline" onClick={() => setSelectedGuide(null)}>
                Close Guide
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: TROUBLESHOOTING ARTICLE DETAIL VIEWER */}
      {/* ========================================================================= */}
      {selectedArticle && (
        <div className="kb-modal-backdrop" onClick={() => setSelectedArticle(null)}>
          <div className="kb-modal kb-modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="kb-modal-header">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span className="kb-card-model">{selectedArticle.device_model} · {selectedArticle.device_category}</span>
                  <span className={`kb-severity-badge ${selectedArticle.severity}`}>{selectedArticle.severity}</span>
                </div>
                <h3>{selectedArticle.title}</h3>
              </div>
              <button className="kb-modal-close" onClick={() => setSelectedArticle(null)}>
                ×
              </button>
            </div>

            <div className="kb-modal-body">
              {/* Symptoms */}
              <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: 16, marginBottom: 20 }}>
                <b style={{ color: "#991b1b", fontSize: 13, display: "block", marginBottom: 6 }}>
                  🚨 Observed Symptoms
                </b>
                <p style={{ fontSize: 13, color: "#7f1d1d", margin: 0, whiteSpace: "pre-line", lineHeight: 1.5 }}>
                  {selectedArticle.symptoms}
                </p>
              </div>

              {/* Possible Root Causes */}
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16, marginBottom: 20 }}>
                <b style={{ color: "#334155", fontSize: 13, display: "block", marginBottom: 6 }}>
                  🔍 Possible Root Causes
                </b>
                <p style={{ fontSize: 13, color: "#475569", margin: 0, whiteSpace: "pre-line", lineHeight: 1.5 }}>
                  {selectedArticle.possible_causes}
                </p>
              </div>

              {/* Diagnostic Procedure */}
              {selectedArticle.diagnostic_procedure && (
                <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: 16, marginBottom: 20 }}>
                  <b style={{ color: "#1e40af", fontSize: 13, display: "block", marginBottom: 6 }}>
                    🩺 Step-by-Step Diagnostic Procedure
                  </b>
                  <p style={{ fontSize: 13, color: "#1e3a8a", margin: 0, whiteSpace: "pre-line", lineHeight: 1.5 }}>
                    {selectedArticle.diagnostic_procedure}
                  </p>
                </div>
              )}

              {/* Official Solution */}
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: 18, marginBottom: 20 }}>
                <b style={{ color: "#166534", fontSize: 14, display: "block", marginBottom: 8 }}>
                  ✅ Verified Solution & Corrective Action
                </b>
                <p style={{ fontSize: 13.5, color: "#14532d", margin: 0, whiteSpace: "pre-line", lineHeight: 1.6 }}>
                  {selectedArticle.solution}
                </p>
              </div>

              {/* Required Tools & Precautions */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
                {selectedArticle.required_tools && (
                  <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                    <b style={{ fontSize: 12, color: "#64748b", textTransform: "uppercase", display: "block", marginBottom: 6 }}>
                      🛠️ Required Tools
                    </b>
                    <span style={{ fontSize: 13, color: "#334155" }}>{selectedArticle.required_tools}</span>
                  </div>
                )}

                {selectedArticle.escalation_instructions && (
                  <div style={{ background: "#fffbeb", padding: 14, borderRadius: 10, border: "1px solid #fde68a" }}>
                    <b style={{ fontSize: 12, color: "#92400e", textTransform: "uppercase", display: "block", marginBottom: 6 }}>
                      📞 Escalation Procedure
                    </b>
                    <span style={{ fontSize: 12.5, color: "#78350f" }}>{selectedArticle.escalation_instructions}</span>
                  </div>
                )}
              </div>

              {/* Link to Installation Guide if available */}
              {selectedArticle.guide_id && (
                <div className="kb-card" style={{ padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                  <div>
                    <span style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>Related Installation Guide</span>
                    <h5 style={{ fontSize: 14, fontWeight: 750, margin: "2px 0 0 0" }}>{selectedArticle.guide_title || "Official Device Installation Procedure"}</h5>
                  </div>
                  <button
                    className="kb-btn kb-btn-outline kb-btn-sm"
                    onClick={() => {
                      setSelectedArticle(null);
                      openGuideModal(selectedArticle.guide_id);
                    }}
                  >
                    Open Installation Guide →
                  </button>
                </div>
              )}

              {/* Helpful Voting Box */}
              <div className="kb-feedback-card">
                <h5 style={{ fontSize: 14, fontWeight: 750, margin: "0 0 6px 0" }}>Did this solution solve the problem?</h5>
                {feedbackSubmitted[selectedArticle.id] ? (
                  <div style={{ color: "#16a34a", fontWeight: 700, fontSize: 13 }}>
                    ✓ Thank you for submitting your feedback!
                  </div>
                ) : (
                  <div>
                    <div style={{ display: "flex", justifyContent: "center", gap: 12 }}>
                      <button
                        className="kb-btn kb-btn-outline kb-btn-sm"
                        onClick={() => handleFeedback("troubleshooting_article", selectedArticle.id, selectedArticle.title, true)}
                      >
                        👍 Yes, issue resolved
                      </button>
                      <button
                        className="kb-btn kb-btn-outline kb-btn-sm"
                        onClick={() => setShowFeedbackInput(true)}
                      >
                        👎 No, didn't work
                      </button>
                    </div>

                    {showFeedbackInput && (
                      <div style={{ marginTop: 14, maxWidth: 440, margin: "14px auto 0 auto" }}>
                        <textarea
                          rows={3}
                          placeholder="What failed or what happened when you tried this solution?"
                          value={feedbackText}
                          onChange={(e) => setFeedbackText(e.target.value)}
                          style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                        />
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                          <button
                            className="kb-btn kb-btn-outline kb-btn-sm"
                            onClick={() => setShowFeedbackInput(false)}
                          >
                            Cancel
                          </button>
                          <button
                            className="kb-btn kb-btn-primary kb-btn-sm"
                            onClick={() => handleFeedback("troubleshooting_article", selectedArticle.id, selectedArticle.title, false)}
                          >
                            Submit Feedback
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="kb-modal-footer">
              <button className="kb-btn kb-btn-outline" onClick={() => setSelectedArticle(null)}>
                Close Article
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: QR CODE GENERATOR & PRINT BADGE */}
      {/* ========================================================================= */}
      {viewingQrDevice && (
        <div className="kb-modal-backdrop" onClick={() => setViewingQrDevice(null)}>
          <div className="kb-modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="kb-modal-header">
              <h3>Device QR Code Badge</h3>
              <button className="kb-modal-close" onClick={() => setViewingQrDevice(null)}>
                ×
              </button>
            </div>
            <div className="kb-modal-body" style={{ textAlign: "center" }}>
              <div className="kb-qr-badge">
                <div style={{ fontWeight: 800, fontSize: 14, letterSpacing: "0.1em", color: "#2563eb", marginBottom: 6 }}>
                  TECHOMIE VERIFIED HARDWARE
                </div>
                <h4 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 4px 0" }}>{viewingQrDevice.name}</h4>
                <span style={{ fontSize: 12, color: "#64748b", marginBottom: 16, display: "block" }}>
                  Model: {viewingQrDevice.model_number}
                </span>

                <div className="kb-qr-box">
                  {/* High quality SVG QR Code representation */}
                  <svg width="140" height="140" viewBox="0 0 100 100">
                    <rect width="100" height="100" fill="#ffffff" />
                    {/* Corner Position Markers */}
                    <rect x="5" y="5" width="25" height="25" fill="#0f172a" rx="2" />
                    <rect x="8" y="8" width="19" height="19" fill="#ffffff" rx="1" />
                    <rect x="12" y="12" width="11" height="11" fill="#2563eb" rx="1" />

                    <rect x="70" y="5" width="25" height="25" fill="#0f172a" rx="2" />
                    <rect x="73" y="8" width="19" height="19" fill="#ffffff" rx="1" />
                    <rect x="77" y="12" width="11" height="11" fill="#2563eb" rx="1" />

                    <rect x="5" y="70" width="25" height="25" fill="#0f172a" rx="2" />
                    <rect x="8" y="73" width="19" height="19" fill="#ffffff" rx="1" />
                    <rect x="12" y="77" width="11" height="11" fill="#2563eb" rx="1" />

                    {/* Data pattern blocks */}
                    <rect x="36" y="8" width="8" height="8" fill="#0f172a" />
                    <rect x="48" y="16" width="6" height="6" fill="#0f172a" />
                    <rect x="58" y="8" width="6" height="6" fill="#0f172a" />
                    <rect x="36" y="24" width="6" height="6" fill="#0f172a" />
                    <rect x="46" y="28" width="10" height="6" fill="#0f172a" />

                    <rect x="8" y="36" width="6" height="6" fill="#0f172a" />
                    <rect x="18" y="44" width="8" height="6" fill="#0f172a" />
                    <rect x="8" y="54" width="6" height="6" fill="#0f172a" />

                    <rect x="36" y="40" width="28" height="28" fill="#2563eb" rx="3" />
                    <rect x="40" y="44" width="20" height="20" fill="#ffffff" rx="2" />
                    <text x="50" y="58" fontSize="10" fontWeight="bold" textAnchor="middle" fill="#2563eb">TF</text>

                    <rect x="72" y="36" width="8" height="8" fill="#0f172a" />
                    <rect x="84" y="42" width="6" height="10" fill="#0f172a" />
                    <rect x="74" y="56" width="16" height="6" fill="#0f172a" />

                    <rect x="36" y="74" width="12" height="6" fill="#0f172a" />
                    <rect x="52" y="78" width="8" height="8" fill="#0f172a" />
                    <rect x="40" y="86" width="8" height="6" fill="#0f172a" />

                    <rect x="72" y="72" width="8" height="8" fill="#0f172a" />
                    <rect x="84" y="74" width="6" height="12" fill="#0f172a" />
                    <rect x="76" y="86" width="12" height="6" fill="#0f172a" />
                  </svg>
                </div>

                <div style={{ fontSize: 11, fontFamily: "monospace", color: "#64748b", background: "#f1f5f9", padding: "4px 10px", borderRadius: 6 }}>
                  {viewingQrDevice.qr_code_data || `TECHOMIE-DEV-${viewingQrDevice.model_number}`}
                </div>
                <p style={{ fontSize: 11.5, color: "#64748b", margin: "12px 0 0 0" }}>
                  Technicians can scan this QR code with a smartphone camera at the customer site to instantly launch the installation procedure.
                </p>
              </div>
            </div>
            <div className="kb-modal-footer">
              <button className="kb-btn kb-btn-outline" onClick={() => window.print()}>
                🖨️ Print Label Badge
              </button>
              <button className="kb-btn kb-btn-primary" onClick={() => setViewingQrDevice(null)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADMIN REVIEW & PUBLISH SUBMISSION */}
      {/* ========================================================================= */}
      {reviewingSubmission && (
        <div className="kb-modal-backdrop" onClick={() => setReviewingSubmission(null)}>
          <div className="kb-modal kb-modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="kb-modal-header">
              <div>
                <small style={{ color: "#2563eb", fontWeight: 750 }}>
                  Submitted by {reviewingSubmission.employee_name}
                </small>
                <h3>Review & Publish Field Solution</h3>
              </div>
              <button className="kb-modal-close" onClick={() => setReviewingSubmission(null)}>
                ×
              </button>
            </div>

            <div className="kb-modal-body">
              <div className="kb-form-group">
                <label>Problem Title</label>
                <input
                  type="text"
                  value={reviewingSubmission.title}
                  onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, title: e.target.value })}
                />
              </div>

              <div className="kb-form-row">
                <div className="kb-form-group">
                  <label>Device Category</label>
                  <select
                    value={reviewingSubmission.device_category}
                    onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, device_category: e.target.value })}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="kb-form-group">
                  <label>Device Model</label>
                  <input
                    type="text"
                    value={reviewingSubmission.device_model}
                    onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, device_model: e.target.value })}
                  />
                </div>
              </div>

              <div className="kb-form-group">
                <label>Symptoms</label>
                <textarea
                  rows={2}
                  value={reviewingSubmission.symptoms}
                  onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, symptoms: e.target.value })}
                />
              </div>

              <div className="kb-form-group">
                <label>Possible Root Cause</label>
                <textarea
                  rows={2}
                  value={reviewingSubmission.possible_cause || ""}
                  onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, possible_cause: e.target.value })}
                />
              </div>

              <div className="kb-form-group">
                <label>Diagnostic Steps</label>
                <textarea
                  rows={2}
                  value={reviewingSubmission.troubleshooting_steps || ""}
                  onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, troubleshooting_steps: e.target.value })}
                />
              </div>

              <div className="kb-form-group">
                <label>Final Verified Solution (Company Standard)</label>
                <textarea
                  rows={4}
                  value={reviewingSubmission.final_solution}
                  onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, final_solution: e.target.value })}
                />
              </div>

              <div className="kb-form-group">
                <label>Admin Review Feedback / Internal Notes</label>
                <input
                  type="text"
                  placeholder="Notes for the technician or engineering team..."
                  value={reviewingSubmission.admin_notes || ""}
                  onChange={(e) => setReviewingSubmission({ ...reviewingSubmission, admin_notes: e.target.value })}
                />
              </div>
            </div>

            <div className="kb-modal-footer">
              <button
                className="kb-btn kb-btn-danger"
                onClick={async () => {
                  const reason = prompt("Reason for rejection / requesting correction:");
                  if (!reason) return;
                  await fetch(`/api/kb/submissions/${reviewingSubmission.id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      status: "Rejected",
                      rejection_reason: reason,
                    }),
                  });
                  showToast("Submission returned to technician.");
                  setReviewingSubmission(null);
                  fetchSubmissions();
                  fetchData();
                }}
              >
                Reject / Request Info
              </button>

              <button
                className="kb-btn kb-btn-outline"
                onClick={async () => {
                  await fetch(`/api/kb/submissions/${reviewingSubmission.id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      ...reviewingSubmission,
                      status: "Approved",
                    }),
                  });
                  showToast("Submission approved (not yet published).");
                  setReviewingSubmission(null);
                  fetchSubmissions();
                }}
              >
                Approve (Internal)
              </button>

              <button
                className="kb-btn kb-btn-success"
                onClick={async () => {
                  const res = await fetch(`/api/kb/submissions/${reviewingSubmission.id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      ...reviewingSubmission,
                      status: "Published",
                      publish_as_article: true,
                    }),
                  });
                  if (res.ok) {
                    showToast("Published to Official Company Troubleshooting Database!");
                    setReviewingSubmission(null);
                    fetchSubmissions();
                    fetchData();
                  } else {
                    showToast("Failed to publish");
                  }
                }}
              >
                ✓ Approve & Publish as Official Solution
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: OFFLINE SAVED GUIDES DRAWER */}
      {/* ========================================================================= */}
      {showOfflineModal && (
        <div className="kb-modal-backdrop" onClick={() => setShowOfflineModal(false)}>
          <div className="kb-modal" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div className="kb-modal-header">
              <h3>💾 Offline Saved Installation Guides</h3>
              <button className="kb-modal-close" onClick={() => setShowOfflineModal(false)}>
                ×
              </button>
            </div>
            <div className="kb-modal-body">
              <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px 0" }}>
                These guides are stored in your device's local memory and can be accessed at remote customer sites with no cellular reception.
              </p>
              {Object.keys(offlineGuides).length === 0 ? (
                <div style={{ textAlign: "center", padding: 24, color: "#94a3b8" }}>
                  No guides saved offline yet. Click "Save Offline" on any guide to store it locally.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {Object.values(offlineGuides).map((g: any) => (
                    <div
                      key={g.id}
                      className="kb-card"
                      style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}
                    >
                      <div>
                        <b style={{ fontSize: 14 }}>{g.title}</b>
                        <small style={{ display: "block", color: "#2563eb", marginTop: 2 }}>{g.device_model} · {g.device_category}</small>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          className="kb-btn kb-btn-primary kb-btn-sm"
                          onClick={() => {
                            setShowOfflineModal(false);
                            openGuideModal(g.id);
                          }}
                        >
                          Open
                        </button>
                        <button
                          className="kb-btn kb-btn-danger kb-btn-sm"
                          onClick={() => toggleSaveOffline(g)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="kb-modal-footer">
              <button className="kb-btn kb-btn-outline" onClick={() => setShowOfflineModal(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADMIN ADD NEW DEVICE */}
      {/* ========================================================================= */}
      {showAddDeviceModal && (
        <AddDeviceModal
          categories={categories}
          onClose={() => setShowAddDeviceModal(false)}
          onSuccess={() => {
            setShowAddDeviceModal(false);
            showToast("New device added to catalogue!");
            fetchData();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADMIN ADD INSTALLATION GUIDE */}
      {/* ========================================================================= */}
      {showAddGuideModal && (
        <AddGuideModal
          categories={categories}
          devices={devices}
          onClose={() => setShowAddGuideModal(false)}
          onSuccess={() => {
            setShowAddGuideModal(false);
            showToast("Installation guide published!");
            fetchData();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADMIN ADD CATEGORY */}
      {/* ========================================================================= */}
      {showAddCategoryModal && (
        <AddCategoryModal
          onClose={() => setShowAddCategoryModal(false)}
          onSuccess={() => {
            setShowAddCategoryModal(false);
            showToast("Category created!");
            fetchData();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADMIN ADD TROUBLESHOOTING ARTICLE */}
      {/* ========================================================================= */}
      {showAddArticleModal && (
        <AddArticleModal
          categories={categories}
          devices={devices}
          onClose={() => setShowAddArticleModal(false)}
          onSuccess={() => {
            setShowAddArticleModal(false);
            showToast("Troubleshooting article published!");
            fetchData();
          }}
        />
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Sub-components: Add Device Modal
// -----------------------------------------------------------------------------
function AddDeviceModal({ categories, onClose, onSuccess }: { categories: KbCategory[]; onClose: () => void; onSuccess: () => void }) {
  const [name, setName] = useState("");
  const [modelNumber, setModelNumber] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id || "cat-smart-switches");
  const [manufacturer, setManufacturer] = useState("Techomie");
  const [imageUrl, setImageUrl] = useState("");
  const [description, setDescription] = useState("");
  const [specifications, setSpecifications] = useState("");
  const [safetyPrecautions, setSafetyPrecautions] = useState("");
  const [connectionDetails, setConnectionDetails] = useState("");
  const [pdfManualUrl, setPdfManualUrl] = useState("");
  const [pdfManualName, setPdfManualName] = useState("");
  const [wiringDiagramUrl, setWiringDiagramUrl] = useState("");
  const [wiringDiagramName, setWiringDiagramName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!name.trim() || !modelNumber.trim()) {
      alert("Name and Model Number are required");
      return;
    }
    setSubmitting(true);
    try {
      const catObj = categories.find((c) => c.id === categoryId);
      const res = await fetch("/api/kb/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          model_number: modelNumber.trim(),
          category_id: categoryId,
          category_name: catObj?.name || "Smart Switches",
          manufacturer: manufacturer.trim(),
          image_url: imageUrl.trim() || null,
          description: description.trim() || null,
          specifications: specifications.trim() ? JSON.parse(specifications) : {},
          safety_precautions: safetyPrecautions.trim() || null,
          connection_details: connectionDetails.trim() || null,
          pdf_manual_url: pdfManualUrl.trim() || null,
          pdf_manual_name: pdfManualName.trim() || null,
          wiring_diagram_url: wiringDiagramUrl.trim() || null,
          wiring_diagram_name: wiringDiagramName.trim() || null,
        }),
      });
      if (res.ok) {
        onSuccess();
      } else {
        const d = await res.json();
        alert(d.error || "Failed to create device");
      }
    } catch (err: any) {
      alert(err.message || "Failed to create device");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <div className="kb-modal kb-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="kb-modal-header">
          <h3>Add New Device to Catalogue</h3>
          <button className="kb-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="kb-modal-body">
          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>Device Name *</label>
              <input type="text" placeholder="E.g. Noviq Touch Pro 4-Gang Smart Switch" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="kb-form-group">
              <label>Model Number *</label>
              <input type="text" placeholder="E.g. NQ-SW4-ZB" value={modelNumber} onChange={(e) => setModelNumber(e.target.value)} />
            </div>
          </div>

          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>Category</label>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="kb-form-group">
              <label>Manufacturer / Brand</label>
              <input type="text" placeholder="Techomie / Noviq" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} />
            </div>
          </div>

          <div className="kb-form-group">
            <label>Device Image URL</label>
            <input type="text" placeholder="https://..." value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
          </div>

          <div className="kb-form-group">
            <label>Description</label>
            <textarea rows={2} placeholder="Hardware overview and key specifications..." value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          <div className="kb-form-group">
            <label>Technical Specifications (JSON format)</label>
            <textarea
              rows={3}
              placeholder='{"Voltage": "230V AC", "Wireless": "Zigbee 3.0", "Max Load": "600W"}'
              value={specifications}
              onChange={(e) => setSpecifications(e.target.value)}
            />
          </div>

          <div className="kb-form-group">
            <label>Wiring & Terminal Details</label>
            <textarea rows={2} placeholder="Terminal L: Phase, Terminal N: Neutral, L1-L4: Switched loads..." value={connectionDetails} onChange={(e) => setConnectionDetails(e.target.value)} />
          </div>

          <div className="kb-form-group">
            <label>Safety Precautions</label>
            <textarea rows={2} placeholder="Turn off MCB prior to installation..." value={safetyPrecautions} onChange={(e) => setSafetyPrecautions(e.target.value)} />
          </div>

          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>PDF Manual URL (Optional)</label>
              <input type="text" placeholder="/docs/manual.pdf" value={pdfManualUrl} onChange={(e) => setPdfManualUrl(e.target.value)} />
            </div>
            <div className="kb-form-group">
              <label>PDF Manual Filename</label>
              <input type="text" placeholder="NQ-SW4-ZB_Manual.pdf" value={pdfManualName} onChange={(e) => setPdfManualName(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="kb-modal-footer">
          <button className="kb-btn kb-btn-outline" onClick={onClose}>Cancel</button>
          <button className="kb-btn kb-btn-primary" disabled={submitting} onClick={handleSubmit}>
            {submitting ? "Saving..." : "Save Device"}
          </button>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Sub-components: Add Guide Modal
// -----------------------------------------------------------------------------
function AddGuideModal({ categories, devices, onClose, onSuccess }: { categories: KbCategory[]; devices: KbDevice[]; onClose: () => void; onSuccess: () => void }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(categories[0]?.name || "Smart Switches");
  const [deviceModel, setDeviceModel] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [estimatedTime, setEstimatedTime] = useState(30);
  const [requiredTools, setRequiredTools] = useState("Tester, Screwdriver #1, Wire stripper, Multimeter");
  const [requiredMaterials, setRequiredMaterials] = useState("Wall plugs, M4 screws, Insulation tape");
  const [safetyPrecautions, setSafetyPrecautions] = useState("Disconnect MCB mains before terminal wiring!");
  const [prerequisites, setPrerequisites] = useState("Zigbee Gateway active and paired with network.");
  const [commonMistakes, setCommonMistakes] = useState("Connecting Live wire to load terminal; overtightening brass screws.");
  const [handover, setHandover] = useState("Demonstrate mobile app toggle and physical touch to customer.");
  const [checklist, setChecklist] = useState("Verify 0V with multimeter\nPhase and Neutral terminated correctly\nFaceplate clicked securely\nApp discovery confirmed");

  // Step builder
  const [steps, setSteps] = useState([
    { step_number: 1, title: "Isolate Electrical Supply", instructions: "Turn off MCB breaker and confirm 0V with voltage tester." },
    { step_number: 2, title: "Wire Terminals", instructions: "Connect Line to L, Neutral to N, and loads to L1-L4." },
    { step_number: 3, title: "Mount and Test", instructions: "Fasten screws to wall box and test touch buttons." },
  ]);

  const addStep = () => {
    setSteps((prev) => [
      ...prev,
      { step_number: prev.length + 1, title: `Step ${prev.length + 1}`, instructions: "" },
    ]);
  };

  const removeStep = (index: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, step_number: i + 1 })));
  };

  const handleDeviceChange = (devId: string) => {
    setDeviceId(devId);
    const d = devices.find((x) => x.id === devId);
    if (d) {
      setDeviceModel(d.model_number);
      setCategory(d.category_name);
      if (!title) setTitle(`Complete Installation Guide for ${d.name}`);
    }
  };

  const handleSubmit = async () => {
    if (!title.trim() || !deviceModel.trim()) {
      alert("Title and Device Model are required");
      return;
    }
    const toolsArr = requiredTools.split(",").map((s) => s.trim()).filter(Boolean);
    const matsArr = requiredMaterials.split(",").map((s) => s.trim()).filter(Boolean);
    const checkArr = checklist.split("\n").map((s) => s.trim()).filter(Boolean);

    try {
      const res = await fetch("/api/kb/guides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_id: deviceId || null,
          device_category: category,
          device_model: deviceModel,
          title: title.trim(),
          estimated_time_minutes: estimatedTime,
          required_tools: toolsArr,
          required_materials: matsArr,
          prerequisites,
          safety_precautions: safetyPrecautions,
          common_mistakes: commonMistakes,
          handover_procedure: handover,
          testing_checklist: checkArr,
          steps,
        }),
      });
      if (res.ok) {
        onSuccess();
      } else {
        const d = await res.json();
        alert(d.error || "Failed to create guide");
      }
    } catch (err: any) {
      alert(err.message || "Failed to create guide");
    }
  };

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <div className="kb-modal kb-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="kb-modal-header">
          <h3>Create New Installation Guide</h3>
          <button className="kb-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="kb-modal-body">
          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>Select Device (Optional)</label>
              <select value={deviceId} onChange={(e) => handleDeviceChange(e.target.value)}>
                <option value="">-- Choose from catalogue --</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.model_number})</option>
                ))}
              </select>
            </div>
            <div className="kb-form-group">
              <label>Device Model *</label>
              <input type="text" placeholder="E.g. NQ-SW4-ZB" value={deviceModel} onChange={(e) => setDeviceModel(e.target.value)} />
            </div>
          </div>

          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="kb-form-group">
              <label>Estimated Time (Minutes)</label>
              <input type="number" value={estimatedTime} onChange={(e) => setEstimatedTime(Number(e.target.value))} />
            </div>
          </div>

          <div className="kb-form-group">
            <label>Guide Title *</label>
            <input type="text" placeholder="E.g. Complete Installation & Commissioning Guide for Noviq Switch" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="kb-form-group">
            <label>Safety Precautions (Caution banner)</label>
            <textarea rows={2} value={safetyPrecautions} onChange={(e) => setSafetyPrecautions(e.target.value)} />
          </div>

          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>Required Tools (comma separated)</label>
              <input type="text" value={requiredTools} onChange={(e) => setRequiredTools(e.target.value)} />
            </div>
            <div className="kb-form-group">
              <label>Required Materials (comma separated)</label>
              <input type="text" value={requiredMaterials} onChange={(e) => setRequiredMaterials(e.target.value)} />
            </div>
          </div>

          <div className="kb-form-group">
            <label>Testing & Commissioning Checklist Items (1 item per line)</label>
            <textarea rows={3} value={checklist} onChange={(e) => setChecklist(e.target.value)} />
          </div>

          {/* Steps Editor */}
          <div style={{ marginTop: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <b style={{ fontSize: 14 }}>Installation Steps ({steps.length})</b>
              <button className="kb-btn kb-btn-outline kb-btn-sm" onClick={addStep}>+ Add Step</button>
            </div>
            {steps.map((s, idx) => (
              <div key={idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", padding: 14, borderRadius: 10, marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>Step {s.step_number}</span>
                  {steps.length > 1 && (
                    <button className="kb-btn kb-btn-danger kb-btn-sm" onClick={() => removeStep(idx)}>Remove</button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Step title"
                  value={s.title}
                  onChange={(e) => {
                    const up = [...steps];
                    up[idx].title = e.target.value;
                    setSteps(up);
                  }}
                  style={{ width: "100%", marginBottom: 8, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
                />
                <textarea
                  rows={2}
                  placeholder="Detailed instructions..."
                  value={s.instructions}
                  onChange={(e) => {
                    const up = [...steps];
                    up[idx].instructions = e.target.value;
                    setSteps(up);
                  }}
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="kb-modal-footer">
          <button className="kb-btn kb-btn-outline" onClick={onClose}>Cancel</button>
          <button className="kb-btn kb-btn-primary" onClick={handleSubmit}>Publish Installation Guide</button>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Sub-components: Add Category Modal
// -----------------------------------------------------------------------------
function AddCategoryModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("📦");
  const [description, setDescription] = useState("");

  const handleSubmit = async () => {
    if (!name.trim()) return;
    try {
      const res = await fetch("/api/kb/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), icon, description }),
      });
      if (res.ok) {
        onSuccess();
      } else {
        const d = await res.json();
        alert(d.error || "Failed to create category");
      }
    } catch (err: any) {
      alert(err.message || "Failed");
    }
  };

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <div className="kb-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="kb-modal-header">
          <h3>Add Device Category</h3>
          <button className="kb-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="kb-modal-body">
          <div className="kb-form-group">
            <label>Category Name *</label>
            <input type="text" placeholder="E.g. Smart Radiators" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="kb-form-group">
            <label>Icon Emoji</label>
            <input type="text" placeholder="⚡, 🔒, 📹, 📦" value={icon} onChange={(e) => setIcon(e.target.value)} />
          </div>
          <div className="kb-form-group">
            <label>Description</label>
            <textarea rows={2} placeholder="Category description..." value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
        <div className="kb-modal-footer">
          <button className="kb-btn kb-btn-outline" onClick={onClose}>Cancel</button>
          <button className="kb-btn kb-btn-primary" onClick={handleSubmit}>Create Category</button>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Sub-components: Add Article Modal
// -----------------------------------------------------------------------------
function AddArticleModal({ categories, devices, onClose, onSuccess }: { categories: KbCategory[]; devices: KbDevice[]; onClose: () => void; onSuccess: () => void }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(categories[0]?.name || "Smart Switches");
  const [deviceModel, setDeviceModel] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [possibleCauses, setPossibleCauses] = useState("");
  const [diagnosticProcedure, setDiagnosticProcedure] = useState("");
  const [solution, setSolution] = useState("");
  const [severity, setSeverity] = useState("Medium");
  const [errorCodes, setErrorCodes] = useState("");

  const handleSubmit = async () => {
    if (!title.trim() || !symptoms.trim() || !solution.trim()) {
      alert("Title, Symptoms, and Solution are required");
      return;
    }
    try {
      const res = await fetch("/api/kb/troubleshooting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_id: deviceId || null,
          device_category: category,
          device_model: deviceModel.trim() || "General",
          title: title.trim(),
          symptoms: symptoms.trim(),
          possible_causes: possibleCauses.trim(),
          diagnostic_procedure: diagnosticProcedure.trim(),
          solution: solution.trim(),
          severity,
          error_codes: errorCodes.trim() || null,
        }),
      });
      if (res.ok) {
        onSuccess();
      } else {
        const d = await res.json();
        alert(d.error || "Failed to create article");
      }
    } catch (err: any) {
      alert(err.message || "Failed");
    }
  };

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <div className="kb-modal kb-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="kb-modal-header">
          <h3>Create Official Troubleshooting Article</h3>
          <button className="kb-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="kb-modal-body">
          <div className="kb-form-group">
            <label>Problem Title *</label>
            <input type="text" placeholder="E.g. Switch is not responding in the app" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>Device Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="kb-form-group">
              <label>Device Model</label>
              <input type="text" placeholder="E.g. NQ-SW4-ZB" value={deviceModel} onChange={(e) => setDeviceModel(e.target.value)} />
            </div>
          </div>

          <div className="kb-form-row">
            <div className="kb-form-group">
              <label>Severity</label>
              <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div className="kb-form-group">
              <label>Error Codes / Keywords</label>
              <input type="text" placeholder="E.g. TIMEOUT, OFFLINE, E102" value={errorCodes} onChange={(e) => setErrorCodes(e.target.value)} />
            </div>
          </div>

          <div className="kb-form-group">
            <label>Observed Symptoms *</label>
            <textarea rows={2} placeholder="Physical button works, app shows device offline..." value={symptoms} onChange={(e) => setSymptoms(e.target.value)} />
          </div>

          <div className="kb-form-group">
            <label>Possible Causes</label>
            <textarea rows={2} placeholder="Gateway disconnected; weak Zigbee mesh..." value={possibleCauses} onChange={(e) => setPossibleCauses(e.target.value)} />
          </div>

          <div className="kb-form-group">
            <label>Diagnostic Procedure</label>
            <textarea rows={2} placeholder="Check gateway LED; ping IP; test voltage..." value={diagnosticProcedure} onChange={(e) => setDiagnosticProcedure(e.target.value)} />
          </div>

          <div className="kb-form-group">
            <label>Step-by-Step Solution *</label>
            <textarea rows={4} placeholder="1. Verify gateway power... 2. Power cycle switch... 3. Re-pair device..." value={solution} onChange={(e) => setSolution(e.target.value)} />
          </div>
        </div>
        <div className="kb-modal-footer">
          <button className="kb-btn kb-btn-outline" onClick={onClose}>Cancel</button>
          <button className="kb-btn kb-btn-primary" onClick={handleSubmit}>Publish Troubleshooting Article</button>
        </div>
      </div>
    </div>
  );
}
