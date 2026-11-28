-- Phase 2 (task 2B-1). Run ONCE in Supabase > SQL Editor > New query > Run.
create table if not exists shops (
  id          bigint generated always as identity primary key,
  name        text not null,
  created_at  timestamptz not null default now()
);
 
create table if not exists users (
  id               bigint generated always as identity primary key,
  shop_id          bigint not null references shops (id) on delete cascade,
  name             text not null,
  phone            text not null unique,
  pin_hash         text not null,
  recovery_hash    text,
  failed_attempts  int not null default 0,
  locked_until     timestamptz,
  last_login_at    timestamptz,
  created_at       timestamptz not null default now()
);
 
-- the shop that owns all data that exists today
insert into shops (name)
select 'Demo Kirana Store'
where not exists (select 1 from shops);
 
alter table suppliers add column if not exists shop_id bigint references shops (id) on delete cascade;
alter table products  add column if not exists shop_id bigint references shops (id) on delete cascade;
alter table records   add column if not exists shop_id bigint references shops (id) on delete cascade;
 
update suppliers set shop_id = (select min(id) from shops) where shop_id is null;
update products  set shop_id = (select min(id) from shops) where shop_id is null;
update records   set shop_id = (select min(id) from shops) where shop_id is null;
 
alter table suppliers alter column shop_id set not null;
alter table products  alter column shop_id set not null;
alter table records   alter column shop_id set not null;
 
-- the same supplier name may exist in two different shops
alter table suppliers drop constraint if exists suppliers_name_key;
alter table products  drop constraint if exists products_name_key;
create unique index if not exists suppliers_shop_name_uq on suppliers (shop_id, name);
create unique index if not exists products_shop_name_uq  on products  (shop_id, name);
create index if not exists records_shop_idx on records (shop_id, created_at desc);
 
-- the view has to be created again so that it includes shop_id
drop view if exists pending_records;
create view pending_records with (security_invoker = true) as
  select * from records
  where confirmed = true and status in ('OPEN', 'DISPUTED', 'PARTLY_FULFILLED');
 
create table if not exists purchases (
  id              bigint generated always as identity primary key,
  shop_id         bigint not null references shops (id) on delete cascade,
  supplier_id     bigint references suppliers (id),
  supplier_name   text,
  purchase_date   date not null default current_date,
  invoice_no      text,
  items           jsonb not null default '[]',
  total_amount    numeric,
  paid_amount     numeric not null default 0,
  payment_status  text not null default 'UNPAID'
                  check (payment_status in ('PAID', 'PARTLY_PAID', 'UNPAID')),
  source          text not null default 'MANUAL'
                  check (source in ('MANUAL', 'VOICE', 'EXCEL')),
  transcript      text,
  notes           text,
  created_by      bigint references users (id),
  created_at      timestamptz not null default now()
);
create index if not exists purchases_shop_idx on purchases (shop_id, purchase_date desc);
 
create table if not exists activity_log (
  id           bigint generated always as identity primary key,
  shop_id      bigint not null references shops (id) on delete cascade,
  user_id      bigint references users (id),
  action       text not null,
  entity_type  text,
  entity_id    bigint,
  detail       jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists activity_shop_idx on activity_log (shop_id, created_at desc);
 
alter table shops        enable row level security;
alter table users        enable row level security;
alter table purchases    enable row level security;
alter table activity_log enable row level security;
