import { useState } from "react";
import type { Detail, Result } from "@/lib/types";
import { ISSUE, SEVERITIES, TABS, group, rupees, title, topSeverity, type Tab } from "@/lib/format";
import { Empty, Sev } from "./ui";
import ConflictDetail from "./ConflictDetail";

export type Open = { group: Result[]; detail: Detail };

export default function Workspace({ list, tab, open, loadingId, busy, onTab, onShow, onClose, onResolve }: {
  list: Result[]; tab: Tab; open: Open | null; loadingId: number | null; busy: boolean;
  onTab: (t: Tab) => void; onShow: (g: Result[]) => void; onClose: () => void; onResolve: (action: string, notes: string) => void;
}) {
  const [query, setQuery] = useState(""), [severity, setSeverity] = useState("");
  const all = group(list, TABS[tab]);
  // Display-only filtering of the already loaded list
  const groups = all.filter(g => (!severity || topSeverity(g) === severity) && g.some(r => `${title(r)} ${r.customer_id ?? ""}`.toLowerCase().includes(query.toLowerCase())));
  return (
    <div className="stack">
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Status">
          {(Object.keys(TABS) as Tab[]).map(t => <button key={t} aria-pressed={tab === t} onClick={() => onTab(t)}>{t}<b>{group(list, TABS[t]).length}</b></button>)}
        </div>
        <input type="search" aria-label="Search conflicts" placeholder="Search order, product or customer" value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Severity" value={severity} onChange={e => setSeverity(e.target.value)}>
          <option value="">All severities</option>{SEVERITIES.map(s => <option key={s} value={s}>{s[0] + s.slice(1).toLowerCase()}</option>)}
        </select>
      </div>
      <div className={`split ${open ? "has-open" : ""}`}>
        <section className="panel flush">
          {groups.length ? <ul className="conflicts">{groups.map(g => <li key={g[0].id}>
            <button aria-pressed={open?.group[0].id === g[0].id} aria-busy={loadingId === g[0].id} onClick={() => onShow(g)}>
              <span className="row"><Sev level={topSeverity(g)} />{g[0].finding.atRiskValue != null && <b>{rupees(g[0].finding.atRiskValue)}</b>}</span>
              <span className="name">{title(g[0])}</span>
              <span className="muted small">{[g[0].customer_id, g.map(r => ISSUE[r.finding.ruleId]).join(", ")].filter(Boolean).join(" · ")}</span>
            </button></li>)}</ul>
            : all.length ? <Empty title="No conflicts match your filter" />
            : <Empty title="Nothing here"><p className="muted">Press “Check for problems” after importing data.</p></Empty>}
        </section>
        {open ? <ConflictDetail key={open.group[0].id} open={open} busy={busy} onClose={onClose} onResolve={onResolve} />
          : <section className="panel placeholder"><Empty title="Select a conflict"><p className="muted">See its source records, calculation and recommended actions.</p></Empty></section>}
      </div>
    </div>
  );
}
