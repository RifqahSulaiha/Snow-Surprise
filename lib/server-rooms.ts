import crypto from 'node:crypto';
import { MongoClient, Collection } from 'mongodb';
import { Apinator, authenticateChannel } from '@apinator/server';

export type HeroId = 'lyra' | 'kael' | 'vex' | 'torin';
export const VALID_HEROES = new Set<HeroId>(['lyra', 'kael', 'vex', 'torin']);
export const MAX_ROOMS = 200;
export const MAX_ROOM_MEMBERS = 4;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
// Clients send a heartbeat every 20s; hidden tabs may be throttled to one per minute.
const MEMBER_STALE_MS = 90_000;
const CREATE_RATE_WINDOW_MS = 10 * 60_000;
const CREATE_RATE_MAX_REQUESTS = 10;
const API_RATE_WINDOW_MS = 60_000;
const API_RATE_MAX_REQUESTS = 120;

export interface RoomMemberRecord {
  id: string;
  name: string;
  heroId: HeroId;
  isHost: boolean;
  ready?: boolean;
  joinedAt: number;
  lastSeenAt: number;
}

export interface ChatMessageRecord {
  id: string;
  senderId: string;
  senderName: string;
  heroId: HeroId;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface RoomRecord {
  code: string;
  name: string;
  nameLower: string;
  hostId: string;
  maxMembers: number;
  levelId: number;
  maxUnlockedLevel: number;
  levelStartedAt: number;
  status: 'waiting' | 'playing';
  runNonce: number;
  passwordHash?: string;
  passwordSalt?: string;
  members: RoomMemberRecord[];
  chat: ChatMessageRecord[];
  createdAt: number;
  updatedAt: number;
  expiresAt: Date;
}

export interface PublicRoomSnapshot {
  code: string;
  name: string;
  hostId: string;
  maxMembers: number;
  levelId: number;
  maxUnlockedLevel: number;
  status: 'waiting' | 'playing';
  runNonce: number;
  hasPassword: boolean;
  members: Array<{
    id: string;
    name: string;
    heroId: HeroId;
    isHost: boolean;
    ready: boolean;
    speaking: boolean;
    state: null;
  }>;
  worldState: {
    activatedSwitches: string[];
    brokenTargets: string[];
    disabledTurrets: string[];
    collectedItems: string[];
    openedSurprises: string[];
    lockedBlocks: string[];
    bossHits: number;
  };
}

export interface LeaderboardEntryRecord {
  id: string;
  levelId: number;
  mode: 'solo' | 'coop';
  roomCode: string;
  playerName: string;
  playerNameLower: string;
  heroId: HeroId;
  elapsedMs: number;
  deaths: number;
  stars: 1 | 2 | 3;
  members: string[];
  createdAt: number;
  updatedAt: number;
}

// ---------- Environment helpers ----------
export function isApinatorConfigured(): boolean {
  return Boolean(
    process.env.APINATOR_APP_ID?.trim() &&
      process.env.APINATOR_KEY?.trim() &&
      process.env.APINATOR_SECRET?.trim()
  );
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim());
}

function getApinatorServer(): Apinator | null {
  const appId = process.env.APINATOR_APP_ID?.trim();
  const key = process.env.APINATOR_KEY?.trim();
  const secret = process.env.APINATOR_SECRET?.trim();
  const cluster = (process.env.APINATOR_CLUSTER || process.env.VITE_REALTIME_CLUSTER || 'us').trim();
  if (!appId || !key || !secret) return null;
  return new Apinator({ appId, key, secret, cluster });
}

// In-memory random fallback for session signing when APINATOR_SECRET is not set locally.
const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SIGNING_SECRET?.trim() || process.env.APINATOR_SECRET?.trim() || EPHEMERAL_SIGNING_KEY;
}

// ---------- Session token (HMAC-SHA256, stateless across Vercel functions) ----------
interface SessionPayload {
  pid: string;
  code: string;
  iat: number;
}

