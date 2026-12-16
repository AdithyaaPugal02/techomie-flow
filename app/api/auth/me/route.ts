import { currentUser } from "../../../../lib/auth";

// Dealers never need their per-supplier discount overrides on the client; the
// key names would reveal the internal supplier split.
function forClient(user: NonNullable<Awaited<ReturnType<typeof currentUser>>>) {
  if (user.role !== "dealer" || !user.permissions) return user;
  let perms: unknown = user.permissions;
  if (typeof perms === "string") {
    try { perms = JSON.parse(perms); } catch { return user; }
  }
  if (!perms || typeof perms !== "object" || !("customDiscounts" in perms)) return user;
  const rest = { ...(perms as Record<string, unknown>) };
  delete rest.customDiscounts;
  return { ...user, permissions: typeof user.permissions === "string" ? JSON.stringify(rest) : rest };
}

export async function GET() {
  const user = await currentUser();
  return user ? Response.json({ user: forClient(user) }) : Response.json({ error: "Unauthorized" }, { status: 401 });
}
