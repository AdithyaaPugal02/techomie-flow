import { env } from "cloudflare:workers";
import { requireUser } from "../../../../lib/auth";

const fileName = (req: Request) =>
  decodeURIComponent(new URL(req.url).pathname.split("/").pop() || "");

const isValidImageName = (name: string) =>
  /^[a-zA-Z0-9_\-\.]+\.(jpg|jpeg|png|webp|gif|svg|avif|pdf|mp4|webm)$/i.test(name) && !name.includes("..");

export async function GET(req: Request) {
  try {
    await requireUser();
  } catch (e) {
    return e instanceof Response ? e : new Response("Unauthorized", { status: 401 });
  }
  const name = fileName(req);
  if (!isValidImageName(name)) return new Response("Not found", { status: 404 });
  const object = await env.FILES.get(name);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "private, max-age=31536000, immutable");
  headers.set("x-content-type-options", "nosniff");
  // Older uploads may include SVGs, which can carry scripts. Never render them
  // inline on our origin: sandbox them and force a download.
  if (/\.svg$/i.test(name) || /svg|html|xml/i.test(headers.get("content-type") || "")) {
    headers.set("content-security-policy", "sandbox; default-src 'none'");
    headers.set("content-disposition", "attachment");
  }
  if (object.size) headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}

export async function DELETE(req: Request) {
  try {
    await requireUser(["admin"]);
    const name = fileName(req);
    if (!isValidImageName(name)) return new Response("Not found", { status: 404 });
    await env.FILES.delete(name);
    return Response.json({ ok: true });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: "Unable to remove image" }, { status: 500 });
  }
}

