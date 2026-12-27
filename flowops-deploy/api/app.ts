import express, { type Request, type Response } from "express";
import pg from "pg";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { DEFAULT_CONFIG } from "@flowops/shared";
import { reconcile } from "../src/reconciliation/engine.ts";
import { CALCULATION_VERSION, type EngineInput } from "../src/reconciliation/types.ts";

pg.types.setTypeParser(1082, v=>v); pg.types.setTypeParser(1700, Number);
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const sha = (s:string) => createHash("sha256").update(s).digest("hex");
export const pw = (p:string, salt=randomBytes(16).toString("hex")) => `${salt}:${scryptSync(p,salt,32).toString("hex")}`;
type U = { user_id:number; workspace_id:number; role:string };
export const fail = (status:number, message:string) => Object.assign(new Error(message), { status });
export const audit = (db:pg.PoolClient, u:U, action:string, detail:unknown) => db.query("insert into audit_log(workspace_id,user_id,action,detail) values($1,$2,$3,$4)",[u.workspace_id,u.user_id,action,JSON.stringify(detail)]);

async function tx<T>(fn:(db:pg.PoolClient)=>Promise<T>) {
  const db = await pool.connect();
  try { await db.query("begin"); const out = await fn(db); await db.query("commit"); return out; }
  catch (e) { await db.query("rollback"); throw e; } finally { db.release(); }
}
export const app = express(); app.disable("x-powered-by"); app.use(express.json({ limit:"2mb" }));
// Single-instance, in-memory limiter: 5 unsuccessful tries per address and email in 15 minutes
const tries = new Map<string,{n:number;until:number}>();
app.use((req,res,next) => {
  res.set({ "X-Content-Type-Options":"nosniff", "X-Frame-Options":"DENY", "Cache-Control":"no-store", "Referrer-Policy":"no-referrer" });
  if (req.method!=="POST" || !["/login","/register"].includes(req.path)) return next();
  const key = `${req.ip}|${String(req.body?.email).toLowerCase()}`, now = Date.now();
  let t = tries.get(key); if (!t || t.until<now) tries.set(key, t={ n:0, until:now+9e5 });
  if (++t.n>5) return void res.status(429).json({ error:"Too many attempts. Try again in 15 minutes." });
  res.on("finish",()=>{ if (res.statusCode<400) tries.delete(key); });
  next();
});
export const route = (method:"get"|"post"|"patch"|"delete", path:string, fn:(db:pg.PoolClient,u:U,req:Request)=>Promise<unknown>, open=false) =>
  app[method](path, async (req:Request, res:Response) => {
    try {
      res.json(await tx(async db => {
        const token = sha(req.headers.authorization?.replace("Bearer ","") ?? "");
        const u = (await db.query("select m.* from session s join membership m using(user_id) where token_hash=$1 and expires_at>now()",[token])).rows[0];
        if (!u && !open) throw fail(401,"Login required");
        if (u && method!=="get") await db.query("select pg_advisory_xact_lock($1)",[u.workspace_id]);
        return fn(db,u,req);
      }));
    } catch (e:any) { res.status(e.status ?? (String(e.code).startsWith("2") ? 400 : 500)).json({ error: e.status||e.code ? e.message : "Server error" }); }
  });
const session = async (db:pg.PoolClient, id:number) => { const token = randomBytes(32).toString("hex");
  await db.query("insert into session values($1,$2,now()+interval '8 hours')",[sha(token),id]); return { token }; };

route("post","/register", async (db,_,{body:b}) => {
  if (!b.email || !(b.password?.length>=8) || !b.workspace) throw fail(400,"email, workspace and password (8+) required");
  const w = (await db.query("insert into workspace(name) values($1) returning id",[b.workspace])).rows[0].id;
  const id = (await db.query("insert into app_user(email,password_hash) values($1,$2) returning id",[b.email,pw(b.password)])).rows[0].id;
  await db.query("insert into membership values($1,$2,'OWNER')",[w,id]); return session(db,id);
}, true);
route("post","/login", async (db,_,{body:b}) => {
  const x = (await db.query("select * from app_user where email=$1",[b.email])).rows[0];
  if (!x || !timingSafeEqual(Buffer.from(pw(String(b.password),x.password_hash.split(":")[0])),Buffer.from(x.password_hash))) throw fail(401,"Invalid login");
  return session(db,x.id);
}, true);
route("post","/logout", async (db,u) => (await db.query("delete from session where user_id=$1",[u.user_id]), { ok:true }));

