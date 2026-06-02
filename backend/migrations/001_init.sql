-- Customer Master Data Entry System (PRD) schema
-- Designed for Postgres 14+

create extension if not exists "uuid-ossp";

do $$
begin
  if not exists (select 1 from pg_type where typname = 'credit_action') then
    create type credit_action as enum ('IGNORE', 'WARN', 'BLOCK');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'customer_type') then
    create type customer_type as enum ('OTHER', 'PROPRIETORSHIP', 'PVT_LTD');
  end if;
end$$;

create table if not exists rate_schemes (
  id uuid primary key default uuid_generate_v4(),
  name text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists rate_scheme_prices (
  scheme_id uuid not null references rate_schemes(id) on delete cascade,
  product_code text not null,
  price numeric(18,2) not null check (price >= 0),
  primary key (scheme_id, product_code)
);

create table if not exists field_config (
  key text primary key,
  visible boolean not null default true
);

-- seed standard optional fields (FR-056)
insert into field_config (key, visible) values
  ('pan', true),
  ('credit_days', true),
  ('credit_limit', true)
on conflict (key) do nothing;

create table if not exists udf_definitions (
  id uuid primary key default uuid_generate_v4(),
  name text not null unique,
  type text not null check (type in ('text','number','date','dropdown')),
  options jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists customers (
  id uuid primary key default uuid_generate_v4(),

  code text not null unique,
  name text not null,
  country text not null,
  customer_type customer_type not null default 'OTHER',

  -- PAN can be empty for foreign customers and explicit cash customer record.
  pan text,
  is_cash_customer boolean not null default false,

  contact_person text,
  phone text,
  email text,

  billing_address jsonb,
  shipping_address jsonb,

  credit_days integer not null default 30 check (credit_days >= 0),
  credit_days_action credit_action not null default 'IGNORE',
  credit_limit numeric(18,2) not null default 0 check (credit_limit >= 0),
  credit_limit_action credit_action not null default 'IGNORE',

  rate_scheme_id uuid references rate_schemes(id),

  notification_prefs jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_pan on customers (pan);
create index if not exists idx_customers_name on customers (name);

create table if not exists customer_udf_values (
  customer_id uuid not null references customers(id) on delete cascade,
  udf_id uuid not null references udf_definitions(id) on delete cascade,
  value jsonb,
  primary key (customer_id, udf_id)
);

-- Minimal "transactions" table to enforce BR-002/FR-007 delete rule.
-- In a real ERP, this would be your billing module tables.
create table if not exists billing_transactions (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id),
  submitted_to_cbms boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists credit_audit (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id) on delete cascade,
  user_id text not null,
  user_name text not null,
  changed_at timestamptz not null default now(),

  old_credit_days integer,
  new_credit_days integer,
  old_credit_limit numeric(18,2),
  new_credit_limit numeric(18,2),
  old_credit_days_action credit_action,
  new_credit_days_action credit_action,
  old_credit_limit_action credit_action,
  new_credit_limit_action credit_action
);

-- Immutability rules (NFR: DB-level enforcement)
create or replace function prevent_customer_code_update()
returns trigger language plpgsql as $$
begin
  if new.code <> old.code then
    raise exception 'Customer code is immutable';
  end if;
  return new;
end;
$$;

create or replace function prevent_pan_update_after_cbms()
returns trigger language plpgsql as $$
declare
  has_cbms boolean;
begin
  if new.pan is distinct from old.pan then
    select exists (
      select 1 from billing_transactions t
      where t.customer_id = old.id and t.submitted_to_cbms = true
    ) into has_cbms;

    if has_cbms then
      raise exception 'PAN cannot be changed after CBMS submission';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_customers_code_immutable on customers;
create trigger trg_customers_code_immutable
before update on customers
for each row execute function prevent_customer_code_update();

drop trigger if exists trg_customers_pan_cbms_immutable on customers;
create trigger trg_customers_pan_cbms_immutable
before update on customers
for each row execute function prevent_pan_update_after_cbms();

-- updated_at auto-touch
create or replace function touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_customers_touch on customers;
create trigger trg_customers_touch before update on customers
for each row execute function touch_updated_at();

drop trigger if exists trg_rate_schemes_touch on rate_schemes;
create trigger trg_rate_schemes_touch before update on rate_schemes
for each row execute function touch_updated_at();

drop trigger if exists trg_udf_touch on udf_definitions;
create trigger trg_udf_touch before update on udf_definitions
for each row execute function touch_updated_at();

