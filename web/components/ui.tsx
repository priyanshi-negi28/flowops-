import type { Severity, Status } from "@/lib/types";
import { words } from "@/lib/format";

const PATHS = {
  overview: "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
  conflicts: "M12 4 21 19H3zM12 10v4M12 16.5v.5",
  import: "M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v5h16v-5",
  matches: "M9 8H7a4 4 0 0 0 0 8h2M15 8h2a4 4 0 0 1 0 8h-2M8 12h8",
  logout: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
  run: "M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4",
  arrow: "M5 12h14M13 6l6 6-6 6",
  check: "m5 12.5 4.5 4.5L19 7",
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, size = 17 }: { name: IconName; size?: number }) =>
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>;

export const Mark = () => <span className="mark" aria-hidden><i /></span>;
export const Sev = ({ level }: { level: Severity }) => <span className={`sev sev-${level}`}>{words(level)}</span>;
export const StatusPill = ({ status }: { status: Status }) =>
  <span className={`pill pill-${status}`}>{{ OPEN: "Needs action", ACTION_APPROVED: "In progress", RESOLVED_VERIFIED: "Verified", DISMISSED: "Dismissed", SUPERSEDED: "Superseded" }[status]}</span>;

export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) =>
  <div className="empty"><Mark /><h3>{title}</h3>{children}</div>;
export const Skeleton = ({ rows = 4 }: { rows?: number }) =>
  <div role="status" aria-label="Loading" className="skeletons">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" />)}</div>;
