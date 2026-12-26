import{env}from'cloudflare:workers';import{requireUser}from'../../../lib/auth';import{additionalDiscountAmount}from'../../../lib/quote-discount';import{projectIconsKey,projectPanels}from'../../../lib/switch-panel-templates';import{isDuplicateProjectId,nextProjectNumber}from'../../../lib/project-number';import{insertTask,projectTasks}from'../../../lib/project-tasks';type R=Record<string,any>;const now=()=>new Date().toISOString(),stages=['Confirmed','Advance Pending','Advance Received','Material Planning','Procurement','Materials Ready','Materials at Site','Installation Scheduled','Installation','Testing & Configuration','Handover & Training','Completed','On Hold','Cancelled'];const audit=(u:string,a:string,id:string)=>env.DB.prepare("INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,?,?,?,?)").bind(u,a,'project',id,now()).run();const activity=(u:string,id:string,type:string,text:string)=>env.DB.prepare("INSERT INTO activities(entity_type,entity_id,type,content,created_by,created_at)VALUES('project',?,?,?,?,?)").bind(id,type,text,u,now()).run();
// Projects are internal: dealers (who can self-register) must never see them.
const permitted=(u:{id:string;role:string})=>u.role==='dealer'?'1=0':'1=1';
export async function GET(req:Request){try{const u=await requireUser(['admin','crm','sales','technician']),x=new URL(req.url),id=x.searchParams.get('id'),admin=u.role==='admin';if(id){const p=await env.DB.prepare(`SELECT p.*,c.name customer_name,c.phone,cs.name site_name,cs.address site_address,cs.city,cs.electrical_readiness,cs.network_details,q.number quote_number,m.name manager_name,s.name sales_name FROM projects p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN customer_sites cs ON cs.id=p.site_id LEFT JOIN quotations q ON q.id=p.quotation_id LEFT JOIN users m ON m.id=p.manager_id LEFT JOIN users s ON s.id=p.sales_id WHERE p.id=? AND ${permitted(u)}`).bind(id).first<R>();if(!p)return Response.json({error:'Project not found or unavailable'},{status:404});const q=(sql:string)=>(env.DB.prepare(sql).bind(id).all<R>());const[tasks,materials,team,milestones,payments,invoices,expenses,variations,docs,warranties,service,activities]=await Promise.all([projectTasks(id),q('SELECT m.*,v.name vendor_name FROM project_materials m LEFT JOIN vendors v ON v.id=m.vendor_id WHERE m.project_id=? ORDER BY m.name'),q('SELECT pt.*,u.name,u.role user_role FROM project_team pt JOIN users u ON u.id=pt.user_id WHERE pt.project_id=? AND pt.active=1'),q('SELECT * FROM project_milestones WHERE project_id=? ORDER BY sort_order'),q('SELECT p.*,u.name received_by_name FROM payments p LEFT JOIN users u ON u.id=p.received_by WHERE p.project_id=? AND p.archived=0 ORDER BY p.date DESC'),q('SELECT * FROM tax_invoices WHERE project_id=? ORDER BY invoice_date DESC'),admin?q('SELECT * FROM expenses WHERE project_id=? AND archived=0 ORDER BY date DESC'):Promise.resolve({results:[]}),q('SELECT * FROM scope_variations WHERE project_id=? ORDER BY created_at DESC'),q("SELECT * FROM attachments WHERE entity_type='project' AND entity_id=? AND archived=0 ORDER BY created_at DESC"),q('SELECT * FROM warranties WHERE project_id=? ORDER BY created_at DESC'),q('SELECT * FROM service_tickets WHERE project_id=? AND archived=0 ORDER BY created_at DESC'),q("SELECT a.*,u.name staff_name FROM activities a LEFT JOIN users u ON u.id=a.created_by WHERE a.entity_type='project' AND a.entity_id=? ORDER BY a.created_at DESC")]);const received=payments.results.reduce((a,r)=>a+Number(r.amount||0),0),taskPct=tasks.results.length?Math.round(tasks.results.filter(r=>r.status==='Completed').length/tasks.results.length*100):0,required=materials.results.reduce((a,r)=>a+Number(r.required_qty||0),0),ready=materials.results.reduce((a,r)=>a+Math.min(Number(r.at_site_qty||r.received_qty||0),Number(r.required_qty||0)),0),materialPct=required?Math.round(ready/required*100):0,safeMaterials=materials.results.map(r=>admin?r:((({buying_price,freight,...rest})=>rest)(r)));const financials=admin?projectFinancials(p,materials.results,expenses.results,variations.results):null;const safeProject=admin?p:{...((({value,...rest})=>u.role==='technician'?rest:p)(p)),scope_snapshot:stripCosts(p.scope_snapshot)};return Response.json({project:safeProject,tasks:tasks.results,materials:safeMaterials,team:team.results,milestones:u.role==='technician'?[]:milestones.results,payments:u.role==='technician'?[]:payments.results,invoices:u.role==='technician'?[]:invoices.results,expenses:expenses.results,variations:variations.results,documents:docs.results,warranties:warranties.results,service:service.results,activities:activities.results,financials,summary:{received:u.role==='technician'?null:received,pending:u.role==='technician'?null:Math.max(0,Number(p.value)-received),taskPct,materialPct,nextTask:tasks.results.find(r=>r.status!=='Completed')?.title||'No pending task'}})}const where=['p.archived=0',permitted(u)],args:unknown[]=[];
for(const[k,col]of[['status','p.status'],['health','p.health'],['category','p.category'],['manager','p.manager_id'],['quotationId','p.quotation_id']]as const){const v=x.searchParams.get(k);if(v){where.push(`${col}=?`);args.push(k==='quotationId'?Number(v):v)}}const qv=x.searchParams.get('q');if(qv){where.push('(p.id LIKE ? OR p.title LIKE ? OR c.name LIKE ? OR cs.name LIKE ? OR q.number LIKE ? OR c.phone LIKE ? OR m.name LIKE ?)');
for(let i=0;i<7;i++)args.push(`%${qv}%`)}const alert=x.searchParams.get('alert'),today=new Date().toISOString().slice(0,10);if(alert==='delayed')where.push("p.planned_end<CURRENT_DATE AND p.status NOT IN('Completed','Cancelled')");if(alert==='payment')where.push("COALESCE((SELECT SUM(amount)FROM payments py WHERE py.project_id=p.id AND py.archived=0),0)<p.value");if(alert==='material')where.push("EXISTS(SELECT 1 FROM project_materials pm WHERE pm.project_id=p.id AND pm.received_qty<pm.required_qty)");if(alert==='today')where.push("substr(p.planned_end,1,10)=CURRENT_DATE");const page=Math.max(1,Number(x.searchParams.get('page')||1)),limit=25,base=`FROM projects p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN customer_sites cs ON cs.id=p.site_id LEFT JOIN quotations q ON q.id=p.quotation_id LEFT JOIN users m ON m.id=p.manager_id WHERE ${where.join(' AND ')}`,count=await env.DB.prepare(`SELECT COUNT(*) n ${base}`).bind(...args).first<{n:number}>(),rows=(await env.DB.prepare(`SELECT p.*,c.name customer_name,c.phone,cs.name site_name,cs.city,q.number quote_number,m.name manager_name,COALESCE((SELECT SUM(amount)FROM payments py WHERE py.project_id=p.id AND py.archived=0),0)received,(SELECT title FROM project_tasks t WHERE t.project_id=p.id AND t.status!='Completed' ORDER BY due_at LIMIT 1)next_task ${base} ORDER BY p.updated_at DESC LIMIT ? OFFSET ?`).bind(...args,limit,(page-1)*limit).all<R>()).results.map(r=>{const out:R={...r,pending:Math.max(0,Number(r.value)-Number(r.received))};delete out.scope_snapshot;if(u.role==='technician'){delete out.value;delete out.received;delete out.pending}return out});if(u.role==='admin'&&rows.length){const ids=rows.map(r=>String(r.id)),marks=ids.map(()=>'?').join(','),[mats,exps,vars]=await Promise.all([env.DB.prepare(`SELECT * FROM project_materials WHERE project_id IN(${marks})`).bind(...ids).all<R>(),env.DB.prepare(`SELECT * FROM expenses WHERE archived=0 AND project_id IN(${marks})`).bind(...ids).all<R>(),env.DB.prepare(`SELECT * FROM scope_variations WHERE project_id IN(${marks})`).bind(...ids).all<R>()]),snaps=new Map((await env.DB.prepare(`SELECT id,scope_snapshot FROM projects WHERE id IN(${marks})`).bind(...ids).all<R>()).results.map(r=>[String(r.id),r]));for(const row of rows){const id=String(row.id),f=projectFinancials(snaps.get(id)||{},mats.results.filter(m=>String(m.project_id)===id),exps.results.filter(e=>String(e.project_id)===id),vars.results.filter(v=>String(v.project_id)===id));row.total_expense=f.totalExpense;row.profit=f.profit;row.margin=f.margin}}const users=(await env.DB.prepare("SELECT id,name,role FROM users WHERE active=1 ORDER BY name").all()).results,customers=(await env.DB.prepare("SELECT id,name FROM customers WHERE archived=0 ORDER BY name").all()).results,sites=(await env.DB.prepare("SELECT id,customer_id,name FROM customer_sites WHERE archived=0 ORDER BY name").all()).results,quotes=(await env.DB.prepare("SELECT id,number,customer_id,site_id,total,revision,snapshot FROM quotations WHERE lower(status) IN('accepted','won','invoiced') ORDER BY created_at DESC").all<R>()).results.map(({snapshot,...q})=>({...q,has_switch_panels:hasPanels(snapshot)}));return Response.json({projects:rows,pagination:{page,pages:Math.ceil((count?.n||0)/limit),total:count?.n||0},filters:{users,customers,sites,quotes},stages})}catch(e){return e instanceof Response?e:Response.json({error:e instanceof Error?e.message:'Unable to load projects'},{status:500})}}
/**
 * Next free project number. Uses the highest number in use, not a row count:
 * after a project is deleted, a count hands out a number that is still taken.
 */
