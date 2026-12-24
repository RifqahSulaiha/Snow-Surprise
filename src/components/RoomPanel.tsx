import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  Users,
  X,
} from 'lucide-react';
import { CAMPAIGN_LEVELS } from '../game/campaign';
import { HERO_ROSTER, HeroId, getHeroById } from '../game/characters';
import { ChatMessage, RoomSnapshot } from '../game/multiplayer';
import { HeroPreview3D } from './HeroPreview3D';

function sanitizeText(input: string, maxLen: number): string {
  return input.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
}

interface OpenRoomListing {
  code: string;
  hostName: string;
  levelId: number;
  memberCount: number;
  maxMembers: number;
  status: string;
}

interface RoomPanelProps {
  open: boolean;
  onClose: () => void;
  connected: boolean;
  room: RoomSnapshot | null;
  selfId: string | null;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  selectedHero: HeroId;
  onHeroChange: (hero: HeroId) => void;
  defaultLevelId: number;
  error: string | null;
  onCreateRoom: (params: {
    name: string;
    heroId: HeroId;
    maxMembers: number;
    levelId: number;
    roomCode?: string;
  }) => void;
  onJoinRoom: (roomCode: string) => void;
  onLeaveRoom: () => void;
  onStartRoom: (levelId: number) => void;
  onSetRoomLevel: (levelId: number) => void;
  chat: ChatMessage[];
  onSendChat: (text: string) => void;
  micEnabled: boolean;
  micMuted: boolean;
  localSpeaking: boolean;
  micError: string | null;
  onToggleMic: () => void;
  onDisableMic: () => void;
}

export function RoomPanel({
  open,
  onClose,
  connected,
  room,
  selfId,
  playerName,
  onPlayerNameChange,
  selectedHero,
  onHeroChange,
  defaultLevelId,
  error,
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
}: RoomPanelProps) {
  const [maxMembers, setMaxMembers] = useState(2);
  const [customCode, setCustomCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [openRooms, setOpenRooms] = useState<OpenRoomListing[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  void defaultLevelId;

  const fetchRooms = async () => {
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.rooms)) setOpenRooms(data.rooms);
    } catch {
      // Ignore offline fetch failure
    }
  };

  useEffect(() => {
    if (open && !room) {
      fetchRooms();
      const id = window.setInterval(fetchRooms, 4000);
      return () => window.clearInterval(id);
    }
  }, [open, room]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.length, open]);

  if (!open) return null;

  const isHost = Boolean(room && selfId && room.hostId === selfId);

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = sanitizeText(chatInput, 240);
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040916]/82 p-4 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-400/25 bg-[#091226]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-400/15 px-5 py-4">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-cyan-300" />
            <div>
              <h2 className="font-display text-lg font-medium text-white">
                {room ? `Room ${room.code}` : 'Multiplayer Rooms'}
              </h2>
              <p className="text-xs text-slate-400">
                {room
                  ? `${room.members.length} / ${room.maxMembers} players · ${
                      room.status === 'playing'
                        ? `Playing Level ${room.levelId}`
                        : 'Game starts automatically when room fills'
                    }`
                  : connected
                    ? 'Create or join a live room with chat & voice'
                    : 'Connecting to room server...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room panel"
            className="rounded-lg border border-slate-400/20 p-2 text-slate-300 hover:border-cyan-300/40 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {!room ? (
          <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
            {/* Create Room */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-400/15 bg-[#060d1e] p-4">
              <h3 className="font-display text-sm font-medium text-cyan-200">
                Create a Room
              </h3>

              <label className="text-xs text-slate-300">
                Your Name
                <input
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => onPlayerNameChange(e.target.value.replace(/[<>]/g, ''))}
                  placeholder="Explorer"
                  className="mt-1 w-full rounded-lg border border-slate-400/25 bg-[#0b152c] px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
              </label>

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

              <label className="text-xs text-slate-300">
                Custom Room Code (optional)
                <input
                  type="text"
                  maxLength={8}
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="AUTO"
                  className="mt-1 w-full rounded-lg border border-slate-400/25 bg-[#0b152c] px-3 py-2 text-xs uppercase tracking-widest text-white outline-none focus:border-cyan-400"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  onCreateRoom({
                    name: sanitizeText(playerName, 20) || 'Explorer',
                    heroId: selectedHero,
                    maxMembers,
                    levelId: 1,
                    roomCode: customCode || undefined,
                  })
                }
                className="mt-1 rounded-xl bg-cyan-400 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-300"
              >
                Create Room ({maxMembers} Players · Lv 1)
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
                  onClick={fetchRooms}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="ENTER CODE"
                  className="flex-1 rounded-lg border border-slate-400/25 bg-[#0b152c] px-3 py-2 text-xs uppercase tracking-widest text-white outline-none focus:border-violet-400"
                />
                <button
                  type="button"
                  disabled={joinCode.length < 4}
                  onClick={() => onJoinRoom(joinCode)}
                  className="rounded-lg bg-violet-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-violet-300 disabled:opacity-40"
                >
                  Join
                </button>
              </div>

              {error && (
                <div className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                  {error}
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
                      onClick={() => onJoinRoom(r.code)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-500/25 bg-[#0b152c] px-3 py-2.5 text-left transition-colors hover:border-cyan-400/50"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {r.code} <span className="font-normal text-slate-400">by {r.hostName}</span>
                        </div>
                        <div className="text-xs text-slate-400">
                          Level {r.levelId} · {r.status === 'playing' ? 'In Game' : 'Waiting'}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-cyan-300 tabular-nums">
                        {r.memberCount}/{r.maxMembers} Join
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Active Room View: Members + Start + Microphone + Live Chat */
          <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden p-5 md:grid-cols-5">
            {/* Left: Members & Controls */}
            <div className="flex flex-col gap-3 md:col-span-2">
              <div className="flex items-center justify-between rounded-xl border border-cyan-400/30 bg-[#061126] px-3.5 py-2.5">
                <div>
                  <div className="text-xs text-slate-400">Share Room Code</div>
                  <div className="font-display text-lg tracking-widest text-cyan-300">
                    {room.code}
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
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: hero.accent }}
                        />
                        <span className="font-medium text-white">
                          {m.name} {m.id === selfId ? '(You)' : ''}
                        </span>
                      </div>
                      <span className="text-slate-400">
                        {hero.name} {m.isHost ? '· Host' : ''}
                      </span>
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

              <div className="mt-auto flex items-center gap-2">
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
                  onClick={onLeaveRoom}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-400/30 px-3 py-2.5 text-xs text-rose-200 hover:bg-rose-950/60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>

            {/* Right: Live Room Chat */}
            <div className="flex min-h-[260px] flex-col overflow-hidden rounded-xl border border-slate-400/15 bg-[#060d1e] md:col-span-3">
              <div className="flex items-center gap-2 border-b border-slate-400/15 px-3.5 py-2.5 text-xs font-medium text-slate-200">
                <MessageSquare className="h-3.5 w-3.5 text-cyan-300" />
                <span>Room Chat</span>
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
                        className={`text-xs ${msg.system ? 'italic text-slate-400' : 'text-slate-100'}`}
                      >
                        {!msg.system && (
                          <span
                            className="mr-1.5 font-semibold"
                            style={{ color: hero.accent }}
                          >
                            {msg.senderName}:
                          </span>
                        )}
                        <span className="break-words">{msg.text}</span>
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
                  className="flex-1 rounded-lg border border-slate-500/25 bg-[#0b152c] px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="rounded-lg bg-cyan-400 p-2 text-slate-950 hover:bg-cyan-300"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
