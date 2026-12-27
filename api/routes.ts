import { parse } from "csv-parse/sync";
import type pg from "pg";
import { DEFAULT_CONFIG } from "@flowops/shared";
import { reconcile } from "../src/reconciliation/engine.ts";
import { CALCULATION_VERSION, type EngineInput } from "../src/reconciliation/types.ts";
import { suggest } from "../src/matching/suggest.ts";
import { app, pool, route, fail, audit, pw } from "./app.ts";
export { app, pool };
type DB = pg.PoolClient; type U = { user_id:number; workspace_id:number; role:string };
const manager = (u:U) => { if (u.role==="EXECUTIVE") throw fail(403,"Manager or owner required"); };
const owner = (u:U) => { if (u.role!=="OWNER") throw fail(403,"Owner required"); };
const rows = async (db:DB, sql:string, p:unknown[]) => (await db.query(sql,p)).rows;

// name, table, columns (! = mandatory)
const T:Record<string,[string,string]> = {
  orders:["customer_order","ref! customer_id! order_date promised_date status"],
  lines:["order_line","ref! order_ref! product_id location_id quantity unit_price dispatch_lead_days"],
  confirmations:["supplier_confirmation","ref! supplier_id supplier_reference product_id location_id quantity arrival_date status! supersedes_ref receiving_lead_days"],
  inventory:["inventory_record","ref! product_id! location_id! on_hand reserved inventory_date"] };
const spec = (type:unknown) => { const t=T[String(type)]; if (!t) throw fail(404,"Unknown type");
  return { table:t[0], cols:t[1].split(" ").map(c=>c.replace("!","")), required:t[1].split(" ").filter(c=>c.endsWith("!")).map(c=>c.slice(0,-1)) }; };
const check = (k:string, v:any) => {
  if (/lead_days/.test(k) && !(Number.isInteger(Number(v)) && Number(v)>=0)) return `${k}: whole number of days`;
  if (/date/.test(k) && !(/^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v))) return `${k}: use YYYY-MM-DD`;
  if (/quantity|price|on_hand|reserved/.test(k) && !(Number.isFinite(Number(v)) && Number(v)>=0)) return `${k}: must be a number, 0 or more`; };
