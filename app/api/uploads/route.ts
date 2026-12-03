import { env } from "cloudflare:workers";
import { requireUser } from "../../../lib/auth";

const allowed: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/pjpeg": "jpg",
  "image/png": "png",
  "image/x-png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "application/pdf": "pdf",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export async function POST(req: Request) {
  try {
    await requireUser();
    const form = await req.formData(),
      file = form.get("file") || form.get("image");
    if (!(file instanceof File))
      return Response.json({ error: "Choose a file to upload" }, { status: 400 });

    const mime = (file.type || "").toLowerCase();
    let ext = allowed[mime];
    if (!ext) {
      const nameExt = (file.name.split(".").pop() || "").toLowerCase();
      if (["jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "mp4", "webm"].includes(nameExt)) {
        ext = nameExt === "jpeg" ? "jpg" : nameExt;
      }
    }
    if (!ext) {
      return Response.json({ error: "Use JPG, PNG, WebP, PDF, or MP4 file" }, { status: 400 });
    }
    if (file.size > 25 * 1024 * 1024) {
      return Response.json({ error: "File must be smaller than 25 MB" }, { status: 400 });
    }

    const name = `${crypto.randomUUID()}.${ext}`;
    // Derive the type from the vetted extension, never from the client, so a
    // file cannot be stored as HTML/SVG and run scripts on our origin.
    const contentType = ({ jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm" } as Record<string, string>)[ext];
    await env.FILES.put(name, file.stream(), { httpMetadata: { contentType } });
    return Response.json({ url: `/api/uploads/${name}`, key: name }, { status: 201 });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: "Unable to upload image" }, { status: 500 });
  }
}