async function nextProjectId() {
  const prefix = `PRJ-${new Date().getFullYear()}-`;
  const rows = (await env.DB.prepare("SELECT id FROM projects WHERE id LIKE ?").bind(`${prefix}%`).all<R>()).results;
  return nextProjectNumber(prefix, rows.map((r) => String(r.id)));
}

/** Site for a new project: the chosen one, the quotation's, the customer's first, or a new one. */
async function projectSite(p: R, quote: R | null): Promise<string> {
  if (p.siteId) return String(p.siteId);
  if (quote?.site_id) return String(quote.site_id);
  const existing = await env.DB.prepare("SELECT id FROM customer_sites WHERE customer_id=? AND archived=0 ORDER BY id LIMIT 1").bind(p.customerId).first<R>();
  if (existing?.id) return String(existing.id);
  const cust = await env.DB.prepare("SELECT name, billing_address, city, pincode FROM customers WHERE id=?").bind(p.customerId).first<R>();
  const id = `SITE-${Date.now().toString().slice(-6)}`;
  await env.DB.prepare("INSERT INTO customer_sites(id, customer_id, name, address, city, pincode, status, archived) VALUES (?,?,?,?,?,?,'Active',0)")
    .bind(id, p.customerId, String(p.title || (cust?.name ? `${cust.name} Project` : "Project Location")), String(p.address || p.siteAddress || cust?.billing_address || cust?.city || "Project Location"), String(p.city || cust?.city || "Coimbatore"), cust?.pincode || null)
    .run();
  return id;
}

