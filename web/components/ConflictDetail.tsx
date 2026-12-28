import { useEffect, useRef, useState } from "react";
import type { EvidenceRow } from "@/lib/types";
import { ACTIONS, ISSUE, day, rupees, title, topSeverity, when, words } from "@/lib/format";
import { Icon, Sev, StatusPill } from "./ui";
import type { Open } from "./Workspace";

const RECORD: Record<string, string> = { CustomerOrder: "Customer order", CustomerOrderLine: "Order line", InventoryRecord: "Stock record", SupplierConfirmation: "Supplier confirmation" };
const show = (e: EvidenceRow) => e.observed_value == null ? "Unknown" : e.field_name.includes("date") ? day(e.observed_value) : e.field_name === "status" ? words(e.observed_value) : e.observed_value;

export default function ConflictDetail({ open, busy, onClose, onResolve }: {
  open: Open; busy: boolean; onClose: () => void; onResolve: (action: string, notes: string) => void;
}) {
  const [action, setAction] = useState(""), [notes, setNotes] = useState("");
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { if (window.innerWidth < 1100) ref.current?.scrollIntoView({ block: "start" }); }, []);
  const { group, detail } = open, f = detail.finding;
  const suggested = [...new Set(group.flatMap(r => r.finding.suggestedActions ?? []))];
  const records = Object.values(detail.evidence.reduce((m: Record<string, EvidenceRow[]>, e) => {
    const k = `${e.source_type}|${e.source_ref}`;
    (m[k] ??= []); if (!m[k].some(x => x.field_name === e.field_name)) m[k].push(e); return m;
  }, {}));
  const values = (type: string, field: string) => records.filter(r => r[0].source_type === type).flatMap(r => r.filter(e => e.field_name === field && e.observed_value).map(e => ({ ref: e.source_ref, value: e.observed_value! })));
  const promised = values("CustomerOrder", "promised_delivery_date")[0];
  const arrivals = values("SupplierConfirmation", "expected_arrival_date");

  return (
    <article className="panel detail" ref={ref}>
      <header>
        <div>
          <div className="row start"><Sev level={topSeverity(group)} /><StatusPill status={group[0].status} /></div>
          <h2>{title(group[0])}</h2>
        </div>
        <button className="ghost" onClick={onClose}>Close</button>
      </header>
      <ul className="issues">{group.map(r => <li key={r.id}><b>{ISSUE[r.finding.ruleId]}</b>{r.finding.explanation}</li>)}</ul>
      {detail.confidence === "LOW" && <p className="notice notice-warn">Your stock or supplier data may be out of date. Verify it before acting.</p>}

      {f.requiredQuantity != null && <dl className="quantities">
        <div><dt>Needed</dt><dd>{f.requiredQuantity}</dd></div>
        <div><dt>Available</dt><dd>{f.availableQuantity ?? "—"}</dd></div>
        <div className={f.shortfallQuantity ? "short" : ""}><dt>Short</dt><dd>{f.shortfallQuantity ?? "—"}</dd></div>
        {f.atRiskValue != null && <div><dt>Value at risk</dt><dd>{rupees(f.atRiskValue)}</dd></div>}
      </dl>}

      {(promised || arrivals.length > 0) && <section>
        <h3>Delivery-date impact</h3>
        <ul className="dates">
          {promised && <li><span>Promised to customer</span><b>{day(promised.value)}</b></li>}
          {arrivals.map(a => <li key={a.ref}><span>Supply {a.ref} expected</span><b>{day(a.value)}</b></li>)}
        </ul>
      </section>}

      {f.calculation.length > 0 && <section>
        <h3>Calculation breakdown</h3>
        <table className="calc"><tbody>{f.calculation.map(c => <tr key={c.label} className={c.op === "=" ? "total" : ""}>
          <td className="op">{c.op}</td><td>{c.label}</td><td className="num">{c.value}</td></tr>)}</tbody></table>
      </section>}

      <section>
        <h3>Source records and evidence</h3>
        {records.length ? <div className="records">{records.map(r => <div key={`${r[0].source_type}|${r[0].source_ref}`}>
          <header><span>{RECORD[r[0].source_type] ?? r[0].source_type}</span><b>{r[0].source_ref}</b></header>
          <dl>{r.map(e => <div key={e.id}><dt>{words(e.field_name)}</dt><dd>{show(e)}</dd></div>)}</dl>
        </div>)}</div> : <p className="muted">No source records are attached to this finding.</p>}
      </section>

      <section className="decision">
        <h3>{group[0].status === "OPEN" ? "Recommended action and approval" : "Decision history"}</h3>
        {group[0].status === "OPEN" && <>
          {suggested.length > 0 && <div className="chips" role="group" aria-label="Recommended actions">
            {suggested.map(a => <button key={a} aria-pressed={action === a} onClick={() => setAction(a)}>{action === a && <Icon name="check" size={14} />}{words(a)}</button>)}
          </div>}
          <label>What will you do?<select value={action} onChange={e => setAction(e.target.value)}><option value="">Choose an action</option>{ACTIONS.map(a => <option key={a} value={a}>{words(a)}</option>)}</select></label>
          <label>{action === "DISMISS" ? "Reason (required)" : "Note (optional)"}<input value={notes} onChange={e => setNotes(e.target.value)} /></label>
          <button className="primary wide" disabled={busy || !action || (action === "DISMISS" && !notes)} onClick={() => onResolve(action, notes)}>{busy ? "Saving…" : "Save decision"}</button>
          <p className="muted small">A manager or owner must record this. Nothing is changed with your supplier or customer automatically.</p>
        </>}
        {detail.resolutions.map(x => <p key={x.id} className="resolution"><b>{words(x.action_type)}</b>{x.notes && <span>{x.notes}</span>}<time className="muted small">{when(x.resolved_at)}</time></p>)}
        {group[0].status !== "OPEN" && !detail.resolutions.length && <p className="muted">No decision was recorded.</p>}
      </section>
    </article>
  );
}
