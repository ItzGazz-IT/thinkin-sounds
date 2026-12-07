const get = id => document.getElementById(id);
const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const renderMoney = cents => money.format(cents / 100);
const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' });

export function createInvoicePayments(client, onChange) {
  const section = get('invoice-payments');
  const form = get('invoice-payment-form');
  const status = get('invoice-payment-status');
  const list = get('invoice-payment-list');
  let invoice;
  let version = 0;
  let invoiceVersion = 0;
  let pendingId;

  function reset() {
    version++;
    invoiceVersion++;
    invoice = null;
    section.hidden = true;
    form.reset();
    list.replaceChildren();
    status.textContent = '';
  }

  async function load(message = '') {
    const attempt = ++version;
    const { data, error } = await client.from('studio_invoice_payments')
      .select('id,received_on,amount_cents,method,reference,confirmed_at')
      .eq('invoice_id', invoice.id).order('received_on', { ascending: false }).order('recorded_at', { ascending: false });
    if (attempt !== version) return;
    if (error) {
      status.textContent = 'Payments could not load. Reopen the invoice to try again.';
      return;
    }
    const paid = data.reduce((total, row) => total + (row.confirmed_at ? row.amount_cents : 0), 0);
    const balance = invoice.amount_cents - paid;
    form.hidden = balance === 0;
    status.textContent = [message, (balance ? 'Balance ' + renderMoney(balance) : 'Paid in full'), 'Confirmed ' + renderMoney(paid)].filter(Boolean).join(' · ');
    const table = document.createElement('table');
    const header = table.createTHead().insertRow();
    for (const label of ['Date', 'Received', 'Method', 'Reference', 'Status']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      header.append(th);
    }
    const body = table.createTBody();
    for (const payment of data) {
      const row = body.insertRow();
      for (const value of [payment.received_on, renderMoney(payment.amount_cents), payment.method, payment.reference ?? '—']) {
        row.insertCell().textContent = value;
      }
      const cell = row.insertCell();
      if (payment.confirmed_at) {
        cell.textContent = 'Confirmed';
      } else {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button button-small';
        button.textContent = 'Confirm payment';
        button.onclick = async () => {
          if (!window.confirm('Confirm that ' + renderMoney(payment.amount_cents) + ' has cleared?')) return;
          button.disabled = true;
          const { error: confirmError } = await client.rpc('admin_confirm_invoice_payment', { payment_id: payment.id });
          if (attempt !== version) return;
          if (confirmError) {
            status.textContent = confirmError.message;
            button.disabled = false;
            return;
          }
          onChange();
          await load('Payment confirmed');
        };
        cell.append(button);
      }
    }
    list.replaceChildren();
    if (data.length) list.append(table);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!invoice) return;
    const attempt = invoiceVersion;
    const fields = new FormData(form);
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    try {
      const { error } = await client.rpc('admin_record_invoice_payment', {
        payment_id: pendingId,
        document_id: invoice.id,
        payment_date: fields.get('received_on'),
        amount: Math.round(Number(fields.get('amount')) * 100),
        payment_method: fields.get('method'),
        payment_reference: fields.get('reference')
      });
      if (attempt !== invoiceVersion) return;
      if (error) {
        status.textContent = error.message;
        return;
      }
      pendingId = crypto.randomUUID();
      form.reset();
      get('invoice-payment-date').value = localDate.format(new Date());
      onChange();
      await load('Pending payment recorded');
    } finally {
      button.disabled = false;
    }
  });

  return {
    reset,
    show(doc) {
      reset();
      if (doc.kind !== 'invoice') return;
      invoice = doc;
      pendingId = crypto.randomUUID();
      get('invoice-payment-date').value = localDate.format(new Date());
      section.hidden = false;
      status.textContent = 'Loading payments…';
      void load();
    }
  };
}
