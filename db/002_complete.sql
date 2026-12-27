alter table workspace add is_demo boolean not null default false;
alter table import_batch add imported int, add rejected jsonb;
alter table reconciliation_result add current boolean not null default true;
alter table supplier_allocation drop constraint supplier_allocation_pkey, add primary key(workspace_id,confirmation_ref,order_line_ref);
create or replace function immutable() returns trigger language plpgsql as $$begin
  if tg_op='DELETE' and tg_table_name<>'audit_log' and current_setting('app.reset',true)='on' then return old; end if;
  raise exception 'history is append-only'; end$$;
