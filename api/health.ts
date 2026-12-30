import type { IncomingMessage, ServerResponse } from 'node:http';

const ALLOWED_ORIGINS = new Set<string>(
  [
    'https://snow-surprise-pi.vercel.app',
    'https://ais-dev-m2lj5gucyvon5mfqxxs5v7-1054148183523.asia-east1.run.app',
    'https://ais-pre-m2lj5gucyvon5mfqxxs5v7-1054148183523.asia-east1.run.app',
    process.env.APP_URL || '',
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
  ]
    .map((o) => {
      const cleaned = o.trim().replace(/\/+$/, '');
      if (!cleaned) return '';
      try {
        const u = new URL(cleaned);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
        return `${u.protocol}//${u.host}`.toLowerCase();
      } catch {
        return '';
      }
    })
    .filter(Boolean)
);

function isAllowed(origin: string | undefined, hostRaw: string | string[] | undefined): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (ALLOWED_ORIGINS.has(`${parsed.protocol}//${parsed.host}`.toLowerCase())) return true;
    const host = (Array.isArray(hostRaw) ? hostRaw[0] : hostRaw || '').split(',')[0].trim();
    if (!host) return true;
    return parsed.hostname.toLowerCase() === host.split(':')[0].toLowerCase();
  } catch {
    return false;
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isAllowed(origin, req.headers['x-forwarded-host'] || req.headers.host)) {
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
      apinatorConfigured: Boolean(
        process.env.APINATOR_APP_ID?.trim() &&
          process.env.APINATOR_KEY?.trim() &&
          process.env.APINATOR_SECRET?.trim()
      ),
      mongodbConfigured: Boolean(process.env.MONGODB_URI?.trim()),
    })
  );
}
