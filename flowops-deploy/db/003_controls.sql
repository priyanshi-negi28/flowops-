alter table order_line add dispatch_lead_days int check(dispatch_lead_days>=0);
alter table supplier_confirmation add receiving_lead_days int check(receiving_lead_days>=0);
alter table inventory_allocation drop constraint inventory_allocation_kind_check, add check(kind in('PROPOSED','RESERVED','APPROVED','CANCELLED')),
  add cancelled_by int references app_user, add cancelled_at timestamptz, add cancel_reason text;
create table match_decision(workspace_id int references workspace, key text, status text not null check(status in('CONFIRMED','REJECTED')), evidence jsonb not null, decided_by int not null references app_user, at timestamptz default now(), primary key(workspace_id,key));
