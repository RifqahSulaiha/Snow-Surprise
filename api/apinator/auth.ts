import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  checkRateLimit,
  extractBearerToken,
  handleApinatorAuth,
  isAllowedOrigin,
} from '../../lib/server-rooms.js';

type VercelReq = IncomingMessage & { body?: unknown; headers: IncomingMessage['headers'] };

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readAuthParams(req: VercelReq): Promise<{ socket_id?: unknown; channel_name?: unknown }> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as { socket_id?: unknown; channel_name?: unknown };
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buf.length;
    if (size > 8 * 1024) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const ctype = String(req.headers['content-type'] || '').toLowerCase();
  if (ctype.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(raw);
    return {
      socket_id: params.get('socket_id') || '',
      channel_name: params.get('channel_name') || '',
    };
  }
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as { socket_id?: unknown; channel_name?: unknown })
    : {};
}

export default async function handler(req: VercelReq, res: ServerResponse): Promise<void> {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isAllowedOrigin(origin, req.headers['x-forwarded-host'] || req.headers.host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const fwd = req.headers['x-forwarded-for'];
  const ip = typeof fwd === 'string' ? fwd.split(',')[0].trim() : req.socket?.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    sendJson(res, 429, { error: 'Too many requests.' });
    return;
  }

  try {
    const params = await readAuthParams(req);
    const token = extractBearerToken(req.headers.authorization);
    const result = await handleApinatorAuth(params.socket_id, params.channel_name, token);
    sendJson(res, result.status, result.body);
  } catch {
    sendJson(res, 400, { error: 'Invalid auth request.' });
  }
}
