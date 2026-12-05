import { projectUrl, publishableKey } from './account-config.js';

export async function beatAccountClient() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');
  return createClient(projectUrl, publishableKey);
}

export async function beatAction(session, payload) {
  const response = await fetch(projectUrl + '/functions/v1/beat-downloads', {
    method: 'POST',
    headers: { apikey: publishableKey, authorization: 'Bearer ' + session.access_token, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not complete your request.');
  return result;
}

export function mountBeatDownloads(client) {
  const panel = document.querySelector('#beat-downloads');
  if (!panel) return;
  const status = panel.querySelector('[role=status]');
  const list = panel.querySelector('ul');
  let version = 0;
  try {
    const render = async (session) => {
      const current = ++version;
      list.replaceChildren();
      panel.hidden = !session;
      if (!session) return;
      status.textContent = 'Loading your beat orders…';
      const {data, error} = await client.from('beat_download_orders')
        .select('reference, beat_title, lease, amount, test_mode, paid_at').order('created_at', { ascending: false }).limit(100);
      if (version !== current) return;
      status.textContent = error ? 'Could not load your downloads.' : data.length ? '' : 'Your purchased beats will appear here.';
      for (const order of data ?? []) {
        const row = document.createElement('li');
        const details = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = order.beat_title.replace(/^./, letter => letter.toUpperCase());
        const licence = document.createElement('span');
        const price = new Intl.NumberFormat('en-ZA', {style: 'currency', currency: 'ZAR'}).format(order.amount / 100);
        licence.textContent = order.lease.toUpperCase() + ' lease · ' + price + (order.test_mode ? ' · Test order' : '');
        details.append(title, licence);
        row.append(details);
        if (order.paid_at) {
          const download = document.createElement('button');
          download.className = 'button button-small';
          download.type = 'button';
          download.textContent = 'Download';
          download.addEventListener('click', async () => {
            download.disabled = true;
            try {
              const {data: {session: active}} = await client.auth.getSession();
              if (!active) throw new Error('Please sign in again.');
              const {url} = await beatAction(active, {action: 'download', reference: order.reference});
              const target = new URL(url);
              if (target.origin !== new URL(projectUrl).origin) throw new Error('Invalid download address.');
              location.assign(target.href);
            } catch (error) {
              status.textContent = error.message;
            } finally {
              download.disabled = false;
            }
          });
          row.append(download);
        } else {
          const pending = document.createElement('span');
          pending.className = 'account-payment-pending';
          pending.textContent = 'Awaiting payment confirmation';
          row.append(pending);
        }
        list.append(row);
      }
    };
    client.auth.onAuthStateChange((_event, session) => setTimeout(() => { void render(session); }, 0));
    panel.querySelector('[data-refresh-downloads]').addEventListener('click', async () => {
      const {data: {session}} = await client.auth.getSession();
      await render(session);
    });
  } catch {
    panel.hidden = false;
    status.textContent = 'Downloads are temporarily unavailable.';
  }
}
