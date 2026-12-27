import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@flowops/shared";
import { reconcile } from "../src/reconciliation/engine.ts";
import type { EngineInput } from "../src/reconciliation/types.ts";
const at = "2027-01-01T00:00:00Z";
const line = (ref:string, quantity:number) => ({ id:ref, ref, importedAt:at, orderRef:"O1", customerId:null, orderDate:null, productId:"P1", productName:null, quantity, unitPrice:800, locationId:"W1", dispatchLeadDays:null });
const inv = (onHand:number, reserved=0) => ({ id:"I1", ref:"I1", importedAt:at, productId:"P1", productName:null, locationId:"W1", onHand, reserved, date:"2027-01-01" });
const conf = (ref:string, quantity:number, o:object={}) => ({ id:ref, ref, importedAt:at, supplierId:"S1", supplierName:null, supplierReference:ref, productId:"P1", quantity, arrivalDate:"2027-01-08", status:"CONFIRMED" as const, orderLineRef:null, allocatedQuantity:null, supersedesRef:null, locationId:"W1", confirmationDate:null, receivingLeadDays:null, ...o });
const run = (p:Partial<EngineInput>, status:"OPEN"|"CANCELLED"="OPEN") => reconcile({ asOf:"2027-01-02", config:DEFAULT_CONFIG, lines:[], confirmations:[], inventory:[], allocations:[], matchDecisions:[],
  orders:[{ id:"O1", ref:"O1", importedAt:at, customerId:"C", customerName:null, orderDate:"2026-12-20", promisedDate:"2027-01-20", status }], ...p }).findings;
const qty = (f:ReturnType<typeof run>) => f.find(x=>x.ruleId==="QTY-001")!;
const rules = (f:ReturnType<typeof run>) => f.map(x=>x.ruleId).sort();
const L = [line("L1",100)];

describe("engine", () => {
  it("worked example", () => { const f = qty(run({ lines:[line("L1",500)], inventory:[inv(450,100)], confirmations:[conf("C1",100)] }));
    expect([f.availableQuantity,f.shortfallQuantity,f.atRiskValue]).toEqual([450,50,40000]); });
  it("fully covered", () => expect(run({ lines:L, inventory:[inv(200)] })).toEqual([]));
  it("late but not needed", () => expect(run({ lines:L, inventory:[inv(200)], confirmations:[conf("C1",50,{arrivalDate:"2027-02-20"})] })).toEqual([]));
  it("late and needed", () => expect(rules(run({ lines:L, inventory:[inv(40)], confirmations:[conf("C1",100,{arrivalDate:"2027-02-20"})] }))).toEqual(["DATE-001","QTY-001"]));
  it("cancelled confirmation", () => { const f = run({ lines:L, inventory:[inv(40)], confirmations:[conf("C1",100,{status:"CANCELLED"})] });
    expect(qty(f).availableQuantity).toBe(40); expect(f.some(x=>x.riskType==="CONFIRMATION_CANCELLED")).toBe(true); });
  it("reserved excluded", () => expect(qty(run({ lines:L, inventory:[inv(100,30)] })).availableQuantity).toBe(70));
  it("conflicting duplicates excluded", () => expect(qty(run({ lines:L, inventory:[inv(0)], confirmations:[conf("C1",90,{supplierReference:"PO"}),conf("C2",60,{supplierReference:"PO"})] })).availableQuantity).toBe(0));
  it("duplicate counted once", () => expect(qty(run({ lines:[line("L1",200)], inventory:[inv(0)], confirmations:[conf("C1",100,{supplierReference:"PO"}),conf("C2",100,{supplierReference:"PO"})] })).availableQuantity).toBe(100));
  it("revision replaces original", () => expect(qty(run({ lines:L, inventory:[inv(0)], confirmations:[conf("C1",100),conf("C2",60,{supersedesRef:"C1",status:"REVISED"})] })).availableQuantity).toBe(60));
  it("missing product id", () => expect(rules(run({ lines:[{...line("L1",10),productId:null as any}] }))).toEqual(["DATA-001"]));
  it("shared supply not double counted", () => expect(qty(run({ lines:[line("L1",100),line("L2",100)], inventory:[inv(0)], confirmations:[conf("C1",150)] })).shortfallQuantity).toBe(50));
  it("cancelled order", () => expect(run({ lines:L, inventory:[inv(0)] },"CANCELLED")).toEqual([]));
});
