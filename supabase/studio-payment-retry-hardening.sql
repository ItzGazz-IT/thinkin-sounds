create or replace function public.admin_record_invoice_payment(payment_id uuid, document_id uuid, payment_date date,
  amount integer, payment_method text, payment_reference text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.is_studio_sales_admin() is distinct from true then
    raise insufficient_privilege;
  end if;
  if not exists (select 1 from public.studio_billing_documents where id = document_id and kind = 'invoice') then
    raise exception 'Select an invoice to record a payment.';
  end if;
  if payment_date > (now() at time zone 'Africa/Johannesburg')::date then
    raise exception 'The payment date cannot be in the future.';
  end if;
  insert into public.studio_invoice_payments (id,invoice_id,received_on,amount_cents,method,reference)
  values (payment_id,document_id,payment_date,amount,payment_method,nullif(btrim(payment_reference),''))
  on conflict (id) do nothing;
  if not found and not exists (
    select 1 from public.studio_invoice_payments p
    where p.id = payment_id and p.invoice_id = document_id and p.received_on = payment_date
      and p.amount_cents = amount and p.method = payment_method
      and p.reference is not distinct from nullif(btrim(payment_reference),'')
  ) then
    raise exception 'This submission ID already belongs to a payment with different details.';
  end if;
end;
$$;
