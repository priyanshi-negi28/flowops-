import { afterAll, expect, it } from "vitest";
import { app, pool } from "../api/routes.ts";
const srv = app.listen(0), url = () => `http://localhost:${(srv.address() as any).port}`;
afterAll(async () => { srv.close(); await pool.end(); });
const call = async (path:string, body?:object, token="") => { const r = await fetch(url()+path,{ method:body?"POST":"GET", headers:{"content-type":"application/json",authorization:`Bearer ${token}`}, body:body&&JSON.stringify(body) }); return { status:r.status, body:await r.json() as any }; };
const reg = async (n:string) => (await call("/register",{email:`${n}@x.in`,password:"password123",workspace:n})).body.token as string;

it("full flow: no double allocation, snapshots, resolution, isolation", async () => {
  const t = await reg("a"), other = await reg("b");
  const post = async (p:string, b:object) => { const r = await call(p,b,t); expect(r.status).toBe(200); return r.body; };
  await post("/records/orders",{ref:"O1",customer_id:"C",promised_date:"2099-01-20"});
  for (const ref of ["L1","L2"]) await post("/records/lines",{ref,order_ref:"O1",product_id:"P",location_id:"W",quantity:80});
  await post("/records/inventory",{ref:"I",product_id:"P",location_id:"W",on_hand:100,reserved:0,inventory_date:"2020-01-01"});
  const ids = [(await post("/allocations",{order_line_ref:"L1",quantity:80})).id, (await post("/allocations",{order_line_ref:"L2",quantity:80})).id];
  const both = await Promise.all(ids.map(id=>call(`/allocations/${id}/approve`,{},t)));
  expect(both.map(r=>r.status).sort()).toEqual([200,409]);
  const one = await post("/runs",{});
  const first = (await call(`/runs/${one.run}`,undefined,t)).body;
  expect(first.ledger.reduce((s:number,x:any)=>s+x.quantity,0)).toBe(100);
  const short = first.results.find((r:any)=>r.finding.ruleId==="QTY-001");
  expect(short.confidence).toBe("LOW");
  expect((await call(`/runs/${one.run}`,undefined,other)).status).toBe(404);
  await post(`/results/${short.id}/resolve`,{action_type:"SPLIT_DELIVERY"});
  await post("/runs",{});
  expect((await call(`/runs/${one.run}`,undefined,t)).body.results.find((r:any)=>r.id===short.id).status).toBe("ACTION_APPROVED");
  await expect(pool.query("delete from audit_log")).rejects.toThrow("append-only");
});