/** Add the project manager, milestones, checklist tasks and materials that are not there yet. */
async function fillProject(id: string, o: { managerId: string; userId: string; value: number; plan: R[]; dueAt: string | null; quotationId: unknown; at: string }) {
  const existing = async (sql: string) => (await env.DB.prepare(sql).bind(id).all<R>()).results;
  if (!(await existing("SELECT id FROM project_team WHERE project_id=?")).length)
    await env.DB.prepare("INSERT INTO project_team(id,project_id,user_id,role,active,assigned_at)VALUES(?,?,?,'Project Manager',1,?)").bind(crypto.randomUUID(), id, o.managerId, o.at).run();

  const milestones = new Set((await existing("SELECT sort_order FROM project_milestones WHERE project_id=?")).map((r) => Number(r.sort_order)));
  for (const [i, m] of o.plan.entries()) {
    if (milestones.has(i)) continue;
    await env.DB.prepare("INSERT INTO project_milestones(id,project_id,name,due_condition,amount,received,status,sort_order)VALUES(?,?,?,?,?,0,'Pending',?)")
      .bind(crypto.randomUUID(), id, m.name, m.condition || null, (o.value * Number(m.percent || 0)) / 100, i)
      .run();
  }

  const tasks = new Set((await existing("SELECT title FROM project_tasks WHERE project_id=?")).map((r) => String(r.title)));
  for (const [i, title] of defaultChecklist().entries()) {
    if (tasks.has(title)) continue;
    await insertTask({ id: crypto.randomUUID(), project_id: id, title, category: taskCategory(title), assigned_to: o.managerId, assigned_by: o.userId, priority: "Normal", status: "To Do", due_at: o.dueAt, mandatory: 1, sort_order: i, created_at: o.at });
  }

  if (!o.quotationId) return;
  const materials = new Set((await existing("SELECT quotation_item_id FROM project_materials WHERE project_id=?")).map((r) => String(r.quotation_item_id)));
  const items = (await env.DB.prepare("SELECT qi.*,json_extract(qi.snapshot,'$.name')name,json_extract(qi.snapshot,'$.sku')sku FROM quotation_items qi WHERE qi.quotation_id=?").bind(o.quotationId).all<R>()).results;
  for (const x of items) {
    if (materials.has(String(x.id))) continue;
    await env.DB.prepare("INSERT INTO project_materials(id,project_id,quotation_item_id,name,sku,required_qty,ordered_qty,received_qty,at_site_qty,installed_qty,status,updated_at)VALUES(?,?,?,?,?,?,0,0,0,0,'Required',?)")
      .bind(crypto.randomUUID(), id, x.id, x.name || "Quoted item", x.sku || null, x.quantity, o.at)
      .run();
  }
}

