import { Icon, Mark, type IconName } from "./ui";

export type View = "Overview" | "Reconciliation" | "Import data" | "Review matches";
const NAV: [View, IconName][] = [["Overview", "overview"], ["Reconciliation", "conflicts"], ["Import data", "import"], ["Review matches", "matches"]];

export default function Sidebar({ view, email, counts, onView, onLogout }: {
  view: View; email: string; counts: Partial<Record<View, number>>; onView: (v: View) => void; onLogout: () => void;
}) {
  return (
    <aside className="sidebar">
      <div className="brand"><Mark />FlowOps</div>
      <nav aria-label="Main">
        {NAV.map(([v, icon]) => (
          <button key={v} className="nav" aria-current={view === v ? "page" : undefined} onClick={() => onView(v)}>
            <Icon name={icon} /><span>{v}</span>{!!counts[v] && <b>{counts[v]}</b>}
          </button>
        ))}
      </nav>
      <div className="account">
        <span className="avatar" aria-hidden>{(email[0] ?? "F").toUpperCase()}</span>
        <span className="who" title={email}>{email || "Signed in"}</span>
        <button className="ghost icon" onClick={onLogout} aria-label="Log out" title="Log out"><Icon name="logout" /></button>
      </div>
    </aside>
  );
}
