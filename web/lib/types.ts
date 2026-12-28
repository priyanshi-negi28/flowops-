// Shapes of the existing API responses (see api/routes.ts and docs/API.md).
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type Status = "OPEN" | "ACTION_APPROVED" | "RESOLVED_VERIFIED" | "DISMISSED" | "SUPERSEDED";

export interface Finding {
  ruleId: "QTY-001" | "DATE-001" | "INV-001" | "SUP-001" | "DATA-001";
  lineRef: string | null; orderRef: string | null; productId: string | null;
  requiredQuantity: number | null; availableQuantity: number | null; shortfallQuantity: number | null; atRiskValue: number | null;
  explanation: string;
  calculation: { label: string; value: string; op: string }[];
  suggestedActions?: string[];
}
export interface Result { id: number; status: Status; severity: Severity; confidence: "HIGH" | "LOW"; finding: Finding; customer_id?: string | null; detected_at?: string }
export interface EvidenceRow { id: number; source_type: string; source_ref: string; field_name: string; observed_value: string | null }
export interface Resolution { id: number; action_type: string; notes: string | null; resolved_at?: string }
export interface Detail extends Result { evidence: EvidenceRow[]; history: { id: number; run_id: number; status: Status; severity: Severity }[]; resolutions: Resolution[] }
export interface Activity { id: number; action: string; detail: any; created_at: string }
export interface Dashboard { totalOrders: number; openConflicts: number; criticalAndHigh: number; ordersAtRisk: number; totalShortfall: number; atRiskValue: number; recentActivity: Activity[] }
export interface Match { key: string; type: string; source: string; target: string; confidence: string; evidence: Record<string, unknown> }
export type Api = (path: string, body?: object) => Promise<any>;
