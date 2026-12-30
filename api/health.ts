import type { IncomingMessage, ServerResponse } from 'http';
import {
  isApinatorConfigured,
  isMongoConfigured,
  isAllowedOrigin,
} from '../lib/server-rooms';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isAllowedOrigin(origin, req.headers.host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      apinatorConfigured: isApinatorConfigured(),
      mongodbConfigured: isMongoConfigured(),
    })
  );
}