export async function POST(req: Request) {
  try {
    const u = await requireUser(["admin", "crm", "sales", "technician"]), p = (await req.json()) as R, direct = !!p.direct;
    if (!p.customerId || !p.title || !p.category || !p.managerId) return Response.json({ error: "Customer, project title, category and manager are required" }, { status: 400 });
    let quote: R | null = null, project: R | null = null;
    if (direct) {
      if (!p.directReason || !p.scope) return Response.json({ error: "Direct projects require scope and approval reason" }, { status: 400 });
    } else {
      if (!p.quotationId) return Response.json({ error: "Accepted quotation is required" }, { status: 400 });
      quote = await env.DB.prepare("SELECT * FROM quotations WHERE id=? AND lower(status) IN('accepted','won','invoiced','converted to project')").bind(p.quotationId).first<R>();
      if (!quote) return Response.json({ error: "Only an accepted quotation can create a project" }, { status: 409 });
      // One quotation, one project. A conversion that stopped part-way left its
      // project behind, so converting again finishes that one.
      project = await env.DB.prepare("SELECT * FROM projects WHERE quotation_id=? AND archived=0 ORDER BY created_at,id LIMIT 1").bind(p.quotationId).first<R>();
    }

    const created = now(), existed = !!project, plan: R[] = p.paymentPlan || [{ name: "Advance", percent: 20 }, { name: "Procurement", percent: 60 }, { name: "Handover", percent: 20 }];
    if (!project) {
      const siteId = await projectSite(p, quote), value = direct ? Number(p.value || 0) : Number(quote?.total || p.value || 0), snapshot = quote?.snapshot || JSON.stringify({ scope: p.scope });
      for (let attempt = 1; !project; attempt++) {
        const id = await nextProjectId();
        try {
          await env.DB.prepare("INSERT INTO projects(id,customer_id,site_id,quotation_id,quotation_revision,lead_id,site_visit_id,title,category,scope,scope_snapshot,direct_reason,primary_contact,manager_id,sales_id,status,health,value,payment_plan,planned_start,planned_end,notes,checklist,site_readiness,testing_checklist,handover,archived,created_at,updated_at)VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Confirmed','On Track',?,?,?,?,?,?,'{}','{}','{}',0,?,?)")
            .bind(id, p.customerId, siteId, p.quotationId || null, Number(quote?.revision || 0), p.leadId || null, p.siteVisitId || null, p.title, p.category, p.scope || null, typeof snapshot === "string" ? snapshot : JSON.stringify(snapshot), p.directReason || null, p.primaryContact || null, p.managerId, p.salesId || u.id, value, JSON.stringify(plan), p.plannedStart || null, p.plannedEnd || null, p.notes || null, JSON.stringify(defaultChecklist()), created, created)
            .run();
          project = { id, value, manager_id: p.managerId, payment_plan: JSON.stringify(plan), planned_end: p.plannedEnd || null };
        } catch (e) {
          // Someone else took this number a moment ago: try the next one.
          if (attempt >= 5 || !isDuplicateProjectId(e)) throw e;
        }
      }
    }

    const id = String(project.id), unfinished = !existed || String(quote?.status).toLowerCase() === "accepted";
    if (unfinished) {
      const savedPlan = parseJson(project.payment_plan);
      await fillProject(id, { managerId: String(project.manager_id || p.managerId), userId: u.id, value: Number(project.value || 0), plan: Array.isArray(savedPlan) ? savedPlan : plan, dueAt: project.planned_end || null, quotationId: direct ? null : p.quotationId, at: created });
      if (quote && p.customIcons)
        await env.DB.prepare("INSERT INTO settings(key,value,updated_by,updated_at)VALUES(?,?,?,?) ON CONFLICT(key) DO NOTHING").bind(projectIconsKey(id), JSON.stringify({ mode: "custom", icons: {}, updatedAt: created }), u.id, created).run();
      await activity(u.id, id, "Project Created", direct ? "Admin-approved direct project created" : "Accepted quotation converted to project with locked scope");
      await audit(u.id, "project_created", id);
    }
    if (quote && String(quote.status) === "Accepted") {
      await env.DB.prepare("UPDATE quotations SET status='Converted to Project',updated_at=? WHERE id=?").bind(created, quote.id).run();
      await env.DB.prepare("INSERT INTO activities(entity_type,entity_id,type,content,created_by,created_at)VALUES('quotation',?,'Converted to Project',?,?,?)").bind(String(quote.id), `Linked project ${id}`, u.id, created).run();
      await env.DB.prepare("INSERT INTO audit_log(user_id,action,entity_type,entity_id,created_at)VALUES(?,'quote_converted_to_project','quotation',?,?)").bind(u.id, String(quote.id), created).run();
    }
    return Response.json({ project: { id }, existed }, { status: existed ? 200 : 201 });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to create project" }, { status: 500 });
  }
}
export async function PATCH(req:Request){try{const u=await requireUser(['admin','crm','sales','technician']),p=await req.json()as R,id=String(p.id),project=await env.DB.prepare(`SELECT p.* FROM projects p WHERE p.id=? AND ${permitted(u)}`).bind(id).first<R>();if(!project)return Response.json({error:'Project unavailable'},{status:404});const action=String(p.action),t=now();if(action==='status'){const next=String(p.status);if(!stages.includes(next))return Response.json({error:'Invalid project stage'},{status:400});const materials=(await env.DB.prepare('SELECT * FROM project_materials WHERE project_id=?').bind(id).all<R>()).results,tasks=(await env.DB.prepare('SELECT * FROM project_tasks WHERE project_id=?').bind(id).all<R>()).results,ready=materials.every(x=>Number(x.at_site_qty||x.received_qty)>=Number(x.required_qty)),readiness=JSON.parse(String(project.site_readiness||'{}')),testing=JSON.parse(String(project.testing_checklist||'{}')),handover=JSON.parse(String(project.handover||'{}'));if(next==='Procurement'&&!project.quotation_id&&!project.direct_reason)return Response.json({error:'Approved scope is required before Procurement'},{status:409});if(next==='Installation'&&(!ready||!readiness.confirmed)&&!(u.role==='admin'&&p.overrideReason))return Response.json({error:'Materials and site readiness must be confirmed before Installation'},{status:409});if(next==='Testing & Configuration'&&tasks.some(x=>x.category==='Installation'&&x.status!=='Completed'))return Response.json({error:'Complete installation checklist before Testing'},{status:409});if(next==='Handover & Training'&&!testing.completed)return Response.json({error:'Testing and configuration must be completed before Handover'},{status:409});if(next==='Completed'&&(!handover.accepted||tasks.some(x=>x.mandatory&&x.status!=='Completed'))&&!(u.role==='admin'&&p.overrideReason))return Response.json({error:'Handover acceptance and required checklist are incomplete'},{status:409});
await env.DB.prepare("UPDATE projects SET status=?,health=?,actual_start=CASE WHEN ?='Installation' AND actual_start IS NULL THEN ? ELSE actual_start END,actual_end=CASE WHEN ?='Completed' THEN ? ELSE actual_end END,updated_at=? WHERE id=?").bind(next,p.health||project.health,next,t,next,t,t,id).run();
await activity(u.id,id,'Stage Updated',`${project.status} → ${next}. ${String(p.notes||p.overrideReason||'')}`);return Response.json({ok:true})}if(action==='task'){if(!['admin','crm','sales'].includes(u.role))return Response.json({error:'Only managers can create tasks'},{status:403});
await insertTask({id:crypto.randomUUID(),project_id:id,title:p.title,floor_room:p.floorRoom||null,category:p.category||'Other',assigned_to:p.assignedTo||project.manager_id,assigned_by:p.assignedBy||u.id,priority:p.priority||'Normal',status:'To Do',due_at:p.dueAt||null,mandatory:p.mandatory?1:0,notes:p.notes||null,sort_order:999,created_at:t});
await activity(u.id,id,'Task Added',String(p.title));return Response.json({ok:true})}if(action==='completeTask'){const task=await env.DB.prepare('SELECT * FROM project_tasks WHERE id=? AND project_id=?').bind(p.taskId,id).first<R>();if(!task||(u.role==='technician'&&task.assigned_to!==u.id))return Response.json({error:'Task unavailable'},{status:404});if(!p.notes)return Response.json({error:'Completion note is required'},{status:400});
await env.DB.prepare("UPDATE project_tasks SET status='Completed',completed_at=?,completion_proof=?,notes=COALESCE(notes,'')||? WHERE id=?").bind(t,p.proof||null,`\n${p.notes}`,p.taskId).run();
await activity(u.id,id,'Task Completed',`${task.title}: ${p.notes}`);return Response.json({ok:true})}if(action==='updateTask'){const task=await env.DB.prepare('SELECT * FROM project_tasks WHERE id=? AND project_id=?').bind(p.taskId,id).first<R>();if(!task)return Response.json({error:'Task unavailable'},{status:404});const manager=['admin','crm','sales'].includes(u.role);if(!manager&&task.assigned_to!==u.id)return Response.json({error:'You can update only tasks assigned to you'},{status:403});const sets:string[]=[],vals:unknown[]=[],changes:string[]=[];if(p.status!==undefined){const next=String(p.status);if(!['To Do','In Progress','Blocked'].includes(next))return Response.json({error:'Use Complete to finish a task'},{status:400});if(next!==task.status){sets.push('status=?','completed_at=NULL');vals.push(next);changes.push(`${task.status} → ${next}`)}}if(manager&&p.assignedTo!==undefined&&String(p.assignedTo||'')!==String(task.assigned_to||'')){const who=p.assignedTo?await env.DB.prepare('SELECT name FROM users WHERE id=? AND active=1').bind(p.assignedTo).first<R>():null;if(p.assignedTo&&!who)return Response.json({error:'Employee not found'},{status:400});sets.push('assigned_to=?','assigned_by=?');vals.push(p.assignedTo||null,u.id);changes.push(`assigned to ${who?.name||'nobody'}`)}if(manager&&p.dueAt!==undefined&&String(p.dueAt||'')!==String(task.due_at||'')){sets.push('due_at=?');vals.push(p.dueAt||null);changes.push(`due ${p.dueAt||'cleared'}`)}if(!sets.length)return Response.json({ok:true});await env.DB.prepare(`UPDATE project_tasks SET ${sets.join(',')} WHERE id=?`).bind(...vals,p.taskId).run();await env.DB.prepare('UPDATE projects SET updated_at=? WHERE id=?').bind(t,id).run();await activity(u.id,id,'Task Updated',`${task.title}: ${changes.join(', ')}`);return Response.json({ok:true})}if(action==='material'){await env.DB.prepare("UPDATE project_materials SET ordered_qty=?,received_qty=?,at_site_qty=?,installed_qty=?,status=?,vendor_id=?,purchase_reference=?,expected_delivery=?,actual_received=?,buying_price=CASE WHEN ?='admin' THEN ? ELSE buying_price END,freight=CASE WHEN ?='admin' THEN ? ELSE freight END,updated_at=? WHERE id=? AND project_id=?").bind(Number(p.orderedQty||0),Number(p.receivedQty||0),Number(p.atSiteQty||0),Number(p.installedQty||0),p.status,p.vendorId||null,p.purchaseReference||null,p.expectedDelivery||null,p.actualReceived||null,u.role,p.buyingPrice||null,u.role,p.freight||0,t,p.materialId,id).run();
await activity(u.id,id,'Material Updated',String(p.notes||p.status));return Response.json({ok:true})}if(action==='team'){if(!['admin','crm','sales'].includes(u.role))return Response.json({error:'Manager permission required'},{status:403});
await env.DB.prepare("INSERT INTO project_team(id,project_id,user_id,role,active,assigned_at)VALUES(?,?,?,?,1,?)").bind(crypto.randomUUID(),id,p.userId,p.role||'Technician',t).run();
await activity(u.id,id,'Team Assigned',`Employee assigned as ${p.role||'Technician'}`);return Response.json({ok:true})}if(action==='readiness'){await env.DB.prepare("UPDATE projects SET site_readiness=?,health=?,updated_at=? WHERE id=?").bind(JSON.stringify(p.readiness||{}),p.health||((p.readiness as R)?.confirmed?'On Track':'Waiting for Customer'),t,id).run();
await activity(u.id,id,'Site Readiness Updated',String(p.notes||'Readiness checklist saved'));return Response.json({ok:true})}if(action==='testing'){await env.DB.prepare("UPDATE projects SET testing_checklist=?,updated_at=? WHERE id=?").bind(JSON.stringify(p.testing||{}),t,id).run();
await activity(u.id,id,'Testing Updated',String(p.notes||'Testing checklist saved'));return Response.json({ok:true})}if(action==='handover'){await env.DB.prepare("UPDATE projects SET handover=?,handover_at=?,updated_at=? WHERE id=?").bind(JSON.stringify(p.handover||{}),p.date||t,t,id).run();
await activity(u.id,id,'Handover Recorded',String(p.notes||'Customer handover recorded'));return Response.json({ok:true})}if(action==='variation'){if(u.role!=='admin')return Response.json({error:'Admin approval is required for confirmed scope changes'},{status:403});
await env.DB.prepare("INSERT INTO scope_variations(id,project_id,reason,value_impact,payment_impact,status,quotation_revision,snapshot,created_by,approved_by,created_at,approved_at)VALUES(?,?,?,?,?,'Approved',?,?,?, ?,?,?)").bind(crypto.randomUUID(),id,p.reason,Number(p.valueImpact||0),p.paymentImpact||null,p.quotationRevision||null,JSON.stringify(p.snapshot||{}),u.id,u.id,t,t).run();
await activity(u.id,id,'Scope Variation Approved',`${p.reason}; value impact ${p.valueImpact}`);return Response.json({ok:true})}return Response.json({error:'Unsupported action'},{status:400})}catch(e){return e instanceof Response?e:Response.json({error:e instanceof Error?e.message:'Unable to update project'},{status:500})}}

