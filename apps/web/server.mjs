/**
 * Custom server for the web app.
 *
 * Next serves all HTTP (pages + the /api/v1 rewrites from next.config.mjs).
 * This file adds one thing `next start` cannot do: proxying the websocket
 * UPGRADE handshake, so the browser connects same-origin to /socket.io and
 * we tunnel it to the API service. Works on localhost, through the sandbox
 * preview proxy, and behind any reverse proxy — no CORS.
 *
 * Runtime env:
 *   PORT       (default 3000)
 *   API_ORIGIN (default http://localhost:4000) — target for /socket.io
 */
import { createServer } from 'node:http';
import net from 'node:net';
import next from 'next';

const PORT = Number(process.env.PORT ?? 3000);
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';
const upstream = new URL(API_ORIGIN);
const UP_HOST = upstream.hostname;
const UP_PORT = Number(upstream.port || (upstream.protocol === 'https:' ? 443 : 80));
if (upstream.protocol !== 'http:') {
  // Only plain http targets are supported; the stack runs http internally.
  console.warn(`[server] API_ORIGIN should be http://, got ${API_ORIGIN}`);
}

const app = next({ dev: process.env.NODE_ENV === 'development' });
await app.prepare();
const handle = app.getRequestHandler();

const server = createServer((req, res) => handle(req, res));

server.on('upgrade', (req, socket, head) => {
  const url = req.url ?? '/';
  if (!url.startsWith('/socket.io')) {
    // Not ours (e.g. Next dev HMR): just close it.
    socket.destroy();
    return;
  }
  // Rebuild the exact request headers and tunnel the TCP stream to the API.
  const port = net.connect(UP_PORT, UP_HOST);
  const fail = (why) => { socket.destroy(); port.destroy(); console.warn('[ws-proxy] failed:', why); };
  port.on('error', (e) => fail(e.message));
  socket.on('error', () => fail('client socket'));
  port.on('connect', () => {
    let raw = `${req.method} ${url} HTTP/1.1\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    raw += '\r\n';
    port.write(raw);
    if (head?.length) port.write(head);
    port.pipe(socket);
    socket.pipe(port);
  });
});

server.listen(PORT, () => {
  console.log(`> NutriCloud web on http://0.0.0.0:${PORT} (ws proxy -> ${API_ORIGIN})`);
});
