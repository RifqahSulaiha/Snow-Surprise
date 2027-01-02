import {
  Apinator,
  Channel,
  ConnectionState as ApinatorConnectionState,
  PresenceChannel,
} from '@apinator/client';
import { HeroId } from './characters';
import { createRateLimiter, shouldBroadcastState } from './rateLimit';

export type RealtimeConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface RemotePlayerSnapshot {
  id: string;
  name: string;
  heroId: HeroId;
  isHost: boolean;
  speaking: boolean;
  state: {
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
  } | null;
}

export interface RoomWorldState {
  activatedSwitches: string[];
  brokenTargets: string[];
  disabledTurrets: string[];
  collectedItems: string[];
  openedSurprises: string[];
  lockedBlocks: string[];
  bossHits: number;
}

export interface RoomSnapshot {
  code: string;
  name: string;
  hostId: string;
  maxMembers: number;
  levelId: number;
  maxUnlockedLevel: number;
  status: 'waiting' | 'playing';
  runNonce: number;
  hasPassword?: boolean;
  members: RemotePlayerSnapshot[];
  worldState: RoomWorldState;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  heroId: HeroId;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface RemoteShotEvent {
  playerId: string;
  heroId: HeroId;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface LevelRestartEvent {
  levelId: number;
  runNonce: number;
  victimId: string;
  victimName: string;
  cause: string;
  deathKind: string;
}

export interface WorldEventMessage {
  senderId: string;
  kind: 'switch' | 'target' | 'turret' | 'collectible' | 'surprise' | 'block' | 'bossHit' | 'coopUnlock' | 'coopBridge';
  id: string;
  value?: number;
}

export interface LeaderboardEntry {
  id: string;
  levelId: number;
  mode: 'solo' | 'coop';
  roomCode: string;
  playerName: string;
  heroId: HeroId;
  elapsedMs: number;
  deaths: number;
  stars: 1 | 2 | 3;
  members: string[];
  updatedAt: number;
}

export interface MultiplayerCallbacks {
  onRoomUpdate?: (room: RoomSnapshot | null, selfId: string | null) => void;
  onRoomStarted?: (room: RoomSnapshot, levelId: number, runNonce: number) => void;
  onRoomResumed?: (room: RoomSnapshot) => void;
  onKicked?: (message: string) => void;
  onRoomError?: (message: string) => void;
  onPasswordRequired?: (info: { roomName: string; roomCode?: string; error: string }) => void;
  onChatMessage?: (msg: ChatMessage) => void;
  onChatHistory?: (msgs: ChatMessage[]) => void;
  onPlayerState?: (
    playerId: string,
    name: string,
    state: NonNullable<RemotePlayerSnapshot['state']>
  ) => void;
  onPlayerShoot?: (evt: RemoteShotEvent) => void;
  onWorldEvent?: (evt: WorldEventMessage) => void;
  onLevelRestart?: (evt: LevelRestartEvent) => void;
  onLevelComplete?: (levelId: number) => void;
  onConnectionChange?: (connected: boolean, status: RealtimeConnectionStatus) => void;
  onPendingChange?: (pending: 'create' | 'join' | null) => void;
  onMicStateChange?: (
    enabled: boolean,
    muted: boolean,
    speaking: boolean,
    error: string | null
  ) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

const HEARTBEAT_MS = 20_000;
const HERO_UPDATE_DELAY_MS = 400;
const SERVER_BACKOFF_MS = 15_000;

// Kept below the server's per-IP limits so normal play never reaches them.
const apiLimiter = createRateLimiter(30, 60_000);
const createLimiter = createRateLimiter(3, 60_000);
const joinLimiter = createRateLimiter(6, 60_000);
const chatLimiter = createRateLimiter(5, 10_000);
// Dropping these would strand a player or lose progress, so they are never limited here.
const ESSENTIAL_ACTIONS = new Set(['heartbeat', 'complete']);

function waitMessage(ms: number): string {
  return `Too many requests. Try again in ${Math.max(1, Math.ceil(ms / 1000))}s.`;
}

const VALID_HERO_IDS = new Set<HeroId>(['lyra', 'kael', 'vex', 'torin']);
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
const VALID_WORLD_KINDS = new Set([
  'switch',
  'target',
  'turret',
  'collectible',
  'surprise',
  'block',
  'bossHit',
  'coopUnlock',
  'coopBridge',
]);

const ROOM_SESSION_KEY = 'snow_surprise_room_session_v1';

interface SavedRoomSession {
  sessionToken: string;
  playerId: string;
  roomCode: string;
  name: string;
  heroId: HeroId;
  savedAt: number;
}

function saveRoomSession(data: SavedRoomSession): void {
  try {
    window.sessionStorage.setItem(ROOM_SESSION_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

function loadRoomSession(): SavedRoomSession | null {
  try {
    const raw = window.sessionStorage.getItem(ROOM_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedRoomSession>;
    if (
      !parsed.sessionToken ||
      !parsed.playerId ||
      !parsed.roomCode ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    // Expire saved session after 2 hours
    if (Date.now() - parsed.savedAt > 2 * 60 * 60 * 1000) {
      clearRoomSession();
      return null;
    }
    return {
      sessionToken: String(parsed.sessionToken),
      playerId: String(parsed.playerId),
      roomCode: String(parsed.roomCode),
      name: String(parsed.name || 'Explorer'),
      heroId: safeHero(parsed.heroId),
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

function clearRoomSession(): void {
  try {
    window.sessionStorage.removeItem(ROOM_SESSION_KEY);
  } catch {
    // Ignore
  }
}

function safeHero(v: unknown): HeroId {
  return typeof v === 'string' && VALID_HERO_IDS.has(v as HeroId) ? (v as HeroId) : 'lyra';
}

function clampNum(v: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanText(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
}

export function getRealtimeKey(): string {
  return ((import.meta.env.VITE_REALTIME_KEY as string | undefined) || '').trim();
}

export function getRealtimeCluster(): string {
  return ((import.meta.env.VITE_REALTIME_CLUSTER as string | undefined) || 'us').trim() || 'us';
}

export function isApinatorKeyConfigured(): boolean {
  return getRealtimeKey().length > 0;
}

export function getApiBaseUrl(): string {
  const raw = ((import.meta.env.VITE_API_URL as string | undefined) || '').trim();
  return raw.replace(/\/+$/, '').replace(/\/api$/i, '');
}

function roomChannelName(code: string): string {
  return `presence-room-${code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}`;
}

// Keep a single module-level Apinator client to avoid duplicate connections in React Strict Mode.
let sharedClient: Apinator | null = null;
let sharedClientKey = '';
let sharedClientCluster = '';
const sharedAuthHeaders: Record<string, string> = {};

function getOrCreateApinatorClient(): Apinator | null {
  const appKey = getRealtimeKey();
  if (!appKey) return null;
  const cluster = getRealtimeCluster();
  if (sharedClient && sharedClientKey === appKey && sharedClientCluster === cluster) {
    return sharedClient;
  }
  if (sharedClient) {
    try {
      sharedClient.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
  sharedClientKey = appKey;
  sharedClientCluster = cluster;
  sharedClient = new Apinator({
    appKey,
    cluster,
    authEndpoint: `${getApiBaseUrl()}/api/apinator/auth`,
    authHeaders: sharedAuthHeaders,
    authEncoding: 'json',
    enableReconnect: true,
    maxReconnectAttempts: 10,
  });
  return sharedClient;
}

export class MultiplayerClient {
  private client: Apinator | null = null;
  private channel: PresenceChannel | null = null;
  private subscribedChannelName: string | null = null;
  private pendingChannelName: string | null = null;
  private stateHandler: ((data: unknown) => void) | null = null;
  private hasConnectedOnce = false;
  private status: RealtimeConnectionStatus = 'disconnected';
  private disposed = false;

  private selfId: string | null = null;
  private selfName = 'Explorer';
  private selfHero: HeroId = 'lyra';
  private sessionToken: string | null = null;
  private room: RoomSnapshot | null = null;
  private callbacks: MultiplayerCallbacks = {};
  private actionPending: 'create' | 'join' | null = null;
  private presenceIds = new Set<string>();
  private lastStateBroadcast: { key: string; at: number } | null = null;
  private heartbeatTimer: number | null = null;
  private heroTimer: number | null = null;
  private serverBlockedUntil = 0;

  // Real WebRTC Voice Chat state
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private micEnabled = false;
  private micMuted = false;
  private speaking = false;
  private micError: string | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private speakTimer: number | null = null;

  public setCallbacks(cbs: MultiplayerCallbacks): void {
    this.callbacks = cbs;
  }

  public getSelfId(): string | null {
    return this.selfId;
  }

  public getRoom(): RoomSnapshot | null {
    return this.room;
  }

  public getSessionToken(): string | null {
    return this.sessionToken;
  }

  public getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.status === 'connected';
  }

  public isSpeaking(): boolean {
    return this.speaking && this.micEnabled && !this.micMuted;
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    this.status = next;
    this.callbacks.onConnectionChange?.(next === 'connected', next);
  }

  private setActionPending(next: 'create' | 'join' | null): void {
    this.actionPending = next;
    this.callbacks.onPendingChange?.(next);
  }

  public connect(): void {
    if (this.disposed) return;
    if (!isApinatorKeyConfigured()) {
      this.setStatus('disconnected');
      return;
    }

    const client = getOrCreateApinatorClient();
    if (!client) {
      this.setStatus('disconnected');
      return;
    }
    this.client = client;

    if (!this.stateHandler) {
      this.stateHandler = (raw: unknown) => {
        if (this.disposed) return;
        const states = (raw || {}) as { current?: ApinatorConnectionState };
        const current = states.current;
        if (current === 'connected') {
          this.hasConnectedOnce = true;
          this.setStatus('connected');
          if (this.pendingChannelName && !this.subscribedChannelName) {
            const toSub = this.pendingChannelName;
            this.pendingChannelName = null;
            this.subscribeRoomChannel(toSub);
          }
        } else if (current === 'connecting') {
          this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
        } else if (current === 'disconnected') {
          this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'disconnected');
        } else if (current === 'unavailable') {
          this.setStatus('disconnected');
        } else {
          this.setStatus('connecting');
        }
      };
      client.bind('state_change', this.stateHandler);
    }

    if (client.state === 'connected') {
      this.hasConnectedOnce = true;
      this.setStatus('connected');
    } else if (client.state === 'connecting') {
      this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
    } else {
      this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
      client.connect();
    }
  }

  public retryNow(): void {
    if (!isApinatorKeyConfigured()) {
      this.setStatus('disconnected');
      this.callbacks.onRoomError?.(
        'Missing VITE_REALTIME_KEY environment variable. Add your Apinator App Key in Vercel and redeploy.'
      );
      return;
    }
    const client = getOrCreateApinatorClient();
    if (!client) return;
    this.client = client;
    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
    try {
      client.disconnect();
    } catch {
      // Ignore
    }
    client.connect();
  }

  private async apiPost(payload: Record<string, unknown>): Promise<{
    ok: boolean;
    status: number;
    data: Record<string, unknown>;
  }> {
    const action = String(payload.action);
    if (!ESSENTIAL_ACTIONS.has(action)) {
      const limiter =
        action === 'create' ? createLimiter : action === 'join' ? joinLimiter : apiLimiter;
      const blockedMs = this.serverBlockedUntil - Date.now();
      if (blockedMs > 0 || !limiter.tryAcquire()) {
        const error = waitMessage(Math.max(blockedMs, limiter.retryAfterMs()));
        return { ok: false, status: 429, data: { error } };
      }
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.sessionToken) {
      headers.Authorization = `Bearer ${this.sessionToken}`;
    }
    const res = await fetch(`${getApiBaseUrl()}/api/rooms`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (res.status === 429) this.serverBlockedUntil = Date.now() + SERVER_BACKOFF_MS;
    let data: Record<string, unknown> = {};
    try {
      const json = await res.json();
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        data = json as Record<string, unknown>;
      }
    } catch {
      // Ignore JSON parse failure
    }
    return { ok: res.ok, status: res.status, data };
  }

  private startPresence(): void {
    this.stopPresence();
    this.heartbeatTimer = window.setInterval(this.sendHeartbeat, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pagehide', this.handlePageHide);
  }

  private stopPresence(): void {
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    if (this.heroTimer !== null) window.clearTimeout(this.heroTimer);
    this.heartbeatTimer = null;
    this.heroTimer = null;
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('pagehide', this.handlePageHide);
  }

  private handleVisibility = (): void => {
    if (!document.hidden) this.sendHeartbeat();
  };

  // Keep sessionToken in sessionStorage on pagehide so a refresh/brief drop can reconnect cleanly.
  // Server-side stale heartbeat cleanup frees slots automatically if the user never returns.
  private handlePageHide = (): void => {
    this.stopPresence();
    this.unsubscribeCurrentChannel();
  };

  private sendHeartbeat = async (): Promise<void> => {
    const token = this.sessionToken;
    if (!token) return;
    try {
      const { status } = await this.apiPost({ action: 'heartbeat' });
      if ([401, 403, 404].includes(status) && this.sessionToken === token) {
        this.clearLocalRoomState();
        this.callbacks.onRoomError?.('You were disconnected from the room. Join again to continue.');
      }
    } catch {
      // Offline: the next heartbeat retries
    }
  };

  private unsubscribeCurrentChannel(): void {
    if (this.channel) {
      this.channel.unbindAll();
    }
    if (this.client && this.subscribedChannelName) {
      try {
        this.client.unsubscribe(this.subscribedChannelName);
      } catch {
        // Ignore cleanup errors
      }
    }
    this.channel = null;
    this.subscribedChannelName = null;
    this.pendingChannelName = null;
    this.presenceIds.clear();
  }

  private subscribeRoomChannel(channelName: string): void {
    if (!this.client) {
      this.connect();
    }
    if (!this.client) {
      this.callbacks.onRoomError?.(
        'Apinator realtime key is missing (VITE_REALTIME_KEY). Lobby saved, but live sync requires VITE_REALTIME_KEY.'
      );
      return;
    }

    if (this.sessionToken) {
      sharedAuthHeaders.Authorization = `Bearer ${this.sessionToken}`;
    }

    if (this.subscribedChannelName === channelName && this.channel) {
      return;
    }

    this.unsubscribeCurrentChannel();

    if (this.client.state !== 'connected') {
      this.pendingChannelName = channelName;
      if (this.client.state !== 'connecting') {
        this.client.connect();
      }
      return;
    }

    const ch = this.client.subscribe(channelName) as PresenceChannel;
    this.channel = ch;
    this.subscribedChannelName = channelName;
    this.bindChannelEvents(ch);
  }

  private syncPresenceMembers(ch: PresenceChannel): void {
    if (!this.room) return;
    const members = ch.getMembers();
    if (members.length === 0) return;
    const nextIds = new Set<string>();
    const merged: RemotePlayerSnapshot[] = [];
    for (const m of members) {
      const uid = String(m.user_id || '');
      if (!uid || nextIds.has(uid)) continue;
      nextIds.add(uid);
      const existing = this.room.members.find((x) => x.id === uid);
      const info = (m.user_info || {}) as Record<string, unknown>;
      merged.push({
        id: uid,
        name: cleanText(info.name, 20) || existing?.name || 'Explorer',
        heroId: safeHero(info.heroId ?? existing?.heroId),
        isHost: uid === this.room.hostId || Boolean(info.isHost),
        speaking: existing?.speaking ?? false,
        state: existing?.state ?? null,
      });
    }
    if (merged.length > 0) {
      this.presenceIds = nextIds;
      this.room = { ...this.room, members: merged };
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
    }
  }

  private bindChannelEvents(ch: Channel): void {
    const pch = ch as PresenceChannel;

    // Apinator system presence events
    pch.bind('realtime:subscription_succeeded', () => {
      this.syncPresenceMembers(pch);
      if (this.micEnabled) {
        this.ensurePeerConnections();
      }
    });

    pch.bind('realtime:subscription_error', (errData: unknown) => {
      const msg =
        errData && typeof errData === 'object' && 'error' in errData
          ? String((errData as { error?: unknown }).error || 'Channel authorization failed.')
          : 'Could not authorize multiplayer room channel.';
      this.callbacks.onRoomError?.(msg);
    });

    pch.bind('realtime:member_added', (raw: unknown) => {
      if (!this.room || !raw || typeof raw !== 'object') return;
      const m = raw as { user_id?: unknown; user_info?: Record<string, unknown> };
      const uid = String(m.user_id || '');
      if (!uid || this.presenceIds.has(uid)) return;
      this.presenceIds.add(uid);
      const info = m.user_info || {};
      if (!this.room.members.some((x) => x.id === uid)) {
        const nextMembers: RemotePlayerSnapshot[] = [
          ...this.room.members,
          {
            id: uid,
            name: cleanText(info.name, 20) || 'Explorer',
            heroId: safeHero(info.heroId),
            isHost: uid === this.room.hostId || Boolean(info.isHost),
            speaking: false,
            state: null,
          },
        ];
        this.room = { ...this.room, members: nextMembers };
        this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      }
      if (this.micEnabled && uid !== this.selfId) {
        this.initiateCall(uid);
      }
    });

    pch.bind('realtime:member_removed', (raw: unknown) => {
      if (!this.room || !raw || typeof raw !== 'object') return;
      const m = raw as { user_id?: unknown };
      const uid = String(m.user_id || '');
      if (!uid) return;
      this.presenceIds.delete(uid);
      this.closePeer(uid);
      const remaining = this.room.members.filter((x) => x.id !== uid);
      this.room = { ...this.room, members: remaining };
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
    });

    // Server-triggered authoritative room events
    ch.bind('room:updated', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as { room?: RoomSnapshot; joinedId?: string; leftId?: string };
      if (data.leftId) this.closePeer(data.leftId);
      if (data.room && data.room.code === this.room?.code) {
        this.room = data.room;
        this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      }
      if (this.micEnabled && data.joinedId && data.joinedId !== this.selfId) {
        this.initiateCall(data.joinedId);
      }
    });

    ch.bind('room:started', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as { room?: RoomSnapshot; levelId?: number; runNonce?: number };
      if (data.room) this.room = data.room;
      if (!this.room) return;
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      this.callbacks.onRoomStarted?.(
        this.room,
        clampInt(data.levelId ?? this.room.levelId, 1, 20, this.room.levelId),
        Number(data.runNonce ?? this.room.runNonce)
      );
      if (this.micEnabled) this.ensurePeerConnections();
    });

    ch.bind('chat:message', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as { message?: ChatMessage };
      if (data.message && typeof data.message.text === 'string') {
        this.callbacks.onChatMessage?.(data.message);
      }
    });

    ch.bind('level:complete', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as { levelId?: number; maxUnlockedLevel?: number };
      if (this.room && typeof data.maxUnlockedLevel === 'number') {
        this.room = {
          ...this.room,
          maxUnlockedLevel: Math.max(this.room.maxUnlockedLevel, data.maxUnlockedLevel),
        };
      }
      this.callbacks.onLevelComplete?.(clampInt(data.levelId, 1, 20, 1));
    });

    ch.bind('member:kicked', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as { targetId?: string };
      if (data.targetId && data.targetId === this.selfId) {
        this.clearLocalRoomState();
        this.callbacks.onKicked?.('You were removed from the room by the host.');
      }
    });

    // Low-latency peer-to-peer client events (not echoed back to sender)
    ch.bind('client-player-state', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const d = raw as Record<string, unknown>;
      const playerId = cleanText(d.playerId, 40);
      if (!playerId || playerId === this.selfId) return;
      const animRaw = cleanText(d.anim, 24);
      const state: NonNullable<RemotePlayerSnapshot['state']> = {
        x: clampNum(d.x, -32, 32, 0),
        y: clampNum(d.y, -10, 18, 1),
        z: clampNum(d.z, -32, 32, 0),
        vx: clampNum(d.vx, -24, 24, 0),
        vy: clampNum(d.vy, -25, 25, 0),
        vz: clampNum(d.vz, -24, 24, 0),
        yaw: clampNum(d.yaw, -Math.PI * 4, Math.PI * 4, 0),
        anim: VALID_ANIMS.has(animRaw) ? animRaw : 'idle',
        speaking: Boolean(d.speaking),
        heroId: safeHero(d.heroId),
      };
      this.callbacks.onPlayerState?.(playerId, cleanText(d.name, 20) || 'Player', state);
    });

    ch.bind('client-player-shoot', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const d = raw as Record<string, unknown>;
      const playerId = cleanText(d.playerId, 40);
      if (!playerId || playerId === this.selfId) return;
      this.callbacks.onPlayerShoot?.({
        playerId,
        heroId: safeHero(d.heroId),
        x: clampNum(d.x, -32, 32, 0),
        y: clampNum(d.y, -4, 18, 1),
        z: clampNum(d.z, -32, 32, 0),
        dx: clampNum(d.dx, -2, 2, 0),
        dy: clampNum(d.dy, -2, 2, 0),
        dz: clampNum(d.dz, -2, 2, 1),
      });
    });

    ch.bind('client-world-event', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const d = raw as Record<string, unknown>;
      const senderId = cleanText(d.senderId, 40);
      const kind = cleanText(d.kind, 24);
      const id = cleanText(d.id, 64).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!senderId || senderId === this.selfId || !VALID_WORLD_KINDS.has(kind) || !id) return;
      this.callbacks.onWorldEvent?.({
        senderId,
        kind: kind as WorldEventMessage['kind'],
        id,
        value: typeof d.value === 'number' ? d.value : undefined,
      });
    });

    ch.bind('client-player-died', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const d = raw as Record<string, unknown>;
      const victimId = cleanText(d.victimId, 40);
      if (victimId && victimId === this.selfId) return;
      const rawKind = cleanText(d.deathKind, 24);
      const rawLevelId = Number(d.levelId);
      this.callbacks.onLevelRestart?.({
        levelId:
          Number.isInteger(rawLevelId) && rawLevelId >= 1 && rawLevelId <= 20
            ? rawLevelId
            : this.room?.levelId ?? 1,
        runNonce: this.room?.runNonce ?? 1,
        victimId,
        victimName: cleanText(d.victimName, 20) || 'Teammate',
        cause: cleanText(d.cause, 80) || 'CLAIMED BY THE FROST',
        deathKind: rawKind === 'death-blast' || rawKind === 'death-fall' ? rawKind : 'death-crush',
      });
    });

    ch.bind('client-chat-message', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const msg = (raw as { message?: ChatMessage }).message;
      if (msg && msg.senderId !== this.selfId && typeof msg.text === 'string') {
        this.callbacks.onChatMessage?.(msg);
      }
    });

    ch.bind('client-rtc-signal', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const d = raw as Record<string, unknown>;
      if (d.toId !== this.selfId) return;
      this.handleRtcSignal(
        cleanText(d.fromId, 40),
        cleanText(d.signalType, 20),
        d.data
      );
    });
  }

  private triggerClientEvent(event: string, data: Record<string, unknown>): void {
    if (!this.channel || !this.channel.subscribed) return;
    try {
      this.channel.trigger(event, data);
    } catch {
      // Ignore transient disconnected triggers
    }
  }

  // ===================== PUBLIC ROOM ACTIONS =====================

  public async createRoom(params: {
    name: string;
    roomName: string;
    password?: string;
    heroId: HeroId;
    maxMembers: number;
    levelId: number;
    roomCode?: string;
  }): Promise<void> {
    if (this.actionPending) return;
    const cleanedRoomName = params.roomName
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .replace(/[^a-zA-Z0-9 _'-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 32);
    if (cleanedRoomName.length < 2) {
      this.callbacks.onRoomError?.('Please enter a valid Room Name (2-32 characters).');
      return;
    }
    const cleanedPassword = (params.password || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 64);
    this.selfName = cleanText(params.name, 20) || 'Explorer';
    this.selfHero = params.heroId;
    this.setActionPending('create');
    try {
      const { ok, data } = await this.apiPost({
        action: 'create',
        name: this.selfName,
        roomName: cleanedRoomName,
        ...(cleanedPassword ? { password: cleanedPassword } : {}),
        heroId: params.heroId,
        maxMembers: params.maxMembers,
      });
      if (!ok || !data.room) {
        this.callbacks.onRoomError?.(String(data.error || 'Could not create room.'));
        return;
      }
      this.selfId = String(data.playerId || '');
      this.sessionToken = typeof data.sessionToken === 'string' ? data.sessionToken : null;
      this.room = data.room as RoomSnapshot;
      if (this.sessionToken && this.selfId) {
        saveRoomSession({
          sessionToken: this.sessionToken,
          playerId: this.selfId,
          roomCode: this.room.code,
          name: this.selfName,
          heroId: this.selfHero,
          savedAt: Date.now(),
        });
      }
      this.startPresence();
      if (Array.isArray(data.chat)) {
        this.callbacks.onChatHistory?.(data.chat as ChatMessage[]);
      }
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      const chName =
        typeof data.channelName === 'string' ? data.channelName : roomChannelName(this.room.code);
      this.subscribeRoomChannel(chName);
    } catch {
      this.callbacks.onRoomError?.('Network error while creating room. Please try again.');
    } finally {
      this.setActionPending(null);
    }
  }

  public async joinRoom(params: {
    roomCode?: string;
    roomName?: string;
    password?: string;
    name: string;
    heroId: HeroId;
  }): Promise<void> {
    if (this.actionPending) return;
    const cleanedCode = (params.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    const cleanedName = (params.roomName || '')
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .replace(/[^a-zA-Z0-9 _'-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 32);
    if (cleanedName.length < 2 && cleanedCode.length < 4) {
      this.callbacks.onRoomError?.('Enter a room name or select an open room.');
      return;
    }
    const cleanedPassword = (params.password || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 64);
    this.selfName = cleanText(params.name, 20) || 'Explorer';
    this.selfHero = params.heroId;
    this.setActionPending('join');
    try {
      const { ok, data } = await this.apiPost({
        action: 'join',
        ...(cleanedName.length >= 2 ? { roomName: cleanedName } : {}),
        ...(cleanedCode.length >= 4 ? { roomCode: cleanedCode } : {}),
        ...(cleanedPassword ? { password: cleanedPassword } : {}),
        name: this.selfName,
        heroId: params.heroId,
      });
      if (!ok || !data.room) {
        const message = String(data.error || 'Could not join room.');
        if (data.passwordRequired === true && this.callbacks.onPasswordRequired) {
          this.callbacks.onPasswordRequired({
            roomName: typeof data.roomName === 'string' && data.roomName ? data.roomName : cleanedName || cleanedCode,
            roomCode: typeof data.roomCode === 'string' && data.roomCode ? data.roomCode : cleanedCode || undefined,
            error: message,
          });
        } else {
          this.callbacks.onRoomError?.(message);
        }
        return;
      }
      this.selfId = String(data.playerId || '');
      this.sessionToken = typeof data.sessionToken === 'string' ? data.sessionToken : null;
      this.room = data.room as RoomSnapshot;
      if (this.sessionToken && this.selfId) {
        saveRoomSession({
          sessionToken: this.sessionToken,
          playerId: this.selfId,
          roomCode: this.room.code,
          name: this.selfName,
          heroId: this.selfHero,
          savedAt: Date.now(),
        });
      }
      this.startPresence();
      if (Array.isArray(data.chat)) {
        this.callbacks.onChatHistory?.(data.chat as ChatMessage[]);
      }
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      const chName =
        typeof data.channelName === 'string' ? data.channelName : roomChannelName(this.room.code);
      this.subscribeRoomChannel(chName);
      if (this.room.status === 'playing') {
        this.callbacks.onRoomStarted?.(this.room, this.room.levelId, this.room.runNonce);
      }
    } catch {
      this.callbacks.onRoomError?.('Network error while joining room. Please try again.');
    } finally {
      this.setActionPending(null);
    }
  }

  public async tryResumeRoom(): Promise<boolean> {
    if (this.room || this.sessionToken) return false;
    const saved = loadRoomSession();
    if (!saved) return false;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/rooms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${saved.sessionToken}`,
        },
        body: JSON.stringify({ action: 'resume' }),
      });
      if (!res.ok) {
        if ([401, 403, 404].includes(res.status)) clearRoomSession();
        return false;
      }
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!data.room) {
        clearRoomSession();
        return false;
      }
      this.connect();
      this.selfId = String(data.playerId || saved.playerId);
      this.selfName = saved.name;
      this.selfHero = saved.heroId;
      this.sessionToken = saved.sessionToken;
      this.room = data.room as RoomSnapshot;
      this.startPresence();
      if (Array.isArray(data.chat)) {
        this.callbacks.onChatHistory?.(data.chat as ChatMessage[]);
      }
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      const chName =
        typeof data.channelName === 'string' ? data.channelName : roomChannelName(this.room.code);
      this.subscribeRoomChannel(chName);
      this.callbacks.onRoomResumed?.(this.room);
      if (this.room.status === 'playing') {
        this.callbacks.onRoomStarted?.(this.room, this.room.levelId, this.room.runNonce);
      }
      return true;
    } catch {
      return false;
    }
  }

  public async kickMember(targetId: string): Promise<void> {
    if (!this.room || !this.sessionToken || !targetId) return;
    try {
      const { ok, data } = await this.apiPost({ action: 'kick', targetId });
      if (!ok) {
        this.callbacks.onRoomError?.(String(data.error || 'Could not remove player.'));
        return;
      }
      if (data.room) {
        this.room = data.room as RoomSnapshot;
        this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      }
    } catch {
      this.callbacks.onRoomError?.('Network error while removing player.');
    }
  }

  private clearLocalRoomState(): void {
    clearRoomSession();
    this.stopPresence();
    this.unsubscribeCurrentChannel();
    this.disableMic();
    this.lastStateBroadcast = null;
    this.room = null;
    this.sessionToken = null;
    delete sharedAuthHeaders.Authorization;
    this.callbacks.onRoomUpdate?.(null, this.selfId);
  }

  public leaveRoom(): void {
    const token = this.sessionToken;
    this.clearLocalRoomState();
    if (token) {
      fetch(`${getApiBaseUrl()}/api/rooms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'leave' }),
        keepalive: true,
      }).catch(() => {});
    }
  }

  public async startRoom(levelId?: number): Promise<void> {
    if (!this.room || !this.sessionToken) return;
    const { ok, data } = await this.apiPost({ action: 'start', levelId });
    if (!ok) {
      this.callbacks.onRoomError?.(String(data.error || 'Could not start room.'));
      return;
    }
    if (data.room) {
      this.room = data.room as RoomSnapshot;
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
      this.callbacks.onRoomStarted?.(this.room, this.room.levelId, this.room.runNonce);
    }
  }

  public async setRoomLevel(levelId: number): Promise<void> {
    if (!this.room || !this.sessionToken) return;
    const { ok, data } = await this.apiPost({ action: 'setLevel', levelId });
    if (!ok) {
      this.callbacks.onRoomError?.(String(data.error || 'Level locked.'));
      return;
    }
    if (data.room) {
      this.room = data.room as RoomSnapshot;
      this.callbacks.onRoomUpdate?.(this.room, this.selfId);
    }
  }

  public updateHero(heroId: HeroId): void {
    this.selfHero = heroId;
    if (!this.room || !this.sessionToken) return;
    if (this.heroTimer !== null) window.clearTimeout(this.heroTimer);
    this.heroTimer = window.setTimeout(() => {
      this.heroTimer = null;
      this.apiPost({ action: 'hero', heroId })
        .then(({ ok, data }) => {
          if (ok && data.room) {
            this.room = data.room as RoomSnapshot;
            this.callbacks.onRoomUpdate?.(this.room, this.selfId);
          }
        })
        .catch(() => {});
    }, HERO_UPDATE_DELAY_MS);
  }

  // Returns false when the message was not sent, so the input can keep the text.
  public sendChat(text: string): boolean {
    const cleaned = cleanText(text, 240);
    if (!cleaned || !this.room || !this.selfId) return false;
    if (!chatLimiter.tryAcquire()) {
      this.callbacks.onRoomError?.(waitMessage(chatLimiter.retryAfterMs()));
      return false;
    }
    const optimistic: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: this.selfId,
      senderName: this.selfName,
      heroId: this.selfHero,
      text: cleaned,
      timestamp: Date.now(),
    };
    this.callbacks.onChatMessage?.(optimistic);
    this.triggerClientEvent('client-chat-message', { message: optimistic });
    if (this.sessionToken) {
      this.apiPost({ action: 'chat', text: cleaned, clientMsgId: optimistic.id }).catch(() => {});
    }
    return true;
  }

