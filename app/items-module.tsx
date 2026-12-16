"use client";
import { useEffect, useState } from "react";
type R = Record<string, any>;
const money = (v: any) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));
export const imageUrl = (v?: string | null) => {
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

const onImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
  const target = e.currentTarget;
  if (!target.src.endsWith("/techomie-logo.jpg") && !target.src.includes("techomie-logo")) {
    target.src = "/techomie-logo.jpg";
  }
};
const EMPTY_FILTERS: Record<string, string> = {
  q: "",
  category: "",
  subcategory: "",
  series: "",
  brand: "",
  technology: "",
  material: "",
  module: "",
  type: "",
  active: "",
  gst: "",
  image: "",
  minPrice: "",
  maxPrice: "",
  sort: "",
  page: "1",
  limit: "25",
};
// Subcategory / series choices across every category, counts added up.
const mergeFacet = (byCategory?: Record<string, { value: string; count: number }[]>) => {
  const m = new Map<string, number>();
  for (const list of Object.values(byCategory || {})) for (const x of list) m.set(x.value, (m.get(x.value) || 0) + x.count);
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([value, count]) => ({ value, count }));
};
function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label?: string; count?: number }[];
}) {
  if (!options.length && !value) return null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={value ? "chosen" : ""}>
      <option value="">{`${label}: All`}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {`${label}: ${o.label || o.value}${o.count ? ` (${o.count})` : ""}`}
        </option>
      ))}
    </select>
  );
}
const ATTRIBUTE_LABELS: Record<string, string> = {
  technology: "Technology",
  material: "Material",
  finish: "Finish",
  module: "Size",
  layoutCode: "Layout",
};
const blank = {
  name: "",
  variantName: "",
  category: "Smart Switches",
  subcategory: "",
  brand: "Noviq",
  series: "",
  sku: "",
  supplierSku: "",
  itemType: "Product",
  dealerSupplier: "",
  technology: "ZigBee",
  material: "Glass",
  finish: "",
  description: "",
  hsn: "8536",
  unit: "Nos",
  taxRate: "18",
  warranty: "2 Years",
  sellingPrice: "",
  purchaseCost: "",
  minimumPrice: "",
  imageKey: "",
  active: true,
};
export default function ItemsModule({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<R[]>([]),
    [meta, setMeta] = useState({ page: 1, pages: 1, total: 0, limit: 25 }),
    [opts, setOpts] = useState<R[]>([]),
    [facets, setFacets] = useState<R | null>(null),
    [f, setF] = useState<Record<string, string>>(() => ({ ...EMPTY_FILTERS, active: isAdmin ? "active" : "", limit: isAdmin ? "25" : "50" })),
    [detail, setDetail] = useState<R | null>(null),
    [edit, setEdit] = useState<R | null>(null),
    [pricingItem, setPricingItem] = useState<R | null>(null),
    [msg, setMsg] = useState("");
  const load = async () => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    if (!facets) p.set("facets", "1");
    const r = await fetch(`/api/products?${p}`),
      d = await r.json();
    if (r.ok) {
      setItems(d.items);
      setMeta(d.pagination);
      if (d.filters) setOpts(d.filters);
      if (d.facets) setFacets(d.facets);
    } else setMsg(d.error);
  };
  useEffect(() => {
    const x = setTimeout(load, f.q ? 200 : 0);
    return () => clearTimeout(x);
  }, [f]);
  const open = async (id: any) => {
    const r = await fetch(`/api/products?id=${id}`),
      d = await r.json();
    if (r.ok) setDetail(d);
  };
  const save = async () => {
    if (!edit) return;
    const body = {
      ...edit,
      imageKey: edit.imageKey || edit.image_key || edit.image || null,
      sellingPrice: Number(edit.sellingPrice),
      purchaseCost: Number(edit.purchaseCost),
      minimumPrice: edit.minimumPrice ? Number(edit.minimumPrice) : null,
      taxRate: Number(edit.taxRate),
      attributes: {
        itemType: edit.itemType,
        technology: edit.technology,
        material: edit.material,
        finish: edit.finish,
        supplierSku: edit.supplierSku,
        dealerSupplier: edit.dealerSupplier || "",
      },
    },
      r = await fetch("/api/products", {
        method: edit.variantId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      d = await r.json();
    if (!r.ok) return setMsg(d.error);
    setEdit(null);
    setMsg("Item saved");
    load();
  };
  const upload = async (file: File) => {
    const x = new FormData();
    x.set("image", file);
    const r = await fetch("/api/uploads", { method: "POST", body: x }),
      d = await r.json();
    if (r.ok) {
      const key = d.key || String(d.url).split("/").pop();
      setEdit((prev: R | null) => (prev ? { ...prev, imageKey: key } : prev));
      return { ok: true, key, url: d.url };
    } else {
      setMsg(d.error || "Upload failed");
      return { ok: false, error: d.error || "Upload failed" };
    }
  };
  const archive = async (v: R) => {
    if (
      !confirm(
        "Archive this item? Existing quotation history will remain permanent.",
      )
    )
      return;
    await fetch("/api/products", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ variantId: v.variant_id, action: "archive" }),
    });
    setDetail(null);
    setMsg("Item archived");
    load();
  };
  const removeItem = async (v: R) => {
    const itemName = v.name || v.variant_name || v.sku || "this item";
    if (
      !confirm(
        `Delete item "${itemName}"?\n\nIf the item is referenced in existing quotations or invoices, it will be safely deactivated to preserve historical transactions and their original pricing. If unreferenced, it will be deleted permanently.`
      )
    )
      return;
    const r = await fetch(`/api/products?variantId=${v.variant_id}`, { method: "DELETE" });
    const d = await r.json();
    if (!r.ok) {
      setMsg(d.error || "Unable to delete item");
      return;
    }
    setDetail(null);
    setMsg(
      d.message ||
      (d.archived
        ? "Item deactivated to preserve quotation history"
        : "Item permanently deleted")
    );
    load();
  };
  const set = (patch: Record<string, string>) => setF((prev) => ({ ...prev, page: "1", ...patch }));
  const categories: R[] = facets?.categories || [...new Set(opts.map((x) => x.category).filter(Boolean))].map((value) => ({ value })),
    subs: { value: string; count?: number }[] = f.category
      ? facets?.subcategories?.[f.category] || []
      : mergeFacet(facets?.subcategories),
    seriesList: { value: string; count?: number }[] = f.category ? facets?.series?.[f.category] || [] : mergeFacet(facets?.series),
    brands = [...new Set(opts.map((x) => x.brand).filter(Boolean))];
  const activeFilters = Object.entries(f).filter(([k, v]) => v && !["page", "limit", "sort", ...(isAdmin ? ["active"] : [])].includes(k)).length;
  const firstRow = meta.total ? (meta.page - 1) * meta.limit + 1 : 0,
    lastRow = Math.min(meta.total, meta.page * meta.limit);
  return (
    <div className="itemsmaster">
      <div className="itemshero">
        <div>
          <small>{isAdmin ? "SELLABLE MASTER LIST" : "OFFICIAL PARTNER CATALOGUE"}</small>
          <h1>{isAdmin ? "Items" : "NOVIQ Product Catalogue"}</h1>
          <p>
            {isAdmin
              ? "Products, accessories, installation charges and service items with practical variant configuration."
              : "Explore the complete NOVIQ smart home catalogue with your dealer partner discount pricing."}
          </p>
        </div>
        {isAdmin && (
          <button className="primary" onClick={() => setEdit({ ...blank })}>
            ＋ Add Item
          </button>
        )}
      </div>
      {msg && (
        <div className="itemsmsg">
          {msg}
          <button onClick={() => setMsg("")}>×</button>
        </div>
      )}
      <div className="itemscats" role="tablist" aria-label="Categories">
        <button
          type="button"
          className={!f.category ? "active" : ""}
          onClick={() => set({ category: "", subcategory: "", series: "" })}
        >
          All products{facets?.total ? <em>{facets.total}</em> : null}
        </button>
        {categories.map((c) => (
          <button
            type="button"
            key={c.value}
            className={f.category === c.value ? "active" : ""}
            onClick={() => set({ category: f.category === c.value ? "" : c.value, subcategory: "", series: "" })}
          >
            {c.value}
            {c.count ? <em>{c.count}</em> : null}
          </button>
        ))}
      </div>
      <div className="itemsfilters">
        <label className="itemssearch">
          ⌕
          <input
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={isAdmin ? "Item, variant, SKU, brand, category or HSN/SAC" : "Search name, SKU, series, Wi-Fi / ZigBee, glass…"}
            aria-label="Search products"
          />
          {f.q && (
            <button type="button" className="itemssearch-clear" onClick={() => set({ q: "" })} aria-label="Clear search">
              ×
            </button>
          )}
        </label>
        <FilterSelect label="Type" value={f.subcategory} onChange={(v) => set({ subcategory: v })} options={subs} />
        <FilterSelect label="Series" value={f.series} onChange={(v) => set({ series: v })} options={seriesList} />
        <FilterSelect label="Technology" value={f.technology} onChange={(v) => set({ technology: v })} options={facets?.technology || []} />
        <FilterSelect label="Finish" value={f.material} onChange={(v) => set({ material: v })} options={facets?.material || []} />
        <FilterSelect label="Size" value={f.module} onChange={(v) => set({ module: v })} options={facets?.modules || []} />
        {isAdmin && (
          <>
            <FilterSelect label="Brand" value={f.brand} onChange={(v) => set({ brand: v })} options={brands.map((value) => ({ value }))} />
            <FilterSelect label="Item type" value={f.type} onChange={(v) => set({ type: v })} options={["Product", "Installation", "Service"].map((value) => ({ value }))} />
            <FilterSelect label="Status" value={f.active} onChange={(v) => set({ active: v })} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
            <FilterSelect label="GST" value={f.gst} onChange={(v) => set({ gst: v })} options={["0", "5", "12", "18", "28"].map((value) => ({ value, label: `${value}%` }))} />
            <FilterSelect label="Image" value={f.image} onChange={(v) => set({ image: v })} options={[{ value: "yes", label: "With image" }, { value: "no", label: "No image" }]} />
          </>
        )}
        <span className="itemsprice">
          <input type="number" min="0" inputMode="numeric" placeholder="Min ₹" aria-label="Minimum price" value={f.minPrice} onChange={(e) => set({ minPrice: e.target.value })} />
          <span>–</span>
          <input type="number" min="0" inputMode="numeric" placeholder="Max ₹" aria-label="Maximum price" value={f.maxPrice} onChange={(e) => set({ maxPrice: e.target.value })} />
        </span>
        <select value={f.sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort by">
          <option value="">Sort: Category</option>
          <option value="name">Sort: Name A–Z</option>
          <option value="price_asc">Sort: Price low to high</option>
          <option value="price_desc">Sort: Price high to low</option>
        </select>
        {activeFilters > 0 && (
          <button
            type="button"
            className="itemsclear"
            onClick={() => setF((prev) => ({ ...EMPTY_FILTERS, active: isAdmin ? "active" : "", limit: prev.limit, sort: prev.sort }))}
          >
            Clear filters ({activeFilters})
          </button>
        )}
      </div>
      <div className="itemsresultcount">
        {meta.total
          ? `Showing ${firstRow}–${lastRow} of ${meta.total} ${isAdmin ? "items" : "products"}`
          : "No products match these filters."}
      </div>
      <div className="itemstable">
        {isAdmin ? (
          <div className="itemsrow itemshead admin">
            <span>Image</span>
            <span>Item / Category</span>
            <span>SKU / Model</span>
            <span>Brand</span>
            <span>Base Selling Price</span>
            <span>Authorised Dealer</span>
            <span>Sub Dealer Pricing</span>
            <span>Status</span>
            <span style={{ textAlign: "right" }}>Actions</span>
          </div>
        ) : (
          <div className="itemsrow itemshead">
            <span>Image</span>
            <span>Item</span>
            <span>Category / Brand</span>
            <span>SKU / Base configuration</span>
            <span>Selling price</span>
            <span>GST / Warranty</span>
            <span>Status / Updated</span>
            <span>Actions</span>
          </div>
        )}
        {items.map((x) => {
          const a =
            typeof x.attributes === "string"
              ? JSON.parse(x.attributes || "{}")
              : x.attributes || {};

          if (isAdmin) {
            return (
              <div
                key={x.variant_id}
                className="itemsrow admin"
                onClick={() => open(x.variant_id)}
                role="button"
                tabIndex={0}
              >
                <span className="col-image itemimage">
                  {x.image_key ? (
                    <img src={imageUrl(x.image_key)} alt="" onError={onImageError} />
                  ) : (
                    <i>No image</i>
                  )}
                </span>
                <span className="col-info">
                  <b>{x.name}</b>
                  <small>
                    {x.category} · {x.subcategory || "—"}
                  </small>
                  <span
                    className={`supplier-badge-admin supplier-badge-${x.internal_supplier_code === "A" ? "a" : x.internal_supplier_code === "B" ? "b" : "std"}`}
                    title={`${x.internal_supplier || "Standard"} supplier rule · ${x.dealer_visible ? "shown to dealers" : "hidden from dealers"}`}
                  >
                    {x.internal_supplier || "Standard"} ({x.auth_discount}%)
                  </span>
                  {!x.dealer_visible && <span className="supplier-badge-admin supplier-badge-std">Not in dealer catalogue</span>}
                </span>
                <span className="col-sku">
                  <b>{x.sku}</b>
                  <small>
                    {[a.technology, a.material, a.finish].filter(Boolean).join(" · ") ||
                      x.series ||
                      "Base item"}
                  </small>
                </span>
                <span className="col-brand">
                  <span className="brand-noviq-tag">NOVIQ</span>
                </span>
                <span className="col-baseprice">
                  <strong style={{ fontSize: "14px", color: "#0f172a" }}>
                    {money(x.base_price || x.selling_price)}
                  </strong>
                  <small style={{ color: "#64748b" }}>Cost: {money(x.purchase_cost)}</small>
                  <small
                    style={{
                      color: Number(x.margin) >= 0 ? "#16a34a" : "#dc2626",
                      fontWeight: 600,
                    }}
                  >
                    Margin: {money(x.margin)} ({Number(x.marginPercent).toFixed(0)}%)
                  </small>
                </span>
                <span className="col-authprice">
                  <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexWrap: "wrap" }}>
                    <b style={{ color: "#0284c7", fontSize: "14px" }}>
                      {money(x.auth_price_with_gst ?? Math.round(Number(x.auth_price || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)}
                    </b>
                    <small style={{ color: "#64748b", fontSize: "10.5px" }}>(incl. GST)</small>
                  </div>
                  <small style={{ color: "#475569", fontSize: "11px", display: "block" }}>
                    Ex-GST: {money(x.auth_price)} ({x.auth_discount}% Disc.)
                  </small>
                  <span
                    style={{
                      fontSize: "10.5px",
                      color: "#15803d",
                      fontWeight: 700,
                      background: "#dcfce7",
                      border: "1px solid #86efac",
                      padding: "1px 5px",
                      borderRadius: "4px",
                      width: "fit-content",
                      marginTop: "2px",
                      display: "inline-block",
                    }}
                    title="Dealer Margin (Excl. GST)"
                  >
                    Dealer Margin: {money((x.base_price || x.selling_price) - (x.auth_price ?? 0))} ({x.auth_discount}%)
                  </span>
                </span>
                <span className="col-subprice" style={{ gap: "4px" }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <small style={{ color: "#475569", fontSize: "11px" }}>≤ ₹2L ({x.sub_discount_tier1 ?? 20}%):</small>
                      <b style={{ color: "#16a34a", fontSize: "12px" }}>
                        {money(x.sub_price_tier1_with_gst ?? Math.round(Number(x.sub_price_tier1 || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)}
                      </b>
                    </div>
                    <small style={{ display: "block", color: "#64748b", fontSize: "10px", textAlign: "right" }}>
                      Ex-GST: {money(x.sub_price_tier1)} · Margin: {money((x.base_price || x.selling_price) - (x.sub_price_tier1 ?? 0))} ({x.sub_discount_tier1 ?? 20}%)
                    </small>
                  </div>
                  <div style={{ borderTop: "1px dashed #e2e8f0", paddingTop: "3px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <small style={{ color: "#475569", fontSize: "11px" }}>&gt; ₹2L ({x.sub_discount_tier2}%):</small>
                      <b style={{ color: "#15803d", fontSize: "12px" }}>
                        {money(x.sub_price_tier2_with_gst ?? Math.round(Number(x.sub_price_tier2 || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)}
                      </b>
                    </div>
                    <small style={{ display: "block", color: "#64748b", fontSize: "10px", textAlign: "right" }}>
                      Ex-GST: {money(x.sub_price_tier2)} · Margin: {money((x.base_price || x.selling_price) - (x.sub_price_tier2 ?? 0))} ({x.sub_discount_tier2}%)
                    </small>
                  </div>
                </span>
                <span className="col-status">
                  <em>{x.active ? "Active" : "Inactive"}</em>
                  <small>{String(x.updated_at || "").slice(0, 10)}</small>
                </span>
                <span
                  className="col-actions itemactions"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    display: "flex",
                    gap: "5px",
                    alignItems: "center",
                    justifyContent: "flex-end",
                  }}
                >
                  <button
                    type="button"
                    style={{
                      padding: "8px 12px",
                      minHeight: "44px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      color: "#0369a1",
                      background: "#f0f9ff",
                      border: "1px solid #bae6fd",
                      borderRadius: "6px",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                    title="Edit Base Price & Dealer Discounts"
                    onClick={() => setPricingItem(x)}
                  >
                    ✏️ Price
                  </button>
                  <button
                    type="button"
                    style={{
                      padding: "8px 12px",
                      minHeight: "44px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      background: "#f8fafc",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                    title="View item details"
                    onClick={() => open(x.variant_id)}
                  >
                    👁️ View
                  </button>
                  <button
                    type="button"
                    className="danger"
                    style={{
                      padding: "8px 12px",
                      minHeight: "44px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      color: "#dc2626",
                      background: "#fef2f2",
                      border: "1px solid #fca5a5",
                      borderRadius: "6px",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                    title="Delete or Archive item"
                    onClick={() => removeItem(x)}
                  >
                    🗑 Delete
                  </button>
                </span>
              </div>
            );
          }

          // Dealer Row (non-admin)
          return (
            <div
              key={x.variant_id}
              className="itemsrow"
              onClick={() => open(x.variant_id)}
              role="button"
              tabIndex={0}
            >
              <span className="col-image itemimage">
                {x.image_key ? (
                  <img src={imageUrl(x.image_key)} alt="" onError={onImageError} />
                ) : (
                  <i>No image</i>
                )}
              </span>
              <span className="col-info">
                <b>{x.name}</b>
                <small>{x.variant_name || x.category}</small>
              </span>
              <span className="col-brand">
                <span className="brand-noviq-tag">NOVIQ</span>
                <small>
                  {x.category} · {x.subcategory || "—"}
                </small>
              </span>
              <span className="col-sku">
                <b>{x.sku}</b>
                <small>
                  {[a.technology, a.material, a.finish].filter(Boolean).join(" · ") ||
                    x.series ||
                    "Base item"}
                </small>
              </span>
              <span className="col-baseprice">
                {x.dealer_price !== undefined ? (
                  <div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexWrap: "wrap" }}>
                      <b style={{ color: "#0284c7", fontSize: "14.5px" }}>
                        Buy Ex-GST: {money(x.dealer_price)}
                      </b>
                      <small style={{ color: "#64748b", fontSize: "11px", fontWeight: 600 }}>
                        ({x.dealer_discount}% Disc.)
                      </small>
                      <small
                        style={{
                          color: "#475569",
                          fontSize: "11px",
                        }}
                      >
                        · Selling: <b>{money(x.base_price || x.selling_price)}</b>
                      </small>
                    </div>

                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginTop: "3px" }}>
                      <span
                        style={{
                          fontSize: "11.5px",
                          color: "#15803d",
                          background: "#dcfce7",
                          border: "1px solid #86efac",
                          padding: "1px 6px",
                          borderRadius: "4px",
                          fontWeight: 700,
                        }}
                        title="Your margin earned on selling price (Excl. GST)"
                      >
                        Margin: {money((x.base_price || x.selling_price) - (x.dealer_price ?? 0))} ({x.dealer_discount}%)
                      </span>
                      <small style={{ color: "#64748b", fontSize: "10.5px" }}>
                        + {x.tax_rate || 18}% GST at billing ({money(x.dealer_price_with_gst ?? Math.round(Number(x.dealer_price || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)})
                      </small>
                    </div>
                  </div>
                ) : (
                  <b>{money(x.selling_price)}</b>
                )}
              </span>
              <span className="col-status">
                <span style={{ fontSize: "12px", color: "#475569" }}>
                  GST: <b>{x.tax_rate}%</b> {x.warranty ? `· ${x.warranty}` : ""}
                </span>
                <em>{x.active ? "Active" : "Inactive"}</em>
              </span>
              <span className="col-actions itemactions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  style={{
                    padding: "8px 14px",
                    minHeight: "44px",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    background: "#f1f5f9",
                    color: "#0f172a",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "4px",
                  }}
                  onClick={() => open(x.variant_id)}
                >
                  👁️ View Details
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <div className="itempages">
        <span>{meta.total} items</span>
        <select
          value={f.limit}
          onChange={(e) => setF({ ...f, limit: e.target.value, page: "1" })}
        >
          {["25", "50", "100", "200"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button
          disabled={meta.page <= 1}
          onClick={() => setF({ ...f, page: String(meta.page - 1) })}
        >
          Previous
        </button>
        <span>
          Page {meta.page} / {meta.pages}
        </span>
        <button
          disabled={meta.page >= meta.pages}
          onClick={() => setF({ ...f, page: String(meta.page + 1) })}
        >
          Next
        </button>
      </div>
      {detail && (
        <ItemDetail
          d={detail}
          admin={isAdmin}
          close={() => setDetail(null)}
          onEditPrice={(item) => {
            setDetail(null);
            setPricingItem(item);
          }}
          edit={() => {
            const x = detail.item,
              a =
                typeof x.attributes === "string"
                  ? JSON.parse(x.attributes || "{}")
                  : x.attributes || {};
            setDetail(null);
            setEdit({
              variantId: x.variant_id,
              name: x.name,
              variantName: x.variant_name,
              category: x.category,
              subcategory: x.subcategory || "",
              brand: x.brand,
              series: x.series || "",
              sku: x.sku,
              supplierSku: a.supplierSku || "",
              itemType: a.itemType || "Product",
              dealerSupplier: a.dealerSupplier || "",
              technology: a.technology || "",
              material: a.material || "",
              finish: a.finish || "",
              description: x.description || "",
              hsn: x.variant_hsn || x.hsn || "",
              unit: x.unit,
              taxRate: x.variant_tax || x.tax_rate,
              warranty: x.variant_warranty || x.warranty || "",
              sellingPrice: x.selling_price,
              purchaseCost: x.purchase_cost || 0,
              minimumPrice: x.minimum_price || "",
              imageKey: x.image_key || "",
              active: !!x.variant_active,
            });
          }}
          archive={() => archive(detail.item)}
          remove={() => removeItem(detail.item)}
        />
      )}
      {pricingItem && (
        <EditPriceModal
          item={pricingItem}
          close={() => setPricingItem(null)}
          onSaved={(m) => {
            setMsg(m);
            load();
          }}
        />
      )}
      {edit && (
        <ItemForm
          v={edit}
          set={setEdit}
          close={() => setEdit(null)}
          save={save}
          upload={upload}
        />
      )}
    </div>
  );
}
function ItemDetail({
  d,
  admin,
  close,
  edit,
  archive,
  remove,
  onEditPrice,
}: {
  d: R;
  admin: boolean;
  close: () => void;
  edit: () => void;
  archive: () => void;
  remove: () => void;
  onEditPrice?: (item: R) => void;
}) {
  const x = d.item,
    a =
      typeof x.attributes === "string"
        ? JSON.parse(x.attributes || "{}")
        : x.attributes || {};
  return (
    <div className="itemdrawer">
      <header>
        <div>
          <small>{x.sku}</small>
          <h2>{x.name}</h2>
          <p>{x.variant_name}</p>
        </div>
        <button onClick={close}>×</button>
      </header>
      <main>
        <div className="itemdetailtop">
          <div className="gallery">
            {x.image_key ? (
              <img src={imageUrl(x.image_key)} alt={x.name} onError={onImageError} />
            ) : (
              <span>No product image</span>
            )}
          </div>
          <section>
            <em>
              {x.category} · {x.subcategory || "General"}
            </em>
            <h3>{x.brand}</h3>
            <p>
              {x.description || x.short_description || "No description added."}
            </p>
            <div className="variantchips">
              {Object.entries(a)
                .filter(([k, v]) => v && (admin || (k !== "itemType" && !(k === "finish" && v === a.material) && v !== "Standard")))
                .map(([k, v]) => (
                  <span key={k}>
                    {admin ? k : ATTRIBUTE_LABELS[k] || k}: {k === "module" && /^\d+$/.test(String(v)) ? `${v}M` : String(v)}
                  </span>
                ))}
            </div>
            {x.dealer_price !== undefined ? (
              <div style={{ margin: "10px 0", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "12px 14px", borderRadius: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "6px" }}>
                  <span style={{ fontSize: "12px", fontWeight: 700, color: "#166534", textTransform: "uppercase" }}>Dealer Purchase (Ex-GST)</span>
                  <b className="sellprice" style={{ color: "#0284c7", fontSize: "18px" }}>
                    {money(x.dealer_price)}
                  </b>
                </div>
                <small style={{ display: "block", color: "#64748b", fontSize: "11px", fontWeight: 500, marginTop: "2px" }}>
                  Base Selling Price: <b>{money(x.base_price || x.selling_price)}</b> (Excl. GST) · {x.dealer_discount}% Discount
                </small>
                <div style={{ fontSize: "12.5px", color: "#475569", marginTop: "8px", borderTop: "1px dashed #cbd5e1", paddingTop: "8px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                  <div>
                    <span style={{ color: "#15803d", fontWeight: 700 }}>
                      Your Margin (Excl. GST): {money((x.base_price || x.selling_price) - (x.dealer_price ?? 0))} ({x.dealer_discount}%)
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>
                      + {x.tax_rate || 18}% GST at billing: <b>{money(x.dealer_price_with_gst ?? Math.round(Number(x.dealer_price || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)}</b>
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <b className="sellprice">{money(x.selling_price)}</b>
            )}
            {admin && (
              <p>
                Buying {money(x.purchase_cost)} · Margin {money(x.margin)} (
                {Number(x.marginPercent).toFixed(1)}%)
              </p>
            )}
            {admin && (
              <div style={{ marginTop: "12px", padding: "12px 14px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Dealer Pricing &amp; Discounts</span>
                  <span className="brand-noviq-tag">NOVIQ</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "12.5px" }}>
                  <div>
                    <span style={{ color: "#0284c7", fontWeight: 600 }}>Authorised Dealer ({x.auth_discount || 30}%):</span>
                    <b style={{ display: "block", fontSize: "14.5px", color: "#0284c7", marginTop: "2px" }}>
                      Buy Ex-GST: {money(x.auth_price)}
                    </b>
                    <small style={{ color: "#15803d", display: "block", fontWeight: 600 }}>
                      Dealer Margin: {money((x.base_price || x.selling_price) - (x.auth_price ?? 0))} ({x.auth_discount}%)
                    </small>
                    <small style={{ color: "#64748b", display: "block", fontSize: "10.5px" }}>
                      With GST: {money(x.auth_price_with_gst ?? Math.round(Number(x.auth_price || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)}
                    </small>
                  </div>
                  <div>
                    <span style={{ color: "#16a34a", fontWeight: 600 }}>Sub Dealer (≤2L: {x.sub_discount_tier1 ?? 20}% / &gt;2L: {x.sub_discount_tier2 ?? 25}%):</span>
                    <b style={{ display: "block", fontSize: "14.5px", color: "#16a34a", marginTop: "2px" }}>
                      Ex-GST: {money(x.sub_price_tier1)} / {money(x.sub_price_tier2)}
                    </b>
                    <small style={{ color: "#15803d", display: "block", fontWeight: 600 }}>
                      Margin: {money((x.base_price || x.selling_price) - (x.sub_price_tier1 ?? 0))} ({x.sub_discount_tier1 ?? 20}%) / {money((x.base_price || x.selling_price) - (x.sub_price_tier2 ?? 0))} ({x.sub_discount_tier2 ?? 25}%)
                    </small>
                    <small style={{ color: "#64748b", display: "block", fontSize: "10.5px" }}>
                      With GST: {money(x.sub_price_tier1_with_gst ?? Math.round(Number(x.sub_price_tier1 || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)} / {money(x.sub_price_tier2_with_gst ?? Math.round(Number(x.sub_price_tier2 || 0) * (1 + Number(x.tax_rate || 18) / 100) * 100) / 100)}
                    </small>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
        <div className="itemfacts">
          {[
            ["HSN/SAC", x.variant_hsn || x.hsn],
            ["GST", `${x.variant_tax || x.tax_rate}%`],
            ["Unit", x.unit],
            ["Warranty", x.variant_warranty || x.warranty],
            ["Status", x.variant_active ? "Active" : "Inactive"],
            ["Updated", String(x.updated_at).slice(0, 10)],
          ].map((v) => (
            <div key={v[0]}>
              <small>{v[0]}</small>
              <b>{v[1] || "—"}</b>
            </div>
          ))}
        </div>
        <h3>Available variants</h3>
        <div className="variantrecords">
          {d.variants.map((v: R) => (
            <article key={v.id}>
              <span>
                <b>{v.name}</b>
                <small>{v.sku}</small>
              </span>
              <strong>{money(v.selling_price)}</strong>
            </article>
          ))}
        </div>
        {admin && (
          <>
            <h3>Quotation usage history</h3>
            <div className="variantrecords">
              {d.usage.length ? (
                d.usage.map((u: R) => (
                  <article key={u.quotation_id}>
                    <span>
                      <b>{u.number}</b>
                      <small>
                        {u.status} · Qty {u.quantity}
                      </small>
                    </span>
                    <strong>{money(u.unit_price)}</strong>
                  </article>
                ))
              ) : (
                <p>No quotation usage yet.</p>
              )}
            </div>
          </>
        )}
      </main>
      {admin && (
        <footer>
          <button onClick={archive}>Archive</button>
          <button
            style={{ background: "#fee2e2", color: "#dc2626", borderColor: "#fca5a5" }}
            onClick={remove}
          >
            🗑 Delete
          </button>
          {onEditPrice && (
            <button
              style={{ background: "#f0f9ff", color: "#0369a1", borderColor: "#bae6fd" }}
              onClick={() => onEditPrice(x)}
            >
              ✏️ Edit Pricing & Discounts
            </button>
          )}
          <button className="primary" onClick={edit}>
            Edit item & variants
          </button>
        </footer>
      )}
    </div>
  );
}
function ItemForm({
  v,
  set,
  close,
  save,
  upload,
}: {
  v: R;
  set: (x: any) => void;
  close: () => void;
  save: () => void;
  upload: (f: File) => Promise<{ ok: boolean; key?: string; error?: string }>;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const handleFileUpload = async (file: File) => {
    setIsUploading(true);
    setUploadError("");
    try {
      const res = await upload(file);
      if (!res.ok) {
        setUploadError(res.error || "Upload failed");
      }
    } catch (err: any) {
      setUploadError(err?.message || "Upload failed");
    } finally {
      setIsUploading(false);
    }
  };

  const field = (k: string, l: string, type = "text") => (
    <label>
      <span>{l}</span>
      <input
        type={type}
        value={v[k] ?? ""}
        onChange={(e) =>
          set((prev: R) => ({
            ...prev,
            [k]: type === "checkbox" ? e.target.checked : e.target.value,
          }))
        }
      />
    </label>
  );
  return (
    <div className="modalback" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="itemmodal">
        <header>
          <h2>{v.variantId ? "Edit item" : "Add item"}</h2>
          <button onClick={close}>×</button>
        </header>
        <div className="itemform">
          {field("name", "Item name *")}
          {field("variantName", "Base configuration / variant")}
          <label>
            <span>Techomie SKU</span>
            <input readOnly value={v.sku || "Generated automatically after save"} />
            <small>Unique company code generated from category, brand, series, module, technology and material.</small>
          </label>
          {field("supplierSku", "Supplier model / reference")}
          {field("category", "Category")}
          {field("subcategory", "Sub-category")}
          {field("brand", "Brand")}
          {field("series", "Series")}
          <label>
            <span>Dealer catalogue</span>
            <select
              value={v.dealerSupplier || ""}
              onChange={(e) => set((prev: R) => ({ ...prev, dealerSupplier: e.target.value }))}
            >
              <option value="">Automatic (from price list)</option>
              <option value="A">Show to dealers · Category A</option>
              <option value="B">Show to dealers · Category B</option>
              <option value="NONE">Hide from dealers</option>
            </select>
          </label>
          <label>
            <span>Item type</span>
            <select
              value={v.itemType}
              onChange={(e) => set((prev: R) => ({ ...prev, itemType: e.target.value }))}
            >
              {["Product", "Installation", "Service"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Technology</span>
            <select
              value={v.technology}
              onChange={(e) => set((prev: R) => ({ ...prev, technology: e.target.value }))}
            >
              {["", "ZigBee", "Wi-Fi", "Matter", "Other"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {v.itemType === "Product" && field("material", "Material")}
          {v.itemType === "Product" && field("finish", "Finish / colour")}
          <label className="wide">
            <span>Description</span>
            <textarea
              value={v.description}
              onChange={(e) => set((prev: R) => ({ ...prev, description: e.target.value }))}
            />
          </label>
          {field("hsn", "HSN/SAC")}
          {field("unit", "Unit")}
          {field("taxRate", "GST %", "number")}
          {field("warranty", "Warranty")}
          {field("sellingPrice", "Selling price *", "number")}
          {field("purchaseCost", "Buying price *", "number")}
          {field("minimumPrice", "Minimum price", "number")}

          {/* ── Product Photo Section with Live Preview ── */}
          <div className="wide itemform-photo-section" style={{
            gridColumn: "1 / -1",
            padding: "16px",
            background: "#f8fafc",
            border: "1px solid #cbd5e1",
            borderRadius: "10px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontWeight: 600, fontSize: "14px", color: "#1e293b", display: "flex", alignItems: "center", gap: "6px" }}>
                📷 Product Photo {v.imageKey && <span style={{ fontSize: "11px", color: "#16a34a", background: "#dcfce7", padding: "2px 8px", borderRadius: "12px" }}>✓ Photo Attached</span>}
              </span>
              {v.imageKey && (
                <button
                  type="button"
                  style={{
                    background: "#fee2e2",
                    color: "#dc2626",
                    border: "1px solid #fca5a5",
                    borderRadius: "6px",
                    padding: "4px 10px",
                    fontSize: "12px",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                  onClick={() => set((prev: R) => ({ ...prev, imageKey: "" }))}
                >
                  ✕ Remove Photo
                </button>
              )}
            </div>

            {uploadError && (
              <div style={{ color: "#dc2626", background: "#fef2f2", border: "1px solid #fecaca", padding: "8px 12px", borderRadius: "6px", fontSize: "13px" }}>
                ⚠ {uploadError}
              </div>
            )}

            <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
              {/* Thumbnail preview */}
              <div style={{
                width: "110px",
                height: "110px",
                borderRadius: "8px",
                border: "2px dashed #cbd5e1",
                background: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                flexShrink: 0,
                position: "relative",
              }}>
                {v.imageKey ? (
                  <img
                    src={imageUrl(v.imageKey)}
                    alt="Product preview"
                    style={{ width: "100%", height: "100%", objectFit: "contain", padding: "4px" }}
                  />
                ) : (
                  <span style={{ fontSize: "11px", color: "#94a3b8", textAlign: "center", padding: "8px" }}>
                    No Photo
                  </span>
                )}
                {isUploading && (
                  <div style={{
                    position: "absolute",
                    inset: 0,
                    background: "rgba(255,255,255,0.88)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#2563eb",
                  }}>
                    Uploading...
                  </div>
                )}
              </div>

              {/* Upload controls */}
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", flex: 1, minWidth: "220px" }}>
                <label style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  padding: "8px 16px",
                  background: isUploading ? "#94a3b8" : "#2563eb",
                  color: "#ffffff",
                  borderRadius: "6px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: isUploading ? "not-allowed" : "pointer",
                  width: "fit-content",
                }}>
                  {isUploading ? "Uploading image..." : v.imageKey ? "🔄 Replace Product Photo" : "📁 Upload Product Photo"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploading}
                    style={{ display: "none" }}
                    onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])}
                  />
                </label>
                <small style={{ color: "#64748b", fontSize: "11px" }}>
                  Supported formats: JPG, PNG, WebP, SVG (up to 15 MB). Displays immediately across catalog, quotations and PDF proposals.
                </small>
                {/* Manual image key / URL override */}
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
                  <span style={{ fontSize: "11px", color: "#64748b", whiteSpace: "nowrap" }}>Image key / path:</span>
                  <input
                    type="text"
                    placeholder="/products/... or filename"
                    style={{ fontSize: "12px", padding: "4px 8px", flex: 1 }}
                    value={v.imageKey || ""}
                    onChange={(e) => set((prev: R) => ({ ...prev, imageKey: e.target.value.trim() }))}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        <footer>
          <button onClick={close} disabled={isUploading}>Cancel</button>
          <button className="primary" onClick={save} disabled={isUploading}>
            {isUploading ? "Uploading photo..." : "Save item"}
          </button>
        </footer>
      </div>
    </div>
  );
}

function EditPriceModal({
  item,
  close,
  onSaved,
}: {
  item: R;
  close: () => void;
  onSaved: (msg: string) => void;
}) {
  const [basePrice, setBasePrice] = useState<string | number>(
    item.base_price !== undefined ? item.base_price : (item.selling_price || 0)
  );
  const [purchaseCost, setPurchaseCost] = useState<string | number>(
    item.purchase_cost !== undefined ? item.purchase_cost : 0
  );
  const [authDiscount, setAuthDiscount] = useState<string | number>(
    item.auth_discount !== undefined ? item.auth_discount : (item.internal_supplier_code === "A" ? 40 : 30)
  );
  const [subTier1, setSubTier1] = useState<string | number>(
    item.sub_discount_tier1 !== undefined ? item.sub_discount_tier1 : 20
  );
  const [subTier2, setSubTier2] = useState<string | number>(
    item.sub_discount_tier2 !== undefined ? item.sub_discount_tier2 : 25
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const numBase = Math.max(0, Number(basePrice) || 0);
  const numCost = Math.max(0, Number(purchaseCost) || 0);
  const numAuthDisc = Math.min(100, Math.max(0, Number(authDiscount) || 0));
  const numSubTier1 = Math.min(100, Math.max(0, Number(subTier1) || 0));
  const numSubTier2 = Math.min(100, Math.max(0, Number(subTier2) || 0));

  // Live Recalculations
  const taxRate = Number(item.variant_tax || item.tax_rate || 18);
  const authPrice = Math.round(numBase * (1 - numAuthDisc / 100));
  const authSavings = numBase - authPrice;
  const authPriceWithGst = Math.round(authPrice * (1 + taxRate / 100) * 100) / 100;
  // Selling price is without GST; dealer margin is shown without GST
  const authDealerMargin = numBase - authPrice;

  const subPrice1 = Math.round(numBase * (1 - numSubTier1 / 100));
  const subSavings1 = numBase - subPrice1;
  const subPrice1WithGst = Math.round(subPrice1 * (1 + taxRate / 100) * 100) / 100;
  const subDealerMargin1 = numBase - subPrice1;

  const subPrice2 = Math.round(numBase * (1 - numSubTier2 / 100));
  const subSavings2 = numBase - subPrice2;
  const subPrice2WithGst = Math.round(subPrice2 * (1 + taxRate / 100) * 100) / 100;
  const subDealerMargin2 = numBase - subPrice2;

  const margin = numBase - numCost;
  const marginPercent = numBase > 0 ? (margin / numBase) * 100 : 0;

  const handleResetDefaults = () => {
    const defaultAuth = item.internal_supplier_code === "A" ? 40 : 30;
    setAuthDiscount(defaultAuth);
    setSubTier1(20);
    setSubTier2(25);
  };

  const handleSave = async () => {
    if (numBase <= 0) {
      setError("Please enter a valid base selling price (greater than 0).");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId: item.variant_id,
          action: "update_pricing",
          sellingPrice: numBase,
          purchaseCost: numCost,
          dealerDiscounts: {
            authorizedDiscount: numAuthDisc,
            subDiscountTier1: numSubTier1,
            subDiscountTier2: numSubTier2,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update pricing");
        setSaving(false);
        return;
      }
      onSaved(`Updated pricing and dealer discounts for "${item.name}".`);
      close();
    } catch (err: any) {
      setError(err?.message || "Failed to save pricing");
      setSaving(false);
    }
  };

  return (
    <div className="modalback" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="itemmodal" style={{ maxWidth: "780px" }}>
        <header>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
              <span className="brand-noviq-tag">NOVIQ</span>
              <span style={{ fontSize: "11px", color: "#64748b" }}>SKU: {item.sku}</span>
              <span className={`supplier-badge-admin supplier-badge-${item.internal_supplier_code === "A" ? "a" : item.internal_supplier_code === "B" ? "b" : "std"}`}>
                Supplier: {item.internal_supplier || "Standard"}
                {item.internal_supplier_code ? ` (Cat ${item.internal_supplier_code})` : ""}
              </span>
            </div>
            <h2>Edit Base Price & Dealer Discounts</h2>
            <p>{item.name} {item.variant_name ? `(${item.variant_name})` : ""}</p>
          </div>
          <button onClick={close}>×</button>
        </header>

        <div style={{ padding: "20px 26px", display: "flex", flexDirection: "column", gap: "18px" }}>
          {error && (
            <div style={{ padding: "10px 14px", background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", borderRadius: "8px", fontSize: "13px" }}>
              ⚠ {error}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr", gap: "20px" }}>
            {/* Form Inputs */}
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#334155", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                1. Price & Discount Settings
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <span style={{ fontSize: "12px", fontWeight: 600, color: "#0f172a" }}>Base Selling Price (₹) *</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                  style={{ padding: "8px 12px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "14px", fontWeight: 600 }}
                  placeholder="e.g. 5000"
                />
                <small style={{ fontSize: "11px", color: "#64748b" }}>Source of truth MRP for dealer discounts</small>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <span style={{ fontSize: "12px", fontWeight: 600, color: "#0f172a" }}>Buying / Purchase Cost (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={purchaseCost}
                  onChange={(e) => setPurchaseCost(e.target.value)}
                  style={{ padding: "8px 12px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "14px" }}
                  placeholder="e.g. 2500"
                />
                <small style={{ fontSize: "11px", color: "#64748b" }}>Admin purchase cost for margin calculation</small>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <span style={{ fontSize: "12px", fontWeight: 600, color: "#0369a1" }}>Authorised Dealer Discount (%)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={authDiscount}
                  onChange={(e) => setAuthDiscount(e.target.value)}
                  style={{ padding: "8px 12px", border: "1px solid #0284c7", borderRadius: "8px", fontSize: "14px", fontWeight: 600 }}
                />
                <small style={{ fontSize: "11px", color: "#64748b" }}>
                  Category default: {item.internal_supplier_code === "A" ? "40%" : "30%"} ({item.internal_supplier || "Standard"} rule)
                </small>
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <span style={{ fontSize: "11.5px", fontWeight: 600, color: "#166534" }}>Sub Dealer (≤ ₹2L) %</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={subTier1}
                    onChange={(e) => setSubTier1(e.target.value)}
                    style={{ padding: "8px 10px", border: "1px solid #16a34a", borderRadius: "8px", fontSize: "13px", fontWeight: 600 }}
                  />
                  <small style={{ fontSize: "10.5px", color: "#64748b" }}>Default: 20%</small>
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <span style={{ fontSize: "11.5px", fontWeight: 600, color: "#15803d" }}>Sub Dealer (&gt; ₹2L) %</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={subTier2}
                    onChange={(e) => setSubTier2(e.target.value)}
                    style={{ padding: "8px 10px", border: "1px solid #15803d", borderRadius: "8px", fontSize: "13px", fontWeight: 600 }}
                  />
                  <small style={{ fontSize: "10.5px", color: "#64748b" }}>Default: 25%</small>
                </label>
              </div>

              <button
                type="button"
                onClick={handleResetDefaults}
                style={{
                  alignSelf: "flex-start",
                  padding: "6px 12px",
                  fontSize: "11.5px",
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  cursor: "pointer",
                  color: "#475569",
                  fontWeight: 600,
                  marginTop: "4px",
                }}
              >
                ↺ Reset to Category Defaults
              </button>
            </div>

            {/* Live Recalculation Preview Card */}
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#334155", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                2. Live Calculated Dealer Pricing
              </div>

              <div className="pricing-preview-box">
                <div className="pricing-preview-item">
                  <span style={{ fontSize: "12.5px", color: "#64748b" }}>Base Selling Price (MRP)</span>
                  <b style={{ fontSize: "16px", color: "#0f172a" }}>{money(numBase)}</b>
                </div>

                <div className="pricing-preview-item">
                  <div>
                    <span style={{ fontSize: "13px", fontWeight: 600, color: "#0284c7" }}>Authorised Dealer Price</span>
                    <small style={{ display: "block", color: "#64748b", fontSize: "11px" }}>
                      Ex-GST: {money(authPrice)} ({numAuthDisc}% discount)
                    </small>
                    <span style={{ fontSize: "10.5px", color: "#15803d", fontWeight: 700 }}>
                      Dealer Margin: {money(authDealerMargin)} ({Math.round(numBase > 0 ? (authDealerMargin / numBase) * 100 : 0)}%)
                    </span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <b style={{ fontSize: "15px", color: "#0284c7" }}>{money(authPriceWithGst)}</b>
                    <small style={{ display: "block", color: "#64748b", fontSize: "10.5px" }}>(incl. {taxRate}% GST)</small>
                  </div>
                </div>

                <div className="pricing-preview-item">
                  <div>
                    <span style={{ fontSize: "13px", fontWeight: 600, color: "#16a34a" }}>Sub Dealer Price (Tier 1 ≤ ₹2L)</span>
                    <small style={{ display: "block", color: "#64748b", fontSize: "11px" }}>
                      Ex-GST: {money(subPrice1)} ({numSubTier1}% discount)
                    </small>
                    <span style={{ fontSize: "10.5px", color: "#15803d", fontWeight: 700 }}>
                      Dealer Margin: {money(subDealerMargin1)}
                    </span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <b style={{ fontSize: "14.5px", color: "#16a34a" }}>{money(subPrice1WithGst)}</b>
                    <small style={{ display: "block", color: "#64748b", fontSize: "10.5px" }}>(incl. GST)</small>
                  </div>
                </div>

                <div className="pricing-preview-item">
                  <div>
                    <span style={{ fontSize: "13px", fontWeight: 600, color: "#15803d" }}>Sub Dealer Price (Tier 2 &gt; ₹2L)</span>
                    <small style={{ display: "block", color: "#64748b", fontSize: "11px" }}>
                      Ex-GST: {money(subPrice2)} ({numSubTier2}% discount)
                    </small>
                    <span style={{ fontSize: "10.5px", color: "#15803d", fontWeight: 700 }}>
                      Dealer Margin: {money(subDealerMargin2)}
                    </span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <b style={{ fontSize: "14.5px", color: "#15803d" }}>{money(subPrice2WithGst)}</b>
                    <small style={{ display: "block", color: "#64748b", fontSize: "10.5px" }}>(incl. GST)</small>
                  </div>
                </div>

                <div className="pricing-preview-item">
                  <div>
                    <span style={{ fontSize: "12.5px", color: "#64748b" }}>Gross Margin (Admin)</span>
                    <small style={{ display: "block", color: "#64748b", fontSize: "11px" }}>Base Price - Buying Cost</small>
                  </div>
                  <span style={{ textAlign: "right" }}>
                    <b style={{ fontSize: "14px", color: margin >= 0 ? "#16a34a" : "#dc2626" }}>
                      {money(margin)}
                    </b>
                    <small style={{ display: "block", fontSize: "11px", color: "#64748b" }}>
                      {marginPercent.toFixed(1)}% margin
                    </small>
                  </span>
                </div>
              </div>

              <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: "8px", padding: "10px 12px", fontSize: "11.5px", color: "#0369a1", lineHeight: "1.4" }}>
                🔒 <strong>Confidentiality Notice:</strong> All discount rules, supplier categories, and base prices are stored securely on the server. Dealers only ever see the final product brand <strong>NOVIQ</strong> and their eligible discounted rate.
              </div>
            </div>
          </div>
        </div>

        <footer>
          <button type="button" onClick={close} disabled={saving}>Cancel</button>
          <button
            type="button"
            className="primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Saving Changes..." : "💾 Save Pricing & Discounts"}
          </button>
        </footer>
      </div>
    </div>
  );
}
