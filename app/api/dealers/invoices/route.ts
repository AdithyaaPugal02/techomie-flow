import { env } from "cloudflare:workers";
import { requireUser } from "../../../../lib/auth";

type R = Record<string, any>;

export async function GET(req: Request) {
  try {
    const admin = await requireUser(["admin"]);
    const url = new URL(req.url);
    const dealerId = url.searchParams.get("dealerId");
    const status = url.searchParams.get("status");
    const q = (url.searchParams.get("q") || "").toLowerCase().trim();
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const page = Math.max(1, Number(url.searchParams.get("page") || 1));
    const limit = Math.min(100, Math.max(10, Number(url.searchParams.get("limit") || 25)));

    const where: string[] = [
      "i.status != 'Cancelled'",
    ];
    const args: any[] = [];

    if (dealerId) {
      where.push("(i.dealer_id=? OR i.created_by=?)");
      args.push(dealerId, dealerId);
    }
    if (status) {
      where.push("LOWER(i.status)=LOWER(?)");
      args.push(status);
    }
    if (from) {
      where.push("i.invoice_date>=?");
      args.push(from);
    }
    if (to) {
      where.push("i.invoice_date<=?");
      args.push(to);
    }
    if (q) {
      where.push("(LOWER(i.number) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(u.name) LIKE ?)");
      const term = `%${q}%`;
      args.push(term, term, term);
    }

    const whereClause = where.join(" AND ");

    const countRow = await env.DB.prepare(
      `SELECT COUNT(*) as total FROM dealer_invoices i JOIN users u ON u.id=i.dealer_id LEFT JOIN dealer_customers c ON c.id=i.customer_id WHERE ${whereClause}`
    )
      .bind(...args)
      .first<{ total: number }>();

    const total = countRow?.total || 0;

    const invoices = (
      await env.DB.prepare(
        `SELECT i.*, c.name as customer_name, c.phone as customer_phone, u.name as dealer_name, u.email as dealer_email, u.permissions as dealer_permissions, (SELECT COALESCE(SUM(amount), 0) FROM dealer_invoice_payments WHERE invoice_id=i.id) as paid_amount FROM dealer_invoices i JOIN users u ON u.id=i.dealer_id LEFT JOIN dealer_customers c ON c.id=i.customer_id WHERE ${whereClause} ORDER BY i.created_at DESC LIMIT ? OFFSET ?`
      )
        .bind(...args, limit, (page - 1) * limit)
        .all<R>()
    ).results.map((row) => {
      let dealerTier = "sub_dealer";
      let dealershipName = row.dealer_name;
      try {
        const perms = typeof row.dealer_permissions === "string" ? JSON.parse(row.dealer_permissions) : row.dealer_permissions;
        if (perms?.dealerTier) dealerTier = perms.dealerTier;
        if (perms?.dealership?.displayName) dealershipName = perms.dealership.displayName;
      } catch {}

      return {
        ...row,
        dealerTier,
        dealershipName,
        balance_amount: Math.max(0, Number(row.grand_total || 0) - Number(row.paid_amount || 0)),
      };
    });

    return Response.json({
      invoices,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error: any) {
    return error instanceof Response ? error : Response.json({ error: error?.message || "Failed to load dealer invoices" }, { status: 500 });
  }
}