  public sendPlayerState(state: NonNullable<RemotePlayerSnapshot['state']>): void {
    if (!this.room || !this.selfId) return;
    const payload = {
      playerId: this.selfId,
      name: this.selfName,
      x: Math.round(state.x * 100) / 100,
      y: Math.round(state.y * 100) / 100,
      z: Math.round(state.z * 100) / 100,
      vx: Math.round(state.vx * 100) / 100,
      vy: Math.round(state.vy * 100) / 100,
      vz: Math.round(state.vz * 100) / 100,
      yaw: Math.round(state.yaw * 100) / 100,
      anim: state.anim,
      speaking: this.isSpeaking(),
      heroId: this.selfHero,
    };
    const key = JSON.stringify(payload);
    const now = performance.now();
    if (!shouldBroadcastState(this.lastStateBroadcast, key, now)) return;
    this.lastStateBroadcast = { key, at: now };
    this.triggerClientEvent('client-player-state', payload);
  }

  public sendShoot(shot: Omit<RemoteShotEvent, 'playerId'>): void {
    if (!this.room || !this.selfId) return;
    this.triggerClientEvent('client-player-shoot', {
      playerId: this.selfId,
      ...shot,
      heroId: this.selfHero,
    });
  }

  public sendWorldEvent(kind: WorldEventMessage['kind'], id: string, value?: number): void {
    if (!this.room || !this.selfId) return;
    this.triggerClientEvent('client-world-event', {
      senderId: this.selfId,
      kind,
      id,
      value,
    });
  }