async function insert(db:DB, u:U, type:unknown, rec:any, batch:number|null=null) {
  const { table, cols, required } = spec(type);
  const used = cols.filter(c=>rec[c]!==undefined && rec[c]!=="" && rec[c]!==null);
  const bad = [...required.filter(c=>!used.includes(c)).map(c=>`${c} is required`), ...used.map(c=>check(c,rec[c])).filter(Boolean)];
  if (bad.length) throw fail(400,bad.join("; "));
  await db.query(`insert into ${table}(workspace_id,batch_id,${used}) values($1,$2,${used.map((_,i)=>"$"+(i+3))})`,[u.workspace_id,batch,...used.map(c=>rec[c])]);
}
/** commit=false is a preview: every row is tried against the real constraints, then rolled back */
async function importCsv(db:DB, u:U, type:string, csv:string, commit:boolean, source="upload") {
  const { cols, required } = spec(type);
  let data:string[][]; try { data = parse(csv,{ skip_empty_lines:true, trim:true, bom:true }); } catch (e:any) { throw fail(400,e.message); }
  const header = data.shift() ?? [];
  const problems = [...required.filter(c=>!header.includes(c)).map(c=>`Missing column ${c}`), ...header.filter(c=>!cols.includes(c)).map(c=>`Unknown column ${c}`)];
  if (problems.length) throw fail(400,problems.join("; "));
  await db.query("savepoint file");
  const batch = (await rows(db,"insert into import_batch(workspace_id,source) values($1,$2) returning id",[u.workspace_id,source]))[0].id;
  const valid:object[]=[], rejected:{row:number;error:string;duplicate:boolean;data:object}[]=[];
  for (const [i,values] of data.entries()) {
    const rec = Object.fromEntries(header.map((h,j)=>[h,values[j]]));
    await db.query("savepoint line");
    try { await insert(db,u,type,rec,batch); valid.push(rec); }
    catch (e:any) { await db.query("rollback to savepoint line"); rejected.push({ row:i+2, error:e.message, duplicate:e.code==="23505", data:rec }); }
  }
  if (!commit) await db.query("rollback to savepoint file");
  else { await db.query("update import_batch set imported=$2,rejected=$3 where id=$1",[batch,valid.length,JSON.stringify(rejected)]); await audit(db,u,"IMPORT",{batch,type,imported:valid.length,rejected:rejected.length}); }
  return { committed:commit, total:data.length, imported:valid.length, preview:valid.slice(0,20), rejected };
}
route("get","/templates/:type", async (_,__,req) => ({ csv:spec(req.params.type).cols.join(",")+"\n" }));
route("post","/imports/:type", async (db,u,req) => importCsv(db,u,String(req.params.type),String(req.body.csv??""),req.body.commit===true,req.body.filename));
route("get","/imports", async (db,u) => rows(db,"select * from import_batch where workspace_id=$1 order by id desc",[u.workspace_id]));
route("get","/records/:type", async (db,u,req) => rows(db,`select * from ${spec(req.params.type).table} where workspace_id=$1 order by ref`,[u.workspace_id]));
route("post","/records/:type", async (db,u,req) => { await insert(db,u,req.params.type,req.body); await audit(db,u,"RECORD_CREATED",{type:req.params.type,record:req.body}); return { ok:true }; });
route("patch","/records/:type/:ref", async (db,u,{params,body}) => {
  const { table, cols, required } = spec(params.type), keys = Object.keys(body);
  if (!keys.length || keys.some(k=>k==="ref" || !cols.includes(k))) throw fail(400,"No editable fields, or unknown field");
  if (params.type==="confirmations" && keys.some(k=>k!=="status")) throw fail(409,"Only status is editable. Add a revision with supersedes_ref.");
  const bad = keys.map(k=>body[k]===null ? required.includes(k) && `${k} is required` : check(k,body[k])).filter(Boolean); if (bad.length) throw fail(400,bad.join("; "));
  const key=[u.workspace_id,params.ref], before = (await rows(db,`select * from ${table} where workspace_id=$1 and ref=$2`,key))[0];
  if (!before) throw fail(404,"Not found");
  await db.query(`update ${table} set ${keys.map((k,i)=>`${k}=$${i+3}`)} where workspace_id=$1 and ref=$2`,[...key,...keys.map(k=>body[k])]);
  await audit(db,u,"RECORD_UPDATED",{type:params.type,ref:params.ref,before,changes:body}); return { ok:true };
});

/** Replaces all splits of one confirmation. A manager saving them is the approval. */
route("post","/confirmations/:ref/splits", async (db,u,{params,body}) => {
  manager(u); const key=[u.workspace_id,params.ref];
  const c = (await rows(db,"select * from supplier_confirmation where workspace_id=$1 and ref=$2",key))[0];
  if (!c || !["CONFIRMED","REVISED"].includes(c.status)) throw fail(409,"Confirmation is not active");
  const splits:{order_line_ref:string;quantity:number}[] = body.splits ?? [];
  if (splits.some(s=>!(s.quantity>0)) || splits.reduce((n,s)=>n+s.quantity,0)>c.quantity) throw fail(409,"Splits must be positive and within the confirmed quantity");
  await db.query("delete from supplier_allocation where workspace_id=$1 and confirmation_ref=$2",key);
  for (const s of splits) {
    const l = (await rows(db,"select * from order_line where workspace_id=$1 and ref=$2",[u.workspace_id,s.order_line_ref]))[0];
    if (!l || l.product_id!==c.product_id || (c.location_id && l.location_id!==c.location_id)) throw fail(409,`Line ${s.order_line_ref} does not match product or warehouse`);
    await db.query("insert into supplier_allocation values($1,$2,$3,$4)",[...key,s.order_line_ref,s.quantity]);
  }
  await audit(db,u,"SUPPLIER_SPLIT",{ref:params.ref,splits}); return { ok:true };
});

