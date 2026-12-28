import type { Activity, Dashboard, Result } from "@/lib/types";
import { ISSUE, SEVERITIES, group, rupees, title, topSeverity, when, words } from "@/lib/format";
import { Empty, Sev } from "./ui";

const EVENT: Record<string, string> = {
  RECONCILIATION_RUN: "Reconciliation check run", RESOLUTION: "Decision recorded", RESOLUTION_VERIFIED: "Fix verified", IMPORT: "Data imported",
  MATCH_CONFIRMED: "Match confirmed", MATCH_REJECTED: "Match rejected", SUPPLIER_SPLIT: "Supplier split saved", DEMO_RESET: "Demo data reset",
  ALLOCATION_PROPOSED: "Allocation proposed", ALLOCATION_APPROVED: "Allocation approved", ALLOCATION_CANCELLED: "Allocation cancelled",
  RECORD_CREATED: "Record created", RECORD_UPDATED: "Record updated", MEMBER_ADDED: "Member added", MEMBER_ROLE: "Member role changed", MEMBER_REMOVED: "Member removed",
};
const about = ({ action, detail: d }: Activity) =>
  action === "IMPORT" ? `${d.imported} ${d.type} rows, ${d.rejected} rejected` : action === "RESOLUTION" ? words(String(d.next)) : d?.source ? `${d.source} → ${d.target}` : d?.ref ?? d?.run ? String(d.ref ?? `Run #${d.run}`) : "";

export default function Overview({ data, list, onOpen, onWorkspace }: {
  data: Dashboard; list: Result[]; onOpen: (g: Result[]) => void; onWorkspace: () => void;
}) {
  const open = group(list, ["OPEN"]), progress = group(list, ["ACTION_APPROVED"]), closed = group(list, ["RESOLVED_VERIFIED", "DISMISSED"]);
  const active = list.filter(r => ["OPEN", "ACTION_APPROVED"].includes(r.status));
  const critical = open.filter(g => topSeverity(g) === "CRITICAL").length;
  const exposure = active.filter(r => r.finding.ruleId === "QTY-001" && r.finding.atRiskValue).sort((a, b) => b.finding.atRiskValue! - a.finding.atRiskValue!).slice(0, 5);
  const types = Object.keys(ISSUE).map(k => [ISSUE[k], active.filter(r => r.finding.ruleId === k).length] as const).filter(t => t[1]).sort((a, b) => b[1] - a[1]);
  const statuses = [["Needs action", open.length, "s1"], ["In progress", progress.length, "s2"], ["Closed", closed.length, "s3"]] as const;
  const total = open.length + progress.length + closed.length;

  return (
    <div className="stack">
      <section className="hero">
        <div>
          <span className="eyebrow">Reconciliation status</span>
          <h2>{critical ? <><em>{critical} critical</em> {critical === 1 ? "problem needs" : "problems need"} a decision</>
            : open.length ? <>{open.length} {open.length === 1 ? "problem needs" : "problems need"} a decision</>
            : progress.length ? "Every open problem has an approved action" : "No open problems to show"}</h2>
          {total ? <>
            <div className="meter" role="img" aria-label={statuses.map(s => `${s[0]} ${s[1]}`).join(", ")}>
              {statuses.map(([k, n, c]) => n > 0 && <i key={k} className={c} style={{ flex: n }} />)}
            </div>
            <ul className="legend">{statuses.map(([k, n, c]) => <li key={k}><i className={c} />{k}<b>{n}</b></li>)}</ul>
          </> : <p className="muted">Run “Check for problems” after importing data to refresh this.</p>}
        </div>
        <div className="hero-value">
          <span className="eyebrow">Value at risk</span>
          <strong>{rupees(data.atRiskValue)}</strong>
          <span className="muted">across {data.ordersAtRisk} {data.ordersAtRisk === 1 ? "order" : "orders"}</span>
        </div>
      </section>

      <dl className="metrics">
        {([["Active conflicts", data.openConflicts], ["Critical and high", data.criticalAndHigh], ["Orders at risk", data.ordersAtRisk], ["Units short", data.totalShortfall], ["Awaiting approval", open.length]] as const)
          .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.toLocaleString("en-IN")}</dd></div>)}
      </dl>

      <section className="panel">
        <header><h3>Awaiting approval</h3><button className="ghost" onClick={onWorkspace}>Open workspace →</button></header>
        {open.length ? <div className="table-wrap"><table>
          <thead><tr><th>Severity</th><th>Order · product</th><th className="wide-only">Issue</th><th className="num wide-only">Short</th><th className="num">Value at risk</th></tr></thead>
          <tbody>{open.slice(0, 6).map(g => <tr key={g[0].id} onClick={() => onOpen(g)}>
            <td><Sev level={topSeverity(g)} /></td>
            <td><button className="link" onClick={e => { e.stopPropagation(); onOpen(g); }}>{title(g[0])}</button></td>
            <td className="muted wide-only">{g.map(r => ISSUE[r.finding.ruleId]).join(", ")}</td>
            <td className="num wide-only">{g[0].finding.shortfallQuantity ?? "—"}</td>
            <td className="num">{g[0].finding.atRiskValue == null ? "—" : rupees(g[0].finding.atRiskValue)}</td>
          </tr>)}</tbody>
        </table></div> : <Empty title="Nothing is waiting for you" />}
      </section>

      <div className="columns">
        <section className="panel">
          <header><h3>Value at risk by order line</h3></header>
          {exposure.length ? <ul className="bars">{exposure.map(r => <li key={r.id}>
            <span>{title(r)}</span><b>{rupees(r.finding.atRiskValue!)}</b>
            <i style={{ width: `${r.finding.atRiskValue! / exposure[0].finding.atRiskValue! * 100}%` }} />
          </li>)}</ul> : <Empty title="No value at risk" />}
        </section>
        <section className="panel">
          <header><h3>Active conflicts by type</h3></header>
          {types.length ? <ul className="bars">{types.map(([k, n]) => <li key={k}><span>{k}</span><b>{n}</b><i style={{ width: `${n / types[0][1] * 100}%` }} /></li>)}</ul> : <Empty title="No active conflicts" />}
          {active.length > 0 && <ul className="legend severity-counts">{SEVERITIES.map(s => <li key={s}><Sev level={s} /><b>{active.filter(r => r.severity === s).length}</b></li>)}</ul>}
        </section>
      </div>

      <section className="panel">
        <header><h3>Recent activity</h3></header>
        {data.recentActivity.length ? <ol className="activity">{data.recentActivity.map(a => <li key={a.id}>
          <span>{EVENT[a.action] ?? words(a.action)}</span><span className="muted">{about(a)}</span><time className="muted">{when(a.created_at)}</time>
        </li>)}</ol> : <Empty title="No activity yet" />}
      </section>
    </div>
  );
}