  public sendPlayerDied(cause: string, deathKind: string): void {
    if (!this.room || !this.selfId) return;
    const safeCause = cleanText(cause, 80) || 'CLAIMED BY THE FROST';
    this.triggerClientEvent('client-player-died', {
      levelId: this.room.levelId,
      victimId: this.selfId,
      victimName: this.selfName,
      cause: safeCause,
      deathKind,
    });
    const sysMsg: ChatMessage = {
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: this.selfId,
      senderName: 'System',
      heroId: this.selfHero,
      text: `${this.selfName} died (${safeCause}). Restarting level for the room — completed tasks stay saved.`,
      timestamp: Date.now(),
      system: true,
    };
    this.callbacks.onChatMessage?.(sysMsg);
    this.triggerClientEvent('client-chat-message', { message: sysMsg });
  }

  public sendLevelComplete(levelId: number): void {
    if (!this.room || !this.sessionToken) return;
    this.apiPost({ action: 'complete', levelId })
      .then(({ ok, data }) => {
        if (ok && data.room) {
          this.room = data.room as RoomSnapshot;
          this.callbacks.onRoomUpdate?.(this.room, this.selfId);
        }
      })
      .catch(() => {});
  }

  // ===================== REAL MICROPHONE / WEBRTC VOICE CHAT =====================

