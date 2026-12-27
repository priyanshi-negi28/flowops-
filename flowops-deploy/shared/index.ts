export type Severity = "CRITICAL"|"HIGH"|"MEDIUM"|"LOW";
export type RuleId = "QTY-001"|"DATE-001"|"INV-001"|"SUP-001"|"DATA-001";
export type ActionType = "REALLOCATE_INVENTORY"|"EXPEDITE_SUPPLIER"|"ALTERNATIVE_SUPPLIER"|"SPLIT_DELIVERY"|"REVISE_COMMITMENT"|"INVESTIGATE"|"DISMISS";
export interface SeverityConfig { criticalWindowDays:number; highShortfallPct:number; highValue:number; stalenessDays:number }
export const DEFAULT_CONFIG: SeverityConfig = { criticalWindowDays:7, highShortfallPct:20, highValue:100000, stalenessDays:7 };
export interface CalcStep { label:string; value:string; op:string }
