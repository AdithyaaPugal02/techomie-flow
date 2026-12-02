import { eq } from "drizzle-orm";import { getDb } from "../../../../db";import { users,auditLog } from "../../../../db/schema";import { clearLoginFailures,clientIp,hashPassword,loginBlocked,recordLoginFailure,setSession } from "../../../../lib/auth";
export async function POST(req:Request){
  try {
    const p=await req.json() as {email?:string,password?:string};
    const email=(p.email??"").toLowerCase().trim(),ipKey=`ip:${clientIp(req)}`,emailKey=`ip-email:${clientIp(req)}:${email}`;
    // 8 wrong passwords per account from one address, 30 per address overall.
    // Keyed by address so nobody elsewhere can lock the owner out.
    const wait=Math.max(loginBlocked(ipKey,30),loginBlocked(emailKey,8));
    if(wait)return Response.json({error:"Too many failed sign-in attempts. Try again later."},{status:429,headers:{"retry-after":String(wait)}});
    const row=(await getDb().select().from(users).where(eq(users.email,email)).limit(1))[0];
    if(!row||!row.active||await hashPassword(p.password??"",row.passwordSalt)!==row.passwordHash){recordLoginFailure(ipKey);recordLoginFailure(emailKey);return Response.json({error:"Invalid email or password"},{status:401});}
    clearLoginFailures(emailKey);
    const now=new Date().toISOString();
    await getDb().update(users).set({lastLogin:now}).where(eq(users.id,row.id));
    await getDb().insert(auditLog).values({userId:row.id,action:"login",entityType:"user",entityId:row.id,createdAt:now});
    await setSession(row.id);
    return Response.json({
      ok: true,
      user: { id: row.id, name: row.name, email: row.email, role: row.role }
    });
  } catch (error: any) {
    console.error("Sign-in failed", error);
    return Response.json({error: "Failed to sign in"}, {status: 500});
  }
}
