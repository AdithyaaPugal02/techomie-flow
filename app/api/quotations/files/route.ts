import { env } from 'cloudflare:workers';
import { requireUser } from '../../../../lib/auth';

export async function GET(req: Request) {
  try {
    const u = await requireUser(['admin', 'crm', 'sales', 'dealer']),
      x = new URL(req.url),
      key = x.searchParams.get('key');
    if (!key) return Response.json({ error: 'File key required' }, { status: 400 });

    if (u.role === "dealer") {
      const row = await env.DB.prepare(
        "SELECT f.*, q.dealer_id, q.created_by, q.sales_id FROM dealer_quotation_files f JOIN dealer_quotations q ON q.id=f.quotation_id WHERE f.file_key=? AND (q.dealer_id=? OR q.created_by=? OR q.sales_id=?)"
      ).bind(key, u.id, u.id, u.id).first<any>();
      if (!row) return Response.json({ error: 'File unavailable' }, { status: 404 });

      const obj = await env.FILES.get(key);
      if (!obj) return Response.json({ error: 'Stored file missing' }, { status: 404 });
      return new Response(obj.body, {
        headers: {
          'content-type': row.content_type || 'application/octet-stream',
          'content-disposition': `inline; filename="${String(row.file_name).replaceAll('"', '')}"`,
        },
      });
    }

    // Non-dealer
    let row = await env.DB.prepare(
      "SELECT f.*, q.created_by, q.sales_id FROM quotation_files f JOIN quotations q ON q.id=f.quotation_id WHERE f.file_key=?"
    ).bind(key).first<any>();

    if (!row && u.role === "admin") {
      row = await env.DB.prepare(
        "SELECT f.*, q.dealer_id, q.created_by, q.sales_id FROM dealer_quotation_files f JOIN dealer_quotations q ON q.id=f.quotation_id WHERE f.file_key=?"
      ).bind(key).first<any>();
    }

    if (!row) return Response.json({ error: 'File unavailable' }, { status: 404 });

    const obj = await env.FILES.get(key);
    if (!obj) return Response.json({ error: 'Stored file missing' }, { status: 404 });
    return new Response(obj.body, {
      headers: {
        'content-type': row.content_type || 'application/octet-stream',
        'content-disposition': `inline; filename="${String(row.file_name).replaceAll('"', '')}"`,
      },
    });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: 'Unable to open file' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const u = await requireUser(['admin', 'crm', 'sales', 'dealer']),
      f = await req.formData(),
      id = Number(f.get('quotationId')),
      revision = Number(f.get('revision') || 0),
      file = f.get('file'),
      kind = String(f.get('kind') || 'Generated PDF');
    if (!id || !(file instanceof File))
      return Response.json({ error: 'Quotation and file are required' }, { status: 400 });

    if (file.size > 20 * 1024 * 1024)
      return Response.json({ error: 'File must be below 20 MB' }, { status: 400 });

    const ext = file.type === 'application/pdf' ? 'pdf' : file.name.split('.').pop() || 'bin',
      key = `quotes/${id}/rev-${revision}/${crypto.randomUUID()}.${ext}`;

    if (u.role === "dealer") {
      const q = await env.DB.prepare("SELECT * FROM dealer_quotations WHERE id=? AND (dealer_id=? OR created_by=? OR sales_id=?)").bind(id, u.id, u.id, u.id).first<any>();
      if (!q) return Response.json({ error: 'Quotation unavailable' }, { status: 404 });

      await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });

      const row = crypto.randomUUID(),
        t = new Date().toISOString();
      await env.DB.prepare(
        'INSERT INTO dealer_quotation_files(id,quotation_id,revision,kind,file_name,file_key,content_type,size,permanent,created_by,created_at)VALUES(?,?,?,?,?,?,?,?,1,?,?)'
      ).bind(row, id, revision, kind, file.name, key, file.type, file.size, u.id, t).run();

      if (kind.includes('PDF'))
        await env.DB.prepare(
          'UPDATE dealer_quotation_revisions SET pdf_key=? WHERE quotation_id=? AND revision=?'
        ).bind(key, id, revision).run();

      await env.DB.prepare(
        "INSERT INTO activities(entity_type,entity_id,type,content,created_by,created_at)VALUES('quotation',?,'PDF Generated',?,?,?)"
      ).bind(String(id), `${file.name} stored permanently`, u.id, t).run();

      return Response.json({ file: { id: key, name: file.name } }, { status: 201 });
    }

    // Non-dealer
    const q = await env.DB.prepare("SELECT * FROM quotations WHERE id=?").bind(id).first<any>();
    if (!q) return Response.json({ error: 'Quotation unavailable' }, { status: 404 });

    await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });

    const row = crypto.randomUUID(),
      t = new Date().toISOString();
    await env.DB.prepare(
      'INSERT INTO quotation_files(id,quotation_id,revision,kind,file_name,file_key,content_type,size,permanent,created_by,created_at)VALUES(?,?,?,?,?,?,?,?,1,?,?)'
    ).bind(row, id, revision, kind, file.name, key, file.type, file.size, u.id, t).run();

    if (kind.includes('PDF'))
      await env.DB.prepare(
        'UPDATE quotation_revisions SET pdf_key=? WHERE quotation_id=? AND revision=?'
      ).bind(key, id, revision).run();

    await env.DB.prepare(
      "INSERT INTO activities(entity_type,entity_id,type,content,created_by,created_at)VALUES('quotation',?,'PDF Generated',?,?,?)"
    ).bind(String(id), `${file.name} stored permanently`, u.id, t).run();

    return Response.json({ file: { id: key, name: file.name } }, { status: 201 });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: 'Unable to save quotation file' }, { status: 500 });
  }
}
