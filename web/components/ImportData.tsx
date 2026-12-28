import type { Api } from "@/lib/types";
import { Icon } from "./ui";

const IMPORTS = [["orders", "Customer orders"], ["lines", "Order items"], ["inventory", "Stock"], ["confirmations", "Supplier confirmations"]];

export default function ImportData({ api, act, busy, files, setFiles, reload, check }: {
  api: Api; act: (fn: () => Promise<unknown>) => void; busy: boolean; files: Record<string, any>;
  setFiles: React.Dispatch<React.SetStateAction<Record<string, any>>>; reload: () => Promise<void>; check: () => void;
}) {
  const template = (type: string) => act(async () => {
    const { csv } = await api(`/templates/${type}`); const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `${type}.csv`; a.click();
  });
  const preview = (type: string, file: File) => act(async () => {
    const csv = await file.text(); setFiles(x => ({ ...x, [type]: undefined }));
    const r = await api(`/imports/${type}`, { csv, filename: file.name }); setFiles(x => ({ ...x, [type]: { csv, name: file.name, ...r } }));
  });
  const commit = (type: string, s: any) => act(async () => {
    const r = await api(`/imports/${type}`, { csv: s.csv, filename: s.name, commit: true }); setFiles(x => ({ ...x, [type]: { name: s.name, ...r } })); await reload();
  });
  return (
    <div className="stack narrow">
      <p className="muted">Upload CSV files in this order. Dates must look like 2027-01-31. You will see a preview before anything is saved.</p>
      <ol className="panel flush steps">
        {IMPORTS.map(([type, label], i) => { const s = files[type]; return (
          <li key={type} className={s?.committed ? "done" : ""}>
            <span className="step">{s?.committed ? <Icon name="check" size={14} /> : i + 1}</span>
            <div>
              <h3>{label}</h3>
              <div className="row start wrap">
                <label className="file">Choose CSV<input type="file" accept=".csv" aria-label={`${label} CSV`} disabled={busy}
                  onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) preview(type, file); }} /></label>
                <button className="ghost" onClick={() => template(type)}>Download template</button>
              </div>
              {s && <div className="result">
                <p><b>{s.name}</b>: {s.imported} rows {s.committed ? "imported" : "ready"}, {s.rejected.length} rejected.</p>
                {s.rejected.slice(0, 5).map((r: any) => <p key={r.row} className="error-text small">Row {r.row}: {r.duplicate ? "Already exists" : r.error}</p>)}
                {s.rejected.length > 5 && <p className="muted small">and {s.rejected.length - 5} more rejected rows.</p>}
                {!s.committed && s.imported > 0 && <button className="primary" disabled={busy} onClick={() => commit(type, s)}>Import {s.imported} rows</button>}
              </div>}
            </div>
          </li>); })}
      </ol>
      <button className="primary" disabled={busy} onClick={check}>Done. Check for problems</button>
    </div>
  );
}
