import { env } from "cloudflare:workers";
import { requireUser } from "@/lib/auth";

type Row = Record<string, unknown>;

export async function GET() {
  try {
    const user = await requireUser();

    const [
      devCountRes,
      guideCountRes,
      tbCountRes,
      subPendingRes,
      subApprovedRes,
      subRejectedRes,
      subPublishedRes,
      subTotalRes,
    ] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_devices WHERE status != 'Archived'").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_installation_guides WHERE published = 1").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_troubleshooting_articles WHERE published = 1").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_submissions WHERE status IN ('Submitted', 'Under Review')").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_submissions WHERE status = 'Approved'").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_submissions WHERE status = 'Rejected'").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_submissions WHERE status = 'Published'").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) as c FROM kb_submissions").first<{ c: number }>(),
    ]);

    // Recently added solutions
    const recentSolutions = (await env.DB.prepare(`
      SELECT t.id, t.title, t.device_category, t.device_model, t.severity, t.views, t.helpful_count, t.created_at,
             d.name as device_name
      FROM kb_troubleshooting_articles t
      LEFT JOIN kb_devices d ON d.id = t.device_id
      WHERE t.published = 1
      ORDER BY t.created_at DESC
      LIMIT 6
    `).all<Row>()).results;

    // Contributor leaderboard (technicians submitting solutions)
    const contributors = (await env.DB.prepare(`
      SELECT s.employee_id, s.employee_name,
             COUNT(s.id) as total_submissions,
             SUM(CASE WHEN s.status = 'Published' THEN 1 ELSE 0 END) as published_count,
             SUM(CASE WHEN s.status = 'Approved' THEN 1 ELSE 0 END) as approved_count,
             MAX(s.created_at) as last_submitted
      FROM kb_submissions s
      GROUP BY s.employee_id, s.employee_name
      ORDER BY published_count DESC, total_submissions DESC
      LIMIT 10
    `).all<Row>()).results;

    // Recent audit logs
    const auditLogs = (await env.DB.prepare(`
      SELECT *
      FROM kb_audit_logs
      ORDER BY created_at DESC
      LIMIT 20
    `).all<Row>()).results;

    // Feedback summary
    const feedbackStats = await env.DB.prepare(`
      SELECT
        COUNT(*) as total_feedback,
        SUM(CASE WHEN is_helpful = 1 THEN 1 ELSE 0 END) as helpful_yes,
        SUM(CASE WHEN is_helpful = 0 THEN 1 ELSE 0 END) as helpful_no
      FROM kb_feedback
    `).first<{ total_feedback: number; helpful_yes: number; helpful_no: number }>();

    return Response.json({
      counts: {
        devices: devCountRes?.c || 0,
        guides: guideCountRes?.c || 0,
        troubleshooting: tbCountRes?.c || 0,
        submissions_pending: subPendingRes?.c || 0,
        submissions_approved: subApprovedRes?.c || 0,
        submissions_rejected: subRejectedRes?.c || 0,
        submissions_published: subPublishedRes?.c || 0,
        submissions_total: subTotalRes?.c || 0,
        feedback_total: feedbackStats?.total_feedback || 0,
        helpful_yes: feedbackStats?.helpful_yes || 0,
        helpful_no: feedbackStats?.helpful_no || 0,
      },
      recent_solutions: recentSolutions,
      contributors,
      audit_logs: auditLogs
    });
  } catch (err: any) {
    if (err instanceof Response) return err;
    return Response.json({ error: err?.message || "Failed to load stats" }, { status: 500 });
  }
}