  public async enableMic(): Promise<void> {
    this.resumeAudioPlayback();
    if (this.micEnabled) {
      this.toggleMute();
      return;
    }
    this.micError = null;
    const session = this.sessionToken;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      // The player may have left while the permission prompt was open.
      if (this.disposed || !session || this.sessionToken !== session) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.localStream = stream;
      this.micEnabled = true;
      this.micMuted = false;
      this.startSpeakingMonitor(stream);
      this.emitMicState();
      this.ensurePeerConnections(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      this.micError = msg;
      this.micEnabled = false;
      this.emitMicState();
    }
  }

  public resumeAudioPlayback(): void {
    this.audioCtx?.resume().catch(() => {});
    this.audioEls.forEach((audio) => {
      audio.muted = false;
      audio.volume = 1.0;
      audio.play().catch(() => {});
    });
  }

  public toggleMute(): void {
    if (!this.micEnabled || !this.localStream) return;
    this.micMuted = !this.micMuted;
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = !this.micMuted;
    });
    if (this.micMuted) this.speaking = false;
    this.emitMicState();
  }

  public disableMic(): void {
    if (this.speakTimer !== null) {
      window.clearInterval(this.speakTimer);
      this.speakTimer = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.micEnabled = false;
    this.micMuted = false;
    this.speaking = false;
    this.closeAllPeers();
    this.emitMicState();
  }

  private emitMicState(): void {
    this.callbacks.onMicStateChange?.(this.micEnabled, this.micMuted, this.speaking, this.micError);
  }

  private startSpeakingMonitor(stream: MediaStream): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      this.audioCtx = ctx;
      this.analyser = analyser;

      const buf = new Uint8Array(analyser.frequencyBinCount);
      this.speakTimer = window.setInterval(() => {
        if (!this.analyser || this.micMuted) {
          if (this.speaking) {
            this.speaking = false;
            this.emitMicState();
          }
          return;
        }
        this.analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        const nextSpeaking = avg > 16;
        if (nextSpeaking !== this.speaking) {
          this.speaking = nextSpeaking;
          this.emitMicState();
        }
      }, 140);
    } catch {
      // Optional speaking ring monitor
    }
  }

  private attachLocalTracksToPeer(pc: RTCPeerConnection): boolean {
    if (!this.localStream) return false;
    let added = false;
    const senders = pc.getSenders();
    this.localStream.getTracks().forEach((track) => {
      const existing = senders.find((s) => s.track && s.track.kind === track.kind);
      if (existing) {
        existing.replaceTrack(track).catch(() => {});
      } else {
        pc.addTrack(track, this.localStream!);
        added = true;
      }
    });
    return added;
  }

  private getOrCreatePeer(peerId: string): RTCPeerConnection {
    const existing = this.peers.get(peerId);
    if (existing) {
      this.attachLocalTracksToPeer(existing);
      return existing;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.attachLocalTracksToPeer(pc);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.triggerClientEvent('client-rtc-signal', {
          fromId: this.selfId,
          toId: peerId,
          signalType: 'ice',
          data: e.candidate,
        });
      }
    };

    pc.ontrack = (e) => {
      let audio = this.audioEls.get(peerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.muted = false;
        audio.volume = 1.0;
        audio.style.display = 'none';
        document.body.appendChild(audio);
        this.audioEls.set(peerId, audio);
      }
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      audio.srcObject = stream;
      audio.play().catch(() => {});
    };

    this.peers.set(peerId, pc);
    return pc;
  }

  private ensurePeerConnections(renegotiate = false): void {
    if (!this.room || !this.selfId) return;
    for (const member of this.room.members) {
      if (member.id === this.selfId) continue;
      if (renegotiate || this.selfId < member.id) {
        this.initiateCall(member.id);
      }
    }
  }

  private async initiateCall(peerId: string): Promise<void> {
    if (!this.localStream || !peerId || peerId === this.selfId) return;
    try {
      const pc = this.getOrCreatePeer(peerId);
      this.attachLocalTracksToPeer(pc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.triggerClientEvent('client-rtc-signal', {
        fromId: this.selfId,
        toId: peerId,
        signalType: 'offer',
        data: offer,
      });
    } catch {
      // Ignore transient signaling errors
    }
  }

  private async handleRtcSignal(
    fromId: string,
    signalType: string,
    data: unknown
  ): Promise<void> {
    if (!fromId || fromId === this.selfId) return;
    try {
      const pc = this.getOrCreatePeer(fromId);
      if (signalType === 'offer') {
        const desc = new RTCSessionDescription(data as RTCSessionDescriptionInit);
        if (pc.signalingState !== 'stable') {
          const isPolite = (this.selfId ?? '') > fromId;
          if (!isPolite) return;
          await Promise.all([
            pc.setLocalDescription({ type: 'rollback' }).catch(() => {}),
            pc.setRemoteDescription(desc),
          ]);
        } else {
          await pc.setRemoteDescription(desc);
        }
        this.attachLocalTracksToPeer(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.triggerClientEvent('client-rtc-signal', {
          fromId: this.selfId,
          toId: fromId,
          signalType: 'answer',
          data: answer,
        });
      } else if (signalType === 'answer') {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(
            new RTCSessionDescription(data as RTCSessionDescriptionInit)
          );
        }
      } else if (signalType === 'ice') {
        await pc.addIceCandidate(new RTCIceCandidate(data as RTCIceCandidateInit));
      }
    } catch {
      // Ignore stale ICE / SDP mismatch on disconnect
    }
  }

  private closePeer(peerId: string): void {
    const pc = this.peers.get(peerId);
    if (pc) {
      pc.close();
      this.peers.delete(peerId);
    }
    const audio = this.audioEls.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      this.audioEls.delete(peerId);
    }
  }

  private closeAllPeers(): void {
    Array.from(this.peers.keys()).forEach((id) => this.closePeer(id));
  }

  public dispose(): void {
    this.disposed = true;
    this.stopPresence();
    this.unsubscribeCurrentChannel();
    if (this.client && this.stateHandler) {
      this.client.unbind('state_change', this.stateHandler);
      this.stateHandler = null;
    }
    this.disableMic();
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export async function fetchLeaderboard(params: {
  levelId: number;
  scope: 'global' | 'room';
  roomCode?: string;
}): Promise<{ entries: LeaderboardEntry[]; error: string | null }> {
  const payload = {
    action: 'leaderboard',
    levelId: params.levelId,
    scope: params.scope,
    roomCode: params.roomCode || '',
  };
  const primary = `${getApiBaseUrl()}/api/rooms`;
  const tryFetch = async (url: string) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      entries?: LeaderboardEntry[];
      error?: string;
    };
    return { ok: res.ok, status: res.status, data };
  };
  try {
    let result = await tryFetch(primary);
    if (!result.ok && [401, 404, 405].includes(result.status) && primary !== '/api/rooms') {
      result = await tryFetch('/api/rooms');
    }
    if (!result.ok) {
      return { entries: [], error: result.data.error || 'Could not load leaderboard.' };
    }
    return { entries: Array.isArray(result.data.entries) ? result.data.entries : [], error: null };
  } catch {
    return { entries: [], error: 'Unable to reach leaderboard right now.' };
  }
}

export async function submitLeaderboardScore(params: {
  levelId: number;
  mode: 'solo' | 'coop';
  roomCode?: string;
  playerName: string;
  heroId: HeroId;
  elapsedMs: number;
  deaths: number;
  stars: 1 | 2 | 3;
  members?: string[];
}): Promise<{ ok: boolean; improved?: boolean }> {
  if (!params.playerName || params.playerName.trim().length < 2) return { ok: false };
  const payload = { action: 'submitScore', ...params };
  const primary = `${getApiBaseUrl()}/api/rooms`;
  const post = async (url: string) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  try {
    let res = await post(primary);
    if (!res.ok && [401, 404, 405].includes(res.status) && primary !== '/api/rooms') {
      res = await post('/api/rooms');
    }
    if (!res.ok) return { ok: false };
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; improved?: boolean };
    return { ok: Boolean(data.ok), improved: data.improved };
  } catch {
    return { ok: false };
  }
}