const signature = (f:any) => JSON.stringify([f.shortfallQuantity,f.requiredQuantity,f.evidence.map((e:any)=>[e.sourceRef,e.fieldName,e.observedValue])]);
route("post","/runs", async (db,u) => {
  const get = (sql:string) => rows(db,sql,[u.workspace_id]), at=`'' "importedAt"`;
  const input:EngineInput = { asOf:new Date().toISOString().slice(0,10), config:DEFAULT_CONFIG, matchDecisions:[],
    orders: await get(`select ref id,ref,customer_id "customerId",null "customerName",order_date "orderDate",promised_date "promisedDate",status,${at} from customer_order where workspace_id=$1`),
    lines: await get(`select ref id,ref,order_ref "orderRef",product_id "productId",location_id "locationId",quantity,unit_price "unitPrice",dispatch_lead_days "dispatchLeadDays",${at} from order_line where workspace_id=$1`),
    confirmations: await get(`select ref id,ref,supplier_id "supplierId",supplier_reference "supplierReference",product_id "productId",location_id "locationId",quantity,arrival_date "arrivalDate",status,supersedes_ref "supersedesRef",receiving_lead_days "receivingLeadDays",
      (select json_agg(json_build_object('lineRef',order_line_ref,'quantity',s.quantity) order by order_line_ref) from supplier_allocation s where s.workspace_id=c.workspace_id and s.confirmation_ref=c.ref) earmarks,${at} from supplier_confirmation c where workspace_id=$1`),
    inventory: await get(`select ref id,ref,product_id "productId",location_id "locationId",on_hand "onHand",reserved,inventory_date date,${at} from inventory_record where workspace_id=$1`),
    allocations: await get(`select a.id::text id,a.id::text ref,order_line_ref "orderLineRef",product_id "productId",location_id "locationId",a.quantity,kind,${at} from inventory_allocation a join order_line l on l.workspace_id=a.workspace_id and l.ref=a.order_line_ref where a.workspace_id=$1 and kind<>'CANCELLED'`) };
  const out = reconcile(input);
  const run = (await rows(db,"insert into reconciliation_run(workspace_id,calculation_version,input,ledger) values($1,$2,$3,$4) returning id",[u.workspace_id,CALCULATION_VERSION,JSON.stringify(input),JSON.stringify(out.ledger)]))[0].id;
  const prior = new Map((await get("select * from reconciliation_result where workspace_id=$1 and current")).map(r=>[r.fingerprint,r]));
  let alerts=0;
  for (const f of out.findings) {
    const p = prior.get(f.fingerprint); prior.delete(f.fingerprint);
    // Approved actions stay quiet unless the shortfall grows; dismissals unless the evidence changes
    const status = p?.status==="ACTION_APPROVED" && (f.shortfallQuantity??0)<=(p.finding.shortfallQuantity??0) ? "ACTION_APPROVED"
      : p?.status==="DISMISSED" && signature(p.finding)===signature(f) ? "DISMISSED" : "OPEN";
    if (status==="OPEN" && p?.status!=="OPEN") alerts++;
    if (p) await db.query("update reconciliation_result set current=false where id=$1",[p.id]);
    const id = (await rows(db,"insert into reconciliation_result(run_id,workspace_id,fingerprint,severity,confidence,finding,status) values($1,$2,$3,$4,$5,$6,$7) returning id",[run,u.workspace_id,f.fingerprint,f.severity,f.confidence,JSON.stringify(f),status]))[0].id;
    for (const e of f.evidence) await db.query("insert into evidence_record(result_id,source_type,source_ref,field_name,observed_value,observed_at) values($1,$2,$3,$4,$5,now())",[id,e.sourceType,e.sourceRef,e.fieldName,e.observedValue]);
  }
  for (const p of prior.values()) {
    const line = p.finding.lineRef;
    if (p.status==="RESOLVED_VERIFIED" || (line && out.openLines.includes(line) && !out.clean.includes(line))) continue; // cannot verify on doubtful data
    const verified = p.status==="ACTION_APPROVED" && (!line || out.clean.includes(line));
    await db.query("update reconciliation_result set status=$2,current=$3 where id=$1",[p.id,verified?"RESOLVED_VERIFIED":"SUPERSEDED",verified]);
    if (verified) await audit(db,u,"RESOLUTION_VERIFIED",{result:p.id,run});
  }
  await audit(db,u,"RECONCILIATION_RUN",{run}); return { run, findings:out.findings.length, newAlerts:alerts };
});
route("get","/runs/:id", async (db,u,req) => {
  const run = (await rows(db,"select id,calculation_version,ledger,created_at from reconciliation_run where id=$1 and workspace_id=$2",[req.params.id,u.workspace_id]))[0];
  if (!run) throw fail(404,"Not found");
  return { ...run, results:await rows(db,"select * from reconciliation_result where run_id=$1 order by id",[run.id]) };
});

