"use client";
import { useCallback, useEffect, useState } from "react";

const words = (s:string) => s.charAt(0)+s.slice(1).toLowerCase().replaceAll("_"," ");
const tone:Record<string,string> = { CRITICAL:"bg-red-700 text-white", HIGH:"bg-orange-600 text-white", MEDIUM:"bg-amber-200", LOW:"bg-slate-200" };
const issue:Record<string,string> = { "QTY-001":"Not enough stock", "DATE-001":"Supply arrives late", "SUP-001":"No supplier confirmation", "INV-001":"Stock promised twice", "DATA-001":"Check your data" };
const TABS = { "Needs action":["OPEN"], "In progress":["ACTION_APPROVED"], "Closed":["RESOLVED_VERIFIED","DISMISSED"] };
const IMPORTS = [["orders","Customer orders"],["lines","Order items"],["inventory","Stock"],["confirmations","Supplier confirmations"]];
const ACTIONS = ["REALLOCATE_INVENTORY","EXPEDITE_SUPPLIER","ALTERNATIVE_SUPPLIER","SPLIT_DELIVERY","REVISE_COMMITMENT","INVESTIGATE","DISMISS"];

export default function Page() {
  const [token,setToken] = useState(""), [view,setView] = useState("Problems"), [tab,setTab] = useState<keyof typeof TABS>("Needs action");
  const [data,setData] = useState<any>(null), [list,setList] = useState<any[]>([]), [matches,setMatches] = useState<any[]>([]);
  const [open,setOpen] = useState<{group:any[];detail:any}|null>(null), [files,setFiles] = useState<Record<string,any>>({});
  const [action,setAction] = useState(""), [notes,setNotes] = useState(""), [msg,setMsg] = useState(""), [busy,setBusy] = useState(false);

  const api = useCallback(async (path:string, body?:object) => {
    const r = await fetch("/api"+path,{ method:body?"POST":"GET", headers:{ "content-type":"application/json", authorization:`Bearer ${token}` }, body:body&&JSON.stringify(body) });
    const j = await r.json().catch(()=>({ error:"The server is waking up. Wait a minute and try again." }));
    if (r.status===401 && token) { sessionStorage.clear(); setToken(""); }
    if (!r.ok) throw new Error(j.error);
    return j;
  },[token]);
  const load = useCallback(async () => { setData(await api("/dashboard")); setList(await api("/conflicts")); setMatches(await api("/matches")); },[api]);
  const act = async (fn:()=>Promise<unknown>) => { setMsg(""); setBusy(true); try { await fn(); } catch (e:any) { setMsg(e.message); } finally { setBusy(false); } };
  useEffect(()=>setToken(sessionStorage.getItem("t")??""),[]);
  useEffect(()=>{ if (token) act(load); },[token,load]);
  const check = () => act(async()=>{ await api("/runs",{}); setOpen(null); await load(); setView("Problems"); });

  if (!token) return (
    <form className="card mx-auto mt-20 flex max-w-sm flex-col gap-3" onSubmit={e=>{ e.preventDefault();
      const b = Object.fromEntries(new FormData(e.currentTarget)), create = (e.nativeEvent as SubmitEvent).submitter?.id==="new";
      act(async()=>{ const { token:t } = await api(create?"/register":"/login",b); sessionStorage.setItem("t",t); setToken(t); }); }}>
      <h1 className="text-2xl font-semibold">FlowOps</h1>
      <p className="text-slate-600">Find orders you may not be able to deliver.</p>
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password (8+ characters)" required />
      <input name="workspace" placeholder="Business name (new accounts only)" />
      <button className="primary" disabled={busy}>Log in</button><button id="new" disabled={busy}>Create account</button>
      <p role="alert" className="text-red-700">{msg}</p>
    </form>);

  // One problem per order line, however many rules it triggered
  const groups = Object.values<any[]>(list.filter(r=>TABS[tab].includes(r.status)).reduce((g:Record<string,any[]>,r)=>{ (g[r.finding.lineRef??r.id] ??= []).push(r); return g; },{}))
    .map(g=>[...g].sort((a,b)=>Number(b.finding.ruleId==="QTY-001")-Number(a.finding.ruleId==="QTY-001")));
  const title = (f:any) => f.lineRef ? `${f.orderRef??"Order"} · ${f.productId??f.lineRef}` : f.explanation;
  const show = (group:any[]) => act(async()=>{ setAction(""); setNotes(""); setOpen({ group, detail:await api(`/conflicts/${group[0].id}`) }); });
  const f = open?.detail.finding;

  return (
    <div className="mx-auto max-w-6xl p-4">
      <header className="mb-6 flex flex-wrap items-center gap-2">
        <h1 className="mr-4 text-xl font-semibold">FlowOps</h1>
        <nav className="mr-auto flex gap-1">{["Problems","Import data","Review matches"].map(v=>
          <button key={v} className={view===v?"primary":""} onClick={()=>setView(v)}>{v}{v==="Review matches"&&matches.length?` (${matches.length})`:""}</button>)}</nav>
        <button className="primary" disabled={busy} onClick={check}>{busy?"Working…":"Check for problems"}</button>
        <button onClick={()=>act(async()=>{ await api("/logout",{}); sessionStorage.clear(); setToken(""); })}>Log out</button>
      </header>
      {msg && <p role="alert" className="card mb-4 text-red-700">{msg}</p>}

      {view==="Problems" && (data?.totalOrders===0 ? <div className="card text-center">
        <h2 className="text-lg font-semibold">Start with your own data</h2>
        <p className="my-2 text-slate-600">Upload your orders, stock and supplier confirmations.</p>
        <button className="primary" onClick={()=>setView("Import data")}>Import data</button></div> : <>
        {data && <dl className="mb-5 grid grid-cols-3 gap-3">{[["Orders at risk",data.ordersAtRisk],["Units short",data.totalShortfall],["Value at risk",`₹${data.atRiskValue.toLocaleString("en-IN")}`]].map(([k,v])=>
          <div key={k} className="card"><dt className="text-slate-600">{k}</dt><dd className="text-2xl font-semibold tabular-nums">{v}</dd></div>)}</dl>}
        <div className="mb-3 flex gap-2">{Object.keys(TABS).map(t=><button key={t} className={tab===t?"border-slate-900":""} onClick={()=>{ setTab(t as keyof typeof TABS); setOpen(null); }}>{t}</button>)}</div>
        <div className="grid items-start gap-4 lg:grid-cols-[2fr_3fr]">
          <ul className="flex flex-col gap-2">{groups.map(g=><li key={g[0].id}>
            <button className={`card w-full text-left ${open?.group[0].id===g[0].id?"border-slate-900":""}`} onClick={()=>show(g)}>
              <span className={`mr-2 rounded px-2 py-0.5 text-xs ${tone[g[0].severity]}`}>{words(g[0].severity)}</span>{title(g[0].finding)}
              <span className="block pt-1 text-sm font-normal text-slate-600">{g.map(r=>issue[r.finding.ruleId]).join(", ")}</span></button></li>)}
            {!groups.length && <li className="card text-slate-600">Nothing here. Press “Check for problems” after importing data.</li>}</ul>
          {open && <section className="card">
            <h2 className="text-lg font-semibold">{title(f)}</h2><p>{f.explanation}</p>
            {open.detail.confidence==="LOW" && <p className="mt-2 rounded-lg bg-amber-100 p-2">Your stock or supplier data may be out of date. Verify it before acting.</p>}
            {f.requiredQuantity!=null && <dl className="my-4 grid grid-cols-3 text-center">{[["Needed",f.requiredQuantity],["Available",f.availableQuantity],["Short",f.shortfallQuantity]].map(([k,v])=><div key={k}><dt className="text-slate-600">{k}</dt><dd className="text-2xl font-semibold">{v??"—"}</dd></div>)}</dl>}
            {["OPEN"].includes(open.group[0].status) && <div className="flex flex-col gap-2 border-t border-slate-200 pt-4">
              <select aria-label="What will you do?" value={action} onChange={e=>setAction(e.target.value)}><option value="">What will you do?</option>{ACTIONS.map(a=><option key={a} value={a}>{words(a)}</option>)}</select>
              <input aria-label="Note" placeholder={action==="DISMISS"?"Reason (required)":"Note (optional)"} value={notes} onChange={e=>setNotes(e.target.value)} />
              <button className="primary" disabled={busy||!action||(action==="DISMISS"&&!notes)} onClick={()=>act(async()=>{
                for (const r of open.group) await api(`/results/${r.id}/resolve`,{ action_type:action, notes });
                setOpen(null); await load(); })}>Save decision</button></div>}
            {open.detail.resolutions.map((x:any)=><p key={x.id} className="mt-2">Decided: {words(x.action_type)}. {x.notes}</p>)}
            <details className="mt-4"><summary className="cursor-pointer font-medium">How this was worked out</summary>
              {f.calculation.map((c:any)=><p key={c.label} className="flex justify-between border-b border-slate-100 py-1"><span>{c.label}</span><span>{c.value}</span></p>)}
              <div className="mt-3 max-h-64 overflow-auto text-sm">{open.detail.evidence.map((e:any)=><p key={e.id} className="flex justify-between gap-2 py-0.5"><span>{e.source_ref} · {words(e.field_name)}</span><span>{e.observed_value??"Unknown"}</span></p>)}</div></details>
          </section>}
        </div></>)}

      {view==="Import data" && <div className="grid gap-3 md:grid-cols-2">
        <p className="md:col-span-2 text-slate-600">Upload in this order, as CSV files. Dates must look like 2027-01-31.</p>
        {IMPORTS.map(([type,label],i)=>{ const s = files[type]; return <section key={type} className="card">
          <h2 className="font-semibold">{i+1}. {label}</h2>
          <button className="my-2" onClick={()=>act(async()=>{ const { csv } = await api(`/templates/${type}`); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv],{type:"text/csv"})); a.download = `${type}.csv`; a.click(); })}>Download template</button>
          <input type="file" accept=".csv" aria-label={`${label} CSV`} className="block w-full" onChange={e=>{ const file = e.target.files?.[0]; e.target.value=""; if (file) act(async()=>{ const csv = await file.text(); setFiles(x=>({ ...x, [type]:undefined })); const r = await api(`/imports/${type}`,{ csv, filename:file.name }); setFiles(x=>({ ...x, [type]:{ csv, name:file.name, ...r } })); }); }} />
          {s && <div className="mt-2"><p>{s.name}: {s.imported} rows {s.committed?"imported":"ready"}, {s.rejected.length} rejected.</p>
            {s.rejected.slice(0,5).map((r:any)=><p key={r.row} className="text-sm text-red-700">Row {r.row}: {r.duplicate?"Already exists":r.error}</p>)}
            {!s.committed && s.imported>0 && <button className="primary mt-2" disabled={busy} onClick={()=>act(async()=>{ const r = await api(`/imports/${type}`,{ csv:s.csv, filename:s.name, commit:true }); setFiles(x=>({ ...x, [type]:{ name:s.name, ...r } })); await load(); })}>Import {s.imported} rows</button>}</div>}
        </section>; })}
        <button className="primary md:col-span-2" disabled={busy} onClick={check}>Done. Check for problems</button></div>}

      {view==="Review matches" && <div className="flex flex-col gap-3">
        {matches.map(m=><section key={m.key} className="card"><p className="font-semibold">{words(m.type)}: {m.source} → {m.target}</p>
          <p className="text-sm text-slate-600">{Object.entries(m.evidence).map(([k,v])=>`${words(k)}: ${typeof v==="object"?JSON.stringify(v):v}`).join(" · ")}</p>
          {["CONFIRMED","REJECTED"].map(status=><button key={status} className="mr-2 mt-2" disabled={busy} onClick={()=>act(async()=>{ await api("/matches/decide",{ key:m.key, status }); await load(); })}>{status==="CONFIRMED"?"Yes, this is right":"No"}</button>)}</section>)}
        {!matches.length && <p className="card text-slate-600">No matches waiting for your review.</p>}</div>}
    </div>);
}
