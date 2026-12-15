import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export function initLocalDb(dbPath: string) {
  const isNew = !fs.existsSync(dbPath);
  const db = new DatabaseSync(dbPath);

  // Enable WAL mode for concurrency and foreign keys
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");

  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t: any) => t.name);
  if (!tables.includes("users")) {
    console.log("[local-db] Initializing database schema from 0011 snapshot...");
    const root = process.cwd();
    const snapshot = JSON.parse(fs.readFileSync(path.join(root, "drizzle/meta/0011_snapshot.json"), "utf8"));
    const quote = (val: any) => `"${String(val).replaceAll('"', '""')}"`;

    function defaultSql(val: any) {
      if (val === undefined) return "";
      if (val === true || val === "true") return " DEFAULT 1";
      if (val === false || val === "false") return " DEFAULT 0";
      if (typeof val === "number") return ` DEFAULT ${val}`;
      if (typeof val === "string") return ` DEFAULT '${val.replaceAll("'", "''")}'`;
      return ` DEFAULT ${val}`;
    }

    db.exec("BEGIN TRANSACTION;");
    try {
      for (const table of Object.values(snapshot.tables as Record<string, any>)) {
        const colDefs = [];
        for (const col of Object.values(table.columns as Record<string, any>)) {
          let def = `${quote(col.name)} ${col.type.toUpperCase()}`;
          if (col.primaryKey) {
            def += " PRIMARY KEY";
            if (col.autoincrement) def += " AUTOINCREMENT";
          }
          if (col.notNull) def += " NOT NULL";
          def += defaultSql(col.default);
          colDefs.push(def);
        }
        db.exec(`CREATE TABLE IF NOT EXISTS ${quote(table.name)} (\n  ${colDefs.join(",\n  ")}\n);`);
      }

      for (const table of Object.values(snapshot.tables as Record<string, any>)) {
        for (const idx of Object.values((table.indexes ?? {}) as Record<string, any>)) {
          const cols = idx.columns.map(quote).join(", ");
          db.exec(`CREATE ${idx.isUnique ? "UNIQUE " : ""}INDEX IF NOT EXISTS ${quote(idx.name)} ON ${quote(table.name)} (${cols});`);
        }
      }
      db.exec("COMMIT;");
      console.log("[local-db] Schema created successfully.");
    } catch (err) {
      db.exec("ROLLBACK;");
      console.error("[local-db] Error creating schema:", err);
      throw err;
    }
  }

  // Columns added to the app after the 0011 schema snapshot. Add them to
  // databases created before they existed, otherwise saving those records fails.
  const addedColumns: Array<[string, string, string]> = [
    ["expenses", "vehicle_mileage", "REAL"],
    ["expenses", "petrol_price", "REAL"],
    ["project_tasks", "assigned_by", "TEXT"],
    ["payments", "customer_id", "INTEGER"],
  ];
  for (const [table, column, type] of addedColumns) {
    const existing = (db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map(c => c.name);
    if (existing.length && !existing.includes(column)) db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${type}`);
  }

  // Check if products need seeding
  const productCount = db.prepare("SELECT COUNT(*) as count FROM products").all()[0]?.count || 0;
  const catalogPath = path.join(process.cwd(), "tmp/import/full-catalog.json");
  if (productCount === 0 && fs.existsSync(catalogPath)) {
    console.log("[local-db] Seeding products and variants from full-catalog.json...");
    try {
      const items = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
      const now = new Date().toISOString();

      db.exec("BEGIN TRANSACTION;");
      const insertProduct = db.prepare(`
        INSERT INTO products (name, category, subcategory, series, brand, description, hsn, tax_rate, warranty, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'Noviq', ?, ?, ?, ?, 1, ?, ?)
      `);
      const insertVariant = db.prepare(`
        INSERT INTO variants (product_id, sku, name, attributes, selling_price, purchase_cost, tax_rate, hsn, warranty, image_key, active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `);

      const productMap = new Map();
      let pCount = 0;
      let vCount = 0;

      for (const item of items) {
        const prodKey = `${item.category}:::${item.series}:::${item.name}`;
        let prodId = productMap.get(prodKey);
        if (!prodId) {
          const res = insertProduct.run(
            item.name,
            item.category || "Smart Home",
            item.subcategory || null,
            item.series || null,
            item.description || item.name,
            item.hsn || null,
            Number(item.gst || 18),
            item.warranty || null,
            now,
            now
          );
          prodId = Number(res.lastInsertRowid);
          productMap.set(prodKey, prodId);
          pCount++;
        }

        const attrs = JSON.stringify({
          module: item.module,
          technology: item.technology,
          material: item.material,
          finish: item.finish,
        });

        try {
          insertVariant.run(
            prodId,
            item.sku || `SKU-${vCount + 1}`,
            item.name,
            attrs,
            Number(item.sellingPrice || 0),
            Number(item.purchaseCost || 0),
            Number(item.gst || 18),
            item.hsn || null,
            item.warranty || null,
            item.image || null
          );
          vCount++;
        } catch {
          // ignore duplicate SKU if any
        }
      }

      db.exec("COMMIT;");
      console.log(`[local-db] Seeded ${pCount} products and ${vCount} variants.`);
    } catch (err: any) {
      try { db.exec("ROLLBACK;"); } catch {}
      console.warn("[local-db] Seeding error (non-fatal):", err?.message);
    }
  }

  // Ensure dealer-specific tables exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS dealer_invoice_sequences (
      dealer_id TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      last_number INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (dealer_id, financial_year)
    );
    CREATE TABLE IF NOT EXISTS dealer_price_overrides (
      id TEXT PRIMARY KEY,
      dealer_id TEXT NOT NULL,
      variant_id TEXT NOT NULL,
      override_price REAL NOT NULL,
      notes TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dealer_id TEXT NOT NULL,
      customer_code TEXT,
      customer_type TEXT DEFAULT 'Individual',
      name TEXT NOT NULL,
      display_name TEXT,
      primary_contact TEXT,
      phone TEXT,
      whatsapp TEXT,
      email TEXT,
      alternate_phone TEXT,
      gstin TEXT,
      pan TEXT,
      billing_address TEXT,
      city TEXT,
      state TEXT DEFAULT 'Tamil Nadu',
      pincode TEXT,
      country TEXT DEFAULT 'India',
      lead_source TEXT DEFAULT 'Dealer Portal',
      assigned_to TEXT,
      status TEXT DEFAULT 'Prospect',
      notes TEXT,
      tags TEXT,
      archived INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS dealer_customer_sites (
      id TEXT PRIMARY KEY,
      dealer_id TEXT NOT NULL,
      customer_id INTEGER NOT NULL,
      site_code TEXT,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT,
      state TEXT DEFAULT 'Tamil Nadu',
      pincode TEXT,
      maps_url TEXT,
      contact_name TEXT,
      contact_phone TEXT,
      property_type TEXT,
      construction_stage TEXT,
      floors TEXT,
      neutral_wire TEXT,
      survey_notes TEXT,
      electrical_readiness TEXT,
      network_details TEXT,
      access_requirements TEXT,
      status TEXT DEFAULT 'Active',
      archived INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_customer_contacts (
      id TEXT PRIMARY KEY,
      dealer_id TEXT NOT NULL,
      customer_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      designation TEXT,
      phone TEXT,
      whatsapp TEXT,
      email TEXT,
      primary_contact INTEGER DEFAULT 0,
      notes TEXT,
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_customer_notes (
      id TEXT PRIMARY KEY,
      dealer_id TEXT NOT NULL,
      customer_id INTEGER NOT NULL,
      site_id TEXT,
      content TEXT NOT NULL,
      private INTEGER DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_quotations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dealer_id TEXT NOT NULL,
      number TEXT NOT NULL,
      revision INTEGER DEFAULT 0,
      customer_id INTEGER NOT NULL,
      site_id TEXT,
      title TEXT NOT NULL,
      quote_type TEXT NOT NULL,
      category TEXT,
      quote_date TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      status TEXT DEFAULT 'Draft',
      snapshot TEXT NOT NULL,
      total REAL DEFAULT 0,
      dealer_cost_ex_gst REAL DEFAULT 0,
      dealer_gst REAL DEFAULT 0,
      dealer_cost_with_gst REAL DEFAULT 0,
      dealer_profit REAL DEFAULT 0,
      dealer_margin REAL DEFAULT 0,
      sent_amount REAL DEFAULT 0,
      accepted_amount REAL DEFAULT 0,
      last_followup TEXT,
      archived INTEGER DEFAULT 0,
      created_by TEXT NOT NULL,
      sales_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_quotation_floors (
      id TEXT PRIMARY KEY,
      quotation_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS dealer_quotation_rooms (
      id TEXT PRIMARY KEY,
      floor_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS dealer_quotation_items (
      id TEXT PRIMARY KEY,
      quotation_id INTEGER NOT NULL,
      room_id TEXT NOT NULL,
      product_id INTEGER,
      variant_id INTEGER,
      snapshot TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      discount REAL DEFAULT 0,
      tax_rate REAL DEFAULT 18,
      tax_mode TEXT DEFAULT 'GST',
      installation REAL DEFAULT 0,
      note TEXT,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS dealer_quotation_milestones (
      id TEXT PRIMARY KEY,
      quotation_id INTEGER NOT NULL,
      revision INTEGER DEFAULT 0,
      name TEXT NOT NULL,
      percentage REAL DEFAULT 0,
      fixed_amount REAL,
      due_trigger TEXT,
      due_date TEXT,
      notes TEXT,
      amount REAL DEFAULT 0,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS dealer_quotation_revisions (
      id TEXT PRIMARY KEY,
      quotation_id INTEGER NOT NULL,
      revision INTEGER NOT NULL,
      snapshot TEXT NOT NULL,
      pdf_key TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_quotation_files (
      id TEXT PRIMARY KEY,
      quotation_id INTEGER NOT NULL,
      revision INTEGER NOT NULL,
      kind TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_key TEXT NOT NULL,
      content_type TEXT,
      size INTEGER,
      permanent INTEGER DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_invoices (
      id TEXT PRIMARY KEY,
      dealer_id TEXT NOT NULL,
      number TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      quotation_id INTEGER,
      customer_id INTEGER NOT NULL,
      site_id TEXT,
      invoice_date TEXT NOT NULL,
      due_date TEXT,
      billing_address TEXT,
      shipping_address TEXT,
      customer_gstin TEXT,
      place_of_supply TEXT,
      place_of_supply_code TEXT,
      supply_type TEXT,
      pricing_mode TEXT,
      subtotal REAL DEFAULT 0,
      discount_total REAL DEFAULT 0,
      taxable_total REAL DEFAULT 0,
      cgst_total REAL DEFAULT 0,
      sgst_total REAL DEFAULT 0,
      igst_total REAL DEFAULT 0,
      round_off REAL DEFAULT 0,
      grand_total REAL DEFAULT 0,
      amount_words TEXT,
      payment_terms TEXT,
      bank_details TEXT,
      company_snapshot TEXT,
      snapshot TEXT,
      status TEXT DEFAULT 'Draft',
      pdf_key TEXT,
      locked_at TEXT,
      cancelled_at TEXT,
      cancel_reason TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dealer_invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      description TEXT NOT NULL,
      sku TEXT,
      hsn_sac TEXT NOT NULL,
      uqc TEXT DEFAULT 'NOS',
      quantity REAL NOT NULL,
      rate REAL NOT NULL,
      discount_rate REAL DEFAULT 0,
      discount_amount REAL DEFAULT 0,
      taxable_value REAL NOT NULL,
      gst_rate REAL NOT NULL,
      cgst_amount REAL DEFAULT 0,
      sgst_amount REAL DEFAULT 0,
      igst_amount REAL DEFAULT 0,
      total REAL NOT NULL,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS dealer_invoice_payments (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      mode TEXT,
      reference TEXT,
      notes TEXT,
      received_by TEXT,
      created_at TEXT NOT NULL
    );
  `);

  return db;
}
