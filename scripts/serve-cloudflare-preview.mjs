import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {realpath, stat} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import worker from '../cloudflare/worker.mjs';

const root = await realpath(process.argv[2] || 'dist');
const port = Number(process.env.PORT || 3000);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.pdf': 'application/pdf'
};
const ASSETS = {
  async fetch(request) {
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, {status: 405, headers: {Allow: 'GET, HEAD'}});
    }
    try {
      const path = decodeURIComponent(new URL(request.url).pathname);
      const file = await realpath(resolve(root, '.' + path));
      if (!file.startsWith(root + sep)) return new Response(null, {status: 403});
      const info = await stat(file);
      if (!info.isFile()) return new Response(null, {status: 404});
      const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file));
      return new Response(body, {headers: {
        'Content-Type': types[extname(file)] || 'application/octet-stream',
        'Content-Length': String(info.size),
        'Cache-Control': 'no-store'
      }});
    } catch (error) {
      return new Response(null, {status: error instanceof URIError ? 400 : 404});
    }
  }
};

createServer(async (incoming, outgoing) => {
  try {
    const origin = 'http://localhost:' + port;
    const options = {method: incoming.method, headers: incoming.headers};
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      options.body = Readable.toWeb(incoming);
      options.duplex = 'half';
    }
    const url = new URL(origin);
    const queryStart = incoming.url.indexOf('?');
    url.pathname = queryStart === -1 ? incoming.url : incoming.url.slice(0, queryStart);
    if (queryStart !== -1) url.search = incoming.url.slice(queryStart);
    const response = await worker.fetch(new Request(url, options), {ASSETS, RAHYAR_PARALLEL_ADMIN_SECRET: process.env.RAHYAR_PARALLEL_ADMIN_SECRET});
    for (const [name, value] of response.headers) {
      if (name !== 'set-cookie') outgoing.setHeader(name, value);
    }
    if (response.headers.has('set-cookie')) outgoing.setHeader('Set-Cookie', response.headers.getSetCookie());
    outgoing.writeHead(response.status);
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch {
    if (outgoing.headersSent) outgoing.destroy();
    else outgoing.writeHead(500).end();
  }
}).listen(port, '0.0.0.0', () => console.log('Rahyar parallel preview listening on port ' + port));
