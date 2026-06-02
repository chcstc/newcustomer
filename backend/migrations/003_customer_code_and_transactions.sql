-- Customer code sequence (CG00001, CG00002, …) + transaction tables for delete protection

create table if not exists customer_code_sequence (
  prefix text primary key,
  last_value int not null default 0 check (last_value >= 0),
  pad_length int not null default 5 check (pad_length >= 1 and pad_length <= 10)
);

insert into customer_code_sequence (prefix, last_value, pad_length)
values ('CG', 0, 5)
on conflict (prefix) do nothing;

-- Align sequence with existing CG##### codes
update customer_code_sequence s
set last_value = greatest(
  s.last_value,
  coalesce((
    select max(substring(code from char_length(s.prefix) + 1)::int)
    from customers
    where code ~ ('^' || s.prefix || '[0-9]+$')
  ), 0)
)
where s.prefix = 'CG';

-- Peek next code without consuming sequence
create or replace function peek_next_customer_code()
returns text
language plpgsql
stable
as $$
declare
  p text;
  pad int;
  n int;
begin
  select prefix, pad_length into p, pad from customer_code_sequence where prefix = 'CG';
  if p is null then
    p := 'CG';
    pad := 5;
  end if;

  select coalesce(max(substring(code from char_length(p) + 1)::int), 0) + 1
  into n
  from customers
  where code ~ ('^' || p || '[0-9]+$');

  select greatest(n, last_value + 1) into n
  from customer_code_sequence
  where prefix = p;

  return p || lpad(n::text, pad, '0');
end;
$$;

-- Allocate and reserve next code (call on customer create)
create or replace function allocate_customer_code()
returns text
language plpgsql
as $$
declare
  p text;
  pad int;
  n int;
  new_code text;
begin
  insert into customer_code_sequence (prefix, last_value, pad_length)
  values ('CG', 0, 5)
  on conflict (prefix) do nothing;

  select prefix, pad_length into p, pad
  from customer_code_sequence
  where prefix = 'CG'
  for update;

  update customer_code_sequence
  set last_value = last_value + 1
  where prefix = p
  returning last_value into n;

  new_code := p || lpad(n::text, pad, '0');

  -- Handle race: code already exists, bump until free
  while exists (select 1 from customers where code = new_code) loop
    update customer_code_sequence set last_value = last_value + 1 where prefix = p returning last_value into n;
    new_code := p || lpad(n::text, pad, '0');
  end loop;

  return new_code;
end;
$$;

-- Sales & financial transaction stubs (ERP modules would populate these)
create table if not exists sales_transactions (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id),
  reference_no text,
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_transactions_customer on sales_transactions (customer_id);

create table if not exists financial_transactions (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id),
  reference_no text,
  created_at timestamptz not null default now()
);

create index if not exists idx_financial_transactions_customer on financial_transactions (customer_id);

-- Returns rows: source (billing|sales|financial), ref_count
create or replace function customer_transaction_usage(p_customer_id uuid)
returns table (source text, ref_count bigint)
language sql
stable
as $$
  select 'billing'::text, count(*)::bigint
  from billing_transactions where customer_id = p_customer_id
  union all
  select 'sales'::text, count(*)::bigint
  from sales_transactions where customer_id = p_customer_id
  union all
  select 'financial'::text, count(*)::bigint
  from financial_transactions where customer_id = p_customer_id;
$$;

-- Stricter code validation on create
create or replace function validate_customer_payload(p jsonb, is_create boolean default true)
returns jsonb
language plpgsql
as $$
declare
  errors jsonb := '{}'::jsonb;
  country text;
  pan text;
  is_cash boolean;
  is_nepal boolean;
  v text;
  sms_on boolean;
  wa_on boolean;
  email_on boolean;
begin
  country := lower(trim(coalesce(p->>'country', '')));
  pan := trim(coalesce(p->>'pan', ''));
  is_cash := coalesce((p->>'isCashCustomer')::boolean, false);
  is_nepal := country = 'nepal';

  if is_create then
    v := upper(trim(coalesce(p->>'code', '')));
    if v = '' then
      errors := errors || jsonb_build_object('code', 'Customer Code is required (or use auto-generate)');
    elsif v !~ '^CG[0-9]{5}$' then
      errors := errors || jsonb_build_object('code', 'Customer Code must be CG followed by 5 digits (e.g. CG00001)');
    end if;
  end if;

  v := trim(coalesce(p->>'name', ''));
  if v = '' then
    errors := errors || jsonb_build_object('name', 'Customer Name is required');
  end if;

  v := trim(coalesce(p->>'country', ''));
  if v = '' then
    errors := errors || jsonb_build_object('country', 'Country is required');
  end if;

  if not is_cash and is_nepal then
    if pan = '' or pan !~ '^[0-9]{9}$' then
      errors := errors || jsonb_build_object('pan', 'PAN must be exactly 9 digits (numeric only)');
    end if;
  end if;

  v := trim(coalesce(p->>'contactPerson', ''));
  if v = '' then
    errors := errors || jsonb_build_object('contactPerson', 'Contact Person is required');
  end if;

  v := trim(coalesce(p->>'phone', ''));
  if v = '' then
    errors := errors || jsonb_build_object('phone', 'Phone is required');
  end if;

  v := trim(coalesce(p->>'email', ''));
  if v = '' then
    errors := errors || jsonb_build_object('email', 'Email is required');
  elsif v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    errors := errors || jsonb_build_object('email', 'Email must be a valid address');
  end if;

  v := trim(coalesce(p->'billingAddress'->>'address1', ''));
  if v = '' then
    errors := errors || jsonb_build_object('billingAddress1', 'Billing address is required');
  end if;

  v := trim(coalesce(p->'billingAddress'->>'city', ''));
  if v = '' then
    errors := errors || jsonb_build_object('billingCity', 'Billing city is required');
  end if;

  sms_on := coalesce((p->'notifications'->>'smsEnabled')::boolean, false);
  wa_on := coalesce((p->'notifications'->>'whatsappEnabled')::boolean, false);
  email_on := coalesce((p->'notifications'->>'emailEnabled')::boolean, false);

  if sms_on or wa_on then
    v := trim(coalesce(p->'notifications'->>'phone', ''));
    if v = '' then
      errors := errors || jsonb_build_object('notifPhone', 'Notification phone is required when SMS or WhatsApp is enabled');
    end if;
  end if;

  if email_on then
    v := trim(coalesce(p->'notifications'->>'email', ''));
    if v = '' then
      errors := errors || jsonb_build_object('notifEmailTo', 'Notification email is required when Email is enabled');
    end if;
  end if;

  if coalesce((p->>'creditDays')::int, -1) < 0 then
    errors := errors || jsonb_build_object('creditDays', 'Credit Days cannot be negative');
  end if;

  if coalesce((p->>'creditLimit')::numeric, -1) < 0 then
    errors := errors || jsonb_build_object('creditLimit', 'Credit Limit cannot be negative');
  end if;

  return errors;
end;
$$;
