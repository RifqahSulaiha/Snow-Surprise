import http from 'http';
import path from 'path';
import fs from 'fs';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  checkCreateRateLimit,
  checkRateLimit,
  extractBearerToken,
  handleApinatorAuth,
  handleAuthenticatedRoomAction,
  handleClaimPlayerName,
  handleCreateRoom,
  handleGetLeaderboard,
  handleJoinRoom,
  handleSubmitLeaderboard,
  isAllowedOrigin,
  isApinatorConfigured,
  isMongoConfigured,
  listOpenRooms,
} from './lib/server-rooms.js';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const BLOCKED_PATH_PATTERNS = [
  /^\/\./,
  /^\/server\.ts$/i,
  /^\/package(?:-lock)?\.json$/i,
  /^\/bun\.lockb?$/i,
  /^\/tsconfig\.json$/i,
  /^\/vite\.config\.ts$/i,
  /^\/metadata\.json$/i,
  /^\/walkthrough\.md$/i,
  /^\/lib\//i,
  /^\/api\/.*\.ts$/i,
];

function getClientIp(req: http.IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim().length > 0) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress || 'unknown').slice(0, 64);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (iframe-safe for preview, no X-Frame-Options: DENY)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
    if (isProd) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self'; connect-src 'self' https: wss:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self';"
      );
    }
    next();
  });

  // Block direct access to dotfiles, config files, and server source
  app.use((req: Request, res: Response, next: NextFunction) => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(req.path || '/');
    } catch {
      res.status(400).end();
      return;
    }
    const normalizedPath = path.posix.normalize(decoded);
    if (
      normalizedPath.includes('..') ||
      BLOCKED_PATH_PATTERNS.some((pat) => pat.test(normalizedPath))
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: false, limit: '8kb' }));

  // Per-IP rate limiter, CORS allowlist & admin lockout on all API endpoints
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (
      typeof origin === 'string' &&
      isAllowedOrigin(origin, req.headers['x-forwarded-host'] || req.headers.host)
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    if (!checkRateLimit(getClientIp(req))) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    if (req.path === '/admin' || req.path.startsWith('/admin/')) {
      res.status(403).json({ error: 'Admin access is disabled.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Shared serverless API handlers mounted locally for dev/preview parity with Vercel
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      apinatorConfigured: isApinatorConfigured(),
      mongodbConfigured: isMongoConfigured(),
    });
  });

  app.get('/api/rooms', async (_req, res) => {
    try {
      const rooms = await listOpenRooms();
      res.json({ rooms });
    } catch (err) {
      const name = (err as { name?: string })?.name || 'Error';
      console.error('Room list error:', name);
      const isDbError = /Mongo|ServerSelection|Topology/i.test(name);
      res.status(isDbError ? 503 : 500).json({
        error: isDbError
          ? 'Database connection failed. Check MONGODB_URI and Atlas Network Access (allow 0.0.0.0/0).'
          : 'Unable to list rooms.',
      });
    }
  });

  app.post('/api/rooms', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const action = typeof body.action === 'string' ? body.action : '';
      if (action === 'create') {
        if (!checkCreateRateLimit(getClientIp(req))) {
          res.status(429).json({ error: 'Too many rooms created. Please wait a few minutes.' });
          return;
        }
        const result = await handleCreateRoom(body);
        res.status(result.status).json(result.body);
        return;
      }
      if (action === 'join') {
        const result = await handleJoinRoom(body);
        res.status(result.status).json(result.body);
        return;
      }
      if (action === 'claimName') {
        const result = await handleClaimPlayerName(body);
        res.status(result.status).json(result.body);
        return;
      }
      if (action === 'leaderboard') {
        const result = await handleGetLeaderboard(body);
        res.status(result.status).json(result.body);
        return;
      }
      if (action === 'submitScore') {
        const result = await handleSubmitLeaderboard(body);
        res.status(result.status).json(result.body);
        return;
      }
      const token = extractBearerToken(req.headers.authorization);
      const result = await handleAuthenticatedRoomAction(action, body, token);
      res.status(result.status).json(result.body);
    } catch (err) {
      const name = (err as { name?: string })?.name || 'Error';
      console.error('Room action error:', name);
      const isDbError = /Mongo|ServerSelection|Topology/i.test(name);
      res.status(isDbError ? 503 : 500).json({
        error: isDbError
          ? 'Database connection failed. Check MONGODB_URI and Atlas Network Access (allow 0.0.0.0/0).'
          : 'Room request failed.',
      });
    }
  });

  app.post('/api/apinator/auth', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const token = extractBearerToken(req.headers.authorization);
      const result = await handleApinatorAuth(body.socket_id, body.channel_name, token);
      res.status(result.status).json(result.body);
    } catch {
      res.status(400).json({ error: 'Invalid auth request.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  const server = http.createServer(app);

  if (!isProd) {
    // Lightweight zero-WebSocket /@vite/client shim for preview environments with HMR disabled.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay {}
`);
    });
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath, { dotfiles: 'ignore' }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Request could not be completed.' });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pepelo-Snowy Adventure server listening on port ${PORT}`);
  });
}

startServer().catch(() => {
  console.error('Server startup failed.');
  process.exit(1);
});
