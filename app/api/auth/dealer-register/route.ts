import { eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { users, auditLog } from "../../../../db/schema";
import { hashPassword, randomToken, setSession } from "../../../../lib/auth";

export async function POST(req: Request) {
  try {
    const p = (await req.json()) as {
      name?: string;
      dealershipName?: string;
      email?: string;
      phone?: string;
      city?: string;
      password?: string;
    };

    const email = (p.email ?? "").toLowerCase().trim();
    const contactName = (p.name ?? "").trim();
    const dealership = (p.dealershipName ?? "").trim();
    const displayName = dealership
      ? contactName
        ? `${dealership} (${contactName})`
        : dealership
      : contactName;
    const phone = (p.phone ?? "").trim();
    const password = p.password ?? "";

    if (!displayName || !email.includes("@") || password.length < 6) {
      return Response.json(
        {
          error:
            "Dealership or contact name, a valid email address, and a password of at least 6 characters are required.",
        },
        { status: 400 },
      );
    }

    const db = getDb();
    const existing = (
      await db.select().from(users).where(eq(users.email, email)).limit(1)
    )[0];
    if (existing) {
      return Response.json(
        {
          error:
            "An account with this email address already exists. Please sign in instead.",
        },
        { status: 409 },
      );
    }

    const id = crypto.randomUUID();
    const salt = randomToken();
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password, salt);

    await db.insert(users).values({
      id,
      name: displayName,
      email,
      phone: phone || null,
      role: "dealer",
      passwordHash,
      passwordSalt: salt,
      active: true,
      notificationPreferences: JSON.stringify({
        dealership: dealership || displayName,
        contactPerson: contactName || displayName,
        city: p.city?.trim() || null,
        type: "dealer",
      }),
      createdAt: now,
      lastLogin: now,
    });

    await db.insert(auditLog).values({
      userId: id,
      action: "dealer_registered",
      entityType: "user",
      entityId: id,
      createdAt: now,
    });

    await setSession(id);

    return Response.json(
      {
        ok: true,
        user: {
          id,
          name: displayName,
          email,
          role: "dealer",
        },
      },
      { status: 201 },
    );
  } catch (error: any) {
    const message =
      error?.cause?.message ||
      error?.message ||
      "Failed to register dealer account";
    return Response.json({ error: message }, { status: 500 });
  }
}

