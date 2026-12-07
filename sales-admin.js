import { createBillingWorkspace } from './staff-billing.js?v=payments';
import { projectUrl, publishableKey } from './account-config.js';

const get = id => document.getElementById(id);
const status = get('sales-status');
const workspace = get('sales-workspace');
const signIn = get('sales-sign-in');
const form = get('manual-sales-form');
const result = get('sale-result');
const pageSize = 25;
const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const date = new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium' });
const formatAmount = cents => cents == null ? 'Unrecorded' : money.format(cents / 100);

function renderTable(target, headings, rows) {
  if (!rows.length) {
    target.textContent = 'No sales on this page.';
    return;
  }
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const heading of headings) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = heading;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value ?? '—';
  }
  target.replaceChildren(table);
}

try {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');
  const client = createClient(projectUrl, publishableKey);
  const billing = createBillingWorkspace(client, () => void loadSummary());
  let sessionVersion = 0;
  let activeUser = null;
  let transactionId = crypto.randomUUID();

  async function loadSummary() {
    const version = sessionVersion;
    const cards = get('summary-cards');
    const status = get('summary-status');
    status.textContent = 'Loading sales figures…';
    const { data, error } = await client.rpc('admin_sales_dashboard');
    if (version !== sessionVersion || !activeUser) return;
    if (error || !data) {
      status.textContent = 'Sales figures could not load. Refresh to try again.';
      return;
    }
    const metrics = [
      ['Paid online sales', formatAmount(data.online_amount), data.online_count + ' paid orders'],
      ['Offline sales with amounts', formatAmount(data.offline_amount), data.offline_count + ' recorded sales · ' + data.unrecorded_count + ' missing an amount'],
      ['Confirmed invoice payments', formatAmount(data.invoice_confirmed), data.pending_count + ' payments awaiting confirmation'],
      ['Outstanding invoice balance', formatAmount(data.invoice_balance), 'After confirmed payments']
    ];
    cards.replaceChildren(...metrics.map(([label, amount, note]) => {
      const card = document.createElement('div');
      card.className = 'staff-tile';
      for (const [tag, value] of [['dt', label], ['dd', amount]]) {
        const item = document.createElement(tag);
        item.textContent = value;
        card.append(item);
      }
      const detail = document.createElement('div');
      detail.textContent = note;
      card.append(detail);
      return card;
    }));
    status.textContent = '';
  }

  function createPager(name, headings, request, formatRow) {
    const target = get(name + '-sales');
    const previous = get(name + '-prev');
    const next = get(name + '-next');
    let offset = 0;
    async function load() {
      const version = sessionVersion;
      previous.disabled = next.disabled = true;
      target.textContent = 'Loading sales…';
      const { data, error } = await request(offset);
      if (version !== sessionVersion) return;
      previous.disabled = offset === 0;
      if (error) {
        target.textContent = 'Sales could not load. Refresh the page to try again.';
        return;
      }
      renderTable(target, headings, data.slice(0, pageSize).map(formatRow));
      next.disabled = data.length <= pageSize;
    }
    previous.addEventListener('click', () => { offset -= pageSize; void load(); });
    next.addEventListener('click', () => { offset += pageSize; void load(); });
    return { reset() { offset = 0; target.replaceChildren(); }, load };
  }

  const manual = createPager('manual', ['Date', 'Customer', 'Item', 'Licence', 'Payment', 'Received'],
    offset => client.from('studio_manual_sales').select('sale_date,artist,item,licence,payment_method,amount_cents')
      .order('sale_date', { ascending: false }).order('id', { ascending: false }).range(offset, offset + pageSize),
    row => [row.sale_date, row.artist, row.item, row.licence, row.payment_method, formatAmount(row.amount_cents)]);
  const online = createPager('online', ['Paid', 'Reference', 'Beat', 'Licence', 'Received'],
    offset => client.rpc('admin_paid_beat_sales', { page_offset: offset }),
    row => [date.format(new Date(row.paid_at)), row.reference, row.item, row.licence, formatAmount(row.amount_cents)]);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!activeUser) return;
    const version = sessionVersion;
    const fields = new FormData(form);
    const amount = fields.get('amount');
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    result.textContent = 'Saving sale…';
    try {
      const sale = {
        id: transactionId,
        sale_date: fields.get('sale_date'),
        artist: fields.get('artist').trim(),
        item: fields.get('item').trim(),
        licence: fields.get('licence').trim() || null,
        payment_method: fields.get('payment_method'),
        amount_cents: amount ? Math.round(Number(amount) * 100) : null
      };
      const { error } = await client.from('studio_manual_sales').insert(sale);
      if (version !== sessionVersion) return;
      if (error?.code === '23505') {
        const { data: stored, error: readError } = await client.from('studio_manual_sales')
          .select(Object.keys(sale).join(',')).eq('id', sale.id).maybeSingle();
        if (version !== sessionVersion) return;
        if (readError || !stored) {
          result.textContent = 'Could not verify whether the sale was saved. Check the list before trying again.';
          manual.reset();
          await manual.load();
          void loadSummary();
          return;
        }
        if (Object.keys(sale).some(key => stored[key] !== sale[key])) {
          result.textContent = 'A sale already used this submission ID. Check recorded sales before submitting again.';
          transactionId = crypto.randomUUID();
          manual.reset();
          await manual.load();
          void loadSummary();
          return;
        }
      } else if (error) {
        result.textContent = 'The sale could not be saved. Check the details and try again.';
        return;
      }
      transactionId = crypto.randomUUID();
      form.reset();
      result.textContent = 'Sale recorded.';
      manual.reset();
      await manual.load();
      void loadSummary();
    } finally {
      submit.disabled = false;
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event !== 'INITIAL_SESSION' && event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return;
    if (session && activeUser === session.user.id) return;
    const version = ++sessionVersion;
    activeUser = null;
    workspace.hidden = true;
    signIn.hidden = !!session;
    manual.reset();
    online.reset();
    billing.reset();
    get('summary-cards').replaceChildren();
    get('summary-status').textContent = '';
    form.reset();
    result.textContent = '';
    status.textContent = session ? 'Checking staff access…' : 'Sign in with your studio staff account.';
    if (!session) return;
    setTimeout(async () => {
      const { data, error } = await client.rpc('is_studio_sales_admin');
      if (version !== sessionVersion) return;
      if (data !== true || error) {
        status.textContent = error ? 'Staff access could not be verified.' : 'This account does not have staff access.';
        return;
      }
      activeUser = session.user.id;
      transactionId = crypto.randomUUID();
      status.textContent = '';
      workspace.hidden = false;
      void manual.load();
      void online.load();
      billing.show();
      void loadSummary();
    }, 0);
  });
} catch {
  status.textContent = 'The sales dashboard could not load. Try refreshing.';
}
