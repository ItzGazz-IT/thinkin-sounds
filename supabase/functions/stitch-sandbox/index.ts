const stitchOrigin = 'https://express.stitch.money';
const beats = new Map(Object.entries({
  "blacktop": "Blacktop",
  "cold-intentions": "Cold Intentions",
  "dead-of-night": "Dead of Night",
  "keep-your-head-low": "Keep Your Head Low (Drill)",
  "night-shift": "Night Shift",
  "no-witness": "No Witness",
  "silent-cuts": "Silent Cuts",
  "soul-dust": "Soul Dust",
  "trust-nobody": "Trust Nobody",
  "niche": "Niche",
  "sippin-on-the-beach": "Sippin on the Beach",
  "for-you": "For You",
  "tippy": "Tippy",
  "stay-with-me": "Stay With Me",
  "racecar": "RaceCar",
  "back-it-up": "Back It Up",
  "dues": "Dues",
  "hills": "Hills",
  "mainz": "MaInZ",
  "night-time": "Night Time",
  "on-a-cloud": "ON a ClOUD",
  "scarlet-reign": "SCARLET REIGN",
  "tight": "Tight",
  "tough-times": "Tough Times",
  "udeee": "UDEEE"
}));
const leases = new Map([['mp3', 24900], ['wav', 34900], ['trackout', 99900]]);
const clientId = Deno.env.get('STITCH_TEST_CLIENT_ID');
const clientSecret = Deno.env.get('STITCH_TEST_CLIENT_SECRET');
const accessCode = Deno.env.get('STITCH_REVIEW_CODE');
const returnUrl = Deno.env.get('STITCH_TEST_RETURN_URL');

async function stitchPost(path: string, body: object, token?: string) {
  const headers = new Headers({'Content-Type': 'application/json'});
  if (token) headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch(stitchOrigin + path, {
    method: 'POST', headers, body: JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  if (!response.ok || result.success !== true) {
    console.error('Stitch request failed', path, response.status);
    throw new Error('Stitch request failed');
  }
  return result.data;
}

Deno.serve(async (request) => {
  const origin = request.headers.get('Origin');
  let callback: URL;
  try {
    callback = new URL(returnUrl ?? '');
    if (callback.protocol !== 'https:' || callback.username || callback.password || callback.search || callback.hash) throw new Error();
  } catch {
    return new Response('Sandbox callback is not configured', {status: 503});
  }

  if (origin !== callback.origin) return new Response(null, {status: 403});
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
  const json = (value: object, status = 200) => Response.json(value, {status, headers});
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
  if (request.method !== 'POST') return json({error: 'Method not allowed.'}, 405);
  if (!clientId?.startsWith('test-') || !clientSecret || !accessCode || accessCode.length < 16) {
    return json({error: 'Sandbox checkout is not configured.'}, 503);
  }

  let order;
  try {
    order = await request.json();
  } catch {
    return json({error: 'Invalid checkout request.'}, 400);
  }
  if (order?.code !== accessCode) return json({error: 'Incorrect sandbox access code.'}, 403);
  const beat = beats.get(order.beat);
  const amount = leases.get(order.lease);
  if (!beat || !amount) return json({error: 'Select an available beat and licence.'}, 400);

  try {
    const {accessToken} = await stitchPost('/api/v1/token', {
      clientId, clientSecret, scope: 'client_paymentrequest',
    });
    if (typeof accessToken !== 'string' || !accessToken) throw new Error('Missing Stitch token');
    const merchantReference = 'ts-test-' + crypto.randomUUID();
    const {payment} = await stitchPost('/api/v1/payment-links', {
      amount, payerName: 'Thinkin Sounds Test', merchantReference,
    }, accessToken);
    if (payment?.status !== 'PENDING' || payment.amount !== amount) throw new Error('Unexpected payment link');
    const url = new URL(payment.link);
    if (url.origin !== stitchOrigin || url.username || url.password) throw new Error('Unexpected payment URL');
    callback.searchParams.set('checkout', 'sandbox');
    url.searchParams.set('redirect_url', callback.href);
    return json({url: url.href, reference: merchantReference});
  } catch {
    return json({error: 'Could not start the sandbox checkout. Try again shortly.'}, 502);
  }
});
