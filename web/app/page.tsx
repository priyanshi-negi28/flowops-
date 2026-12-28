"use client";
import { useCallback, useEffect, useState } from "react";
import type { Api, Dashboard, Match, Result } from "@/lib/types";
import { TABS, group, type Tab } from "@/lib/format";
import Auth from "@/components/Auth";
import Sidebar, { type View } from "@/components/Sidebar";
import Overview from "@/components/Overview";
import Workspace, { type Open } from "@/components/Workspace";
import ImportData from "@/components/ImportData";
import Matches from "@/components/Matches";
import { Empty, Icon, Skeleton } from "@/components/ui";

export default function Page() {
  const [token, setToken] = useState(""), [ready, setReady] = useState(false), [email, setEmail] = useState("");
  const [view, setView] = useState<View>("Overview"), [tab, setTab] = useState<Tab>("Needs action");
  const [data, setData] = useState<Dashboard | null>(null), [list, setList] = useState<Result[]>([]), [matches, setMatches] = useState<Match[]>([]);
  const [open, setOpen] = useState<Open | null>(null), [files, setFiles] = useState<Record<string, any>>({});
  const [msg, setMsg] = useState(""), [done, setDone] = useState(""), [busy, setBusy] = useState(false), [loadingId, setLoadingId] = useState<number | null>(null);

  const reset = () => { sessionStorage.clear(); setToken(""); setData(null); setList([]); setMatches([]); setOpen(null); setFiles({}); setDone(""); setView("Overview"); setTab("Needs action"); };

  const api = useCallback<Api>(async (path, body) => {
    const r = await fetch("/api" + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: "The server is waking up. Wait a minute and try again." }));
    if (r.status === 401 && token) reset();
    if (!r.ok) throw new Error(j.error);
    return j;
  }, [token]);
  const load = useCallback(async () => { setData(await api("/dashboard")); setList(await api("/conflicts")); setMatches(await api("/matches")); }, [api]);
  const act = async (fn: () => Promise<unknown>) => { setMsg(""); setDone(""); setBusy(true); try { await fn(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); } };
  useEffect(() => { setToken(sessionStorage.getItem("t") ?? ""); setEmail(sessionStorage.getItem("e") ?? ""); setReady(true); }, []);
  useEffect(() => { if (token) act(load); }, [token, load]);

  const go = (v: View) => { setView(v); setMsg(""); setDone(""); };
  const check = () => act(async () => {
    const r = await api("/runs", {}); setOpen(null); await load(); setView("Reconciliation"); setTab("Needs action");
    setDone(`Check complete. ${r.findings} ${r.findings === 1 ? "finding" : "findings"}, ${r.newAlerts} new.`);
  });
  const show = (group: Result[]) => act(async () => {
    setLoadingId(group[0].id);
    try { setOpen({ group, detail: await api(`/conflicts/${group[0].id}`) }); } finally { setLoadingId(null); }
  });
  const resolve = (action: string, notes: string) => act(async () => {
    for (const r of open!.group) await api(`/results/${r.id}/resolve`, { action_type: action, notes });
    setOpen(null); await load(); setDone("Decision saved.");
  });

  if (!ready) return null;
  if (!token) return <Auth busy={busy} error={msg} onMode={() => setMsg("")} onSubmit={(create, body) => act(async () => {
    const { token: t } = await api(create ? "/register" : "/login", body);
    sessionStorage.setItem("t", t); sessionStorage.setItem("e", String(body.email)); setEmail(String(body.email)); setToken(t);
  })} />;

  const noData = data?.totalOrders === 0;
  return (
    <div className="shell">
      <Sidebar view={view} email={email} onView={go} onLogout={() => act(async () => { await api("/logout", {}); reset(); })}
        counts={{ Reconciliation: group(list, TABS["Needs action"]).length, "Review matches": matches.length }} />
      <main>
        <div className="page">
          <header className="topbar">
            <h1>{view}</h1>
            <button className="primary" disabled={busy} onClick={check}><Icon name="run" />{busy ? "Working…" : "Check for problems"}</button>
          </header>
          <div className={`progress ${busy ? "on" : ""}`} aria-hidden />
          {msg && <p role="alert" className="notice notice-error">{msg}</p>}
          {done && <p role="status" className="notice notice-ok">{done}</p>}

          <div className="view" key={view}>
            {view === "Import data" ? <ImportData api={api} act={act} busy={busy} files={files} setFiles={setFiles} reload={load} check={check} />
              : !data ? (busy ? <Skeleton /> : <Empty title="Your data could not be loaded"><button onClick={() => act(load)}>Try again</button></Empty>)
              : view === "Review matches" ? <Matches matches={matches} busy={busy} onDecide={(key, status) => act(async () => { await api("/matches/decide", { key, status }); await load(); })} />
              : noData ? <section className="panel"><Empty title="Start with your own data">
                  <p className="muted">Upload your orders, stock and supplier confirmations.</p>
                  <button className="primary" onClick={() => go("Import data")}>Import data</button></Empty></section>
              : view === "Overview" ? <Overview data={data} list={list} onWorkspace={() => { setTab("Needs action"); go("Reconciliation"); }}
                  onOpen={g => { setTab("Needs action"); setOpen(null); go("Reconciliation"); show(g); }} />
              : <Workspace list={list} tab={tab} open={open} loadingId={loadingId} busy={busy} onShow={show} onClose={() => setOpen(null)} onResolve={resolve}
                  onTab={t => { setTab(t); setOpen(null); }} />}
          </div>
        </div>
      </main>
    </div>
  );
}
