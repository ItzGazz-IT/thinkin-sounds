// Run with Node.js 22+: node scripts/stitch-test-checkout.mjs https://YOUR-SITE/beats.html
// Set STITCH_TEST_CLIENT_ID and STITCH_TEST_CLIENT_SECRET in your local shell.
// The redirect must already be registered for the test client in Stitch Developers.
// Open the returned hosted checkout and use Stitch's official Express test-card guide.

import { randomUUID } from 'node:crypto';

const origin = 'https://express.stitch.money';
const { STITCH_TEST_CLIENT_ID: clientId, STITCH_TEST_CLIENT_SECRET: clientSecret } = process.env;

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(origin + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Stitch ${path} returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.success !== true) throw new Error(`Stitch did not confirm success for ${path}.`);
  return result.data;
}

async function main() {
  if (!clientId?.startsWith('test-') || !clientSecret) {
    throw new Error('Set the Stitch Express test client ID (test- prefix) and secret locally.');
  }

  const redirect = new URL(process.argv[2] ?? '');
  if (redirect.protocol !== 'https:' || redirect.username || redirect.password || redirect.search || redirect.hash) {
    throw new Error('Supply the exact registered HTTPS test return URL without credentials, query or fragment.');
  }

  const { accessToken } = await post('/api/v1/token', {
    clientId,
    clientSecret,
    scope: 'client_paymentrequest',
  });
  if (typeof accessToken !== 'string' || !accessToken) throw new Error('Stitch did not return an access token.');

  const merchantReference = `thinkin-sounds-test-${randomUUID()}`;
  const { payment } = await post('/api/v1/payment-links', {
    amount: 5000,
    payerName: 'Thinkin Sounds Test',
    merchantReference,
  }, accessToken);

  if (!payment?.id || payment.amount !== 5000 || payment.status !== 'PENDING') {
    throw new Error('Stitch returned an unexpected payment link result.');
  }
  const checkout = new URL(payment.link);
  if (checkout.origin !== origin || checkout.username || checkout.password) {
    throw new Error('Stitch returned an unexpected checkout URL.');
  }

  checkout.searchParams.set('redirect_url', redirect.href);
  console.log('R50.00 sandbox checkout:', checkout.href);
  console.log('Payment link ID:', payment.id);
  console.log('Merchant reference:', merchantReference);
}

main().catch((error) => {
  console.error(error.code === 'ERR_INVALID_URL' ? 'Supply a valid HTTPS URL.' : error.message);
  process.exitCode = 1;
});
