"use client";
import { useState } from "react";
import { Mark } from "./ui";

export default function Auth({ busy, error, onSubmit, onMode }: {
  busy: boolean; error: string; onMode: () => void;
  onSubmit: (create: boolean, body: Record<string, FormDataEntryValue>) => void;
}) {
  const [create, setCreate] = useState(false);
  const pick = (c: boolean) => { setCreate(c); onMode(); };
  return (
    <main className="auth">
      <section className="auth-brand">
        <div className="brand"><Mark />FlowOps</div>
        <div>
          <h1>Know which orders <br />are at risk, <br /><em>before your customer does.</em></h1>
          <p>Orders, stock and supplier confirmations, reconciled line by line, with the evidence behind every answer.</p>
        </div>
        <span className="muted small">Reconciliation Workbench</span>
      </section>
      <section className="auth-form">
        <form onSubmit={e => { e.preventDefault(); onSubmit(create, Object.fromEntries(new FormData(e.currentTarget))); }}>
          <div className="segmented" role="group" aria-label="Account">
            <button type="button" aria-pressed={!create} onClick={() => pick(false)}>Log in</button>
            <button type="button" aria-pressed={create} onClick={() => pick(true)}>Create account</button>
          </div>
          <h2>{create ? "Set up your workspace" : "Welcome back"}</h2>
          <p className="muted">{create ? "You will be the owner of this workspace." : "Find orders you may not be able to deliver."}</p>
          <label>Email<input name="email" type="email" autoComplete="email" placeholder="you@company.com" required /></label>
          <label>Password<input name="password" type="password" autoComplete={create ? "new-password" : "current-password"} placeholder="8+ characters" minLength={create ? 8 : undefined} required /></label>
          {create && <label>Business name<input name="workspace" placeholder="Sharma Distributors" required /></label>}
          {error && <p role="alert" className="notice notice-error">{error}</p>}
          <button className="primary wide" disabled={busy}>{busy ? "Please wait…" : create ? "Create account" : "Log in"}</button>
        </form>
      </section>
    </main>
  );
}
