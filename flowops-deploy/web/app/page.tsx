"use client";
import { useCallback, useEffect, useState } from "react";
const tone:Record<string,string> = { CRITICAL:"bg-red-700 text-white", HIGH:"bg-orange-600 text-white", MEDIUM:"bg-amber-200", LOW:"bg-slate-200" };
const words = (s:string) => s.charAt(0)+s.slice(1).toLowerCase().replaceAll("_"," ");

export default function Page() {
  const [token,setToken] = useState("");
  const [data,setData] = useState<any>(null), [list,setList] = useState<any[]>([]), [open,setOpen] = useState<any>(null);
  const [severity,setSeverity] = useState(""), [msg,setMsg] = useState("");
  const [action,setAction] = useState("EXPEDITE_SUPPLIER"), [notes,setNotes] = useState("");
  const api = useCallback(async (path:string, body?:object) => {
    const r = await fetch("/api"+path,{ method:body?"POST":"GET", headers:{ "content-type":"application/json", authorization:`Bearer ${token}` }, body:body&&JSON.stringify(body) });
    const j = await r.json().catch(()=>({ error:"The API is not reachable" }));
    if (r.status===401 && token) { sessionStorage.clear(); setToken(""); }
    if (!r.ok) throw new Error(j.error);
    return j;
  },[token]);
  const load = useCallback(async () => { const q = severity?`?severity=${severity}`:""; setData(await api("/dashboard"+q)); setList(await api("/conflicts"+q)); },[api,severity]);
  const act = (fn:()=>Promise<unknown>) => { setMsg(""); fn().catch(e=>setMsg(e.message)); };
  useEffect(()=>setToken(sessionStorage.getItem("t")??""),[]);
  useEffect(()=>{ if (token) act(load); },[token,load]);

  if (!token) return (
    <form className="mx-auto mt-24 flex max-w-xs flex-col gap-3 px-4" onSubmit={e=>{ e.preventDefault();
      const b = Object.fromEntries(new FormData(e.currentTarget)), create = (e.nativeEvent as SubmitEvent).submitter?.id==="new";
      act(async()=>{ const { token:t } = await api(create?"/register":"/login",b); sessionStorage.setItem("t",t); setToken(t); }); }}>
      <h1 className="text-xl font-semibold">FlowOps</h1>
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password (8+ characters)" required />
      <input name="workspace" placeholder="Workspace name (new accounts)" />
      <button className="primary">Log in</button><button id="new">Create account</button>
      <p role="alert" className="text-red-700">{msg}</p>
    </form>);

  return (
    <main className="mx-auto max-w-6xl p-4">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-300 pb-3">
        <h1 className="mr-auto text-lg font-semibold">FlowOps reconciliation</h1>
        <button onClick={()=>act(async()=>{ await api("/demo/load",{}); await api("/runs",{}); await load(); })}>Load fictional demo data</button>
        <button className="primary" onClick={()=>act(async()=>{ await api("/runs",{}); setOpen(null); await load(); })}>Run reconciliation</button>
        <button onClick={()=>act(async()=>{ await api("/logout",{}); sessionStorage.clear(); setToken(""); })}>Log out</button>
      </header>
      <p role="alert" className="py-2 text-red-700">{msg}</p>
      {data && <dl className="grid grid-cols-2 border border-slate-300 rounded-md md:grid-cols-6">
        {[["Orders",data.totalOrders],["Open conflicts",data.openConflicts],["Critical and high",data.criticalAndHigh],["Orders at risk",data.ordersAtRisk],["Units short",data.totalShortfall],["At-risk order value",`₹${data.atRiskValue.toLocaleString("en-IN")}`]].map(([k,v])=>
          <div key={k} className="p-3"><dt className="text-slate-600">{k}</dt><dd className="text-xl font-semibold tabular-nums">{v}</dd></div>)}
      </dl>}
      <select aria-label="Severity" className="my-3" value={severity} onChange={e=>setSeverity(e.target.value)}>
        <option value="">All severities</option>{Object.keys(tone).map(s=><option key={s} value={s}>{words(s)}</option>)}</select>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-x-auto"><table className="w-full">
          <thead><tr><th>Severity</th><th>Problem</th><th>Status</th></tr></thead>
          <tbody>{list.map(r=><tr key={r.id} className={open?.id===r.id?"bg-blue-50":""}>
            <td><span className={`rounded px-2 py-0.5 ${tone[r.severity]}`}>{words(r.severity)}</span></td>
            <td><button className="border-0 bg-transparent p-0 text-left" onClick={()=>act(async()=>setOpen(await api(`/conflicts/${r.id}`)))}>{r.finding.explanation}</button></td>
            <td>{words(r.status)}</td></tr>)}</tbody>
        </table>{!list.length && <p className="p-3 text-slate-600">No conflicts to show. Load data, then run reconciliation.</p>}</div>
        {open && <section className="rounded-md border border-slate-300 p-4">
          <h2 className="font-semibold">{open.finding.explanation}</h2>
          <p className="text-slate-600">{open.finding.ruleId}, data confidence {open.confidence.toLowerCase()}</p>
          <table className="my-3 w-full tabular-nums"><tbody>{open.finding.calculation.map((c:any)=><tr key={c.label} className={c.label==="Shortfall"?"font-semibold":""}><td>{c.label}</td><td className="text-right">{c.value}</td></tr>)}</tbody></table>
          <h3 className="font-semibold">Source evidence</h3>
          <div className="max-h-64 overflow-auto"><table className="w-full"><tbody>{open.evidence.map((e:any)=><tr key={e.id}><td>{e.source_ref}</td><td>{e.field_name}</td><td>{e.observed_value??"Unknown"}</td></tr>)}</tbody></table></div>
          {open.resolutions.map((x:any)=><p key={x.id} className="mt-2">Approved: {words(x.action_type)}. {x.notes}</p>)}
          {open.status==="OPEN" && <div className="mt-3 flex flex-wrap gap-2">
            <select aria-label="Action" value={action} onChange={e=>setAction(e.target.value)}>{["REALLOCATE_INVENTORY","EXPEDITE_SUPPLIER","ALTERNATIVE_SUPPLIER","SPLIT_DELIVERY","REVISE_COMMITMENT","INVESTIGATE","DISMISS"].map(a=><option key={a} value={a}>{words(a)}</option>)}</select>
            <input aria-label="Notes" placeholder="Notes (required to dismiss)" value={notes} onChange={e=>setNotes(e.target.value)} />
            <button className="primary" onClick={()=>act(async()=>{ await api(`/results/${open.id}/resolve`,{ action_type:action, notes }); setNotes(""); setOpen(await api(`/conflicts/${open.id}`)); await load(); })}>Approve action</button>
          </div>}
        </section>}
      </div>
    </main>);
}