export function signSessionToken(playerId: string, roomCode: string): string {
  const payload: SessionPayload = { pid: playerId, code: roomCode, iat: Date.now() };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.pid !== 'string' ||
      typeof parsed.code !== 'string' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    // Tokens expire after 12 hours
    if (Date.now() - parsed.iat > 12 * 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(headerValue: string | string[] | undefined): string | null {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/^Bearer\s+([A-Za-z0-9._-]+)$/);
  return match ? match[1] : null;
}

// ---------- CORS & Rate limiting ----------
const EXTRA_ALLOWED_ORIGINS = new Set<string>(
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

export function isAllowedOrigin(
  originHeader: string | string[] | undefined,
  hostHeaderRaw: string | string[] | undefined
): boolean {
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (!origin || typeof origin !== 'string') return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const normalized = `${parsed.protocol}//${parsed.host}`.toLowerCase();
    if (EXTRA_ALLOWED_ORIGINS.has(normalized)) return true;
    const hostHeader = (Array.isArray(hostHeaderRaw) ? hostHeaderRaw[0] : hostHeaderRaw || '')
      .split(',')[0]
      .trim();
    if (!hostHeader) return true;
    const expectedHost = hostHeader.split(':')[0].toLowerCase();
    return parsed.hostname.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

type RateBuckets = Map<string, { windowStart: number; count: number }>;
const rateBuckets: RateBuckets = new Map();
const createRateBuckets: RateBuckets = new Map();

function consumeRate(buckets: RateBuckets, ip: string, windowMs: number, max: number): boolean {
  const now = Date.now();
  const safeIp = (ip || 'unknown').slice(0, 64);
  const existing = buckets.get(safeIp);
  if (!existing || now - existing.windowStart >= windowMs) {
    buckets.set(safeIp, { windowStart: now, count: 1 });
    return true;
  }
  existing.count += 1;
  if (buckets.size > 5000) {
    buckets.forEach((v, k) => {
      if (now - v.windowStart > windowMs * 2) buckets.delete(k);
    });
  }
  return existing.count <= max;
}

export function checkRateLimit(ip: string): boolean {
  return consumeRate(rateBuckets, ip, API_RATE_WINDOW_MS, API_RATE_MAX_REQUESTS);
}

export function checkCreateRateLimit(ip: string): boolean {
  return consumeRate(createRateBuckets, ip, CREATE_RATE_WINDOW_MS, CREATE_RATE_MAX_REQUESTS);
}

// ---------- Input sanitizers ----------
export function cleanString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function cleanRoomCode(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function cleanRoomName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/[^a-zA-Z0-9 _'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
}

export interface PlayerNameRecord {
  name: string;
  nameLower: string;
  deviceId: string;
  createdAt: number;
}

export function cleanPlayerName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/[^a-zA-Z0-9 _'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
}

export function cleanDeviceId(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function cleanRoomPassword(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 64);
}

function hashRoomPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return { hash, salt };
}

function verifyRoomPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const actualBuf = crypto.scryptSync(password, salt, 32);
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function safeHero(value: unknown): HeroId {
  if (typeof value === 'string' && VALID_HEROES.has(value as HeroId)) {
    return value as HeroId;
  }
  return 'lyra';
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function generatePlayerId(): string {
  return `p-${crypto.randomBytes(6).toString('hex')}`;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(3);
  let suffix = '';
  for (let i = 0; i < 3; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `SNW${suffix}`;
}

export function roomChannelName(code: string): string {
  return `presence-room-${cleanRoomCode(code)}`;
}

export function serializeRoom(room: RoomRecord): PublicRoomSnapshot {
  return {
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    maxMembers: room.maxMembers,
    levelId: room.levelId,
    maxUnlockedLevel: room.maxUnlockedLevel,
    status: room.status,
    runNonce: room.runNonce,
    hasPassword: Boolean(room.passwordHash && room.passwordSalt),
    members: room.members.map((m) => ({
      id: m.id,
      name: m.name,
      heroId: m.heroId,
      isHost: m.isHost,
      ready: Boolean(m.ready ?? m.isHost),
      speaking: false,
      state: null,
    })),
    worldState: {
      activatedSwitches: [],
      brokenTargets: [],
      disabledTurrets: [],
      collectedItems: [],
      openedSurprises: [],
      lockedBlocks: [],
      bossHits: 0,
    },
  };
}

// ---------- Storage (MongoDB Atlas when MONGODB_URI is set, in-memory fallback for local preview) ----------
const MONGO_RETRY_COOLDOWN_MS = 60_000;
const isVercelProduction = () =>
  Boolean(process.env.VERCEL && process.env.VERCEL_ENV === 'production');

const globalStore = globalThis as typeof globalThis & {
  __snowSurpriseMongoClientPromise?: Promise<MongoClient>;
  __snowSurpriseMemoryRooms?: Map<string, RoomRecord>;
  __snowSurpriseMemoryNames?: Map<string, PlayerNameRecord>;
  __snowSurpriseMemoryLeaderboard?: Map<string, LeaderboardEntryRecord>;
  __snowSurpriseMongoIndexesReady?: boolean;
  __snowSurpriseMongoNamesIndexesReady?: boolean;
  __snowSurpriseMongoLeaderboardIndexesReady?: boolean;
  __snowSurpriseMongoRetryAfter?: number;
};

function getMemoryRooms(): Map<string, RoomRecord> {
  if (!globalStore.__snowSurpriseMemoryRooms) {
    globalStore.__snowSurpriseMemoryRooms = new Map<string, RoomRecord>();
  }
  const now = Date.now();
  globalStore.__snowSurpriseMemoryRooms.forEach((r, k) => {
    if (r.expiresAt.getTime() < now) globalStore.__snowSurpriseMemoryRooms?.delete(k);
  });
  return globalStore.__snowSurpriseMemoryRooms;
}

function getMemoryPlayerNames(): Map<string, PlayerNameRecord> {
  if (!globalStore.__snowSurpriseMemoryNames) {
    globalStore.__snowSurpriseMemoryNames = new Map<string, PlayerNameRecord>();
  }
  return globalStore.__snowSurpriseMemoryNames;
}

function getMemoryLeaderboard(): Map<string, LeaderboardEntryRecord> {
  if (!globalStore.__snowSurpriseMemoryLeaderboard) {
    globalStore.__snowSurpriseMemoryLeaderboard = new Map<string, LeaderboardEntryRecord>();
  }
  return globalStore.__snowSurpriseMemoryLeaderboard;
}

async function getRoomsCollection(): Promise<Collection<RoomRecord> | null> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;

  // Avoid hammering an unreachable Atlas cluster on every 4-second lobby poll.
  if (globalStore.__snowSurpriseMongoRetryAfter && Date.now() < globalStore.__snowSurpriseMongoRetryAfter) {
    if (isVercelProduction()) {
      const err = new Error('MongoDB temporarily unavailable');
      err.name = 'MongoServerSelectionError';
      throw err;
    }
    return null;
  }

  try {
    if (!globalStore.__snowSurpriseMongoClientPromise) {
      const client = new MongoClient(uri, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 3500,
        connectTimeoutMS: 3500,
      });
      globalStore.__snowSurpriseMongoClientPromise = client.connect().catch(async (err) => {
        globalStore.__snowSurpriseMongoClientPromise = undefined;
        await client.close().catch(() => {});
        throw err;
      });
    }
    const client = await globalStore.__snowSurpriseMongoClientPromise;
    globalStore.__snowSurpriseMongoRetryAfter = undefined;
    const dbName = process.env.MONGODB_DB_NAME?.trim() || 'snow_surprise';
    const col = client.db(dbName).collection<RoomRecord>('rooms');
    if (!globalStore.__snowSurpriseMongoIndexesReady) {
      globalStore.__snowSurpriseMongoIndexesReady = true;
      await col.createIndex({ code: 1 }, { unique: true }).catch(() => {});
      await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {});
    }
    return col;
  } catch (err) {
    globalStore.__snowSurpriseMongoRetryAfter = Date.now() + MONGO_RETRY_COOLDOWN_MS;
    const errName = (err as { name?: string })?.name || 'Error';
    if (isVercelProduction()) {
      console.warn(`MongoDB unreachable (${errName}); retrying in 60s.`);
      throw err;
    }
    console.warn(`MongoDB unreachable in preview (${errName}); using in-memory room store for 60s.`);
    return null;
  }
}

export async function listOpenRooms(): Promise<
  Array<{
    code: string;
    name: string;
    hostName: string;
    levelId: number;
    maxUnlockedLevel: number;
    memberCount: number;
    maxMembers: number;
    status: string;
    hasPassword: boolean;
  }>
> {
  const col = await getRoomsCollection();
  const cutoff = Date.now() - MEMBER_STALE_MS;
  const docs = col
    ? await col
        .find({
          expiresAt: { $gt: new Date() },
          members: { $elemMatch: { lastSeenAt: { $gt: cutoff } } },
        })
        .sort({ updatedAt: -1 })
        .limit(50)
        .toArray()
    : Array.from(getMemoryRooms().values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 50);

  return docs
    .map((r) => ({ ...r, members: r.members.filter((m) => m.lastSeenAt > cutoff) }))
    .filter((r) => r.members.length > 0 && r.members.length < r.maxMembers)
    .map((r) => {
      const host = r.members.find((m) => m.id === r.hostId) ?? r.members[0];
      return {
        code: r.code,
        name: r.name,
        hostName: host.name,
        levelId: r.levelId,
        maxUnlockedLevel: r.maxUnlockedLevel,
        memberCount: r.members.length,
        maxMembers: r.maxMembers,
        status: r.status,
        hasPassword: Boolean(r.passwordHash && r.passwordSalt),
      };
    });
}

export async function getRoomByCode(code: string): Promise<RoomRecord | null> {
  const safeCode = cleanRoomCode(code);
  if (safeCode.length < 4) return null;
  const col = await getRoomsCollection();
  if (col) {
    return col.findOne({ code: safeCode });
  }
  return getMemoryRooms().get(safeCode) ?? null;
}

async function saveRoom(room: RoomRecord): Promise<void> {
  room.updatedAt = Date.now();
  room.expiresAt = new Date(Date.now() + ROOM_TTL_MS);
  const col = await getRoomsCollection();
  if (col) {
    await col.replaceOne({ code: room.code }, room, { upsert: true });
    return;
  }
  getMemoryRooms().set(room.code, room);
}

// Saves only if nobody else has saved the room since it was read.
async function saveRoomIfUnchanged(room: RoomRecord): Promise<boolean> {
  const readAt = room.updatedAt;
  room.updatedAt = Date.now();
  room.expiresAt = new Date(Date.now() + ROOM_TTL_MS);
  const col = await getRoomsCollection();
  if (!col) {
    getMemoryRooms().set(room.code, room);
    return true;
  }
  const res = await col.replaceOne({ code: room.code, updatedAt: readAt }, room);
  return res.matchedCount === 1;
}

async function touchMember(code: string, playerId: string): Promise<void> {
  const col = await getRoomsCollection();
  const expiresAt = new Date(Date.now() + ROOM_TTL_MS);
  if (col) {
    await col.updateOne(
      { code, 'members.id': playerId },
      { $set: { 'members.$.lastSeenAt': Date.now(), expiresAt } }
    );
    return;
  }
  const room = getMemoryRooms().get(code);
  if (room) room.expiresAt = expiresAt;
}

async function deleteAbandonedRooms(): Promise<void> {
  const cutoff = Date.now() - MEMBER_STALE_MS;
  const col = await getRoomsCollection();
  if (col) {
    await col.deleteMany({
      members: { $not: { $elemMatch: { lastSeenAt: { $gt: cutoff } } } },
    });
    return;
  }
  const memory = getMemoryRooms();
  memory.forEach((r, code) => {
    if (!r.members.some((m) => m.lastSeenAt > cutoff)) memory.delete(code);
  });
}

// Removes members whose heartbeat stopped and hands the room to the next player if needed.
function dropStaleMembers(room: RoomRecord): RoomMemberRecord[] {
  const cutoff = Date.now() - MEMBER_STALE_MS;
  const gone = room.members.filter((m) => m.lastSeenAt <= cutoff);
  if (gone.length === 0) return gone;
  room.members = room.members.filter((m) => m.lastSeenAt > cutoff);
  for (const m of gone) appendChat(room, makeSystemMessage(`${m.name} disconnected.`));
  if (room.members.length > 0 && !room.members.some((m) => m.id === room.hostId)) {
    room.members[0].isHost = true;
    room.hostId = room.members[0].id;
  }
  return gone;
}

async function deleteRoom(code: string): Promise<void> {
  const safeCode = cleanRoomCode(code);
  const col = await getRoomsCollection();
  if (col) {
    await col.deleteOne({ code: safeCode });
    return;
  }
  getMemoryRooms().delete(safeCode);
}

async function countRooms(): Promise<number> {
  const col = await getRoomsCollection();
  if (col) return col.countDocuments({ expiresAt: { $gt: new Date() } });
  return getMemoryRooms().size;
}

async function findRoomByNameLower(nameLower: string): Promise<RoomRecord | null> {
  const col = await getRoomsCollection();
  if (col) return col.findOne({ nameLower });
  for (const r of getMemoryRooms().values()) {
    if (r.nameLower === nameLower) return r;
  }
  return null;
}

// ---------- Apinator server trigger helper ----------
async function triggerRoomEvent(code: string, name: string, payload: Record<string, unknown>): Promise<void> {
  const ap = getApinatorServer();
  if (!ap) return;
  try {
    await ap.trigger({
      name,
      channel: roomChannelName(code),
      data: JSON.stringify(payload),
    });
  } catch {
    // Non-fatal: client events & presence also carry live updates
  }
}

function makeSystemMessage(text: string): ChatMessageRecord {
  return {
    id: `sys-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    senderId: 'system',
    senderName: 'Room',
    heroId: 'lyra',
    text: cleanString(text, 240),
    timestamp: Date.now(),
    system: true,
  };
}

function appendChat(room: RoomRecord, msg: ChatMessageRecord): void {
  if (room.chat.some((existing) => existing.id === msg.id)) return;
  room.chat.push(msg);
  if (room.chat.length > 80) room.chat.splice(0, room.chat.length - 80);
}

// ---------- Action Result Types ----------
export type ApiResult = { status: number; body: Record<string, unknown> };

export async function handleCreateRoom(body: Record<string, unknown>): Promise<ApiResult> {
  await deleteAbandonedRooms();
  if ((await countRooms()) >= MAX_ROOMS) {
    return { status: 429, body: { error: 'Server room limit reached. Try again soon.' } };
  }
  const name = cleanString(body.name, 20, 'Explorer') || 'Explorer';
  const roomName = cleanRoomName(body.roomName);
  if (roomName.length < 2) {
    return {
      status: 400,
      body: { error: 'Please enter a valid Room Name (2-32 letters, numbers, or spaces).' },
    };
  }
  const existingName = await findRoomByNameLower(roomName.toLowerCase());
  if (existingName) {
    return {
      status: 409,
      body: { error: `A room named "${roomName}" already exists. Choose a different name.` },
    };
  }

  let code = generateRoomCode();
  for (let i = 0; i < 8; i++) {
    const taken = await getRoomByCode(code);
    if (!taken) break;
    code = generateRoomCode();
  }

  const maxMembers = clampInt(body.maxMembers, 2, MAX_ROOM_MEMBERS, 2);
  const heroId = safeHero(body.heroId);
  const playerId = generatePlayerId();
  const rawPassword = cleanRoomPassword(body.password);
  const pw = rawPassword.length > 0 ? hashRoomPassword(rawPassword) : null;
  const now = Date.now();
  const sysMsg = makeSystemMessage(
    `${name} created "${roomName}" (${maxMembers} players${pw ? ' · Password Protected' : ' · Open'}). Starts at Level 1.`
  );

  const room: RoomRecord = {
    code,
    name: roomName,
    nameLower: roomName.toLowerCase(),
    hostId: playerId,
    maxMembers,
    levelId: 1,
    maxUnlockedLevel: 1,
    levelStartedAt: 0,
    status: 'waiting',
    runNonce: 1,
    ...(pw ? { passwordHash: pw.hash, passwordSalt: pw.salt } : {}),
    members: [
      {
        id: playerId,
        name,
        heroId,
        isHost: true,
        ready: true,
        joinedAt: now,
        lastSeenAt: now,
      },
    ],
    chat: [sysMsg],
    createdAt: now,
    updatedAt: now,
    expiresAt: new Date(now + ROOM_TTL_MS),
  };

  await saveRoom(room);
  const sessionToken = signSessionToken(playerId, code);
  return {
    status: 201,
    body: {
      playerId,
      sessionToken,
      room: serializeRoom(room),
      chat: room.chat,
      channelName: roomChannelName(code),
    },
  };
}

export async function handleJoinRoom(body: Record<string, unknown>): Promise<ApiResult> {
  const codeInput = cleanRoomCode(body.roomCode);
  const nameInput = cleanRoomName(body.roomName);

  if (nameInput.length < 2 && codeInput.length < 4) {
    return { status: 400, body: { error: 'Enter a room name or select an open room.' } };
  }

  const name = cleanString(body.name, 20, 'Explorer') || 'Explorer';
  const heroId = safeHero(body.heroId);
  const suppliedPassword = cleanRoomPassword(body.password);

  // Retry on concurrent updates so maxMembers is strictly enforced even when two players join together.
  for (let attempt = 0; attempt < 3; attempt++) {
    let room: RoomRecord | null = null;
    if (nameInput.length >= 2) {
      room = await findRoomByNameLower(nameInput.toLowerCase());
    }
    if (!room && codeInput.length >= 4) {
      room = await getRoomByCode(codeInput);
    }
    if (!room) {
      const label = nameInput || codeInput;
      return { status: 404, body: { error: `Room "${label}" not found.` } };
    }

    const code = room.code;
    dropStaleMembers(room);
    if (room.members.length === 0) {
      await deleteRoom(code);
      return { status: 404, body: { error: `Room "${room.name}" not found.` } };
    }
    if (room.members.length >= room.maxMembers) {
      return { status: 409, body: { error: `Room "${room.name}" is full (${room.maxMembers}/${room.maxMembers}).` } };
    }
    const nameLower = name.toLowerCase();
    if (room.members.some((m) => m.name.toLowerCase() === nameLower)) {
      return { status: 409, body: { error: `A player named "${name}" is already in "${room.name}".` } };
    }

    if (room.passwordHash && room.passwordSalt) {
      if (!suppliedPassword) {
        return {
          status: 401,
          body: {
            error: `Enter the password to join "${room.name}".`,
            passwordRequired: true,
            roomName: room.name,
            roomCode: room.code,
          },
        };
      }
      if (!verifyRoomPassword(suppliedPassword, room.passwordSalt, room.passwordHash)) {
        return {
          status: 403,
          body: {
            error: 'Incorrect room password. Please try again.',
            passwordRequired: true,
            roomName: room.name,
            roomCode: room.code,
          },
        };
      }
    }

    const playerId = generatePlayerId();
    const now = Date.now();
    room.members.push({
      id: playerId,
      name,
      heroId,
      isHost: false,
      ready: false,
      joinedAt: now,
      lastSeenAt: now,
    });

    const joinMsg = makeSystemMessage(`${name} joined as ${heroId.toUpperCase()}.`);
    appendChat(room, joinMsg);

    if (room.status === 'waiting' && room.members.length >= room.maxMembers) {
      appendChat(room, makeSystemMessage('Room is full — ready up and let the host start!'));
    }

    const saved = await saveRoomIfUnchanged(room);
    if (!saved) continue;

    const serialized = serializeRoom(room);
    await triggerRoomEvent(code, 'room:updated', { room: serialized, joinedId: playerId });
    await triggerRoomEvent(code, 'chat:message', { message: joinMsg });

    const sessionToken = signSessionToken(playerId, code);
    return {
      status: 200,
      body: {
        playerId,
        sessionToken,
        room: serialized,
        chat: room.chat,
        channelName: roomChannelName(code),
      },
    };
  }

  return { status: 409, body: { error: 'Room updated by another player. Please try joining again.' } };
}

export async function handleAuthenticatedRoomAction(
  action: string,
  body: Record<string, unknown>,
  token: string | null
): Promise<ApiResult> {
  const session = verifySessionToken(token);
  if (!session) {
    return { status: 401, body: { error: 'Unauthorized room session.' } };
  }
  const room = await getRoomByCode(session.code);
  if (!room) {
    // During an outage the in-memory fallback is empty; don't tell players their room is gone.
    if (Date.now() < (globalStore.__snowSurpriseMongoRetryAfter ?? 0)) {
      return { status: 503, body: { error: 'Room storage is temporarily unavailable.' } };
    }
    return { status: 404, body: { error: 'Room no longer exists.' } };
  }
  const member = room.members.find((m) => m.id === session.pid);
  if (!member) {
    return { status: 403, body: { error: 'Player is not a member of this room.' } };
  }
  member.lastSeenAt = Date.now();

  if (dropStaleMembers(room).length > 0 && (await saveRoomIfUnchanged(room))) {
    await triggerRoomEvent(room.code, 'room:updated', { room: serializeRoom(room) });
  }

  if (action === 'heartbeat') {
    await touchMember(room.code, member.id);
    return { status: 200, body: { ok: true } };
  }

  if (action === 'resume') {
    await touchMember(room.code, member.id);
    return {
      status: 200,
      body: {
        ok: true,
        playerId: member.id,
        room: serializeRoom(room),
        chat: room.chat,
        channelName: roomChannelName(room.code),
      },
    };
  }

  if (action === 'kick') {
    if (room.hostId !== member.id) {
      return { status: 403, body: { error: 'Only the host can kick players.' } };
    }
    const targetId = cleanString(body.targetId, 64);
    if (!targetId) return { status: 400, body: { error: 'Missing player ID.' } };
    if (targetId === member.id) {
      return { status: 400, body: { error: 'Host cannot kick themselves.' } };
    }
    const target = room.members.find((m) => m.id === targetId);
    if (!target) {
      return { status: 404, body: { error: 'Player not found in this room.' } };
    }
    room.members = room.members.filter((m) => m.id !== targetId);
    const kickMsg = makeSystemMessage(`${target.name} was removed by the host.`);
    appendChat(room, kickMsg);
    await saveRoom(room);
    const serialized = serializeRoom(room);
    await triggerRoomEvent(room.code, 'room:updated', {
      room: serialized,
      leftId: targetId,
      kickedId: targetId,
    });
    await triggerRoomEvent(room.code, 'chat:message', { message: kickMsg });
    await triggerRoomEvent(room.code, 'member:kicked', {
      targetId,
      targetName: target.name,
    });
    return { status: 200, body: { ok: true, room: serialized, kickedId: targetId } };
  }

  if (action === 'leave') {
    room.members = room.members.filter((m) => m.id !== member.id);
    if (room.members.length === 0) {
      await deleteRoom(room.code);
      return { status: 200, body: { ok: true, deleted: true } };
    }
    if (room.hostId === member.id) {
      room.members[0].isHost = true;
      room.hostId = room.members[0].id;
    }
    const leftMsg = makeSystemMessage(`${member.name} left the room.`);
    appendChat(room, leftMsg);
    await saveRoom(room);
    const serialized = serializeRoom(room);
    await triggerRoomEvent(room.code, 'room:updated', { room: serialized, leftId: member.id });
    await triggerRoomEvent(room.code, 'chat:message', { message: leftMsg });
    return { status: 200, body: { ok: true } };
  }

  if (action === 'hero') {
    member.heroId = safeHero(body.heroId);
    await saveRoom(room);
    const serialized = serializeRoom(room);
    await triggerRoomEvent(room.code, 'room:updated', { room: serialized });
    return { status: 200, body: { room: serialized } };
  }

  if (action === 'ready') {
    member.ready = Boolean(body.ready);
    const allReady = room.members.length >= 2 && room.members.every((m) => Boolean(m.ready ?? m.isHost));
    let readyNotice: ChatMessageRecord | null = null;
    if (allReady && room.status === 'waiting') {
      readyNotice = makeSystemMessage('Everyone is ready! Host can start now.');
      appendChat(room, readyNotice);
    }
    await saveRoom(room);
    const serialized = serializeRoom(room);
    await triggerRoomEvent(room.code, 'room:updated', { room: serialized });
    if (readyNotice) {
      await triggerRoomEvent(room.code, 'chat:message', { message: readyNotice });
    }
    return { status: 200, body: { room: serialized } };
  }

  if (action === 'setLevel') {
    if (room.hostId !== member.id) {
      return { status: 403, body: { error: 'Only the host can change the level.' } };
    }
    const requested = clampInt(body.levelId, 1, 20, room.levelId);
    if (requested > room.maxUnlockedLevel) {
      return {
        status: 400,
        body: { error: `Complete Level ${requested - 1} first to unlock Level ${requested}.` },
      };
    }
    room.levelId = requested;
    room.runNonce += 1;
    await saveRoom(room);
    const serialized = serializeRoom(room);
    await triggerRoomEvent(room.code, 'room:updated', { room: serialized });
    return { status: 200, body: { room: serialized } };
  }

  if (action === 'start') {
    if (room.hostId !== member.id) {
      return { status: 403, body: { error: 'Only the host can start the room.' } };
    }
    if (body.levelId !== undefined) {
      const requested = clampInt(body.levelId, 1, 20, room.levelId);
      if (requested > room.maxUnlockedLevel) {
        return {
          status: 400,
          body: { error: `Complete Level ${requested - 1} first to unlock Level ${requested}.` },
        };
      }
      room.levelId = requested;
    }
    room.status = 'playing';
    room.levelStartedAt = Date.now();
    room.runNonce += 1;
    const msg = makeSystemMessage(`Starting Level ${room.levelId}!`);
    appendChat(room, msg);
    await saveRoom(room);
    const serialized = serializeRoom(room);
    await triggerRoomEvent(room.code, 'chat:message', { message: msg });
    await triggerRoomEvent(room.code, 'room:started', {
      room: serialized,
      levelId: room.levelId,
      runNonce: room.runNonce,
    });
    return { status: 200, body: { room: serialized } };
  }

  if (action === 'complete') {
    const completedLevel = clampInt(body.levelId, 1, 20, room.levelId);
    if (completedLevel !== room.levelId) {
      return { status: 400, body: { error: 'Level mismatch.' } };
    }
    if (room.levelStartedAt && Date.now() - room.levelStartedAt < 3000) {
      return { status: 400, body: { error: 'Level cleared too quickly.' } };
    }
    let msgText = `Team cleared Level ${completedLevel}!`;
    if (completedLevel >= room.maxUnlockedLevel && completedLevel < 20) {
      room.maxUnlockedLevel = completedLevel + 1;
      msgText = `Team cleared Level ${completedLevel}! Level ${room.maxUnlockedLevel} is now unlocked!`;
    }
    const msg = makeSystemMessage(msgText);
    appendChat(room, msg);
    await saveRoom(room);
    const serialized = serializeRoom(room);
    await triggerRoomEvent(room.code, 'room:updated', { room: serialized });
    await triggerRoomEvent(room.code, 'chat:message', { message: msg });
    await triggerRoomEvent(room.code, 'level:complete', {
      levelId: completedLevel,
      maxUnlockedLevel: room.maxUnlockedLevel,
    });
    return { status: 200, body: { room: serialized } };
  }

  if (action === 'chat') {
    const text = cleanString(body.text, 240);
    if (!text) return { status: 400, body: { error: 'Empty message.' } };
    const rawClientMsgId = typeof body.clientMsgId === 'string' ? body.clientMsgId.trim() : '';
    const clientMsgId = /^msg-[A-Za-z0-9_-]{4,48}$/.test(rawClientMsgId) ? rawClientMsgId : '';
    const chatMsg: ChatMessageRecord = {
      id: clientMsgId || `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      senderId: member.id,
      senderName: member.name,
      heroId: member.heroId,
      text,
      timestamp: Date.now(),
    };
    appendChat(room, chatMsg);
    await saveRoom(room);
    await triggerRoomEvent(room.code, 'chat:message', { message: chatMsg });
    return { status: 200, body: { message: chatMsg } };
  }

  return { status: 400, body: { error: 'Unknown room action.' } };
}

export async function handleApinatorAuth(
  socketIdRaw: unknown,
  channelNameRaw: unknown,
  token: string | null
): Promise<ApiResult> {
  const key = process.env.APINATOR_KEY?.trim();
  const secret = process.env.APINATOR_SECRET?.trim();
  if (!key || !secret) {
    return {
      status: 503,
      body: { error: 'Apinator server credentials are not configured (APINATOR_KEY / APINATOR_SECRET).' },
    };
  }
  const socketId = typeof socketIdRaw === 'string' ? socketIdRaw.trim() : '';
  const channelName = typeof channelNameRaw === 'string' ? channelNameRaw.trim() : '';
  if (!/^[A-Za-z0-9._:-]{4,80}$/.test(socketId)) {
    return { status: 400, body: { error: 'Invalid socket_id.' } };
  }
  const chMatch = channelName.match(/^presence-room-([A-Z0-9]{4,8})$/);
  if (!chMatch) {
    return { status: 403, body: { error: 'Channel not allowed.' } };
  }
  const code = chMatch[1];

  const session = verifySessionToken(token);
  if (!session || session.code !== code) {
    return { status: 401, body: { error: 'Unauthorized channel subscription.' } };
  }
  const room = await getRoomByCode(code);
  if (!room) {
    return { status: 404, body: { error: 'Room not found.' } };
  }
  const member = room.members.find((m) => m.id === session.pid);
  if (!member) {
    return { status: 403, body: { error: 'Not a member of this room.' } };
  }

  const channelData = JSON.stringify({
    user_id: member.id,
    user_info: {
      name: member.name,
      heroId: member.heroId,
      isHost: member.isHost,
    },
  });

  const authResponse = authenticateChannel(secret, key, socketId, channelName, channelData);
  return { status: 200, body: authResponse as unknown as Record<string, unknown> };
}

async function getPlayerNamesCollection(): Promise<Collection<PlayerNameRecord> | null> {
  const roomsCol = await getRoomsCollection();
  if (!roomsCol) return null;
  const client = await globalStore.__snowSurpriseMongoClientPromise;
  if (!client) return null;
  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'snow_surprise';
  const col = client.db(dbName).collection<PlayerNameRecord>('player_names');
  if (!globalStore.__snowSurpriseMongoNamesIndexesReady) {
    globalStore.__snowSurpriseMongoNamesIndexesReady = true;
    await col.createIndex({ nameLower: 1 }, { unique: true }).catch(() => {});
    await col.createIndex({ deviceId: 1 }, { unique: true }).catch(() => {});
  }
  return col;
}

export async function handleClaimPlayerName(body: Record<string, unknown>): Promise<ApiResult> {
  const name = cleanPlayerName(body.name);
  const deviceId = cleanDeviceId(body.deviceId);
  if (name.length < 2) {
    return { status: 400, body: { error: 'Please enter a name (2-20 letters or numbers).' } };
  }
  if (deviceId.length < 8) {
    return { status: 400, body: { error: 'Invalid player session ID.' } };
  }
  const nameLower = name.toLowerCase();
  const col = await getPlayerNamesCollection();

  if (col) {
    // Once a device claims a name, it remains static permanently.
    const existingByDevice = await col.findOne({ deviceId });
    if (existingByDevice) {
      return {
        status: 200,
        body: { name: existingByDevice.name, locked: true },
      };
    }
    const existingByName = await col.findOne({ nameLower });
    if (existingByName) {
      return {
        status: 409,
        body: { error: `"${name}" is already taken. Choose another unique name.` },
      };
    }
    try {
      await col.insertOne({
        name,
        nameLower,
        deviceId,
        createdAt: Date.now(),
      });
      return { status: 200, body: { name, locked: true } };
    } catch (err) {
      const code = (err as { code?: number })?.code;
      if (code === 11000) {
        const recheckDevice = await col.findOne({ deviceId });
        if (recheckDevice) {
          return { status: 200, body: { name: recheckDevice.name, locked: true } };
        }
        return {
          status: 409,
          body: { error: `"${name}" is already taken. Choose another unique name.` },
        };
      }
      throw err;
    }
  }

  const mem = getMemoryPlayerNames();
  for (const rec of mem.values()) {
    if (rec.deviceId === deviceId) {
      return { status: 200, body: { name: rec.name, locked: true } };
    }
  }
  if (mem.has(nameLower)) {
    return {
      status: 409,
      body: { error: `"${name}" is already taken. Choose another unique name.` },
    };
  }
  mem.set(nameLower, {
    name,
    nameLower,
    deviceId,
    createdAt: Date.now(),
  });
  return { status: 200, body: { name, locked: true } };
}

// ---------- Speedrun Leaderboards (Global & Room per level) ----------
const LEADERBOARD_MAX_MEMORY_ENTRIES = 2000;
const LEADERBOARD_MIN_MS = 5_000;
const LEADERBOARD_MAX_MS = 3_600_000;

async function getLeaderboardCollection(): Promise<Collection<LeaderboardEntryRecord> | null> {
  const roomsCol = await getRoomsCollection();
  if (!roomsCol) return null;
  const client = await globalStore.__snowSurpriseMongoClientPromise;
  if (!client) return null;
  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'snow_surprise';
  const col = client.db(dbName).collection<LeaderboardEntryRecord>('leaderboards');
  if (!globalStore.__snowSurpriseMongoLeaderboardIndexesReady) {
    globalStore.__snowSurpriseMongoLeaderboardIndexesReady = true;
    await col.createIndex({ id: 1 }, { unique: true }).catch(() => {});
    await col.createIndex({ levelId: 1, elapsedMs: 1, deaths: 1 }).catch(() => {});
    await col.createIndex({ roomCode: 1, levelId: 1, elapsedMs: 1 }).catch(() => {});
  }
  return col;
}

function isBetterRun(
  elapsedMs: number,
  deaths: number,
  stars: number,
  existing: LeaderboardEntryRecord
): boolean {
  if (elapsedMs < existing.elapsedMs) return true;
  if (elapsedMs === existing.elapsedMs && deaths < existing.deaths) return true;
  if (elapsedMs === existing.elapsedMs && deaths === existing.deaths && stars > existing.stars) return true;
  return false;
}

export async function handleSubmitLeaderboard(body: Record<string, unknown>): Promise<ApiResult> {
  const levelId = clampInt(body.levelId, 1, 20, 0);
  if (levelId < 1 || levelId > 20) {
    return { status: 400, body: { error: 'Invalid level ID.' } };
  }
  const mode: 'solo' | 'coop' = body.mode === 'coop' ? 'coop' : 'solo';
  const elapsedMs = Math.round(Number(body.elapsedMs));
  if (!Number.isFinite(elapsedMs) || elapsedMs < LEADERBOARD_MIN_MS || elapsedMs > LEADERBOARD_MAX_MS) {
    return { status: 400, body: { error: 'Invalid completion time.' } };
  }
  const deaths = clampInt(body.deaths, 0, 999, 0);
  const stars = clampInt(body.stars, 1, 3, 1) as 1 | 2 | 3;
  const playerName = cleanPlayerName(body.playerName);
  if (playerName.length < 2) {
    return { status: 400, body: { error: 'Valid player name required.' } };
  }
  const heroId = safeHero(body.heroId);
  const roomCode = mode === 'coop' ? cleanRoomCode(body.roomCode) : '';
  const membersRaw = Array.isArray(body.members) ? body.members : [];
  const members = membersRaw
    .map((m) => cleanPlayerName(m))
    .filter((m) => m.length >= 2)
    .slice(0, MAX_ROOM_MEMBERS);
  const playerNameLower = playerName.toLowerCase();
  const id = `${levelId}:${mode}:${roomCode || 'global'}:${playerNameLower}`;
  const now = Date.now();

  const record: LeaderboardEntryRecord = {
    id,
    levelId,
    mode,
    roomCode,
    playerName,
    playerNameLower,
    heroId,
    elapsedMs,
    deaths,
    stars,
    members: members.length > 0 ? members : [playerName],
    createdAt: now,
    updatedAt: now,
  };

  const col = await getLeaderboardCollection();
  if (col) {
    const existing = await col.findOne({ id });
    if (!existing) {
      await col.insertOne(record);
      return { status: 200, body: { ok: true, improved: true, entry: record } };
    }
    if (isBetterRun(elapsedMs, deaths, stars, existing)) {
      await col.updateOne(
        { id },
        {
          $set: {
            heroId,
            elapsedMs,
            deaths,
            stars,
            members: record.members,
            updatedAt: now,
          },
        }
      );
      return { status: 200, body: { ok: true, improved: true, entry: { ...existing, ...record, createdAt: existing.createdAt } } };
    }
    return { status: 200, body: { ok: true, improved: false, entry: existing } };
  }

  const mem = getMemoryLeaderboard();
  const existing = mem.get(id);
  if (!existing || isBetterRun(elapsedMs, deaths, stars, existing)) {
    mem.set(id, existing ? { ...record, createdAt: existing.createdAt } : record);
    if (mem.size > LEADERBOARD_MAX_MEMORY_ENTRIES) {
      const oldestKey = mem.keys().next().value;
      if (oldestKey) mem.delete(oldestKey);
    }
    return { status: 200, body: { ok: true, improved: true, entry: mem.get(id) } };
  }
  return { status: 200, body: { ok: true, improved: false, entry: existing } };
}

export async function handleGetLeaderboard(params: {
  levelId?: unknown;
  scope?: unknown;
  roomCode?: unknown;
}): Promise<ApiResult> {
  const levelId = clampInt(params.levelId, 1, 20, 1);
  const scope: 'global' | 'room' = params.scope === 'room' ? 'room' : 'global';
  const roomCode = scope === 'room' ? cleanRoomCode(params.roomCode) : '';

  if (scope === 'room' && !roomCode) {
    return { status: 200, body: { levelId, scope, roomCode: '', entries: [] } };
  }

  const col = await getLeaderboardCollection();
  let rows: LeaderboardEntryRecord[] = [];
  if (col) {
    const query = scope === 'room' ? { levelId, roomCode } : { levelId };
    rows = await col
      .find(query)
      .sort({ elapsedMs: 1, deaths: 1, stars: -1, updatedAt: 1 })
      .limit(20)
      .toArray();
  } else {
    const mem = getMemoryLeaderboard();
    rows = Array.from(mem.values())
      .filter((r) => r.levelId === levelId && (scope === 'global' || r.roomCode === roomCode))
      .sort((a, b) => {
        if (a.elapsedMs !== b.elapsedMs) return a.elapsedMs - b.elapsedMs;
        if (a.deaths !== b.deaths) return a.deaths - b.deaths;
        if (a.stars !== b.stars) return b.stars - a.stars;
        return a.updatedAt - b.updatedAt;
      })
      .slice(0, 20);
  }

  return {
    status: 200,
    body: {
      levelId,
      scope,
      roomCode,
      entries: rows.map((r) => ({
        id: r.id,
        levelId: r.levelId,
        mode: r.mode,
        roomCode: r.roomCode,
        playerName: r.playerName,
        heroId: r.heroId,
        elapsedMs: r.elapsedMs,
        deaths: r.deaths,
        stars: r.stars,
        members: r.members,
        updatedAt: r.updatedAt,
      })),
    },
  };
}

