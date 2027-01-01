import {createHmac, timingSafeEqual} from 'node:crypto';
// Use the existing request/response handler contract on Workers.
import adapter from '../netlify/lib/http-adapter.cjs';
import ask from '../api/ask.js';
import roadKilometres from '../api/bc-road-kilometres.js';
import config from '../api/config.js';
import health from '../api/health.js';
import route from '../api/route.js';
import access from '../api/seelane-access.js';
import sharedTrip from '../api/shared-trip.js';
import urbanSigns from '../api/urban-signs.cjs';
import weather from '../api/weather.js';

const handlers = Object.fromEntries(Object.entries({
  ask, 'bc-road-kilometres': roadKilometres, config, health, route,
  'seelane-access': access, 'shared-trip': sharedTrip, weather
}).map(([name, handler]) => [name, adapter.adapt(handler)]));
const urbanHandlers = new WeakMap();
const maxBodyBytes = 12000;
const recoveryPaths = new Set(['/road-test', '/road-test.html']);

function urbanHandler(binding) {
  if (!binding) return defaultUrbanHandler;
  if (!urbanHandlers.has(binding)) {
    const store = {
      get: key => binding.get(key, 'json'),
      setJSON: (key, value) => binding.put(key, JSON.stringify(value), {expirationTtl: 14 * 86400})
    };
    urbanHandlers.set(binding, adapter.adapt(urbanSigns.createHandler({store})));
  }
  return urbanHandlers.get(binding);
}
const defaultUrbanHandler = adapter.adapt(urbanSigns.createHandler());

async function requestBody(request) {
  if (!request.body) return '';
  if (Number(request.headers.get('content-length')) > maxBodyBytes) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = '', bytes = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) return body + decoder.decode();
    bytes += value.byteLength;
    if (bytes > maxBodyBytes) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, {stream: true});
  }
}

function noStoreJson(body, status) {
  return Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
}

async function call(handler, request) {
  const body = await requestBody(request);
  if (body === null) return noStoreJson({error: 'Request too large'}, 413);
  const result = await handler({
    rawUrl: request.url, httpMethod: request.method,
    headers: Object.fromEntries(request.headers), body
  });
  return new Response(request.method === 'HEAD' ? null : result.body, {
    status: result.statusCode, headers: result.headers
  });
}

const adminCookie = '__Host-rahyar-parallel-admin';
const adminSessionSeconds = 12 * 3600;

function adminProof(expires, key) {
  return createHmac('sha256', key).update(adminCookie + ':' + expires).digest('hex');
}

function hasAdminSession(request, key) {
  if (!key) return false;
  const value = request.headers.get('cookie')?.split(/;\s*/).find(part => part.startsWith(adminCookie + '='));
  const match = value?.slice(adminCookie.length + 1).match(/^(\d{10})\.([a-f0-9]{64})$/);
  if (!match || Number(match[1]) <= Math.floor(Date.now() / 1000)) return false;
  return timingSafeEqual(Buffer.from(match[2], 'hex'), Buffer.from(adminProof(match[1], key), 'hex'));
}

async function accessResponse(request, key) {
  const response = await call(handlers['seelane-access'], request);
  if (!response.ok || !key) return response;
  const status = await response.clone().json();
  if (request.method === 'GET' && status.enabled === true && hasAdminSession(request, key)) {
    return noStoreJson({...status, allowed: true}, 200);
  }
  if (request.method === 'POST' && status.verifiedAdministrator === true) {
    const expires = Math.floor(Date.now() / 1000) + adminSessionSeconds;
    response.headers.set('Set-Cookie', adminCookie + '=' + expires + '.' + adminProof(expires, key)
      + '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + adminSessionSeconds);
  }
  return response;
}

async function checkAccess(request, key) {
  const check = new Request(new URL('/api/seelane-access', request.url), {
    headers: {cookie: request.headers.get('cookie') || ''}
  });
  const result = await accessResponse(check, key);
  if (!result.ok) return null;
  const state = await result.json();
  return typeof state.enabled === 'boolean' && typeof state.allowed === 'boolean' ? state : null;
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const endpoint = path.match(/^\/(?:api|\.netlify\/functions)\/([a-z-]+)\/?$/)?.[1];
    if (endpoint === 'route' || recoveryPaths.has(path)) {
      const gate = await checkAccess(request, env.RAHYAR_PARALLEL_ADMIN_SECRET);
      if (!gate) return noStoreJson({error: 'Access verification unavailable'}, 503);
      if (gate.enabled && !gate.allowed) {
        if (endpoint) return noStoreJson({error: 'SeeLane beta activation required'}, 403);
        return new Response(null, {status: 302, headers: {Location: '/beta.html', 'Cache-Control': 'no-store'}});
      }
    }
    if (recoveryPaths.has(path)) {
      const asset = await env.ASSETS.fetch(new Request(new URL('/road-test.html', request.url), request));
      const headers = new Headers(asset.headers);
      headers.set('Cache-Control', 'private, no-store');
      return new Response(asset.body, {status: asset.status, headers});
    }
    if (path === '/regions-na.json' && ['GET', 'HEAD'].includes(request.method)) {
      const packed = await env.ASSETS.fetch(new Request(new URL('/regions-na.json.gz', request.url), {
        method: request.method
      }));
      if (packed.ok) {
        const headers = {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600'};
        return new Response(packed.body?.pipeThrough(new DecompressionStream('gzip')) ?? null, {headers});
      }
    }
    if (endpoint === 'seelane-access') return accessResponse(request, env.RAHYAR_PARALLEL_ADMIN_SECRET);
    if (endpoint === 'urban-signs') return call(urbanHandler(env.RAHYAR_URBAN_CACHE), request);
    if (endpoint && Object.hasOwn(handlers, endpoint)) return call(handlers[endpoint], request);
    if (path.startsWith('/api/') || path.startsWith('/.netlify/functions/')) {
      return noStoreJson({error: 'Endpoint not found'}, 404);
    }
    const home = ['/', '/index', '/index.html'].includes(path);
    if (home || path === '/sw.js') {
      const url = new URL(request.url);
      if (home) url.pathname = '/index.html';
      const asset = await env.ASSETS.fetch(new Request(url, request));
      const headers = new Headers(asset.headers);
      headers.set('Cache-Control', 'no-cache, max-age=0, must-revalidate');
      return new Response(asset.body, {status: asset.status, headers});
    }
    return env.ASSETS.fetch(request);
  }
};