route("post","/allocations", async (db,u,{body:b}) => {
  const r = (await db.query("insert into inventory_allocation(workspace_id,order_line_ref,quantity,kind) values($1,$2,$3,'PROPOSED') returning id",[u.workspace_id,b.order_line_ref,b.quantity])).rows[0];
  await audit(db,u,"ALLOCATION_PROPOSED",r); return r;
});
route("post","/allocations/:id/approve", async (db,u,req) => {
  if (u.role==="EXECUTIVE") throw fail(403,"Manager or owner required");
  await db.query("select pg_advisory_xact_lock($1)",[u.workspace_id]); // serialises approvals
  const a = (await db.query("select a.*,l.product_id,l.location_id,l.quantity required from inventory_allocation a join order_line l on l.workspace_id=a.workspace_id and l.ref=a.order_line_ref where a.id=$1 and a.workspace_id=$2 and kind='PROPOSED'",[req.params.id,u.workspace_id])).rows[0];
  if (!a) throw fail(404,"No proposed allocation");
  const i = (await db.query("select on_hand-reserved usable from inventory_record where workspace_id=$1 and product_id=$2 and location_id=$3 order by inventory_date desc nulls last, ref limit 1",[u.workspace_id,a.product_id,a.location_id])).rows[0];
  const sum = (await db.query("select coalesce(sum(a.quantity),0) pool, coalesce(sum(a.quantity) filter(where l.ref=$4),0) line from inventory_allocation a join order_line l on l.workspace_id=a.workspace_id and l.ref=a.order_line_ref join customer_order o on o.workspace_id=l.workspace_id and o.ref=l.order_ref where a.workspace_id=$1 and kind='APPROVED' and o.status='OPEN' and product_id=$2 and location_id=$3",[u.workspace_id,a.product_id,a.location_id,a.order_line_ref])).rows[0];
  if (!i || i.usable===null || sum.pool+a.quantity>i.usable) throw fail(409,"Not enough unallocated stock");
  if (sum.line+a.quantity>a.required) throw fail(409,"Exceeds the line quantity");
  await db.query("update inventory_allocation set kind='APPROVED',approved_by=$2,approved_at=now() where id=$1",[a.id,u.user_id]);
  await audit(db,u,"ALLOCATION_APPROVED",{id:a.id}); return { ok:true };
});

route("post","/results/:id/resolve", async (db,u,{params,body:b}) => {
  if (!["REALLOCATE_INVENTORY","EXPEDITE_SUPPLIER","ALTERNATIVE_SUPPLIER","SPLIT_DELIVERY","REVISE_COMMITMENT","INVESTIGATE","DISMISS"].includes(b.action_type)) throw fail(400,"Unknown action");
  if (u.role==="EXECUTIVE") throw fail(403,"Manager or owner required");
  const r = (await db.query("select * from reconciliation_result where id=$1 and workspace_id=$2 and status='OPEN' and current for update",[params.id,u.workspace_id])).rows[0];
  if (!r) throw fail(404,"No open result");
  if (b.action_type==="DISMISS" && !b.notes) throw fail(400,"A reason is required");
  const next = b.action_type==="DISMISS" ? "DISMISSED" : "ACTION_APPROVED";
  await db.query("insert into resolution_record(result_id,action_type,decision,approved_by,notes,previous_status,new_status) values($1,$2,'APPROVED',$3,$4,$5,$6)",[r.id,b.action_type,u.user_id,b.notes,r.status,next]);
  await db.query("update reconciliation_result set status=$2 where id=$1",[r.id,next]);
  await audit(db,u,"RESOLUTION",{result:r.id,next}); return { status:next };
});
route("get","/audit", async (db,u) => (await db.query("select * from audit_log where workspace_id=$1 order by id",[u.workspace_id])).rows);
