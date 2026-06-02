-- ERP features: credit engine, billing, notifications, audit, feature toggles

create table if not exists feature_toggles (
  key text primary key,
  label text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into feature_toggles (key, label, enabled) values
  ('billing', 'Billing / Invoices', true),
  ('notifications', 'SMS / WhatsApp / Email', true),
  ('credit_control', 'Credit days & limit enforcement', true),
  ('pan_duplicate_check', 'Real-time PAN duplicate check', true),
  ('udf', 'User defined fields', true),
  ('rate_schemes', 'Rate schemes', true)
on conflict (key) do nothing;

insert into field_config (key, visible) values
  ('contact_person', true),
  ('phone', true),
  ('email', true),
  ('shipping_address', true),
  ('notifications', true),
  ('rate_scheme', true)
on conflict (key) do nothing;

create table if not exists notification_templates (
  id uuid primary key default uuid_generate_v4(),
  channel text not null check (channel in ('sms','whatsapp','email')),
  event_type text not null check (event_type in ('bill_created','payment_receipt')),
  subject text,
  body_template text not null,
  is_active boolean not null default true,
  unique (channel, event_type)
);

insert into notification_templates (channel, event_type, subject, body_template) values
  ('sms', 'bill_created', null, 'Bill {{invoice_no}}: NPR {{amount}} due {{due_date}}. Thank you.'),
  ('sms', 'payment_receipt', null, 'Payment NPR {{amount}} received for {{invoice_no}}.'),
  ('whatsapp', 'bill_created', null, 'Invoice {{invoice_no}} — NPR {{amount}}'),
  ('whatsapp', 'payment_receipt', null, 'Payment received NPR {{amount}} for {{invoice_no}}'),
  ('email', 'bill_created', 'Invoice {{invoice_no}}', 'Dear {{customer_name}},\n\nInvoice {{invoice_no}} amount NPR {{amount}}.\n'),
  ('email', 'payment_receipt', 'Payment receipt {{invoice_no}}', 'Payment of NPR {{amount}} recorded for {{invoice_no}}.')
on conflict (channel, event_type) do nothing;

create table if not exists notification_log (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid references customers(id),
  channel text not null,
  event_type text not null,
  recipient text,
  body text not null,
  status text not null default 'queued',
  created_at timestamptz not null default now()
);

create table if not exists customer_field_audit (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id) on delete cascade,
  user_id text not null,
  user_name text not null,
  field_name text not null,
  old_value text,
  new_value text,
  changed_at timestamptz not null default now()
);

create index if not exists idx_customer_field_audit_customer on customer_field_audit (customer_id, changed_at desc);

create table if not exists customer_invoices (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id),
  invoice_no text not null,
  amount numeric(18,2) not null check (amount >= 0),
  paid_amount numeric(18,2) not null default 0 check (paid_amount >= 0),
  invoice_date date not null default current_date,
  due_date date not null,
  billing_address jsonb not null,
  shipping_address jsonb,
  rate_scheme_id uuid references rate_schemes(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_invoices_customer on customer_invoices (customer_id);

-- Credit evaluation (days + limit + IGNORE/WARN/BLOCK)
create or replace function evaluate_customer_credit(p_customer_id uuid, p_new_invoice_amount numeric default 0)
returns jsonb
language plpgsql
stable
as $$
declare
  c record;
  outstanding numeric(18,2);
  oldest_overdue_days int := 0;
  days_exceeded boolean := false;
  limit_exceeded boolean := false;
  days_action text;
  limit_action text;
  blocked boolean := false;
  warn boolean := false;
  msgs jsonb := '[]'::jsonb;
begin
  select credit_days, credit_days_action::text, credit_limit, credit_limit_action::text
  into c
  from customers where id = p_customer_id;

  if not found then
    return jsonb_build_object('error', 'customer_not_found');
  end if;

  days_action := c.credit_days_action;
  limit_action := c.credit_limit_action;

  select coalesce(sum(amount - paid_amount), 0) into outstanding
  from customer_invoices
  where customer_id = p_customer_id and amount > paid_amount;

  if c.credit_days > 0 then
    select coalesce(max(current_date - due_date), 0) into oldest_overdue_days
    from customer_invoices
    where customer_id = p_customer_id
      and amount > paid_amount
      and due_date < current_date;

    days_exceeded := oldest_overdue_days > c.credit_days;
  end if;

  if c.credit_limit > 0 then
    limit_exceeded := (outstanding + coalesce(p_new_invoice_amount, 0)) > c.credit_limit;
  end if;

  if days_exceeded and days_action = 'BLOCK' then blocked := true; end if;
  if days_exceeded and days_action = 'WARN' then warn := true; end if;
  if limit_exceeded and limit_action = 'BLOCK' then blocked := true; end if;
  if limit_exceeded and limit_action = 'WARN' then warn := true; end if;

  if days_exceeded then
    msgs := msgs || jsonb_build_array(format('Credit days exceeded: oldest overdue %s days (limit %s)', oldest_overdue_days, c.credit_days));
  end if;
  if limit_exceeded then
    msgs := msgs || jsonb_build_array(format('Credit limit exceeded: outstanding NPR %s + new NPR %s > limit NPR %s', outstanding, p_new_invoice_amount, c.credit_limit));
  end if;

  return jsonb_build_object(
    'outstandingBalance', outstanding,
    'oldestOverdueDays', oldest_overdue_days,
    'creditDays', c.credit_days,
    'creditDaysAction', days_action,
    'creditLimit', c.credit_limit,
    'creditLimitAction', limit_action,
    'creditDaysExceeded', days_exceeded,
    'creditLimitExceeded', limit_exceeded,
    'blocked', blocked,
    'requiresWarning', warn and not blocked,
    'allowed', not blocked,
    'messages', msgs
  );
end;
$$;