const list = (db:DB, u:U, q:any) => rows(db,`select r.*,o.customer_id,n.created_at detected_at from reconciliation_result r join reconciliation_run n on n.id=r.run_id
  left join customer_order o on o.workspace_id=r.workspace_id and o.ref=r.finding->>'orderRef'
  where r.workspace_id=$1 and r.current and ($2::text is null or finding->>'ruleId'=$2) and ($3::text is null or severity=$3) and ($4::text is null or r.status=$4)
  and ($5::text is null or o.customer_id=$5) and ($6::text is null or finding->>'productId'=$6) and ($7::date is null or n.created_at>=$7) and ($8::date is null or n.created_at<$8::date+1)
  order by array_position(array['CRITICAL','HIGH','MEDIUM','LOW'],severity),r.id`,[u.workspace_id,...["type","severity","status","customer","product","from","to"].map(k=>q[k]||null)]);
route("get","/conflicts", async (db,u,req) => list(db,u,req.query));
route("get","/conflicts/:id", async (db,u,req) => {
  const r = (await rows(db,"select * from reconciliation_result where id=$1 and workspace_id=$2",[req.params.id,u.workspace_id]))[0];
  if (!r) throw fail(404,"Not found");
  const key=[u.workspace_id,r.fingerprint];
  return { ...r, evidence:await rows(db,"select * from evidence_record where result_id=$1 order by id",[r.id]),
    history:await rows(db,"select id,run_id,status,severity from reconciliation_result where workspace_id=$1 and fingerprint=$2 order by id",key),
    resolutions:await rows(db,"select x.* from resolution_record x join reconciliation_result r on r.id=x.result_id where r.workspace_id=$1 and r.fingerprint=$2 order by x.id",key) };
});
route("get","/dashboard", async (db,u,req) => {
  const all = await list(db,u,req.query), active = all.filter(r=>["OPEN","ACTION_APPROVED"].includes(r.status)), short = active.filter(r=>r.finding.ruleId==="QTY-001");
  const q:any = req.query;
  return { totalOrders:(await rows(db,"select count(*)::int n from customer_order where workspace_id=$1 and ($2::text is null or customer_id=$2)",[u.workspace_id,q.customer||null]))[0].n,
    openConflicts:active.length, criticalAndHigh:active.filter(r=>["CRITICAL","HIGH"].includes(r.severity)).length,
    ordersAtRisk:new Set(short.map(r=>r.finding.orderRef)).size, totalShortfall:short.reduce((n,r)=>n+r.finding.shortfallQuantity,0), atRiskValue:short.reduce((n,r)=>n+(r.finding.atRiskValue??0),0),
    recentDiscrepancies:[...active].sort((a,b)=>b.id-a.id).slice(0,5), recentActivity:await rows(db,"select * from audit_log where workspace_id=$1 order by id desc limit 10",[u.workspace_id]) };
});

const ROLES=["OWNER","MANAGER","EXECUTIVE"];
route("get","/members", async (db,u) => rows(db,"select m.user_id,email,role from membership m join app_user a on a.id=m.user_id where workspace_id=$1",[u.workspace_id]));
route("post","/members", async (db,u,{body:b}) => { owner(u);
  if (!b.email || !(b.password?.length>=8) || !ROLES.includes(b.role)) throw fail(400,"email, password (8+) and valid role required");
  const id=(await rows(db,"insert into app_user(email,password_hash) values($1,$2) returning id",[b.email,pw(b.password)]))[0].id;
  await db.query("insert into membership values($1,$2,$3)",[u.workspace_id,id,b.role]); await audit(db,u,"MEMBER_ADDED",{id,role:b.role}); return { id }; });
