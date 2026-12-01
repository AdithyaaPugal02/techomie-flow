import { eq } from "drizzle-orm";import { getDb } from "../../../../db";import { users,auditLog } from "../../../../db/schema";import { hashPassword,setSession } from "../../../../lib/auth";
export async function POST(req:Request){
  try {
    const p=await req.json() as {email?:string,password?:string};
    const row=(await getDb().select().from(users).where(eq(users.email,(p.email??"").toLowerCase().trim())).limit(1))[0];
    if(!row||!row.active||await hashPassword(p.password??"",row.passwordSalt)!==row.passwordHash)return Response.json({error:"Invalid email or password"},{status:401});
    const now=new Date().toISOString();
    await getDb().update(users).set({lastLogin:now}).where(eq(users.id,row.id));
    await getDb().insert(auditLog).values({userId:row.id,action:"login",entityType:"user",entityId:row.id,createdAt:now});
    await setSession(row.id);
    return Response.json({
      ok: true,
      user: { id: row.id, name: row.name, email: row.email, role: row.role }
    });
  } catch (error: any) {
    const message = error?.cause?.message || error?.message || "Failed to sign in";
    return Response.json({error: message}, {status: 500});
  }
}
