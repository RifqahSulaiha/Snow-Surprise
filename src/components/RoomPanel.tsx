import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  Trophy,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { CAMPAIGN_LEVELS } from '../game/campaign';
import { HERO_ROSTER, HeroId, getHeroById } from '../game/characters';
import {
  ChatMessage,
  RealtimeConnectionStatus,
  RoomSnapshot,
  getApiBaseUrl,
  isApinatorKeyConfigured,
} from '../game/multiplayer';
import { createRateLimiter } from '../game/rateLimit';
import { HeroPreview3D } from './HeroPreview3D';

function sanitizeText(input: string, maxLen: number): string {
  return input.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
}

function sanitizeRoomName(input: string): string {
  return input
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/[^a-zA-Z0-9 _'-]/g, '')
    .slice(0, 32);
}

const ROOM_LIST_POLL_MS = 10_000;
const roomListLimiter = createRateLimiter(3, 10_000);

interface OpenRoomListing {
  code: string;
  name: string;
  hostName: string;
  levelId: number;
  memberCount: number;
  maxMembers: number;
  status: string;
  hasPassword?: boolean;
}

interface RoomPanelProps {
  open: boolean;
  onClose: () => void;
  connected: boolean;
  connectionStatus?: RealtimeConnectionStatus;
  room: RoomSnapshot | null;
  selfId: string | null;
  playerName: string;
  onPlayerNameChange?: (name: string) => void;
  selectedHero: HeroId;
  onHeroChange: (hero: HeroId) => void;
  defaultLevelId: number;
  error: string | null;
  passwordChallenge?: { roomName: string; roomCode?: string; error: string } | null;
  onClearPasswordChallenge?: () => void;
  pendingAction?: 'create' | 'join' | null;
  onCreateRoom: (params: {
    name: string;
    roomName: string;
    password?: string;
    heroId: HeroId;
    maxMembers: number;
    levelId: number;
    roomCode?: string;
  }) => void;
  onJoinRoom: (params: { roomName?: string; roomCode?: string; password?: string }) => void;
  onLeaveRoom: () => void;
  onStartRoom: (levelId: number) => void;
  onSetRoomLevel: (levelId: number) => void;
  chat: ChatMessage[];
  onSendChat: (text: string) => boolean;
  micEnabled: boolean;
  micMuted: boolean;
  localSpeaking: boolean;
  micError: string | null;
  onToggleMic: () => void;
  onDisableMic: () => void;
  onRetryConnection?: () => void;
  initialJoinCode?: string;
  onToggleReady?: (ready: boolean) => void;
  onKickMember?: (memberId: string) => void;
  onOpenLeaderboard?: (levelId: number) => void;
}

export function RoomPanel({
  open,
  onClose,
  connected,
  connectionStatus = connected ? 'connected' : 'disconnected',
  room,
  selfId,
  playerName,
  selectedHero,
  onHeroChange,
  defaultLevelId,
  error,
  passwordChallenge = null,
  onClearPasswordChallenge,
  pendingAction = null,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartRoom,
  onSetRoomLevel,
  chat,
  onSendChat,
  micEnabled,
  micMuted,
  localSpeaking,
  micError,
  onToggleMic,
  onDisableMic,
  onRetryConnection,
  initialJoinCode,
  onToggleReady,
  onKickMember,
  onOpenLeaderboard,
}: RoomPanelProps) {
  const [maxMembers, setMaxMembers] = useState(2);
  const [roomName, setRoomName] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [roomNameError, setRoomNameError] = useState<string | null>(null);
  const [viewStep, setViewStep] = useState<'lobby' | 'create'>('lobby');
  const [joinRoomName, setJoinRoomName] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [showJoinPassword, setShowJoinPassword] = useState(false);
  const [passwordPromptRoom, setPasswordPromptRoom] = useState<OpenRoomListing | null>(null);
  const [openRooms, setOpenRooms] = useState<OpenRoomListing[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [roomChatOpen, setRoomChatOpen] = useState(false);
  const [lastSeenChatCount, setLastSeenChatCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [roomsFetchError, setRoomsFetchError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  void defaultLevelId;
  void onToggleReady;

  useEffect(() => {
    if (initialJoinCode) {
      setJoinRoomName(initialJoinCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8));
      setViewStep('lobby');
    }
  }, [initialJoinCode]);

  const formatTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const fetchRooms = async (manual = false) => {
    if (!roomListLimiter.tryAcquire()) {
      if (manual) {
        const secs = Math.ceil(roomListLimiter.retryAfterMs() / 1000);
        setRoomsFetchError(`List is up to date. Refresh again in ${secs}s.`);
      }
      return;
    }
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/rooms`);
      if (!res.ok) {
        setRoomsFetchError('Unable to load open rooms right now.');
        return;
      }
      const ctype = res.headers.get('content-type') || '';
      if (!ctype.includes('application/json')) {
        setRoomsFetchError('Room API returned an unexpected response.');
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.rooms)) {
        setOpenRooms(data.rooms);
        setRoomsFetchError(null);
      }
    } catch {
      setRoomsFetchError('Unable to reach room API — retrying...');
    }
  };

  useEffect(() => {
    if (open && !room) {
      fetchRooms();
      const id = window.setInterval(() => {
        if (!document.hidden) fetchRooms();
      }, ROOM_LIST_POLL_MS);
      return () => window.clearInterval(id);
    }
  }, [open, room]);

  useEffect(() => {
    if (!room) {
      setRoomChatOpen(false);
      setLastSeenChatCount(0);
    } else {
      setViewStep('lobby');
      setRoomChatOpen(true);
      setLastSeenChatCount(chat.length);
      setPasswordPromptRoom(null);
      setJoinPassword('');
      setRoomPassword('');
    }
  }, [room?.code]);

  useEffect(() => {
    if (!passwordChallenge) return;
    setJoinRoomName(passwordChallenge.roomName);
    setPasswordPromptRoom({
      code: passwordChallenge.roomCode || '',
      name: passwordChallenge.roomName,
      hostName: '',
      levelId: 1,
      memberCount: 0,
      maxMembers: 0,
      status: 'waiting',
      hasPassword: true,
    });
    setJoinPassword('');
  }, [passwordChallenge]);

  useEffect(() => {
    if (roomChatOpen) {
      setLastSeenChatCount(chat.length);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chat.length, open, roomChatOpen]);

  const unreadCount = roomChatOpen ? 0 : Math.max(0, chat.length - lastSeenChatCount);

  if (!open) return null;

  const isHost = Boolean(room && selfId && room.hostId === selfId);

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.name || room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = sanitizeText(chatInput, 240);
    if (!trimmed) return;
    if (onSendChat(trimmed)) setChatInput('');
  };

  return (
    <div className="safe-area-hud fixed inset-0 z-40 flex items-center justify-center bg-[#040916]/82 p-2 sm:p-5">
      <div className="flex max-h-[96dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-400/25 bg-[#091226]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-400/15 px-4 py-2.5 sm:px-5 sm:py-4">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-cyan-300" />
            <div>
              <h2 className="font-display text-base font-medium text-white sm:text-lg">
                {room
                  ? `${room.name || 'Snow Room'} · ${room.code}`
                  : viewStep === 'create'
                    ? 'Create Room'
                    : 'Multiplayer Rooms'}
              </h2>
              <p className="text-[11px] text-slate-400 sm:text-xs">
                {room
                  ? `${room.members.length} / ${room.maxMembers} players · ${
                      room.status === 'playing'
                        ? `Playing Level ${room.levelId}`
                        : 'Game starts automatically when room fills'
                    }`
                  : viewStep === 'create'
                    ? `Up to ${maxMembers} players · Leave password blank so anyone can join`
                    : connectionStatus === 'connected'
                      ? 'Connected · Create or join a live room'
                      : connectionStatus === 'reconnecting'
                        ? 'Reconnecting to Apinator realtime...'
                        : connectionStatus === 'connecting'
                          ? 'Connecting to Apinator realtime...'
                          : 'Disconnected from Apinator realtime'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                connectionStatus === 'connected'
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-rose-400/50 bg-rose-500/15 text-rose-200'
              }`}
            >
              {connectionStatus === 'connected'
                ? 'Connected'
                : connectionStatus === 'reconnecting'
                  ? 'Reconnecting'
                  : connectionStatus === 'connecting'
                    ? 'Connecting'
                    : 'Disconnected'}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close room panel"
              className="rounded-lg border border-slate-400/20 p-2 text-slate-300 hover:border-cyan-300/40 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Connection warning banner when Apinator key missing or disconnected */}
        {connectionStatus !== 'connected' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/25 bg-amber-950/45 px-4 py-2 text-xs text-amber-100 sm:px-5">
            <div className="min-w-0">
              {!isApinatorKeyConfigured() ? (
                <span>
                  Apinator App Key not configured. Set <code className="rounded bg-black/30 px-1">VITE_REALTIME_KEY</code> (frontend) and <code className="rounded bg-black/30 px-1">APINATOR_APP_ID</code>, <code className="rounded bg-black/30 px-1">APINATOR_KEY</code>, <code className="rounded bg-black/30 px-1">APINATOR_SECRET</code>, <code className="rounded bg-black/30 px-1">APINATOR_CLUSTER</code> (Vercel server env), then redeploy.
                </span>
              ) : connectionStatus === 'reconnecting' ? (
                <span>Reconnecting to live room service... Solo mode remains available.</span>
              ) : connectionStatus === 'connecting' ? (
                <span>Connecting to live room service...</span>
              ) : (
                <span>Disconnected from live room service. Check your connection or Apinator credentials.</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onRetryConnection?.();
                fetchRooms(true);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-400/25"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {/* Body */}
        {!room && viewStep === 'create' ? (
          /* Clean Create Room Screen: Room Name input + Create Room + Back (no chat) */
          <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = sanitizeRoomName(roomName).replace(/\s+/g, ' ').trim();
                if (cleaned.length < 2) {
                  setRoomNameError('Please enter a Room Name (2-32 characters).');
                  return;
                }
                setRoomNameError(null);
                onCreateRoom({
                  name: sanitizeText(playerName, 20) || 'Explorer',
                  roomName: cleaned,
                  password: roomPassword.trim() || undefined,
                  heroId: selectedHero,
                  maxMembers,
                  levelId: 1,
                });
              }}
              className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-cyan-400/25 bg-[#060d1e] p-5 sm:p-6"
            >
              <label className="text-xs font-medium text-slate-200">
                Room Name
                <input
                  type="text"
                  autoFocus
                  maxLength={32}
                  value={roomName}
                  onChange={(e) => {
                    setRoomName(sanitizeRoomName(e.target.value));
                    if (roomNameError) setRoomNameError(null);
                  }}
                  placeholder="e.g. Snow Adventure"
                  className="mt-1.5 w-full rounded-xl border border-slate-400/30 bg-[#0b152c] px-3.5 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <label className="text-xs font-medium text-slate-200">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-cyan-300" />
                    Password (Optional)
                  </span>
                  <span className="text-[10px] font-normal text-slate-400">
                    {roomPassword.trim() ? 'Password required to join' : 'Open to anyone'}
                  </span>
                </div>
                <div className="relative mt-1.5">
                  <input
                    type={showCreatePassword ? 'text' : 'password'}
                    maxLength={64}
                    autoComplete="new-password"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value.replace(/[\u0000-\u001F\u007F]/g, ''))}
                    placeholder="Leave blank so anyone can join"
                    className="w-full rounded-xl border border-slate-400/30 bg-[#0b152c] py-2.5 pl-3.5 pr-10 text-sm text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((s) => !s)}
                    aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showCreatePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              {(roomNameError || error) && (
                <div className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                  {roomNameError || error}
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setRoomNameError(null);
                    setViewStep('lobby');
                  }}
                  className="rounded-xl border border-slate-400/30 px-4 py-2.5 text-xs font-medium text-slate-200 hover:border-cyan-300/40 hover:text-white"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={pendingAction !== null}
                  className="flex-1 rounded-xl bg-cyan-400 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-300 disabled:opacity-50"
                >
                  {pendingAction === 'create' ? 'Creating Room...' : 'Create Room'}
                </button>
              </div>
            </form>
          </div>
        ) : !room ? (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:gap-5 sm:p-5 md:grid-cols-2">
            {/* Create Room Setup */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-400/15 bg-[#060d1e] p-4">
              <h3 className="font-display text-sm font-medium text-cyan-200">
                Create a Room
              </h3>

              <div className="text-xs text-slate-300">
                <span className="text-slate-400">Your Name</span>
                <div className="mt-1 flex items-center justify-between rounded-lg border border-cyan-300/25 bg-[#0b152c] px-3 py-2 text-xs font-medium text-white">
                  <span>{playerName}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-normal text-cyan-200/75">
                    <Lock className="h-3 w-3" />
                    Static
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-300">Choose Hero (3D Preview)</span>
                  <span className="text-[11px] font-medium text-cyan-300">
                    {getHeroById(selectedHero).name} · {getHeroById(selectedHero).role}
                  </span>
                </div>
                <div className="mt-1.5">
                  <HeroPreview3D heroId={selectedHero} />
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {HERO_ROSTER.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onHeroChange(h.id)}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                        selectedHero === h.id
                          ? 'border-cyan-400 bg-cyan-400/20 text-cyan-100'
                          : 'border-slate-500/25 bg-[#0b152c] text-slate-300 hover:text-white'
                      }`}
                    >
                      {h.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-300">
                  Max Players
                  <div className="mt-1 flex gap-1.5">
                    {[2, 3, 4].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setMaxMembers(n)}
                        className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                          maxMembers === n
                            ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                            : 'border-slate-500/25 bg-[#0b152c] text-slate-300 hover:text-white'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </label>

                <div className="text-xs text-slate-300">
                  Starting Level
                  <div className="mt-1 rounded-lg border border-cyan-400/25 bg-[#0b152c] px-2.5 py-1.5 text-xs font-medium text-cyan-200">
                    Lv 1: The First Snowfall
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    Clear Lv 1 to unlock Lv 2
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={pendingAction !== null}
                onClick={() => {
                  setRoomNameError(null);
                  setViewStep('create');
                }}
                className="mt-1 rounded-xl bg-cyan-400 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-300 disabled:opacity-50"
              >
                Create Room
              </button>
            </div>

            {/* Join Room */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-400/15 bg-[#060d1e] p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-medium text-violet-200">
                  Join a Room
                </h3>
                <button
                  type="button"
                  onClick={() => fetchRooms(true)}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = sanitizeRoomName(joinRoomName).replace(/\s+/g, ' ').trim();
                  if (cleaned.length < 2) return;
                  const match = openRooms.find(
                    (r) => r.name.toLowerCase() === cleaned.toLowerCase()
                  );
                  if (match?.hasPassword) {
                    setPasswordPromptRoom(match);
                    setJoinPassword('');
                    onClearPasswordChallenge?.();
                    return;
                  }
                  onClearPasswordChallenge?.();
                  onJoinRoom({
                    roomName: cleaned,
                    roomCode: match?.code,
                  });
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  maxLength={32}
                  value={joinRoomName}
                  onChange={(e) => {
                    setJoinRoomName(sanitizeRoomName(e.target.value));
                    setPasswordPromptRoom(null);
                    setJoinPassword('');
                    onClearPasswordChallenge?.();
                  }}
                  placeholder="Enter Room Name"
                  className="flex-1 rounded-lg border border-slate-400/25 bg-[#0b152c] px-3 py-2 text-xs text-white outline-none focus:border-violet-400"
                />
                <button
                  type="submit"
                  disabled={joinRoomName.trim().length < 2 || pendingAction !== null}
                  className="rounded-lg bg-violet-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-violet-300 disabled:opacity-40"
                >
                  {pendingAction === 'join' ? 'Joining...' : 'Join'}
                </button>
              </form>

              {passwordPromptRoom && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!joinPassword.trim()) return;
                    onJoinRoom({
                      roomName: passwordPromptRoom.name,
                      roomCode: passwordPromptRoom.code || undefined,
                      password: joinPassword.trim(),
                    });
                  }}
                  className="flex flex-col gap-2 rounded-xl border border-amber-400/45 bg-amber-950/35 p-3"
                >
                  <div className="flex items-center justify-between text-xs text-amber-100">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Lock className="h-3.5 w-3.5 text-amber-300" />
                      Password required for &ldquo;{passwordPromptRoom.name}&rdquo;
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPasswordPromptRoom(null);
                        setJoinPassword('');
                        onClearPasswordChallenge?.();
                      }}
                      className="text-[11px] text-slate-300 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showJoinPassword ? 'text' : 'password'}
                        autoFocus
                        maxLength={64}
                        autoComplete="off"
                        value={joinPassword}
                        onChange={(e) => setJoinPassword(e.target.value.replace(/[\u0000-\u001F\u007F]/g, ''))}
                        placeholder="Enter room password"
                        className="w-full rounded-lg border border-amber-300/35 bg-[#0b152c] py-1.5 pl-3 pr-9 text-xs text-white outline-none focus:border-amber-300"
                      />
                      <button
                        type="button"
                        onClick={() => setShowJoinPassword((s) => !s)}
                        aria-label={showJoinPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        {showJoinPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={!joinPassword.trim() || pendingAction !== null}
                      className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
                    >
                      {pendingAction === 'join' ? 'Checking...' : 'Join Room'}
                    </button>
                  </div>
                  {passwordChallenge?.error &&
                    passwordChallenge.roomName.toLowerCase() === passwordPromptRoom.name.toLowerCase() && (
                      <p className="text-[11px] text-rose-300">{passwordChallenge.error}</p>
                    )}
                </form>
              )}

              {(error || roomsFetchError) && (
                <div className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                  {error || roomsFetchError}
                </div>
              )}

              <div className="mt-1 flex-1 space-y-2 overflow-y-auto">
                <div className="text-xs text-slate-400">Open Rooms</div>
                {openRooms.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-700/80 p-4 text-center text-xs text-slate-500">
                    No open rooms right now. Create one to invite friends.
                  </p>
                ) : (
                  openRooms.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      disabled={pendingAction !== null}
                      onClick={() => {
                        onClearPasswordChallenge?.();
                        if (r.hasPassword) {
                          setJoinRoomName(r.name);
                          setPasswordPromptRoom(r);
                          setJoinPassword('');
                          return;
                        }
                        setPasswordPromptRoom(null);
                        onJoinRoom({ roomName: r.name, roomCode: r.code });
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-500/25 bg-[#0b152c] px-3 py-2.5 text-left transition-colors hover:border-cyan-400/50 disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <span className="truncate">{r.name}</span>
                          {r.hasPassword ? (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                              <Lock className="h-2.5 w-2.5" />
                              Locked
                            </span>
                          ) : (
                            <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                              Open
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400">
                          Host: {r.hostName} · Lv {r.levelId} ·{' '}
                          {r.status === 'playing' ? 'In Game' : 'Waiting'}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-medium text-cyan-300 tabular-nums">
                        {r.memberCount}/{r.maxMembers} {r.hasPassword ? 'Unlock' : 'Join'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Active Room View: Members + Start + Microphone + Live Chat */
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:gap-4 sm:p-5 md:grid-cols-5">
            {/* Left: Members & Controls */}
            <div className="flex flex-col gap-3 md:col-span-2">
              {error && (
                <div role="alert" className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}
              <div className="flex items-center justify-between rounded-xl border border-cyan-400/30 bg-[#061126] px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-white">
                    <span className="truncate">{room.name || 'Snow Room'}</span>
                    {room.hasPassword ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                        <Lock className="h-2.5 w-2.5" />
                        Locked
                      </span>
                    ) : (
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                        Open
                      </span>
                    )}
                  </div>
                  <div className="font-display text-sm tracking-wider text-cyan-300">
                    {room.hasPassword ? 'Password Required' : 'Anyone Can Join'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 px-2.5 py-1.5 text-xs text-cyan-200 hover:bg-cyan-400/15"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="space-y-1.5">
                {room.members.map((m) => {
                  const hero = getHeroById(m.heroId);
                  const speakingNow = m.id === selfId ? localSpeaking : m.speaking;
                  return (
                    <div
                      key={m.id}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                        speakingNow
                          ? 'border-cyan-400 bg-cyan-400/15'
                          : 'border-slate-500/20 bg-[#060d1e]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-slate-950"
                          style={{ backgroundColor: hero.accent }}
                        >
                          {(m.name || 'P').charAt(0).toUpperCase()}
                        </span>
                        <span className="font-medium text-white">
                          {m.name} {m.id === selfId ? '(You)' : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400">
                          {hero.name} {m.isHost ? '· Host' : ''}
                        </span>
                        {isHost && m.id !== selfId && onKickMember && (
                          <button
                            type="button"
                            onClick={() => onKickMember(m.id)}
                            aria-label={`Remove ${m.name} from room`}
                            title={`Kick ${m.name}`}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-400/35 bg-rose-950/40 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 transition-colors hover:border-rose-300 hover:bg-rose-900/70 hover:text-white"
                          >
                            <UserMinus className="h-3 w-3" />
                            <span>Kick</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {Array.from({ length: Math.max(0, room.maxMembers - room.members.length) }).map(
                  (_, idx) => (
                    <div
                      key={`slot-${idx}`}
                      className="rounded-lg border border-dashed border-slate-700 px-3 py-2 text-xs text-slate-500"
                    >
                      Waiting for player...
                    </div>
                  )
                )}
              </div>

              {isHost && (
                <label className="text-xs text-slate-300">
                  Room Level (Unlocked: 1–{room.maxUnlockedLevel})
                  <select
                    value={room.levelId}
                    onChange={(e) => onSetRoomLevel(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-400/25 bg-[#0b152c] px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
                  >
                    {CAMPAIGN_LEVELS.map((l) => {
                      const locked = l.id > room.maxUnlockedLevel;
                      return (
                        <option key={l.id} value={l.id} disabled={locked}>
                          Lv {l.id}: {l.name}{locked ? ' (Locked)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}

              {/* Prominent Clickable Microphone Voice Chat Control */}
              <div className="flex flex-col gap-2 rounded-xl border border-cyan-400/25 bg-[#061124] p-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={onToggleMic}
                    aria-label={!micEnabled ? 'Turn on microphone to talk' : micMuted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 transition-all ${
                      !micEnabled
                        ? 'border-slate-500/50 bg-slate-800 text-slate-200 hover:border-cyan-300 hover:text-white'
                        : micMuted
                          ? 'border-amber-400/70 bg-amber-950/70 text-amber-200 hover:bg-amber-900/70'
                          : localSpeaking
                            ? 'border-emerald-300 bg-emerald-400 text-slate-950 shadow-[0_0_20px_rgba(52,211,153,0.65)]'
                            : 'border-cyan-300 bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                    }`}
                  >
                    {micEnabled && !micMuted ? (
                      <Mic className="h-5 w-5" />
                    ) : (
                      <MicOff className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white">
                      {!micEnabled
                        ? 'Tap Mic to Talk'
                        : micMuted
                          ? 'Mic Muted — Tap to Reply'
                          : localSpeaking
                            ? 'Speaking Live...'
                            : 'Mic Live — Speak Now'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {!micEnabled
                        ? 'Teammates can hear & reply live'
                        : micMuted
                          ? 'You can still hear teammates'
                          : 'Two-way voice active in room'}
                    </div>
                  </div>
                  {micEnabled && (
                    <button
                      type="button"
                      onClick={onDisableMic}
                      className="rounded-lg border border-slate-500/35 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white"
                    >
                      Off
                    </button>
                  )}
                </div>
                {micError && (
                  <p className="text-xs text-rose-300">{micError}</p>
                )}
              </div>

              <div className="mt-auto flex flex-wrap items-center gap-2">
                {isHost && (
                  <button
                    type="button"
                    onClick={() => onStartRoom(room.levelId)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-400 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{room.status === 'playing' ? 'Restart Together' : 'Start Now'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRoomChatOpen((prev) => {
                      const next = !prev;
                      if (next) setLastSeenChatCount(chat.length);
                      return next;
                    });
                  }}
                  aria-expanded={roomChatOpen}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                    roomChatOpen
                      ? 'border-cyan-400 bg-cyan-400/20 text-cyan-100'
                      : 'border-slate-400/30 bg-[#0b152c] text-slate-200 hover:border-cyan-300/50 hover:text-white'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 text-cyan-300" />
                  <span>{roomChatOpen ? 'Hide Chat' : 'Chat'}</span>
                  {unreadCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-cyan-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-slate-950 tabular-nums">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={() => onOpenLeaderboard(room.levelId)}
                    aria-label="Open room leaderboard"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-950/25 px-3 py-2.5 text-xs font-medium text-amber-200 hover:border-amber-300 hover:text-white"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>Times</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-400/30 px-3 py-2.5 text-xs text-rose-200 hover:bg-rose-950/60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>

            {/* Right: Collapsible Live Room Chat (only available inside an active room) */}
            {roomChatOpen ? (
              <div className="flex min-h-[240px] flex-col overflow-hidden rounded-xl border border-cyan-400/25 bg-[#060d1e] md:col-span-3">
                <div className="flex items-center justify-between border-b border-slate-400/15 px-3.5 py-2.5 text-xs font-medium text-slate-200">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-3.5 w-3.5 text-cyan-300" />
                    <span>Room Chat · {room.name || room.code}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoomChatOpen(false)}
                    className="rounded-md border border-slate-500/30 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
                  {chat.length === 0 ? (
                    <p className="text-center text-xs text-slate-500">
                      Say hello to your squad!
                    </p>
                  ) : (
                    chat.map((msg) => {
                      const hero = getHeroById(msg.heroId);
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-lg px-2.5 py-1.5 text-xs ${
                            msg.system
                              ? 'bg-slate-800/35 italic text-slate-400'
                              : 'bg-[#0b152c] text-slate-100'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`font-semibold ${msg.system ? 'text-slate-400' : ''}`}
                              style={msg.system ? undefined : { color: hero.accent }}
                            >
                              {msg.system ? 'Room' : msg.senderName}
                            </span>
                            <span className="shrink-0 text-[10px] text-slate-500 tabular-nums">
                              {formatTime(msg.timestamp)}
                            </span>
                          </div>
                          <div className="mt-0.5 break-words">{msg.text}</div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form
                  onSubmit={handleSend}
                  className="flex items-center gap-2 border-t border-slate-400/15 p-2.5"
                >
                  <input
                    type="text"
                    maxLength={240}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type a message..."
                    className="flex-1 rounded-lg border border-slate-500/25 bg-[#0b152c] px-3 py-2.5 text-xs text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-cyan-400 px-3 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </div>
            ) : (
              <div className="flex min-h-[160px] flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-600/50 bg-[#060d1e]/60 p-6 text-center md:col-span-3">
                <MessageSquare className="h-6 w-6 text-cyan-300/70" />
                <p className="text-xs text-slate-300">
                  Room chat is ready for <span className="font-semibold text-white">{room.name || room.code}</span>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRoomChatOpen(true);
                    setLastSeenChatCount(chat.length);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-4 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-400/25"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Open Room Chat{unreadCount > 0 ? ` (${unreadCount} new)` : ''}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
