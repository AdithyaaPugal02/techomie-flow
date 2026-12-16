import { env } from "cloudflare:workers";
import { requireUser, hashPassword, randomToken } from "../../../lib/auth";
import { getDb } from "../../../db";
import { settings, users, auditLog } from "../../../db/schema";
import { eq } from "drizzle-orm";
import {
  getDealerDiscountConfig,
  DEFAULT_DEALER_DISCOUNT_CONFIG,
  DealerDiscountConfig,
  normalizeDealerTier,
} from "../../../lib/dealer-pricing";

type R = Record<string, any>;

const parse = (v: any, f: any = {}) => {
  try {
    let res = typeof v === "string" ? JSON.parse(v) : (v ?? f);
    if (typeof res === "string") {
      try { res = JSON.parse(res); } catch {}
    }
    return res && typeof res === "object" ? res : (v ?? f);
  } catch {
    return f;
  }
};

export async function GET(req: Request) {
  try {
    const admin = await requireUser(["admin"]);
    const url = new URL(req.url);
    const dealerId = url.searchParams.get("id");
    const q = (url.searchParams.get("q") || "").toLowerCase().trim();
    const tierFilter = url.searchParams.get("tier");
    const statusFilter = url.searchParams.get("status");

    const discountConfig = await getDealerDiscountConfig();

    if (dealerId) {
      const dealer = await env.DB.prepare(
        "SELECT id, name, email, phone, role, active, permissions, created_at, last_login FROM users WHERE id=? AND role='dealer'"
      )
        .bind(dealerId)
        .first<R>();

      if (!dealer) return Response.json({ error: "Dealer not found" }, { status: 404 });

      const perms = parse(dealer.permissions, {});
      const quotes = (
        await env.DB.prepare(
          "SELECT q.id, q.number, q.title, q.status, q.total, q.quote_date, q.created_at, c.name customer_name FROM dealer_quotations q LEFT JOIN dealer_customers c ON c.id=q.customer_id WHERE (q.dealer_id=? OR q.created_by=? OR q.sales_id=?) AND q.archived=0 ORDER BY q.created_at DESC LIMIT 100"
        )
          .bind(dealerId, dealerId, dealerId)
          .all()
      ).results;

      const invoices = (
        await env.DB.prepare(
          "SELECT i.id, i.number, i.status, i.grand_total, i.invoice_date, i.created_at, c.name customer_name FROM dealer_invoices i LEFT JOIN dealer_customers c ON c.id=i.customer_id WHERE (i.dealer_id=? OR i.created_by=?) ORDER BY i.created_at DESC LIMIT 100"
        )
          .bind(dealerId, dealerId)
          .all()
      ).results;

      const priceOverrides = (
        await env.DB.prepare(
          "SELECT po.*, v.name variant_name, v.sku, v.selling_price base_price FROM dealer_price_overrides po LEFT JOIN variants v ON CAST(v.id AS TEXT)=CAST(po.variant_id AS TEXT) WHERE po.dealer_id=? ORDER BY po.updated_at DESC"
        )
          .bind(dealerId)
          .all()
      ).results;

      return Response.json({
        dealer: {
          ...dealer,
          dealerTier: normalizeDealerTier(perms.dealerTier),
          dealership: perms.dealership || {},
          customDiscounts: perms.customDiscounts || null,
        },
        quotes,
        invoices,
        priceOverrides,
        discountConfig,
      });
    }

    // List all dealers
    const dealerRows = (
      await env.DB.prepare(
        "SELECT id, name, email, phone, role, active, permissions, created_at, last_login FROM users WHERE role='dealer' ORDER BY created_at DESC"
      ).all<R>()
    ).results;

    // Get aggregate metrics for all dealers from dedicated dealer tables
    const [allQuotes, allInvoices, allCustomers] = await Promise.all([
      env.DB.prepare(
        "SELECT id, dealer_id, created_by, sales_id, total, status FROM dealer_quotations WHERE archived=0"
      ).all<R>(),
      env.DB.prepare(
        "SELECT id, dealer_id, created_by, grand_total, status FROM dealer_invoices WHERE status != 'Cancelled'"
      ).all<R>(),
      env.DB.prepare(
        "SELECT id, dealer_id, assigned_to FROM dealer_customers WHERE archived=0"
      ).all<R>(),
    ]);

    const quotesList = allQuotes.results || [];
    const invoicesList = allInvoices.results || [];
    const customersList = allCustomers.results || [];

    const dealers = dealerRows
      .map((d) => {
        const perms = parse(d.permissions, {});
        const tier = normalizeDealerTier(perms.dealerTier);
        const dQuotes = quotesList.filter((q) => q.dealer_id === d.id || q.created_by === d.id || q.sales_id === d.id);
        const dQuoteTotal = dQuotes.reduce((acc, q) => acc + Number(q.total || 0), 0);
        const dAcceptedQuotes = dQuotes.filter((q) => ["accepted", "won", "invoiced"].includes(String(q.status).toLowerCase()));
        const dInvoices = invoicesList.filter((inv) => inv.dealer_id === d.id || inv.created_by === d.id);
        const dInvoiceTotal = dInvoices.reduce((acc, inv) => acc + Number(inv.grand_total || 0), 0);
        const dCustomers = customersList.filter((c) => c.dealer_id === d.id || c.assigned_to === d.id);

        return {
          id: d.id,
          name: d.name,
          email: d.email,
          phone: d.phone,
          active: Boolean(d.active),
          createdAt: d.created_at,
          lastLogin: d.last_login,
          dealerTier: tier,
          dealership: perms.dealership || {},
          customDiscounts: perms.customDiscounts || null,
          stats: {
            quotesCount: dQuotes.length,
            quotesValue: dQuoteTotal,
            acceptedQuotesCount: dAcceptedQuotes.length,
            invoicesCount: dInvoices.length,
            invoicesValue: dInvoiceTotal,
            customersCount: dCustomers.length,
          },
        };
      })
      .filter((d) => {
        if (tierFilter && d.dealerTier !== tierFilter) return false;
        if (statusFilter === "active" && !d.active) return false;
        if (statusFilter === "inactive" && d.active) return false;
        if (q) {
          const matchName = String(d.name || "").toLowerCase().includes(q);
          const matchEmail = String(d.email || "").toLowerCase().includes(q);
          const matchCompany = String(d.dealership?.displayName || "").toLowerCase().includes(q);
          const matchPhone = String(d.phone || "").includes(q);
          if (!matchName && !matchEmail && !matchCompany && !matchPhone) return false;
        }
        return true;
      });

    // Global summary
    const summary = {
      totalDealers: dealerRows.length,
      activeDealers: dealerRows.filter((d) => Boolean(d.active)).length,
      mainDealerCount: dealers.filter((d) => d.dealerTier === "main_dealer").length,
      authorisedCount: dealers.filter((d) => d.dealerTier === "authorized").length,
      subDealerCount: dealers.filter((d) => d.dealerTier === "sub_dealer").length,
      totalQuotedValue: dealers.reduce((acc, d) => acc + d.stats.quotesValue, 0),
      totalInvoicedValue: dealers.reduce((acc, d) => acc + d.stats.invoicesValue, 0),
      totalQuotes: dealers.reduce((acc, d) => acc + d.stats.quotesCount, 0),
      totalInvoices: dealers.reduce((acc, d) => acc + d.stats.invoicesCount, 0),
    };

    return Response.json({
      dealers,
      summary,
      discountConfig,
    });
  } catch (error: any) {
    return error instanceof Response ? error : Response.json({ error: error?.message || "Failed to load dealers" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireUser(["admin"]);
    const body = await req.json();

    const name = String(body.name || "").trim();
    const email = String(body.email || "").toLowerCase().trim();
    const password = String(body.password || "").trim();
    const phone = String(body.phone || "").trim();
    const dealerTier = normalizeDealerTier(body.dealerTier);
    const dealership = body.dealership || {};
    const customDiscounts = body.customDiscounts || null;

    if (!name || !email.includes("@") || password.length < 6) {
      return Response.json(
        { error: "Valid name, email address, and password of at least 6 characters are required" },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = crypto.randomUUID();
    const salt = randomToken();
    const pwdHash = await hashPassword(password, salt);
    const now = new Date().toISOString();

    const perms: Record<string, any> = {
      dealerTier,
      dealership: {
        displayName: dealership.displayName || name,
        legalName: dealership.legalName || dealership.displayName || name,
        contactPerson: dealership.contactPerson || name,
        phone: dealership.phone || phone,
        email: dealership.email || email,
        address: dealership.address || "",
        city: dealership.city || "Coimbatore",
        state: dealership.state || "Tamil Nadu",
        pincode: dealership.pincode || "641048",
        gstin: dealership.gstin || "",
        pan: dealership.pan || "",
        bankName: dealership.bankName || "",
        bankAccount: dealership.bankAccount || "",
        bankIfsc: dealership.bankIfsc || "",
        logoUrl: dealership.logoUrl || "",
        ...(dealership || {}),
      },
    };

    if (customDiscounts && typeof customDiscounts === "object") {
      perms.customDiscounts = customDiscounts;
    }

    try {
      await db.insert(users).values({
        id,
        name,
        email,
        phone: phone || null,
        role: "dealer",
        passwordSalt: salt,
        passwordHash: pwdHash,
        permissions: perms as any,
        active: body.active !== false,
        createdAt: now,
      });
    } catch (err: any) {
      if (String(err?.message || "").includes("UNIQUE") || String(err?.message || "").includes("email")) {
        return Response.json({ error: "A user or dealer with this email already exists" }, { status: 409 });
      }
      throw err;
    }

    await db.insert(auditLog).values({
      userId: admin.id,
      action: "dealer_created",
      entityType: "dealer",
      entityId: id,
      createdAt: now,
    });

    return Response.json(
      {
        ok: true,
        dealer: {
          id,
          name,
          email,
          phone,
          role: "dealer",
          dealerTier,
          dealership: perms.dealership,
          active: body.active !== false,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    return error instanceof Response ? error : Response.json({ error: error?.message || "Failed to create dealer" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const admin = await requireUser(["admin"]);
    const body = await req.json();
    const action = String(body.action || "update");

    // Action: Update Global Dealer Discount Configuration
    if (action === "config") {
      const config = body.config as Partial<DealerDiscountConfig>;
      if (!config) return Response.json({ error: "Configuration object required" }, { status: 400 });

      const current = await getDealerDiscountConfig();
      const updated: DealerDiscountConfig = {
        mainDealer: {
          discount: Number(config.mainDealer?.discount ?? current.mainDealer.discount),
        },
        authorized: {
          phliptonDiscount: Number(config.authorized?.phliptonDiscount ?? current.authorized.phliptonDiscount),
          varniDiscount: Number(config.authorized?.varniDiscount ?? current.authorized.varniDiscount),
          otherDiscount: Number(config.authorized?.otherDiscount ?? current.authorized.otherDiscount),
        },
        subDealer: {
          threshold: Number(config.subDealer?.threshold ?? current.subDealer.threshold),
          tier1Discount: Number(config.subDealer?.tier1Discount ?? current.subDealer.tier1Discount),
          tier2Discount: Number(config.subDealer?.tier2Discount ?? current.subDealer.tier2Discount),
        },
      };

      const now = new Date().toISOString();
      await env.DB.prepare(
        "INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('dealer_discount_config', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=excluded.updated_at"
      )
        .bind(JSON.stringify(updated), admin.id, now)
        .run();

      await env.DB.prepare(
        "INSERT INTO audit_log (user_id, action, entity_type, entity_id, created_at) VALUES (?, 'dealer_discount_config_updated', 'setting', 'dealer_discount_config', ?)"
      )
        .bind(admin.id, now)
        .run();

      return Response.json({ ok: true, config: updated });
    }

    const id = String(body.id || "");
    if (!id) return Response.json({ error: "Dealer ID is required" }, { status: 400 });

    const existing = await env.DB.prepare(
      "SELECT id, name, email, phone, role, active, permissions FROM users WHERE id=? AND role='dealer'"
    )
      .bind(id)
      .first<R>();

    if (!existing) return Response.json({ error: "Dealer not found" }, { status: 404 });

    const now = new Date().toISOString();

    // Action: Toggle Active Status
    if (action === "toggle_active") {
      const newActive = !Boolean(existing.active);
      await env.DB.prepare("UPDATE users SET active=? WHERE id=?")
        .bind(newActive ? 1 : 0, id)
        .run();

      await env.DB.prepare(
        "INSERT INTO audit_log (user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, 'dealer', ?, ?)"
      )
        .bind(admin.id, newActive ? "dealer_activated" : "dealer_deactivated", id, now)
        .run();

      return Response.json({ ok: true, active: newActive });
    }

    // Action: Reset Password
    if (action === "reset_password") {
      const newPassword = String(body.password || "").trim();
      if (newPassword.length < 6) {
        return Response.json({ error: "New password must be at least 6 characters" }, { status: 400 });
      }

      const salt = randomToken();
      const pwdHash = await hashPassword(newPassword, salt);
      await env.DB.prepare("UPDATE users SET password_salt=?, password_hash=? WHERE id=?")
        .bind(salt, pwdHash, id)
        .run();

      await env.DB.prepare(
        "INSERT INTO audit_log (user_id, action, entity_type, entity_id, created_at) VALUES (?, 'dealer_password_reset', 'dealer', ?, ?)"
      )
        .bind(admin.id, id, now)
        .run();

      return Response.json({ ok: true, message: "Password updated successfully" });
    }

    // Action: Dealer-specific Price Override
    if (action === "price_override") {
      const variantId = String(body.variantId || "");
      const overridePrice = Number(body.overridePrice);
      const notes = String(body.notes || "");

      if (!variantId || !(overridePrice >= 0)) {
        return Response.json({ error: "Variant ID and valid override price required" }, { status: 400 });
      }

      const overrideId = crypto.randomUUID();
      await env.DB.prepare(
        "INSERT INTO dealer_price_overrides (id, dealer_id, variant_id, override_price, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
        .bind(overrideId, id, variantId, overridePrice, notes, now)
        .run();

      return Response.json({ ok: true, overrideId });
    }

    // Action: General Update (Tier, Name, Phone, Email, Dealership, Custom Discounts)
    const perms = parse(existing.permissions, {});

    if (body.dealerTier) perms.dealerTier = normalizeDealerTier(body.dealerTier);
    if (body.dealership) {
      perms.dealership = { ...(perms.dealership || {}), ...body.dealership };
    }
    if (body.customDiscounts !== undefined) {
      perms.customDiscounts = body.customDiscounts;
    }

    const updates: string[] = ["permissions = ?"];
    const args: any[] = [JSON.stringify(perms)];

    if (body.name?.trim()) {
      updates.push("name = ?");
      args.push(body.name.trim());
    }
    if (body.phone !== undefined) {
      updates.push("phone = ?");
      args.push(body.phone ? String(body.phone).trim() : null);
    }
    if (body.email?.includes("@")) {
      updates.push("email = ?");
      args.push(body.email.toLowerCase().trim());
    }
    if (body.active !== undefined) {
      updates.push("active = ?");
      args.push(body.active ? 1 : 0);
    }

    args.push(id);
    await env.DB.prepare(`UPDATE users SET ${updates.join(", ")} WHERE id=?`)
      .bind(...args)
      .run();

    await env.DB.prepare(
      "INSERT INTO audit_log (user_id, action, entity_type, entity_id, created_at) VALUES (?, 'dealer_updated', 'dealer', ?, ?)"
    )
      .bind(admin.id, id, now)
      .run();

    return Response.json({
      ok: true,
      dealer: {
        id,
        name: body.name || existing.name,
        email: body.email || existing.email,
        phone: body.phone !== undefined ? body.phone : existing.phone,
        active: body.active !== undefined ? body.active : Boolean(existing.active),
        dealerTier: perms.dealerTier,
        dealership: perms.dealership,
        customDiscounts: perms.customDiscounts,
      },
    });
  } catch (error: any) {
    return error instanceof Response ? error : Response.json({ error: error?.message || "Failed to update dealer" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const admin = await requireUser(["admin"]);
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) return Response.json({ error: "Dealer ID required" }, { status: 400 });

    const quoteCount = await env.DB.prepare(
      "SELECT COUNT(*) as count FROM dealer_quotations WHERE dealer_id=? OR created_by=? OR sales_id=?"
    )
      .bind(id, id, id)
      .first<{ count: number }>();

    const now = new Date().toISOString();
    if (quoteCount && quoteCount.count > 0) {
      // Deactivate rather than delete to preserve historic financial audit integrity
      await env.DB.prepare("UPDATE users SET active=0 WHERE id=?").bind(id).run();
      await env.DB.prepare(
        "INSERT INTO audit_log (user_id, action, entity_type, entity_id, created_at) VALUES (?, 'dealer_deactivated_on_delete_request', 'dealer', ?, ?)"
      )
        .bind(admin.id, id, now)
        .run();
      return Response.json({ ok: true, message: "Dealer has active quotations. Account deactivated instead." });
    }

    await env.DB.prepare("DELETE FROM users WHERE id=? AND role='dealer'").bind(id).run();
    await env.DB.prepare(
      "INSERT INTO audit_log (user_id, action, entity_type, entity_id, created_at) VALUES (?, 'dealer_deleted', 'dealer', ?, ?)"
    )
      .bind(admin.id, id, now)
      .run();

    return Response.json({ ok: true, message: "Dealer removed permanently" });
  } catch (error: any) {
    return error instanceof Response ? error : Response.json({ error: error?.message || "Failed to delete dealer" }, { status: 500 });
  }
}
