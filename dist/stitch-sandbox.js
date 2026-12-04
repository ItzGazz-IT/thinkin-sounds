import { beatAccountClient, beatAction } from './beat-downloads.js';
import {projectUrl, publishableKey} from './account-config.js';

const params = new URLSearchParams(location.search);
const section = document.querySelector('#sandbox-checkout');
const accountCheckout = params.get('checkout') === 'downloads';
if (params.get('checkout') === 'sandbox' || accountCheckout) {
  const form = section.querySelector('form');
  const status = document.querySelector('#sandbox-checkout-status');
  const beatSelect = form.elements.namedItem('beat');
  const button = form.querySelector('button');
  for (const card of document.querySelectorAll('.beat-card')) {
    const title = card.querySelector('.beat-title').textContent;
    const slug = card.querySelector('audio').getAttribute('src').split('/').pop().replace(/\.mp3$/, '');
    beatSelect.add(new Option(title, slug));
  }
  section.hidden = false;
  if (accountCheckout) section.querySelector('h2').textContent = 'Test checkout with account downloads';
  if (location.hash === '#sandbox-checkout') section.scrollIntoView();
  if (params.has('reference') || params.has('payment_id')) {
    status.textContent = 'You returned from Stitch. Check the test transaction in your Stitch dashboard to confirm its status.';
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = 'Opening Stitch test checkout…';
    try {
      if (accountCheckout) {
        const client = await beatAccountClient();
        const {data: {session}} = await client.auth.getSession();
        if (!session) {
          status.replaceChildren('Sign in, then return to this checkout. ');
          const link = document.createElement('a');
          link.href = 'account.html';
          link.textContent = 'Sign in to your account';
          status.append(link);
          return;
        }
        const {url} = await beatAction(session, {...Object.fromEntries(new FormData(form)), action: 'checkout'});
        const target = new URL(url);
        if (target.origin !== 'https://express.stitch.money' || target.username || target.password) throw new Error();
        location.assign(target.href);
        return;
      }
      const response = await fetch(projectUrl + '/functions/v1/stitch-sandbox', {
        method: 'POST',
        headers: {apikey: publishableKey, 'Content-Type': 'application/json'},
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const result = await response.json();
      if (!response.ok) {
        status.textContent = result.error || 'Test checkout is temporarily unavailable.';
        return;
      }
      const url = new URL(result.url);
      if (url.origin !== 'https://express.stitch.money' || url.username || url.password) throw new Error();
      location.assign(url.href);
    } catch (error) {
      status.textContent = error.message || 'Could not reach test checkout. Please try again.';
    } finally {
      button.disabled = false;
    }
  });
}
