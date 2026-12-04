import {projectUrl, publishableKey} from './account-config.js';

const params = new URLSearchParams(location.search);
const section = document.querySelector('#sandbox-checkout');
if (params.get('checkout') === 'sandbox') {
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
  if (location.hash === '#sandbox-checkout') section.scrollIntoView();
  if (params.has('reference') || params.has('payment_id')) {
    status.textContent = 'You returned from Stitch. Check the test transaction in your Stitch dashboard to confirm its status.';
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = 'Opening Stitch test checkout…';
    try {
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
    } catch {
      status.textContent = 'Could not reach test checkout. Please try again.';
    } finally {
      button.disabled = false;
    }
  });
}
