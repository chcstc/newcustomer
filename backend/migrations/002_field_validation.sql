-- Field rules + SQL-driven customer validation (visible in DB / API)

create table if not exists customer_field_rules (
  field_key text primary key,
  label text not null,
  required boolean not null default false,
  section text not null default 'general',
  sort_order int not null default 0,
  help_text text
);

insert into customer_field_rules (field_key, label, required, section, sort_order, help_text) values
  ('code', 'Customer Code', true, 'basic', 10, 'Unique identifier; immutable after create'),
  ('name', 'Customer Name', true, 'basic', 20, null),
  ('country', 'Country', true, 'basic', 30, null),
  ('pan', 'PAN', false, 'tax', 40, 'Required for Nepal unless cash customer'),
  ('contactPerson', 'Contact Person', true, 'contact', 50, null),
  ('phone', 'Phone', true, 'contact', 60, null),
  ('email', 'Email', true, 'contact', 70, null),
  ('billingAddress1', 'Billing Address', true, 'address', 80, null),
  ('billingCity', 'Billing City', true, 'address', 90, null),
  ('shippingAddress1', 'Shipping Address', false, 'address', 100, null),
  ('shippingCity', 'Shipping City', false, 'address', 110, null),
  ('notifPhone', 'Notification Phone', false, 'notifications', 120, 'Required when SMS or WhatsApp is on'),
  ('notifEmailTo', 'Notification Email', false, 'notifications', 130, 'Required when Email notifications are on')
on conflict (field_key) do nothing;

-- Returns jsonb object: field_key -> error message (empty object = valid)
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
    v := trim(coalesce(p->>'code', ''));
    if v = '' then
      errors := errors || jsonb_build_object('code', 'Customer Code is required');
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

comment on function validate_customer_payload(jsonb, boolean) is
  'SQL validation for customer create/update. Called before INSERT/UPDATE.';
