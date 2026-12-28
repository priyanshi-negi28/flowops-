import type { Match } from "@/lib/types";
import { words } from "@/lib/format";
import { Empty, Icon } from "./ui";

export default function Matches({ matches, busy, onDecide }: { matches: Match[]; busy: boolean; onDecide: (key: string, status: "CONFIRMED" | "REJECTED") => void }) {
  if (!matches.length) return <section className="panel narrow"><Empty title="No matches waiting for your review" /></section>;
  return (
    <div className="stack narrow">
      <p className="muted">Suggested links between records. Nothing is applied until a manager or owner confirms it.</p>
      <ul className="panel flush matches">{matches.map(m => <li key={m.key}>
        <span className="eyebrow">{words(m.type)}{m.confidence && ` · ${words(m.confidence)} confidence`}</span>
        <h3>{m.source}<Icon name="arrow" />{m.target}</h3>
        <p className="muted small">{Object.entries(m.evidence).map(([k, v]) => `${words(k)}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ")}</p>
        <div className="row start">
          <button className="primary" disabled={busy} onClick={() => onDecide(m.key, "CONFIRMED")}>Yes, this is right</button>
          <button disabled={busy} onClick={() => onDecide(m.key, "REJECTED")}>No</button>
        </div>
      </li>)}</ul>
    </div>
  );
}
