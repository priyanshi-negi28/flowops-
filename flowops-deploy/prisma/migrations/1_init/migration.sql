create table workspace(id serial primary key, name text not null);
create table app_user(id serial primary key, email text unique not null, password_hash text not null);
create table membership(workspace_id int not null references workspace, user_id int primary key references app_user, role text not null check(role in('OWNER','MANAGER','EXECUTIVE')));
create table session(token_hash text primary key, user_id int not null references app_user, expires_at timestamptz not null);
create table import_batch(id serial primary key, workspace_id int not null references workspace, source text not null, imported_at timestamptz default now());
create table customer_order(workspace_id int references workspace, ref text, customer_id text not null, order_date date, promised_date date, status text not null default 'OPEN' check(status in('OPEN','FULFILLED','CANCELLED')), batch_id int references import_batch, primary key(workspace_id,ref));
create table order_line(workspace_id int, ref text, order_ref text not null, product_id text, location_id text, quantity numeric(14,3) check(quantity>=0), unit_price numeric(14,2), batch_id int references import_batch,
  primary key(workspace_id,ref), foreign key(workspace_id,order_ref) references customer_order);
create table supplier_confirmation(workspace_id int references workspace, ref text, supplier_id text, supplier_reference text, product_id text, location_id text, quantity numeric(14,3) check(quantity>=0), arrival_date date,
  status text not null check(status in('CONFIRMED','REVISED','CANCELLED','PENDING_REVIEW')), supersedes_ref text, batch_id int references import_batch,
  primary key(workspace_id,ref), foreign key(workspace_id,supersedes_ref) references supplier_confirmation);
create table supplier_allocation(workspace_id int, confirmation_ref text, order_line_ref text, quantity numeric(14,3) not null check(quantity>0), primary key(workspace_id,confirmation_ref),
  foreign key(workspace_id,confirmation_ref) references supplier_confirmation, foreign key(workspace_id,order_line_ref) references order_line);
create table inventory_record(workspace_id int references workspace, ref text, product_id text not null, location_id text not null, on_hand numeric(14,3) check(on_hand>=0), reserved numeric(14,3) check(reserved>=0), inventory_date date, batch_id int references import_batch, primary key(workspace_id,ref));
create table inventory_allocation(id serial primary key, workspace_id int not null, order_line_ref text not null, quantity numeric(14,3) not null check(quantity>0),
  kind text not null check(kind in('PROPOSED','RESERVED','APPROVED')), approved_by int references app_user, approved_at timestamptz, foreign key(workspace_id,order_line_ref) references order_line);
create table reconciliation_run(id serial primary key, workspace_id int not null references workspace, calculation_version text not null, input jsonb not null, ledger jsonb not null, created_at timestamptz default now());
create table reconciliation_result(id serial primary key, run_id int not null references reconciliation_run, workspace_id int not null, fingerprint text not null, severity text not null, confidence text not null, finding jsonb not null, status text not null default 'OPEN');
create table evidence_record(id serial primary key, result_id int not null references reconciliation_result, source_type text, source_ref text, field_name text, observed_value text, observed_at timestamptz);
create table resolution_record(id serial primary key, result_id int not null references reconciliation_result, action_type text not null, decision text not null, approved_by int not null references app_user, resolved_at timestamptz default now(), notes text, previous_status text, new_status text);
create table audit_log(id serial primary key, workspace_id int not null, user_id int, action text not null, detail jsonb, at timestamptz default now());
create function immutable() returns trigger language plpgsql as $$begin raise exception 'history is append-only'; end$$;
create trigger a before update or delete on audit_log for each row execute function immutable();
create trigger e before update or delete on evidence_record for each row execute function immutable();
create trigger r before update or delete on reconciliation_run for each row execute function immutable();
