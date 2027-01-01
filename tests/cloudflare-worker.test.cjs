'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');

test('the parallel Worker keeps beta admission, the existing truck profile, and private recovery redirects', async () => {
  const {default: worker} = await import('../cloudflare/worker.mjs');
  const restore = {fetch: global.fetch, url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY};
  process.env.SUPABASE_URL = 'https://account.example';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  const proof = 'a'.repeat(64);
  let truckRequests = 0;
  global.fetch = async (url, options) => {
    if (String(url).endsWith('/rest/v1/rpc/seelane_beta_check')) {
      return Response.json({enabled: true, allowed: JSON.parse(options.body).proof === proof});
    }
    if (String(url).endsWith('/rest/v1/rpc/seelane_beta_enter')) return Response.json(false);
    if (String(url).endsWith('/rest/v1/rpc/rahyar_claim_admin')) {
      return Response.json(options.headers.Authorization === 'Bearer administrator');
    }
    if (String(url).endsWith('/route')) {
      truckRequests++;
      const body = JSON.parse(options.body);
      assert.equal(body.costing, 'truck');
      assert.equal(body.costing_options.truck.weight, 39);
      return Response.json({code: 'Ok', routes: []});
    }
    throw new Error('Unexpected upstream');
  };
  const env = {RAHYAR_PARALLEL_ADMIN_SECRET: 'private-test-secret', ASSETS: {fetch: request => new Response(new URL(request.url).pathname)}};
  const send = (path, init) => worker.fetch(new Request('https://preview.example' + path, init), env);
  try {
    assert.equal(await (await send('/')).text(), '/index.html');
    assert.equal((await send('/.netlify/functions/config')).status, 200);
    assert.equal((await send('/api/unknown')).status, 404);
    assert.equal((await send('/api/route')).status, 403);
    assert.equal((await send('/.netlify/functions/route')).status, 403);
    assert.equal((await send('/road-test.html')).headers.get('location'), '/beta.html');
    assert.equal(truckRequests, 0);
    const activate = token => send('/api/seelane-access', {
      method: 'POST', headers: {authorization: 'Bearer ' + token}, body: '{}'
    });
    assert.equal((await activate('tester')).status, 403);
    const admin = await activate('administrator');
    const adminCookie = admin.headers.get('set-cookie').split(';')[0];
    assert.match(admin.headers.get('set-cookie'), /Secure; HttpOnly; SameSite=Lax/);
    const adminState = cookie => send('/api/seelane-access', {headers: {cookie}}).then(response => response.json());
    assert.equal((await adminState(adminCookie)).allowed, true);
    assert.equal((await adminState(adminCookie + 'a')).allowed, false);
    assert.equal((await send('/road-test', {headers: {cookie: adminCookie}})).status, 200);

    const cookie = '__Host-seelane=' + proof;
    const route = await send('/api/route', {
      method: 'POST', headers: {cookie}, body: JSON.stringify({
        locations: [{lon: -97, lat: 49},{lon: -98, lat: 49}],
        costing: 'truck', costing_options: {truck: {height: 4.1, width: 2.6, length: 22, weight: 39, axle_load: 9, axle_count: 5}}
      })
    });
    assert.equal((await route.json()).code, 'Ok');
    assert.equal(truckRequests, 1);
    const recovery = await send('/road-test', {headers: {cookie}});
    assert.equal(await recovery.text(), '/road-test.html');
    assert.equal(recovery.headers.get('cache-control'), 'private, no-store');
    assert.equal((await send('/api/ask', {method:'POST', body:'x'.repeat(12001)})).status, 413);
  } finally {
    global.fetch = restore.fetch;
    for (const [name, original] of [['SUPABASE_URL', restore.url], ['SUPABASE_PUBLISHABLE_KEY', restore.key]]) {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    }
  }
});
