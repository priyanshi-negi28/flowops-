/** Pure and deterministic: no database, clock, randomness or AI. */
import type { ActionType, CalcStep, RuleId, Severity } from "@flowops/shared";
import type { ConfirmationInput as Conf, EngineInput, Evidence, Finding, InventoryInput as Inv, LineInput } from "./types.ts";

const q = (n:number) => Math.round(n*1000)/1000;
const shift = (d:string, n:number) => new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
const days = (a:string, b:string) => Math.round((Date.parse(b)-Date.parse(a))/864e5);
const ev = (sourceType:string, r:{id:string;ref:string;importedAt:string}, o:object):Evidence[] =>
  Object.entries(o).map(([fieldName,v]) => ({ sourceType, sourceRecordId:r.id, sourceRef:r.ref, fieldName, observedValue:v==null?null:String(v), observedAt:r.importedAt }));
const confEv = (c:Conf) => ev("SupplierConfirmation", c, { status:c.status, confirmed_quantity:c.quantity, expected_arrival_date:c.arrivalDate, supplier_reference:c.supplierReference });

export function reconcile(input:EngineInput) {
  const { asOf, config } = input;
  const findings:Finding[] = [];
  const sorted = <T extends {ref:string}>(a:T[]) => [...a].sort((x,y)=>x.ref.localeCompare(y.ref));
  const add = (ruleId:RuleId, riskType:string, severity:Severity, subject:string, explanation:string, extra:Partial<Finding>={}) =>
    findings.push({ fingerprint:`${ruleId}|${riskType}|${subject}`, ruleId, riskType, severity, explanation, lineRef:null, orderRef:null, productId:null,
      requiredQuantity:null, confidence:"HIGH", availableQuantity:null, shortfallQuantity:null, atRiskValue:null, calculation:[], suggestedActions:["INVESTIGATE"], evidence:[], ...extra });

  // Confirmations: apply revisions, reject incomplete rows, collapse duplicates
  const valid = (c:Conf) => !!(c.productId && c.quantity!=null && c.quantity>=0 && c.arrivalDate) && c.status!=="PENDING_REVIEW";
  const superseded = new Set(input.confirmations.filter(c => c.status==="CANCELLED" || valid(c)).flatMap(c => c.supersedesRef ?? []));
  const uncertain = new Set<string>();
  const current = sorted(input.confirmations).filter(c => !superseded.has(c.ref));
  const groups = new Map<string,Conf[]>();
  const inactive:Conf[] = [];
  for (const c of current) {
    const complete = c.productId && c.quantity!=null && c.quantity>=0 && c.arrivalDate;
    if (!complete && c.status!=="CANCELLED")
      add("DATA-001","INCOMPLETE_CONFIRMATION","MEDIUM",c.ref,`${c.ref} is missing or has invalid fields, so it is not counted.`,{evidence:confEv(c)});
    if (!complete || c.status==="CANCELLED" || c.status==="PENDING_REVIEW") { inactive.push(c); continue; }
    const k = c.supplierReference ? `${c.supplierId}|${c.supplierReference}|${c.productId}` : c.ref;
    groups.set(k, [...(groups.get(k)??[]), c]);
  }
  const supply = [...groups.values()].flatMap(g => {
    const c = g[0]!;
    const conflict = g.some(x=>x.quantity!==c.quantity || x.arrivalDate!==c.arrivalDate || x.orderLineRef!==c.orderLineRef || JSON.stringify(x.earmarks)!==JSON.stringify(c.earmarks));
    if (g.length>1) add("DATA-001","DUPLICATE_CONFIRMATION","MEDIUM",g[0]!.ref,`${g.map(x=>x.ref).join(", ")} share a supplier reference. ${conflict?"Revision order is unclear: excluded until reviewed.":"Identical, counted once."}`,{evidence:g.flatMap(confEv)});
    if (conflict) { uncertain.add(c.productId!); return []; }
    // A revision without its own splits inherits those of the record it replaces
    let split:Conf|undefined = c; while (split && !split.earmarks?.length && !split.orderLineRef) split = input.confirmations.find(x=>x.ref===split!.supersedesRef);
    const earmarks = new Map<string,number>(); let free = c.quantity!;
    for (const e of split?.earmarks?.length ? split.earmarks : split?.orderLineRef ? [{lineRef:split.orderLineRef,quantity:split.allocatedQuantity??free}] : []) { const t=Math.min(e.quantity,free); earmarks.set(e.lineRef,t); free=q(free-t); }
    return { c, earmarks, free, date:shift(c.arrivalDate!, c.receivingLeadDays??0) };
  }).sort((a,b)=>a.date.localeCompare(b.date));

  // Stock: latest snapshot per product and location
  const latest = new Map<string,Inv>();
  for (const i of sorted(input.inventory)) {
    if (!i.productId || !i.locationId || i.onHand==null || i.reserved==null || i.onHand<0 || i.reserved<0) {
      add("DATA-001","INVALID_INVENTORY","MEDIUM",i.ref,`${i.ref} has missing or negative values and is ignored.`,{evidence:ev("InventoryRecord",i,{on_hand_quantity:i.onHand,reserved_quantity:i.reserved})}); continue;
    }
    const k = `${i.productId}|${i.locationId}`, p = latest.get(k);
    if (!p || (i.date??"") > (p.date??"")) latest.set(k,i);
  }
  const stock = new Map([...latest].map(([k,i]) => {
    const stale = !i.date || days(i.date,asOf) > config.stalenessDays;
    if (stale) add("DATA-001","STALE_INVENTORY","LOW",i.ref,`Inventory snapshot ${i.ref} is stale or undated.`,{evidence:ev("InventoryRecord",i,{inventory_date:i.date})});
    const usable = q(i.onHand! - i.reserved!);
    const proposed = q(input.allocations.filter(a=>a.kind!=="RESERVED" && `${a.productId}|${a.locationId}`===k).reduce((s,a)=>s+a.quantity,0));
    if (proposed > Math.max(usable,0)) add("INV-001","OVER_ALLOCATED","HIGH",k,`Proposed and approved allocations (${proposed}) exceed usable stock (${usable}).`,{suggestedActions:["REALLOCATE_INVENTORY"],evidence:ev("InventoryRecord",i,{on_hand_quantity:i.onHand,reserved_quantity:i.reserved})});
    return [k, { i, stale, free:Math.max(usable,0), reserved:i.reserved! }] as [string,{i:Inv;stale:boolean;free:number;reserved:number}];
  }));

  // Lines: earliest need-by date gets shared supply first
  const orders = new Map(input.orders.map(o=>[o.ref,o]));
  const open = sorted(input.lines).flatMap((l:LineInput) => {
    const o = orders.get(l.orderRef??"");
    if (o && o.status!=="OPEN") return [];
    if (!o || !o.promisedDate || !l.productId || !l.locationId || l.quantity==null || l.quantity<0) {
      add("DATA-001","INCOMPLETE_LINE","MEDIUM",l.ref,`${l.ref} cannot be calculated: order, date, product, location or quantity is missing or invalid.`,{lineRef:l.ref,evidence:ev("CustomerOrderLine",l,{order_ref:l.orderRef,product_id:l.productId,location_id:l.locationId,required_quantity:l.quantity})}); return [];
    }
    return [{ l, o, needBy:shift(o.promisedDate, -(l.dispatchLeadDays??0)) }];
  }).sort((a,b)=>a.needBy.localeCompare(b.needBy) || (a.o.orderDate??"9999").localeCompare(b.o.orderDate??"9999") || a.l.ref.localeCompare(b.l.ref));

  const clean:string[] = [];
  const ledger:{lineRef:string;source:string;quantity:number;reason:string}[] = [];
  const log = (lineRef:string, source:string, quantity:number, reason:string) => { if (quantity>0) ledger.push({lineRef,source,quantity,reason}); };
  // Approved allocations hold stock before anything else is shared out
  const held = new Map<string,number>();
  for (const a of sorted(input.allocations).filter(a=>a.kind==="APPROVED")) {
    const s = stock.get(`${a.productId}|${a.locationId}`);
    if (!s || !open.some(x=>x.l.ref===a.orderLineRef && x.l.productId===a.productId && x.l.locationId===a.locationId)) continue;
    const t = Math.min(a.quantity, s.free); s.free = q(s.free-t);
    held.set(a.orderLineRef, q((held.get(a.orderLineRef)??0)+t)); log(a.orderLineRef, s.i.ref, t, `Approved allocation ${a.ref}`);
  }

  for (const [index, { l, o, needBy }] of open.entries()) {
    const why = `Priority ${index+1}: need-by ${needBy}, order date ${o.orderDate??"unknown"}, line ${l.ref}`;
    const s = stock.get(`${l.productId}|${l.locationId}`), required = l.quantity!;
    const base = { lineRef:l.ref, orderRef:o.ref, productId:l.productId, requiredQuantity:required };
    if (!s) { add("DATA-001","NO_INVENTORY_RECORD","MEDIUM",l.ref,"No valid inventory record. Stock is unknown, not zero.",base); continue; }
    const mine = (x:{orderLineRef:string|null}) => x.orderLineRef===l.ref;
    const fits = (c:Conf) => c.productId===l.productId && (!c.locationId || c.locationId===l.locationId);
    if (!s.stale && !uncertain.has(l.productId!)) clean.push(l.ref);
    let need = required;
    const take = (n:number) => { const t = q(Math.min(n,need)); need = q(need-t); return t; };

    // Own RESERVED quantity is already inside reserved_quantity: credit it, don't subtract twice
    const approved = take(held.get(l.ref)??0);
    const reserved = take(Math.min(s.reserved, input.allocations.filter(a=>mine(a) && a.kind==="RESERVED" && a.productId===l.productId && a.locationId===l.locationId).reduce((n,a)=>n+a.quantity,0)));
    s.reserved = q(s.reserved-reserved); log(l.ref, s.i.ref, reserved, "Existing reservation");
    const fromStock = take(s.free); s.free = q(s.free-fromStock); log(l.ref, s.i.ref, fromStock, why);
    let inbound = 0; const used:Conf[] = [], late:Conf[] = [];
    for (const x of supply.filter(x=>fits(x.c))) {
      const own = x.earmarks.get(l.ref) ?? 0;
      if (own + x.free <= 0) continue;
      if (x.date > needBy) { late.push(x.c); continue; }
      const a = take(own); if (a) x.earmarks.set(l.ref, q(own-a));
      const b = take(x.free); x.free = q(x.free-b);
      log(l.ref, x.c.ref, q(a+b), why);
      if (a+b) { inbound = q(inbound+a+b); used.push(x.c); }
    }
    if (need <= 0) continue;

    const available = q(required-need), left = days(asOf,needBy);
    const atRiskValue = l.unitPrice==null ? null : Math.round(need*l.unitPrice*100)/100;
    const severity:Severity = left<=config.criticalWindowDays ? "CRITICAL"
      : need/required*100>=config.highShortfallPct || (atRiskValue??0)>=config.highValue ? "HIGH" : "MEDIUM";
    const calculation:CalcStep[] = [["Required",required,""],["Approved for this line",approved,"+"],["Reserved for this line",reserved,"+"],["Unreserved stock allocated",fromStock,"+"],["Eligible inbound allocated",inbound,"+"],["Available",available,"="],["Shortfall",need,"="]]
      .map(([label,v,op])=>({label:String(label),value:String(v),op:String(op)}));
    const confidence = s.stale || uncertain.has(l.productId!) ? "LOW" as const : "HIGH" as const;
    const extra = { ...base, confidence, availableQuantity:available, shortfallQuantity:need, atRiskValue, calculation,
      suggestedActions:["REALLOCATE_INVENTORY","ALTERNATIVE_SUPPLIER","SPLIT_DELIVERY","REVISE_COMMITMENT"] as ActionType[],
      evidence:[...ev("CustomerOrder",o,{promised_delivery_date:o.promisedDate}), ...ev("CustomerOrderLine",l,{required_quantity:required,unit_price:l.unitPrice}),
        ...ev("InventoryRecord",s.i,{on_hand_quantity:s.i.onHand,reserved_quantity:s.i.reserved}), ...[...used,...late].flatMap(confEv)] };
    add("QTY-001","SHORTFALL",severity,l.ref,`${l.ref} is short by ${need} of ${required} units.`,extra);
    if (late.length) add("DATE-001","LATE_SUPPLY",severity,l.ref,`Supply needed by ${needBy} arrives later.`,{...extra,suggestedActions:["EXPEDITE_SUPPLIER","SPLIT_DELIVERY","REVISE_COMMITMENT"]});
    if (!used.length && !late.length && !supply.some(x=>fits(x.c) && x.earmarks.has(l.ref))) {
      const gone = inactive.filter(c=>fits(c) && (c.earmarks?.length ? c.earmarks.some(e=>e.lineRef===l.ref) : !c.orderLineRef || mine(c)));
      const type = gone.some(c=>c.status==="CANCELLED") ? "CONFIRMATION_CANCELLED" : gone.some(c=>c.status==="PENDING_REVIEW") ? "CONFIRMATION_PENDING" : gone.length ? "CONFIRMATION_INCOMPLETE" : "NO_CONFIRMATION";
      add("SUP-001",type,left<=config.criticalWindowDays*2?"HIGH":"MEDIUM",l.ref,`No usable supplier confirmation covers the gap on ${l.ref}.`,{...extra,suggestedActions:["ALTERNATIVE_SUPPLIER"],evidence:[...extra.evidence,...gone.flatMap(confEv)]});
    }
  }
  return { findings, ledger, clean, openLines:input.lines.filter(l=>(orders.get(l.orderRef??"")?.status??"OPEN")==="OPEN").map(l=>l.ref) };
}