const other = async (db:DB,u:U,id:unknown) => { owner(u); if (Number(id)===u.user_id) throw fail(409,"You cannot change your own membership");
  if (!(await rows(db,"select 1 from membership where user_id=$1 and workspace_id=$2",[id,u.workspace_id])).length) throw fail(404,"Not found"); };
route("patch","/members/:id", async (db,u,{params,body}) => { await other(db,u,params.id); if (!ROLES.includes(body.role)) throw fail(400,"Invalid role");
  await db.query("update membership set role=$2 where user_id=$1",[params.id,body.role]); await audit(db,u,"MEMBER_ROLE",{id:params.id,role:body.role}); return { ok:true }; });
route("delete","/members/:id", async (db,u,{params}) => { await other(db,u,params.id);
  await db.query("delete from session where user_id=$1",[params.id]); await db.query("delete from membership where user_id=$1",[params.id]); await audit(db,u,"MEMBER_REMOVED",{id:params.id}); return { ok:true }; });

// Fictional demo data, dated relative to today. Loaded through the same importer as real files.
async function demo(db:DB,u:U) {
  const d=(n:number)=>new Date(Date.now()+n*864e5).toISOString().slice(0,10), t=d(0);
  const files:Record<string,string> = {
    orders:`ref,customer_id,order_date,promised_date\nSO-1,Sharma Traders,${t},${d(5)}\nSO-2,Gupta Retail,${t},${d(12)}\nSO-3,Iyer Stores,${t},${d(20)}`,
    lines:`ref,order_ref,product_id,location_id,quantity,unit_price
FULL,SO-1,TEA,DEL,50,200\nPARTIAL,SO-1,RICE,DEL,500,800\nLATE,SO-2,OIL,DEL,100,150\nCANCEL,SO-2,SUGAR,MUM,100,45\nRESERVED,SO-2,SALT,DEL,100,20\nDUP,SO-3,ATTA,MUM,200,300\nNOPRODUCT,SO-3,,DEL,10,10\nREVISED,SO-3,DAL,MUM,100,120\nCOVERED,SO-3,SOAP,DEL,50,35`,
    inventory:`ref,product_id,location_id,on_hand,reserved,inventory_date
I1,TEA,DEL,200,0,${t}\nI2,RICE,DEL,450,100,${t}\nI3,OIL,DEL,40,0,${t}\nI4,SUGAR,MUM,20,0,${t}\nI5,SALT,DEL,120,60,${t}\nI6,ATTA,MUM,0,0,${t}\nI7,DAL,MUM,0,0,${t}\nI8,SOAP,DEL,300,0,${t}`,
    confirmations:`ref,supplier_id,supplier_reference,product_id,location_id,quantity,arrival_date,status,supersedes_ref
C1,Verma Mills,PO1,RICE,DEL,100,${d(3)},CONFIRMED,\nC2,Nair Oils,PO2,OIL,DEL,100,${d(30)},CONFIRMED,\nC3,Rao Sugar,PO3,SUGAR,MUM,100,${d(3)},CANCELLED,\nC4,Khan Flour,PO4,ATTA,MUM,100,${d(3)},CONFIRMED,\nC5,Khan Flour,PO4,ATTA,MUM,100,${d(3)},CONFIRMED,\nC6,Das Pulses,PO5,DAL,MUM,100,${d(3)},CONFIRMED,\nC7,Das Pulses,PO5,DAL,MUM,60,${d(4)},REVISED,C6\nC8,Jain Soaps,PO6,SOAP,DEL,100,${d(40)},CONFIRMED,` };
  for (const type of ["orders","lines","inventory","confirmations"]) { const r=await importCsv(db,u,type,files[type]!,true,"fictional demo"); if (r.rejected.length) throw fail(409,r.rejected[0]!.error); }
}
route("post","/demo/load", async (db,u) => { owner(u);
  if ((await rows(db,"select 1 from customer_order where workspace_id=$1 union all select 1 from inventory_record where workspace_id=$1 union all select 1 from supplier_confirmation where workspace_id=$1",[u.workspace_id])).length) throw fail(409,"Demo data loads only into an empty workspace");
  await db.query("update workspace set is_demo=true where id=$1",[u.workspace_id]); await demo(db,u); return { fictional:true }; });
