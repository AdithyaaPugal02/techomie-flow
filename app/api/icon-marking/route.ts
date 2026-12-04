import { env } from "cloudflare:workers";
import { SWITCH_ICONS } from "../../switch-icon-catalog";
import { layoutBoard, sameToken, type IconMarking, type MarkedBoard } from "../../switch-panel-layout";

// Public endpoint behind the customer's icon-marking link (/mark/<token>).
// No login: access is the unguessable token stored on the visit
// (survey.iconMarking.share.token, "<visitId>.<32 random chars>").
// It only exposes the visit's switch panels and only lets the customer set
// icons on existing keys. Staff can revoke or replace the token at any time.

type R = Record<string, unknown>;
const ICONS = new Set(SWITCH_ICONS.map((i) => i.n));
const notFound = () => Response.json({ error: "This link is no longer active. Please ask Techomie for a new one." }, { status: 404 });
const parse = (v: unknown): R => {
  try {
    return (typeof v === "string" ? JSON.parse(v) : v) || {};
  } catch {
    return {};
  }
};

async function load(token: string | null) {
  if (!token || token.length > 200) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || token.length - dot < 25) return null;
  const visitId = token.slice(0, dot);
  const v = await env.DB.prepare(
    "SELECT v.id, v.survey, l.customer_name FROM site_visits v JOIN leads l ON l.id = v.lead_id WHERE v.id = ?"
  )
    .bind(visitId)
    .first<R>();
  if (!v) return null;
  const survey = parse(v.survey);
  const marking = (survey.iconMarking || null) as IconMarking | null;
  if (!marking?.share?.token || !sameToken(marking.share.token, token)) return null;
  return { v, survey, marking };
}

const publicBoard = (b: MarkedBoard) => ({
  id: b.id,
  floor: b.floor || "",
  room: b.room,
  name: b.name,
  moduleSize: b.moduleSize,
  lights: b.lights,
  twoWay: b.twoWay,
  fans: b.fans,
  hv: b.hv,
  sockets: b.sockets,
  keyRows: b.keyRows,
  icons: b.icons || {},
  variant: b.variant ? { model: b.variant.model, protocol: b.variant.protocol, finish: b.variant.finish, colour: b.variant.colour } : undefined,
});

export async function GET(req: Request) {
  try {
    const found = await load(new URL(req.url).searchParams.get("t"));
    if (!found) return notFound();
    const first = String(found.v.customer_name || "").trim().split(/\s+/)[0] || "";
    return Response.json(
      { customer: first, boards: (found.marking.boards || []).map(publicBoard), savedAt: found.marking.clientUpdatedAt || null },
      { headers: { "cache-control": "no-store" } }
    );
  } catch {
    return Response.json({ error: "Unable to load the switch panels" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const text = await req.text();
    if (text.length > 100_000) return Response.json({ error: "Too much data" }, { status: 413 });
    const p = parse(text) as { t?: string; boards?: { id?: string; icons?: Record<string, unknown> }[] };
    const found = await load(p.t || null);
    if (!found) return notFound();
    if (!Array.isArray(p.boards) || p.boards.length > 500) return Response.json({ error: "Invalid request" }, { status: 400 });

    const now = new Date().toISOString();
    const incoming = new Map(p.boards.map((b) => [String(b?.id || ""), b?.icons || {}]));
    const boards = (found.marking.boards || []).map((b) => {
      const icons = incoming.get(b.id);
      if (!icons || typeof icons !== "object") return b;
      // Only real keys of this panel, only icons from the Noviq list.
      const allowed = new Set(layoutBoard(b).slots.map((s) => s.id));
      const clean: Record<string, number> = {};
      for (const [slot, n] of Object.entries(icons)) {
        const num = Number(n);
        if (allowed.has(slot) && ICONS.has(num)) clean[slot] = num;
      }
      const changed = JSON.stringify(clean) !== JSON.stringify(b.icons || {});
      return changed ? { ...b, icons: clean, clientUpdatedAt: now } : b;
    });

    const survey = { ...found.survey, iconMarking: { ...found.marking, boards, clientUpdatedAt: now } };
    await env.DB.prepare("UPDATE site_visits SET survey = ?, updated_at = ? WHERE id = ?")
      .bind(JSON.stringify(survey), now, found.v.id)
      .run();
    return Response.json({ ok: true, savedAt: now });
  } catch {
    return Response.json({ error: "Unable to save. Please try again." }, { status: 500 });
  }
}
