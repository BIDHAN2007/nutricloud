'use client';
import { io, type Socket } from 'socket.io-client';
import { getAccessToken } from './api';

let socket: Socket | null = null;

export function getSocket(): Socket | null {
  if (process.env.NEXT_PUBLIC_REALTIME_ENABLED === 'false') return null;
  const token = getAccessToken();
  if (!token) return null;
  if (socket && socket.connected) return socket;
  if (socket) { socket.disconnect(); }
// Same-origin by default: socket.io is proxied by the Next server
// (next.config.mjs rewrites) to the API/WS service, so this works through
// the sandbox preview and any reverse proxy without CORS. Override with
// NEXT_PUBLIC_WS_URL to connect the browser straight to the WS service.
const wsUrl = process.env.NEXT_PUBLIC_WS_URL || (typeof window !== 'undefined' ? window.location.origin : '');
socket = io(wsUrl, {
  path: '/socket.io',
  auth: { token },
  transports: ['websocket'],
  reconnectionAttempts: 5,
});
  return socket;
}

export function disconnectSocket(): void { socket?.disconnect(); socket = null; }