route("post","/demo/reset", async (db,u) => { owner(u);
  if (!(await rows(db,"select is_demo from workspace where id=$1",[u.workspace_id]))[0].is_demo) throw fail(409,"Not a demo workspace");
  await db.query("set local app.reset='on'");
  for (const t of ["evidence_record","resolution_record"]) await db.query(`delete from ${t} where result_id in(select id from reconciliation_result where workspace_id=$1)`,[u.workspace_id]);
  for (const t of ["reconciliation_result","reconciliation_run","supplier_allocation","inventory_allocation","supplier_confirmation","order_line","customer_order","inventory_record","import_batch","match_decision"]) await db.query(`delete from ${t} where workspace_id=$1`,[u.workspace_id]);
  await audit(db,u,"DEMO_RESET",{}); await demo(db,u); return { fictional:true }; });

route("get","/allocations", async (db,u) => rows(db,"select * from inventory_allocation where workspace_id=$1 order by id",[u.workspace_id]));
route("post","/allocations/:id/cancel", async (db,u,{params,body}) => {
  manager(u); if (!body.reason) throw fail(400,"A reason is required");
  const a = (await rows(db,"update inventory_allocation set kind='CANCELLED',cancelled_by=$3,cancelled_at=now(),cancel_reason=$4 where id=$1 and workspace_id=$2 and kind='APPROVED' returning *",[params.id,u.workspace_id,u.user_id,body.reason]))[0];
  if (!a) throw fail(404,"No approved allocation");
  await audit(db,u,"ALLOCATION_CANCELLED",a); return a;
});
const matches = async (db:DB,u:U) => {
  const get = (t:string) => rows(db,`select * from ${t} where workspace_id=$1`,[u.workspace_id]);
  const done = new Set((await get("match_decision")).map(d=>d.key));
  return suggest({ orders:await get("customer_order"), lines:await get("order_line"), confirmations:await get("supplier_confirmation"), inventory:await get("inventory_record"), splits:await get("supplier_allocation") }).filter(s=>!done.has(s.key));
};
route("get","/matches", async (db,u) => matches(db,u));
route("post","/matches/decide", async (db,u,{body}) => {
  manager(u); if (!["CONFIRMED","REJECTED"].includes(body.status)) throw fail(400,"status must be CONFIRMED or REJECTED");
  const m = (await matches(db,u)).find(s=>s.key===body.key); if (!m) throw fail(404,"Suggestion no longer applies");
  if (body.status==="CONFIRMED") {
    const p=[u.workspace_id,m.source,m.target];
    if (m.type==="LINE_PRODUCT") await db.query("update order_line set product_id=$3 where workspace_id=$1 and ref=$2",p);
    else if (m.type==="CONFIRMATION_PRODUCT") await db.query("update supplier_confirmation set product_id=$3 where workspace_id=$1 and ref=$2",p);
    else if (m.type==="ORDER_DUPLICATE") await db.query("update customer_order set status='CANCELLED' where workspace_id=$1 and ref=$2",p.slice(0,2));
    else await db.query("insert into supplier_allocation select $1,$2,$3,least(c.quantity,l.quantity) from supplier_confirmation c, order_line l where c.workspace_id=$1 and c.ref=$2 and l.workspace_id=$1 and l.ref=$3",p);
  }
  await db.query("insert into match_decision(workspace_id,key,status,evidence,decided_by) values($1,$2,$3,$4,$5)",[u.workspace_id,m.key,body.status,JSON.stringify(m.evidence),u.user_id]);
  await audit(db,u,"MATCH_"+body.status,m); return { ok:true };
});
