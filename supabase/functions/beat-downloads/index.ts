import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { Webhook } from 'npm:svix@1';

const origin = 'https://thinkinsounds.co.za';
const stitch = 'https://express.stitch.money';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (request) => {
  if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/webhook')) {
    const signingSecret = Deno.env.get('STITCH_BEAT_WEBHOOK_SECRET');
    if (!signingSecret) return new Response(null, { status: 503 });
    let payment: { id: string; linkId: string; amount: number; type: string; status: string };
    try {
      payment = new Webhook(signingSecret).verify(await request.text(), Object.fromEntries(request.headers)) as typeof payment;
    } catch {
      return new Response(null, { status: 400 });
    }
    if (payment?.type !== 'LINK' || payment.status !== 'PAID') return new Response(null, { status: 204 });
    if (typeof payment.id !== 'string' || typeof payment.linkId !== 'string' || !Number.isInteger(payment.amount)) {
      return new Response(null, { status: 400 });
    }
    const { error } = await db.from('beat_download_orders')
      .update({ paid_at: new Date().toISOString(), stitch_payment_id: payment.id })
      .eq('stitch_link_id', payment.linkId).eq('amount', payment.amount).eq('test_mode', true).is('paid_at', null);
    return new Response(null, { status: error ? 503 : 204 });
  }

  if (request.headers.get('origin') !== origin) return new Response(null, { status: 403 });
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const send = (body: object, status = 200) => Response.json(body, { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return send({ error: 'Method not allowed.' }, 405);

  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return send({ error: 'Please sign in.' }, 401);
  const { data: {user}, error: authError } = await db.auth.getUser(token);
  if (authError || !user) return send({ error: 'Please sign in again.' }, 401);

  let input;
  try { input = await request.json(); } catch { return send({ error: 'Invalid request.' }, 400); }

  if (input?.action === 'download' && typeof input.reference === 'string') {
    const { data: order, error } = await db.from('beat_download_orders')
      .select('test_mode, storage_path').eq('reference', input.reference)
      .eq('buyer_id', user.id).not('paid_at', 'is', null).maybeSingle();
    if (error) return send({ error: 'Could not check that order.' }, 503);
    if (!order) return send({ error: 'No paid order is available for this download.' }, 404);
    const bucket = order.test_mode ? 'beat-test-downloads' : 'beat-downloads';
    const { data, error: storageError } = await db.storage.from(bucket)
      .createSignedUrl(order.storage_path, 60, { download: true });
    if (storageError || !data) return send({ error: 'The download is temporarily unavailable.' }, 503);
    return send({ url: data.signedUrl });
  }

  if (input?.action !== 'checkout') return send({ error: 'Unknown action.' }, 400);
  const reviewCode = Deno.env.get('STITCH_REVIEW_CODE');
  if (!reviewCode || reviewCode.length < 16 || input.code !== reviewCode) return send({ error: 'Incorrect test access code.' }, 403);

  const prices = new Map([['mp3', 24900], ['wav', 34900], ['trackout', 99900]]);
  const amount = prices.get(input.lease);
  if (!amount || typeof input.beat !== 'string' || !/^[a-z0-9-]{1,80}$/.test(input.beat)) {
    return send({ error: 'Select a beat and licence.' }, 400);
  }
  const { data: product, error: productError } = await db.from('beat_download_products')
    .select('storage_path').eq('beat_slug', input.beat).eq('lease', input.lease).eq('test_mode', true).maybeSingle();
  if (productError) return send({ error: 'Could not check this beat.' }, 503);
  if (!product) return send({ error: 'No test file is assigned to this beat and licence.' }, 404);

  const clientId = Deno.env.get('STITCH_TEST_CLIENT_ID');
  const clientSecret = Deno.env.get('STITCH_TEST_CLIENT_SECRET');
  if (!clientId?.startsWith('test-') || !clientSecret || !Deno.env.get('STITCH_BEAT_WEBHOOK_SECRET')) {
    return send({ error: 'Paid download testing is not configured.' }, 503);
  }

  async function post(path: string, payload: object, bearer?: string) {
    const response = await fetch(stitch + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok || result.success !== true) throw new Error('Stitch request failed');
    return result.data;
  }

  try {
    const {accessToken} = await post('/api/v1/token', {clientId, clientSecret, scope: 'client_paymentrequest'});
    if (typeof accessToken !== 'string' || !accessToken) throw new Error('Missing Stitch token');
    const reference = 'ts-file-' + crypto.randomUUID();
    const {payment} = await post('/api/v1/payment-links', {
      amount, payerName: 'Thinkin Sounds Test', merchantReference: reference,
    }, accessToken);
    const checkout = new URL(payment.link);
    if (checkout.origin !== stitch || typeof payment.id !== 'string' || payment.amount !== amount || payment.status !== 'PENDING') {
      throw new Error('Invalid Stitch checkout');
    }
    const {error} = await db.from('beat_download_orders').insert({
      reference, buyer_id: user.id, beat_slug: input.beat, beat_title: input.beat.replaceAll('-', ' '),
      lease: input.lease, amount, test_mode: true, storage_path: product.storage_path, stitch_link_id: payment.id,
    });
    if (error) throw new Error('Could not record checkout');
    checkout.searchParams.set('redirect_url', origin + '/account.html?downloads=1');
    return send({url: checkout.href});
  } catch {
    return send({error: 'Could not create the checkout. Try again.'}, 502);
  }
});
