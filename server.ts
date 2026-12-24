import http from 'http';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import express, { Request, Response, NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Security & capacity limits
const MAX_ROOMS = 200;
const MAX_SOCKETS_PER_IP = 16;
const API_RATE_WINDOW_MS = 60_000;
const API_RATE_MAX_REQUESTS = 120;
const WS_MSG_WINDOW_MS = 1_000;
const WS_MSG_MAX_PER_WINDOW = 60;
const MIN_LEVEL_CLEAR_MS = 3_000;
const VALID_ANIMS = new Set([
  'idle',
  'walk',
  'run',
  'jump',
  'action',
  'shoot',
  'death-crush',
  'death-blast',
  'death-fall',
  'celebrate',
]);
const VALID_WORLD_EVENTS = new Set([
  'switch',
  'target',
  'turret',
  'collectible',
  'surprise',
  'block',
  'bossHit',
]);
const BLOCKED_PATH_PATTERNS = [
  /^\/\./,
  /^\/server\.ts$/i,
  /^\/package(?:-lock)?\.json$/i,
  /^\/bun\.lockb?$/i,
  /^\/tsconfig\.json$/i,
  /^\/vite\.config\.ts$/i,
  /^\/metadata\.json$/i,
  /^\/walkthrough\.md$/i,
];

type HeroId = 'lyra' | 'kael' | 'vex' | 'torin';
const VALID_HEROES = new Set<HeroId>(['lyra', 'kael', 'vex', 'torin']);

interface PlayerStatePayload {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  anim: string;
  speaking?: boolean;
  heroId: HeroId;
}

interface RoomMember {
  id: string;
  sessionToken: string;
  name: string;
  heroId: HeroId;
  ws: WebSocket;
  isHost: boolean;
  state: PlayerStatePayload | null;
  lastChatAt: number;
  lastActionAt: number;
  speaking: boolean;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  heroId: HeroId;
  text: string;
  timestamp: number;
  system?: boolean;
}

interface Room {
  code: string;
  hostId: string;
  maxMembers: number;
  levelId: number;
  maxUnlockedLevel: number;
  levelStartedAt: number;
  status: 'waiting' | 'playing';
  members: Map<string, RoomMember>;
  chat: ChatMessage[];
  activatedSwitches: Set<string>;
  brokenTargets: Set<string>;
  disabledTurrets: Set<string>;
  collectedItems: Set<string>;
  openedSurprises: Set<string>;
  lockedBlocks: Set<string>;
  bossHits: number;
  runNonce: number;
}

interface SocketMeta {
  clientId: string;
  sessionToken: string;
  ip: string;
  roomCode: string | null;
  msgWindowStart: number;
  msgCount: number;
}

const rooms = new Map<string, Room>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();
const socketsByIp = new Map<string, number>();
const apiHitsByIp = new Map<string, { windowStart: number; count: number }>();

function getClientIp(req: http.IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim().length > 0) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function isOriginAllowed(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
    if (!hostHeader) return true;
    const expectedHost = hostHeader.split(':')[0].toLowerCase();
    return parsed.hostname.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

function checkApiRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = apiHitsByIp.get(ip);
  if (!entry || now - entry.windowStart >= API_RATE_WINDOW_MS) {
    apiHitsByIp.set(ip, { windowStart: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= API_RATE_MAX_REQUESTS;
}

// Periodically prune stale IP rate-limit buckets so memory stays bounded
setInterval(() => {
  const now = Date.now();
  apiHitsByIp.forEach((v, k) => {
    if (now - v.windowStart > API_RATE_WINDOW_MS * 2) {
      apiHitsByIp.delete(k);
    }
  });
}, API_RATE_WINDOW_MS).unref();

function cleanString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanRoomCode(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function cleanEntityId(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 24; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
}

function generateClientId(): string {
  return `p-${crypto.randomBytes(6).toString('hex')}`;
}

function safeHero(value: unknown): HeroId {
  if (typeof value === 'string' && VALID_HEROES.has(value as HeroId)) {
    return value as HeroId;
  }
  return 'lyra';
}

function clampNum(v: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: Room, payload: Record<string, unknown>, excludeId?: string): void {
  const msg = JSON.stringify(payload);
  room.members.forEach((member) => {
    if (excludeId && member.id === excludeId) return;
    if (member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(msg);
    }
  });
}

function resetRoomLevelState(room: Room): void {
  room.activatedSwitches.clear();
  room.brokenTargets.clear();
  room.disabledTurrets.clear();
  room.collectedItems.clear();
  room.openedSurprises.clear();
  room.lockedBlocks.clear();
  room.bossHits = 0;
  room.levelStartedAt = Date.now();
  room.runNonce += 1;
}

function serializeRoom(room: Room) {
  return {
    code: room.code,
    hostId: room.hostId,
    maxMembers: room.maxMembers,
    levelId: room.levelId,
    maxUnlockedLevel: room.maxUnlockedLevel,
    status: room.status,
    runNonce: room.runNonce,
    members: Array.from(room.members.values()).map((m) => ({
      id: m.id,
      name: m.name,
      heroId: m.heroId,
      isHost: m.isHost,
      speaking: m.speaking,
      state: m.state,
    })),
    worldState: {
      activatedSwitches: Array.from(room.activatedSwitches),
      brokenTargets: Array.from(room.brokenTargets),
      disabledTurrets: Array.from(room.disabledTurrets),
      collectedItems: Array.from(room.collectedItems),
      openedSurprises: Array.from(room.openedSurprises),
      lockedBlocks: Array.from(room.lockedBlocks),
      bossHits: room.bossHits,
    },
  };
}

function pushSystemChat(room: Room, text: string): void {
  const msg: ChatMessage = {
    id: `sys-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    senderId: 'system',
    senderName: 'Room',
    heroId: 'lyra',
    text: cleanString(text, 240),
    timestamp: Date.now(),
    system: true,
  };
  room.chat.push(msg);
  if (room.chat.length > 80) room.chat.shift();
  broadcastRoom(room, { type: 'chat:message', message: msg });
}

function removeClientFromRoom(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;

  const leaving = room.members.get(meta.clientId);
  if (!leaving) return;
  room.members.delete(meta.clientId);

  if (room.members.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === leaving.id) {
    const nextHost = Array.from(room.members.values())[0];
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.isHost = true;
    }
  }

  pushSystemChat(room, `${leaving.name} left the room.`);
  broadcastRoom(room, {
    type: 'room:updated',
    room: serializeRoom(room),
    leftId: leaving.id,
  });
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
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self';"
      );
    }
    next();
  });

  // Block direct access to dotfiles, config files, and server source
  app.use((req: Request, res: Response, next: NextFunction) => {
    const normalizedPath = path.posix.normalize(decodeURIComponent(req.path || '/'));
    if (
      normalizedPath.includes('..') ||
      BLOCKED_PATH_PATTERNS.some((pat) => pat.test(normalizedPath))
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  // Strict JSON body size limit
  app.use(express.json({ limit: '16kb' }));

  // Per-IP rate limiter on all API endpoints
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    if (!checkApiRateLimit(ip)) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    // Fail-closed protection on any admin path
    if (req.path === '/admin' || req.path.startsWith('/admin/')) {
      res.status(403).json({ error: 'Admin access is disabled.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/rooms', (_req, res) => {
    const open = Array.from(rooms.values())
      .filter((r) => r.members.size < r.maxMembers)
      .slice(0, 50)
      .map((r) => {
        const host = r.members.get(r.hostId);
        return {
          code: r.code,
          hostName: host?.name ?? 'Host',
          levelId: r.levelId,
          maxUnlockedLevel: r.maxUnlockedLevel,
          memberCount: r.members.size,
          maxMembers: r.maxMembers,
          status: r.status,
        };
      });
    res.json({ rooms: open });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Return clean 404 JSON for unknown API routes (never leak SPA HTML or debug info)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32 * 1024,
    verifyClient: (info, done) => {
      if (!isOriginAllowed(info.req)) {
        done(false, 403, 'Origin not allowed');
        return;
      }
      const ip = getClientIp(info.req);
      const active = socketsByIp.get(ip) ?? 0;
      if (active >= MAX_SOCKETS_PER_IP) {
        done(false, 429, 'Too many connections');
        return;
      }
      done(true);
    },
  });

  wss.on('connection', (ws, req) => {
    const ip = getClientIp(req);
    socketsByIp.set(ip, (socketsByIp.get(ip) ?? 0) + 1);

    const clientId = generateClientId();
    const sessionToken = crypto.randomBytes(24).toString('hex');
    socketMeta.set(ws, {
      clientId,
      sessionToken,
      ip,
      roomCode: null,
      msgWindowStart: Date.now(),
      msgCount: 0,
    });
    sendJson(ws, { type: 'connected', clientId, sessionToken });

    ws.on('message', (raw) => {
      const meta = socketMeta.get(ws);
      if (!meta) return;

      // Per-socket sliding message rate limiter
      const now = Date.now();
      if (now - meta.msgWindowStart >= WS_MSG_WINDOW_MS) {
        meta.msgWindowStart = now;
        meta.msgCount = 1;
      } else {
        meta.msgCount += 1;
        if (meta.msgCount > WS_MSG_MAX_PER_WINDOW) {
          sendJson(ws, { type: 'room:error', message: 'Rate limit exceeded. Slow down.' });
          return;
        }
      }

      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!data || typeof data.type !== 'string' || Array.isArray(data)) return;

      switch (data.type) {
        case 'room:create': {
          if (rooms.size >= MAX_ROOMS) {
            sendJson(ws, { type: 'room:error', message: 'Server room limit reached. Try again soon.' });
            return;
          }
          removeClientFromRoom(ws);
          const name = cleanString(data.name, 20, 'Explorer') || 'Explorer';
          const heroId = safeHero(data.heroId);
          const maxMembers = Math.round(clampNum(data.maxMembers, 2, 4, 2));
          let code = cleanRoomCode(data.roomCode);
          if (code.length < 4 || rooms.has(code)) {
            code = generateRoomCode();
          }

          // Strict sequential progression: every new online room MUST start from Level 1!
          const member: RoomMember = {
            id: meta.clientId,
            sessionToken: meta.sessionToken,
            name,
            heroId,
            ws,
            isHost: true,
            state: null,
            lastChatAt: 0,
            lastActionAt: 0,
            speaking: false,
          };
          const room: Room = {
            code,
            hostId: member.id,
            maxMembers,
            levelId: 1,
            maxUnlockedLevel: 1,
            levelStartedAt: 0,
            status: 'waiting',
            members: new Map([[member.id, member]]),
            chat: [],
            activatedSwitches: new Set(),
            brokenTargets: new Set(),
            disabledTurrets: new Set(),
            collectedItems: new Set(),
            openedSurprises: new Set(),
            lockedBlocks: new Set(),
            bossHits: 0,
            runNonce: 1,
          };
          rooms.set(code, room);
          meta.roomCode = code;

          sendJson(ws, {
            type: 'room:joined',
            clientId: meta.clientId,
            room: serializeRoom(room),
            chat: room.chat,
          });
          pushSystemChat(room, `${name} created room ${code} (${maxMembers} players). Starts at Level 1.`);
          break;
        }

        case 'room:join': {
          const code = cleanRoomCode(data.roomCode);
          if (code.length < 4) {
            sendJson(ws, { type: 'room:error', message: 'Enter a valid room code (4-8 characters).' });
            return;
          }
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'room:error', message: `Room "${code}" not found.` });
            return;
          }
          if (room.members.size >= room.maxMembers) {
            sendJson(ws, { type: 'room:error', message: `Room "${code}" is full.` });
            return;
          }
          removeClientFromRoom(ws);

          const name = cleanString(data.name, 20, 'Explorer') || 'Explorer';
          const heroId = safeHero(data.heroId);
          const member: RoomMember = {
            id: meta.clientId,
            sessionToken: meta.sessionToken,
            name,
            heroId,
            ws,
            isHost: false,
            state: null,
            lastChatAt: 0,
            lastActionAt: 0,
            speaking: false,
          };
          room.members.set(member.id, member);
          meta.roomCode = code;

          sendJson(ws, {
            type: 'room:joined',
            clientId: meta.clientId,
            room: serializeRoom(room),
            chat: room.chat,
          });
          pushSystemChat(room, `${name} joined as ${heroId.toUpperCase()}.`);
          broadcastRoom(room, {
            type: 'room:updated',
            room: serializeRoom(room),
            joinedId: member.id,
          });

          if (room.status === 'waiting' && room.members.size >= room.maxMembers) {
            room.status = 'playing';
            resetRoomLevelState(room);
            pushSystemChat(room, `Room is full — starting Level ${room.levelId}!`);
            broadcastRoom(room, {
              type: 'room:started',
              levelId: room.levelId,
              runNonce: room.runNonce,
              room: serializeRoom(room),
            });
          } else if (room.status === 'waiting' && room.members.size >= 2) {
            pushSystemChat(
              room,
              `${room.members.size}/${room.maxMembers} players ready. Game starts automatically when full (or host can click Start).`
            );
          }
          break;
        }

        case 'room:leave': {
          removeClientFromRoom(ws);
          sendJson(ws, { type: 'room:left' });
          break;
        }

        case 'room:setLevel': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.clientId) return;
          const requested = Math.round(clampNum(data.levelId, 1, 20, room.levelId));
          if (requested > room.maxUnlockedLevel) {
            sendJson(ws, {
              type: 'room:error',
              message: `Complete Level ${requested - 1} first to unlock Level ${requested}.`,
            });
            return;
          }
          room.levelId = requested;
          resetRoomLevelState(room);
          broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });
          break;
        }

        case 'room:start': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.clientId) return;
          if (typeof data.levelId === 'number') {
            const requested = Math.round(clampNum(data.levelId, 1, 20, room.levelId));
            if (requested > room.maxUnlockedLevel) {
              sendJson(ws, {
                type: 'room:error',
                message: `Complete Level ${requested - 1} first to unlock Level ${requested}.`,
              });
              return;
            }
            room.levelId = requested;
          }
          room.status = 'playing';
          resetRoomLevelState(room);
          pushSystemChat(room, `Starting Level ${room.levelId}!`);
          broadcastRoom(room, {
            type: 'room:started',
            levelId: room.levelId,
            runNonce: room.runNonce,
            room: serializeRoom(room),
          });
          break;
        }

        case 'player:hero': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const member = room.members.get(meta.clientId);
          if (!member) return;
          member.heroId = safeHero(data.heroId);
          broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });
          break;
        }

        case 'player:state': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const member = room.members.get(meta.clientId);
          if (!member) return;
          const rawAnim = cleanString(data.anim, 24, 'idle');
          const safeAnim = VALID_ANIMS.has(rawAnim) ? rawAnim : 'idle';
          const st: PlayerStatePayload = {
            x: clampNum(data.x, -32, 32, 0),
            y: clampNum(data.y, -10, 18, 1),
            z: clampNum(data.z, -32, 32, 0),
            vx: clampNum(data.vx, -24, 24, 0),
            vy: clampNum(data.vy, -25, 25, 0),
            vz: clampNum(data.vz, -24, 24, 0),
            yaw: clampNum(data.yaw, -Math.PI * 4, Math.PI * 4, 0),
            anim: safeAnim,
            speaking: Boolean(data.speaking),
            heroId: safeHero(data.heroId ?? member.heroId),
          };
          member.state = st;
          member.speaking = Boolean(data.speaking);
          broadcastRoom(
            room,
            {
              type: 'player:state',
              playerId: member.id,
              name: member.name,
              state: st,
            },
            member.id
          );
          break;
        }

        case 'player:shoot': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status !== 'playing') return;
          const member = room.members.get(meta.clientId);
          if (!member) return;
          if (now - member.lastActionAt < 120) return;
          member.lastActionAt = now;
          broadcastRoom(
            room,
            {
              type: 'player:shoot',
              playerId: member.id,
              heroId: safeHero(data.heroId ?? member.heroId),
              x: clampNum(data.x, -32, 32, 0),
              y: clampNum(data.y, -4, 18, 1),
              z: clampNum(data.z, -32, 32, 0),
              dx: clampNum(data.dx, -2, 2, 0),
              dy: clampNum(data.dy, -2, 2, 0),
              dz: clampNum(data.dz, -2, 2, 1),
            },
            member.id
          );
          break;
        }

        case 'world:event': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status !== 'playing') return;
          const kind = cleanString(data.kind, 24);
          const id = cleanEntityId(data.id);
          if (!VALID_WORLD_EVENTS.has(kind) || !id) return;

          if (kind === 'switch') room.activatedSwitches.add(id);
          else if (kind === 'target') room.brokenTargets.add(id);
          else if (kind === 'turret') room.disabledTurrets.add(id);
          else if (kind === 'collectible') room.collectedItems.add(id);
          else if (kind === 'surprise') room.openedSurprises.add(id);
          else if (kind === 'block') room.lockedBlocks.add(id);
          else if (kind === 'bossHit') {
            room.bossHits = Math.round(clampNum(data.value, 0, 10, room.bossHits + 1));
          }

          broadcastRoom(
            room,
            {
              type: 'world:event',
              senderId: meta.clientId,
              kind,
              id,
              value: kind === 'bossHit' ? room.bossHits : undefined,
            },
            meta.clientId
          );
          break;
        }

        case 'player:died': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status !== 'playing') return;
          const member = room.members.get(meta.clientId);
          if (!member) return;
          const cause = cleanString(data.cause, 80, 'CLAIMED BY THE FROST') || 'CLAIMED BY THE FROST';
          const rawKind = cleanString(data.deathKind, 24, 'death-crush');
          const deathKind =
            rawKind === 'death-blast' || rawKind === 'death-fall' ? rawKind : 'death-crush';
          room.runNonce += 1;
          pushSystemChat(
            room,
            `${member.name} died (${cause}). Respawning at start — completed tasks stay saved!`
          );
          broadcastRoom(room, {
            type: 'level:restart',
            levelId: room.levelId,
            runNonce: room.runNonce,
            victimId: member.id,
            victimName: member.name,
            cause,
            deathKind,
          });
          break;
        }

        case 'level:complete': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status !== 'playing') return;
          const completedLevel = Math.round(clampNum(data.levelId, 1, 20, room.levelId));
          if (completedLevel !== room.levelId) return;
          if (now - room.levelStartedAt < MIN_LEVEL_CLEAR_MS) return;

          if (completedLevel >= room.maxUnlockedLevel && completedLevel < 20) {
            room.maxUnlockedLevel = completedLevel + 1;
            pushSystemChat(
              room,
              `Team cleared Level ${completedLevel}! Level ${room.maxUnlockedLevel} is now unlocked!`
            );
          } else {
            pushSystemChat(room, `Team cleared Level ${completedLevel}!`);
          }
          broadcastRoom(room, {
            type: 'room:updated',
            room: serializeRoom(room),
          });
          broadcastRoom(room, {
            type: 'level:complete',
            levelId: completedLevel,
            maxUnlockedLevel: room.maxUnlockedLevel,
          });
          break;
        }

        case 'chat:send': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const member = room.members.get(meta.clientId);
          if (!member) return;
          if (now - member.lastChatAt < 300) return;
          const text = cleanString(data.text, 240);
          if (!text) return;
          member.lastChatAt = now;
          const msg: ChatMessage = {
            id: `msg-${now}-${crypto.randomBytes(3).toString('hex')}`,
            senderId: member.id,
            senderName: member.name,
            heroId: member.heroId,
            text,
            timestamp: now,
          };
          room.chat.push(msg);
          if (room.chat.length > 80) room.chat.shift();
          broadcastRoom(room, { type: 'chat:message', message: msg });
          break;
        }

        case 'rtc:signal': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const toId = cleanEntityId(data.toId);
          if (!toId || toId === meta.clientId) return;
          const target = room.members.get(toId);
          if (!target) return;
          const signalType = cleanString(data.signalType, 20);
          if (!['offer', 'answer', 'ice'].includes(signalType)) return;
          if (!data.data || typeof data.data !== 'object' || Array.isArray(data.data)) return;
          sendJson(target.ws, {
            type: 'rtc:signal',
            fromId: meta.clientId,
            signalType,
            data: data.data,
          });
          break;
        }
      }
    });

    const cleanup = () => {
      removeClientFromRoom(ws);
      const count = socketsByIp.get(ip) ?? 1;
      if (count <= 1) socketsByIp.delete(ip);
      else socketsByIp.set(ip, count - 1);
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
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

  // Generic error handler — never expose internal stack traces
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Request could not be completed.' });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Mystic Forest server listening on port ${PORT}`);
  });
}

startServer().catch(() => {
  console.error('Server startup failed.');
  process.exit(1);
});
