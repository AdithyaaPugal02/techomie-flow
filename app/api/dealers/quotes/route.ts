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
      "q.archived=0",
    ];
    const args: any[] = [];

    if (dealerId) {
      where.push("(q.dealer_id=? OR q.created_by=? OR q.sales_id=?)");
      args.push(dealerId, dealerId, dealerId);
    }
    if (status) {
      where.push("LOWER(q.status)=LOWER(?)");
      args.push(status);
    }
    if (from) {
      where.push("q.quote_date>=?");
      args.push(from);
    }
    if (to) {
      where.push("q.quote_date<=?");
      args.push(to);
    }
    if (q) {
      where.push("(LOWER(q.number) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(q.title) LIKE ?)");
      const term = `%${q}%`;
      args.push(term, term, term, term);
    }

    const whereClause = where.join(" AND ");

    const countRow = await env.DB.prepare(
      `SELECT COUNT(*) as total FROM dealer_quotations q JOIN users u ON u.id=q.dealer_id LEFT JOIN dealer_customers c ON c.id=q.customer_id WHERE ${whereClause}`
    )
      .bind(...args)
      .first<{ total: number }>();

    const total = countRow?.total || 0;

    const quotations = (
      await env.DB.prepare(
        `SELECT q.*, c.name as customer_name, c.phone as customer_phone, u.name as dealer_name, u.email as dealer_email, u.permissions as dealer_permissions FROM dealer_quotations q JOIN users u ON u.id=q.dealer_id LEFT JOIN dealer_customers c ON c.id=q.customer_id WHERE ${whereClause} ORDER BY q.created_at DESC LIMIT ? OFFSET ?`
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
      };
    });

    return Response.json({
      quotations,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error: any) {
    return error instanceof Response ? error : Response.json({ error: error?.message || "Failed to load dealer quotations" }, { status: 500 });
  }
}
