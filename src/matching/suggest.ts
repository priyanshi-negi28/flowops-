/** Pure, deterministic suggestions. Nothing is applied without human approval. */
type Row = Record<string, any>;
export interface Suggestion { key:string; type:"LINE_PRODUCT"|"CONFIRMATION_PRODUCT"|"CONFIRMATION_LINE"|"ORDER_DUPLICATE"; source:string; target:string; confidence:"MEDIUM"|"LOW"; evidence:Row }
export function suggest(d:{orders:Row[];lines:Row[];confirmations:Row[];inventory:Row[];splits:Row[]}):Suggestion[] {
  const out:Suggestion[] = [];
  const add = (type:Suggestion["type"], source:string, targets:string[], evidence:Row) => {
    for (const target of [...new Set(targets)].sort()) out.push({ key:`${type}|${source}|${target}`, type, source, target, confidence:targets.length===1?"MEDIUM":"LOW", evidence:{ ...evidence, candidates:targets.length } });
  };
  const open = new Map(d.orders.filter(o=>o.status==="OPEN").map(o=>[o.ref,o]));
  const lines = d.lines.filter(l=>open.has(l.order_ref));
  for (const l of lines.filter(l=>!l.product_id && l.location_id && l.unit_price!=null))
    add("LINE_PRODUCT", l.ref, lines.filter(x=>x.product_id && x.unit_price===l.unit_price && x.location_id===l.location_id && d.inventory.some(i=>i.product_id===x.product_id && i.location_id===l.location_id)).map(x=>x.product_id),
      { unit_price:l.unit_price, location_id:l.location_id });
  const replaced = new Set(d.confirmations.map(c=>c.supersedes_ref));
  for (const c of d.confirmations.filter(c=>["CONFIRMED","REVISED"].includes(c.status) && !replaced.has(c.ref))) {
    if (!c.product_id) add("CONFIRMATION_PRODUCT", c.ref, d.confirmations.filter(x=>x.product_id && c.supplier_id && x.supplier_id===c.supplier_id && x.location_id===c.location_id).map(x=>x.product_id), { supplier_id:c.supplier_id, location_id:c.location_id });
    else if (c.quantity>0 && c.arrival_date && !d.splits.some(s=>s.confirmation_ref===c.ref))
      add("CONFIRMATION_LINE", c.ref, lines.filter(l=>l.product_id===c.product_id && (!c.location_id || l.location_id===c.location_id) && c.arrival_date<=(open.get(l.order_ref)!.promised_date??"")).map(l=>l.ref),
        { product_id:c.product_id, location_id:c.location_id, arrival_date:c.arrival_date });
  }
  const shape = (ref:string) => JSON.stringify(lines.filter(l=>l.order_ref===ref && l.product_id).map(l=>[l.product_id,l.location_id,l.quantity]).sort());
  const list = [...open.values()].sort((a,b)=>a.ref.localeCompare(b.ref));
  for (const [i,a] of list.entries()) for (const b of list.slice(i+1))
    if (a.customer_id===b.customer_id && a.order_date && a.order_date===b.order_date && shape(a.ref)!=="[]" && shape(a.ref)===shape(b.ref))
      add("ORDER_DUPLICATE", b.ref, [a.ref], { customer_id:a.customer_id, order_date:a.order_date, lines:JSON.parse(shape(a.ref)) });
  return out;
}
