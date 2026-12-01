import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET() {
  try {
    const user = await requireUser(["admin"]);
    const feedback = (await env.DB.prepare(`
      SELECT f.*, u.email as user_email, u.role as user_role
      FROM kb_feedback f
      LEFT JOIN users u ON u.id = f.submitted_by
      ORDER BY f.created_at DESC
      LIMIT 100
    `).all<Row>()).results;

    return Response.json({ feedback });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load feedback" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();
    const { article_type, article_id, article_title, is_helpful, feedback_text } = body;

    if (!article_id || !article_type || is_helpful === undefined) {
      return Response.json({ error: "Article ID, type, and feedback rating are required" }, { status: 400 });
    }

    const id = `fb-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const helpfulBool = Boolean(is_helpful);

    await env.DB.prepare(`
      INSERT INTO kb_feedback (
        id, article_type, article_id, article_title, is_helpful, feedback_text,
        submitted_by, submitted_by_name, reviewed_by_admin, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).bind(
      id,
      article_type,
      article_id,
      article_title || "Article",
      helpfulBool ? 1 : 0,
      feedback_text?.trim() || null,
      user.id,
      user.name,
      now
    ).run();

    // Increment counter on article
    if (article_type === "troubleshooting_article") {
      const col = helpfulBool ? "helpful_count" : "not_helpful_count";
      await env.DB.prepare(`UPDATE kb_troubleshooting_articles SET ${col} = ${col} + 1 WHERE id = ?`).bind(article_id).run();
    }

    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to submit feedback" }, { status: 500 });
  }
}
