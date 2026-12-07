import { createInvoicePayments } from './staff-payments.js';

const pageSize = 25;
const get = id => document.getElementById(id);
const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const documentLabel = doc => doc.kind === 'invoice' ? 'Invoice' : 'Quote';
const reference = doc => (doc.kind === 'invoice' ? 'INV-' : 'QTE-') + String(doc.document_number).padStart(5, '0');

export function createBillingWorkspace(client, onPaymentChange) {
  const form = get('billing-form');
  const status = get('billing-result');
  const list = get('billing-list');
  const dialog = get('billing-preview');
  const previous = get('billing-prev');
  const next = get('billing-next');
  let version = 0;
  let offset = 0;
  let id = crypto.randomUUID();
  let enabled = false;
  const payments = createInvoicePayments(client, onPaymentChange);
  dialog.addEventListener('close', payments.reset);

  function openDocument(doc) {
    const paper = get('billing-paper');
    paper.replaceChildren();
    const append = (tag, value, className) => {
      const item = document.createElement(tag);
      item.textContent = value;
      if (className) item.className = className;
      paper.append(item);
    };
    const logo = document.createElement('img');
    logo.src = 'assets/logos/logo-color-transparent.webp';
    logo.alt = 'Thinkin’ Sounds';
    paper.append(logo);
    const label = documentLabel(doc);
    const number = reference(doc);
    const total = money.format(doc.amount_cents / 100);
    append('h2', label + ' ' + number);
    append('p', 'THINKIN’ SOUNDS (PTY) LTD · 2026/021257/07');
    append('p', 'bookings@thinkinsounds.co.za · +27 82 653 5019');
    append('p', 'Issued ' + doc.issued_on + (doc.due_on ? (doc.kind === 'invoice' ? ' · Due ' : ' · Valid until ') + doc.due_on : ''));
    append('h3', doc.customer_name);
    append('p', doc.customer_email);
    append('p', doc.description);
    append('strong', 'Total ' + total);
    if (doc.notes) append('p', doc.notes, 'billing-notes');
    const message = [
      'Hi ' + doc.customer_name + ',', '',
      'Here is your ' + label.toLowerCase() + ' from Thinkin’ Sounds.',
      number + ' · ' + doc.description + ' · ' + total,
      doc.due_on && (doc.kind === 'invoice' ? 'Due ' : 'Valid until ') + doc.due_on,
      doc.notes, '', 'Thinkin’ Sounds', 'bookings@thinkinsounds.co.za'
    ].filter(value => value !== null).join('\n');
    get('billing-email-link').href = 'mailto:' + encodeURIComponent(doc.customer_email) +
      '?subject=' + encodeURIComponent(label + ' ' + number + ' | Thinkin’ Sounds') + '&body=' + encodeURIComponent(message);
    dialog.showModal();
    payments.show(doc);
  }

  async function load() {
    const attempt = version;
    previous.disabled = next.disabled = true;
    list.textContent = 'Loading documents…';
    const { data, error } = await client.from('studio_billing_documents')
      .select('id,document_number,kind,customer_name,customer_email,description,due_on,amount_cents,notes,issued_on')
      .order('document_number', { ascending: false }).range(offset, offset + pageSize);
    if (attempt !== version || !enabled) return;
    previous.disabled = offset === 0;
    if (error || !data) {
      list.textContent = 'Documents could not load. Refresh to retry.';
      return;
    }
    next.disabled = data.length <= pageSize;
    list.textContent = data.length ? '' : 'No invoices or quotes on this page.';
    if (!data.length) return;
    const table = document.createElement('table');
    const heading = table.createTHead().insertRow();
    for (const label of ['Reference', 'Client', 'Issued', 'Total', 'Document']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      heading.append(th);
    }
    const body = table.createTBody();
    for (const doc of data.slice(0, pageSize)) {
      const row = body.insertRow();
      for (const value of [reference(doc), doc.customer_name, doc.issued_on, money.format(doc.amount_cents / 100)]) {
        row.insertCell().textContent = value;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button-small';
      button.textContent = 'View ' + documentLabel(doc).toLowerCase();
      button.onclick = () => openDocument(doc);
      row.insertCell().append(button);
    }
    list.append(table);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!enabled) return;
    const attempt = version;
    const fields = new FormData(form);
    const submit = form.querySelector('button[type=submit]');
    const doc = {
      id,
      kind: fields.get('kind'),
      customer_name: fields.get('customer_name').trim(),
      customer_email: fields.get('customer_email').trim(),
      description: fields.get('description').trim(),
      due_on: fields.get('due_on') || null,
      amount_cents: Math.round(Number(fields.get('amount')) * 100),
      notes: fields.get('notes').trim() || null
    };
    submit.disabled = true;
    status.textContent = 'Saving document…';
    try {
      const { error } = await client.from('studio_billing_documents').insert(doc);
      if (attempt !== version) return;
      if (error?.code === '23505') {
        const { data: stored, error: readError } = await client.from('studio_billing_documents')
          .select(Object.keys(doc).join(',')).eq('id', doc.id).maybeSingle();
        if (attempt !== version) return;
        if (readError || !stored) {
          status.textContent = 'Could not verify whether the document was saved. Check the list before trying again.';
          await load();
          return;
        }
        if (Object.keys(doc).some(key => stored[key] !== doc[key])) {
          status.textContent = 'A document already used this submission ID. Check saved documents before submitting again.';
          id = crypto.randomUUID();
          await load();
          return;
        }
      } else if (error) {
        status.textContent = 'Could not save the document. Check the fields and try again.';
        return;
      }
      id = crypto.randomUUID();
      offset = 0;
      form.reset();
      status.textContent = 'Document saved.';
      onPaymentChange();
      await load();
    } catch {
      if (attempt === version) status.textContent = 'Could not save the document. Try again.';
    } finally {
      submit.disabled = false;
    }
  });

  previous.onclick = () => { offset -= pageSize; void load(); };
  next.onclick = () => { offset += pageSize; void load(); };
  get('billing-close').onclick = () => dialog.close();
  get('billing-print').onclick = () => window.print();

  return {
    show() { enabled = true; void load(); },
    reset() {
      version++;
      enabled = false;
      offset = 0;
      id = crypto.randomUUID();
      if (dialog.open) dialog.close();
      payments.reset();
      get('billing-paper').replaceChildren();
      get('billing-email-link').removeAttribute('href');
      form.reset();
      status.textContent = '';
      list.replaceChildren();
    }
  };
}
