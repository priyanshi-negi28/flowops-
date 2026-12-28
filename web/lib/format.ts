import type { Result, Severity } from "./types";

export const words = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replaceAll("_", " ");
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const when = (s?: string) => s ? new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
export const day = (s: string | null) => s && /^\d{4}-\d\d-\d\d/.test(s)
  ? new Date(s.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : s ?? "Unknown";

export const SEVERITIES: Severity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
export const ISSUE: Record<string, string> = { "QTY-001": "Not enough stock", "DATE-001": "Supply arrives late", "SUP-001": "No supplier confirmation", "INV-001": "Stock promised twice", "DATA-001": "Check your data" };
export const TABS = { "Needs action": ["OPEN"], "In progress": ["ACTION_APPROVED"], "Closed": ["RESOLVED_VERIFIED", "DISMISSED"] };
export type Tab = keyof typeof TABS;
export const ACTIONS = ["REALLOCATE_INVENTORY", "EXPEDITE_SUPPLIER", "ALTERNATIVE_SUPPLIER", "SPLIT_DELIVERY", "REVISE_COMMITMENT", "INVESTIGATE", "DISMISS"];

/** One problem per order line, however many rules it triggered. */
export function group(results: Result[], statuses: string[]): Result[][] {
  const groups: Record<string, Result[]> = {};
  for (const r of results.filter(r => statuses.includes(r.status))) (groups[r.finding.lineRef ?? r.id] ??= []).push(r);
  return Object.values(groups).map(g => g.sort((a, b) => Number(b.finding.ruleId === "QTY-001") - Number(a.finding.ruleId === "QTY-001")))
    .sort((a, b) => SEVERITIES.indexOf(topSeverity(a)) - SEVERITIES.indexOf(topSeverity(b))); // most severe first
}
export const title = (r: Result) => r.finding.lineRef ? `${r.finding.orderRef ?? "Order"} · ${r.finding.productId ?? r.finding.lineRef}` : r.finding.explanation;
export const topSeverity = (g: Result[]) => SEVERITIES[Math.min(...g.map(r => SEVERITIES.indexOf(r.severity)))];