export async function DELETE(req: Request) {
  try {
    const u = await requireUser(["admin"]);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return Response.json({ error: "Project ID is required" }, { status: 400 });
    await env.DB.batch([
      env.DB.prepare("DELETE FROM project_tasks WHERE project_id=?").bind(id),
      env.DB.prepare("DELETE FROM project_materials WHERE project_id=?").bind(id),
      env.DB.prepare("DELETE FROM project_team WHERE project_id=?").bind(id),
      env.DB.prepare("DELETE FROM project_milestones WHERE project_id=?").bind(id),
      env.DB.prepare("DELETE FROM scope_variations WHERE project_id=?").bind(id),
      env.DB.prepare("DELETE FROM attachments WHERE entity_type='project' AND entity_id=?").bind(id),
      env.DB.prepare("DELETE FROM activities WHERE entity_type='project' AND entity_id=?").bind(id),
      env.DB.prepare("DELETE FROM settings WHERE key=?").bind(projectIconsKey(id)),
      env.DB.prepare("DELETE FROM projects WHERE id=?").bind(id),
    ]);
    await audit(u.id, "project_deleted", id);
    return Response.json({ ok: true });
  } catch (e) {
    return e instanceof Response ? e : Response.json({ error: e instanceof Error ? e.message : "Unable to delete project" }, { status: 500 });
  }
}

