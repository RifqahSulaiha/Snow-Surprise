import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  checkCreateRateLimit,
  checkRateLimit,
  extractBearerToken,
  handleAuthenticatedRoomAction,
  handleClaimPlayerName,
  handleCreateRoom,
  handleGetLeaderboard,
  handleJoinRoom,
  handleSubmitLeaderboard,
  isAllowedOrigin,
  listOpenRooms,
} from '../lib/server-rooms.js';

type VercelReq = IncomingMessage & { body?: unknown; headers: IncomingMessage['headers'] };

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: VercelReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buf.length;
    if (size > 16 * 1024) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}

export default async function handler(req: VercelReq, res: ServerResponse): Promise<void> {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isAllowedOrigin(origin, req.headers['x-forwarded-host'] || req.headers.host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const fwd = req.headers['x-forwarded-for'];
  const ip = typeof fwd === 'string' ? fwd.split(',')[0].trim() : req.socket?.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    sendJson(res, 429, { error: 'Too many requests. Please slow down.' });
    return;
  }

  try {
    if (req.method === 'GET') {
      const rooms = await listOpenRooms();
      sendJson(res, 200, { rooms });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const action = typeof body.action === 'string' ? body.action : '';
      if (action === 'create') {
        if (!checkCreateRateLimit(ip)) {
          sendJson(res, 429, { error: 'Too many rooms created. Please wait a few minutes.' });
          return;
        }
        const result = await handleCreateRoom(body);
        sendJson(res, result.status, result.body);
        return;
      }
      if (action === 'join') {
        const result = await handleJoinRoom(body);
        sendJson(res, result.status, result.body);
        return;
      }
      if (action === 'claimName') {
        const result = await handleClaimPlayerName(body);
        sendJson(res, result.status, result.body);
        return;
      }
      if (action === 'leaderboard') {
        const result = await handleGetLeaderboard(body);
        sendJson(res, result.status, result.body);
        return;
      }
      if (action === 'submitScore') {
        const result = await handleSubmitLeaderboard(body);
        sendJson(res, result.status, result.body);
        return;
      }
      const token = extractBearerToken(req.headers.authorization);
      const result = await handleAuthenticatedRoomAction(action, body, token);
      sendJson(res, result.status, result.body);
      return;
    }

    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    const code = (err as { name?: string })?.name || 'Error';
    console.error('Room API error:', code);
    const isDbError = /Mongo|ServerSelection|Topology/i.test(code);
    sendJson(
      res,
      isDbError ? 503 : 500,
      {
        error: isDbError
          ? 'Database connection failed. Check MONGODB_URI and Atlas Network Access (allow 0.0.0.0/0).'
          : 'Room request failed.',
      }
    );
  }
}
