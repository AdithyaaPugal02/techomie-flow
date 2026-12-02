import { redirect } from "next/navigation";
import { setSession } from "../../../../lib/auth";
import { getDb } from "../../../../db";
import { users } from "../../../../db/schema";
import { and, eq } from "drizzle-orm";

// Development-only shortcut that signs in as the first active admin.
// It is disabled unless the server runs in development mode AND
// ENABLE_DEV_LOGIN=1 is set. The Host header is never trusted, because the
// caller controls it.
export async function GET() {
  if (process.env.NODE_ENV !== "development" || process.env.ENABLE_DEV_LOGIN !== "1") {
    return new Response("Not found", { status: 404 });
  }

  const adminRows = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true)))
    .limit(1);
  const adminId = adminRows[0]?.id;
  if (!adminId) return new Response("No active admin account exists yet", { status: 404 });

  await setSession(adminId);
  return redirect("/");
}