// Only a yes/no goes to the browser: sending every accepted quotation in full
// made the project list response grow without limit.
const hasPanels=(snapshot:unknown)=>{try{return projectPanels(parseJson(snapshot)).panels.length>0}catch{return false}};
const defaultChecklist=()=>['Site access/permission confirmed','Electrical wiring/readiness checked','Neutral wire availability checked where required','Stable power confirmed','Wi-Fi/router/network readiness checked','Materials verified','Materials delivered to site','Products installed','Devices paired/configured','Mobile app configured','Alexa/Google integration tested','Customer training completed','Handover photos uploaded','Customer acceptance recorded'];const taskCategory=(x:string)=>x.includes('Material')?'Material Planning':x.includes('install')||x.includes('Products')?'Installation':x.includes('configured')||x.includes('app')?'Configuration':x.includes('tested')?'Testing':x.includes('training')?'Customer Training':x.includes('Handover')||x.includes('acceptance')?'Handover':'Electrical Check';

// ---------------------------------------------------------------------------
// Project profit (Admin only). Revenue is the quoted taxable value (ex-GST, the
// same basis as the quotation's admin profit) plus approved scope variations.
// Cost = materials (actual buying price when entered on the Materials tab,
// otherwise the buying cost saved on the quotation) + approved project expenses.
// ---------------------------------------------------------------------------
const PRIVATE_KEYS=['purchaseCost','purchase_cost','buyingPrice','supplierPrice','supplier','margin','profit','minimumPrice','cost'];
const APPROVED_EXPENSE=['Approved','Reimbursement Pending','Reimbursed'];
const PENDING_EXPENSE=['Draft','Submitted','Under Review','Returned for Correction'];
const round2=(n:number)=>Math.round(n*100)/100;
const parseJson=(v:unknown):R=>{if(!v)return{};if(typeof v==='object')return v as R;try{return JSON.parse(String(v))}catch{return{}}};
const snapshotItems=(snap:R):R[]=>(snap?.floors||[]).flatMap((f:R)=>(f?.rooms||[]).flatMap((r:R)=>r?.items||[])).concat(snap?.projectItems||[]);
const itemCost=(it:R)=>Number(it.purchaseCost??it.purchase_cost??it.buyingPrice??it.cost??0)||0;
function stripCosts(raw:unknown){if(!raw)return raw;const snap=parseJson(raw);const clean=(v:any):any=>Array.isArray(v)?v.map(clean):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!PRIVATE_KEYS.includes(k)).map(([k,x])=>[k,clean(x)])):v;return JSON.stringify(clean(snap))}
function projectFinancials(project:R,materials:R[],expenses:R[],variations:R[]){
  const scope=parseJson(project.scope_snapshot);
  const items=snapshotItems(scope).filter(it=>!(it.optional&&it.excluded));
  let quotedRevenue=0,plannedMaterialCost=0;const unitCostBySku=new Map<string,number>(),unitCostByName=new Map<string,number>();
  for(const it of items){const qty=Number(it.qty||1),base=Number(it.price||0)*qty;quotedRevenue+=base-base*Number(it.discount||0)/100;const c=itemCost(it);plannedMaterialCost+=c*qty;if(it.sku&&!unitCostBySku.has(String(it.sku)))unitCostBySku.set(String(it.sku),c);if(it.name&&!unitCostByName.has(String(it.name)))unitCostByName.set(String(it.name),c)}
  quotedRevenue-=additionalDiscountAmount(scope,quotedRevenue);
  const variationRevenue=variations.filter(v=>String(v.status||'Approved')==='Approved').reduce((a,v)=>a+Number(v.value_impact||0),0);
  let materialCost=0,actualPriced=0;
  if(materials.length){for(const m of materials){const qty=Number(m.required_qty||0),hasActual=m.buying_price!==null&&m.buying_price!==undefined&&m.buying_price!=='';if(hasActual)actualPriced++;const unit=hasActual?Number(m.buying_price):(unitCostBySku.get(String(m.sku||''))??unitCostByName.get(String(m.name||''))??0);materialCost+=unit*qty+Number(m.freight||0)}}else materialCost=plannedMaterialCost;
  const byCategory:Record<string,number>={};let approvedExpenses=0,pendingExpenses=0;
  for(const e of expenses){const status=String(e.status||'');if(APPROVED_EXPENSE.includes(status)){const v=Number(e.approved_amount??e.amount??0)+Number(e.tax||0);approvedExpenses+=v;const k=String(e.category||'Other');byCategory[k]=round2((byCategory[k]||0)+v)}else if(PENDING_EXPENSE.includes(status))pendingExpenses+=Number(e.amount||0)+Number(e.tax||0)}
  const revenue=quotedRevenue+variationRevenue,totalExpense=materialCost+approvedExpenses,profit=revenue-totalExpense,projectedProfit=profit-pendingExpenses;
  return{quotedRevenue:round2(quotedRevenue),variationRevenue:round2(variationRevenue),revenue:round2(revenue),plannedMaterialCost:round2(plannedMaterialCost),materialCost:round2(materialCost),materialsWithActualPrice:actualPriced,materialCount:materials.length,approvedExpenses:round2(approvedExpenses),pendingExpenses:round2(pendingExpenses),expensesByCategory:byCategory,totalExpense:round2(totalExpense),profit:round2(profit),margin:revenue>0?Math.round(profit/revenue*1000)/10:0,projectedProfit:round2(projectedProfit),plannedProfit:round2(quotedRevenue-plannedMaterialCost)};
}
